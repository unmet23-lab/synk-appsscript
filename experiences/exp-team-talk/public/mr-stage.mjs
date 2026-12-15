// 구역 1 · 끊긴 인수인계 — 착용자 보드(3D 책상)와 안내자 지침서를 따로 불러 그린다.
// 이 파일은 두 무대가 함께 쓰는 작은 도구(h, 소리, WebXR 사각형 그리기)도 내보낸다.

// ───────────────────────── 공용 도구 ─────────────────────────

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') el.style.cssText = value; // CSP가 막는 style 속성 대신 CSSOM으로 넣는다
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** 규칙 문장 속 `...` 부분을 굵은 글자로 바꿔 그린다. */
export function ruleText(text) {
  return text.split('`').map((part, i) => (i % 2 ? h('strong', {}, part) : part));
}

/** 장식용 실사 배경 한 장. 다시 그려도 깜빡이지 않게 무대가 이 요소를 계속 들고 있는다. */
export function scenePhoto(src) {
  return h('img', { class: 'scene-photo', src, alt: '', width: '1344', height: '756', draggable: 'false' });
}

/** 「실사 배경 / 도형 보기」 전환. 누르면 화면을 새로 그리므로 초점을 새 버튼으로 옮겨 준다. */
export function backdropToggle(root, current, onPick) {
  const option = (value, label) => h('button', {
    type: 'button', dataset: { backdrop: value }, 'aria-pressed': String(current === value),
    onclick: () => {
      onPick(value);
      root.querySelector(`[data-backdrop="${value}"]`)?.focus();
    },
  }, label);
  return h('div', { class: 'backdrop-row' }, h('div', { class: 'seg', role: 'group', 'aria-label': '배경 보기' },
    option('photo', '실사 배경'), option('shape', '도형 보기')));
}

let audioCtx = null;
export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

/** Web Audio로 짧은 경고음을 낸다(파일 없이 기기 안에서 만든다). */
export function beep({ times = 3, freq = 880, length = 0.16, gap = 0.12 } = {}) {
  const ctx = unlockAudio();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  for (let i = 0; i < times; i += 1) {
    const t = start + i * (length + gap);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }
}

// ── 4×4 행렬(열 우선, WebGL과 같은 배치) ──
export const mat4 = {
  identity() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c += 1) {
      for (let r = 0; r < 4; r += 1) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  },
  translation(x, y, z) { const m = mat4.identity(); m[12] = x; m[13] = y; m[14] = z; return m; },
  scale(x, y, z = 1) { const m = mat4.identity(); m[0] = x; m[5] = y; m[10] = z; return m; },
  rotX(a) { const c = Math.cos(a); const s = Math.sin(a); const m = mat4.identity(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  rotY(a) { const c = Math.cos(a); const s = Math.sin(a); const m = mat4.identity(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  chain(...ms) { return ms.reduce((acc, m) => mat4.multiply(acc, m), mat4.identity()); },
  invert(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (Math.abs(det) < 1e-12) return mat4.identity();
    det = 1 / det;
    for (let i = 0; i < 16; i += 1) inv[i] *= det;
    return inv;
  },
  transform(m, [x, y, z], w = 1) {
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12] * w,
      m[1] * x + m[5] * y + m[9] * z + m[13] * w,
      m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    ];
  },
};

/** 글자를 정해진 폭 안에서 줄바꿈해 그린다. */
export function fillWrapped(ctx, text, x, y, maxWidth, lineHeight, maxLines = 6) {
  const words = String(text).split(/(\s+)/);
  let line = '';
  let lines = 0;
  for (const word of words) {
    const next = line + word;
    if (ctx.measureText(next).width > maxWidth && line.trim()) {
      ctx.fillText(line.trim(), x, y + lines * lineHeight);
      lines += 1;
      line = word.trimStart();
      if (lines >= maxLines) return lines;
    } else {
      line = next;
    }
  }
  if (line.trim()) { ctx.fillText(line.trim(), x, y + lines * lineHeight); lines += 1; }
  return lines;
}

/** 단위 사각형(-0.5~0.5)을 그림 또는 단색으로 그리는 작은 WebGL 도구. */
export function createQuadRenderer(gl) {
  const vs = `attribute vec3 p;attribute vec2 uv;uniform mat4 m;uniform mat4 vp;varying vec2 v;void main(){v=uv;gl_Position=vp*m*vec4(p,1.0);}`;
  const fs = `precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec4 c;uniform float useTex;void main(){vec4 base=useTex>0.5?texture2D(t,v):vec4(1.0);gl_FragColor=base*c;}`;
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -0.5, -0.5, 0, 0, 1, 0.5, -0.5, 0, 1, 1, 0.5, 0.5, 0, 1, 0,
    -0.5, -0.5, 0, 0, 1, 0.5, 0.5, 0, 1, 0, -0.5, 0.5, 0, 0, 0,
  ]), gl.STATIC_DRAW);
  const loc = {
    p: gl.getAttribLocation(prog, 'p'), uv: gl.getAttribLocation(prog, 'uv'),
    m: gl.getUniformLocation(prog, 'm'), vp: gl.getUniformLocation(prog, 'vp'),
    t: gl.getUniformLocation(prog, 't'), c: gl.getUniformLocation(prog, 'c'), useTex: gl.getUniformLocation(prog, 'useTex'),
  };
  const cache = new Map();

  return {
    /** key마다 캔버스를 한 장 두고, version이 바뀔 때만 다시 그려 올린다. */
    texture(key, width, height, version, draw) {
      let entry = cache.get(key);
      if (!entry) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        entry = { canvas, tex: gl.createTexture(), version: null };
        cache.set(key, entry);
      }
      if (entry.version !== version) {
        const ctx = entry.canvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        draw(ctx, width, height);
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.canvas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        entry.version = version;
      }
      return entry.tex;
    },
    draw(viewProj, quads) {
      gl.useProgram(prog);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc.p);
      gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(loc.uv);
      gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 20, 12);
      gl.uniformMatrix4fv(loc.vp, false, viewProj);
      for (const q of quads) {
        gl.uniformMatrix4fv(loc.m, false, q.model);
        gl.uniform4fv(loc.c, q.color ?? [1, 1, 1, 1]);
        if (q.texture) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, q.texture);
          gl.uniform1i(loc.t, 0);
          gl.uniform1f(loc.useTex, 1);
        } else {
          gl.uniform1f(loc.useTex, 0);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    },
    dispose() {
      for (const entry of cache.values()) gl.deleteTexture(entry.tex);
      cache.clear();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}

/** 광선과 사각형들의 첫 만남을 찾는다(hit 값이 있는 사각형만). */
export function raycastQuads(quads, origin, dir) {
  let best = null;
  for (const q of quads) {
    if (q.hit === undefined) continue;
    const inv = mat4.invert(q.model);
    const o = mat4.transform(inv, origin, 1);
    const d = mat4.transform(inv, dir, 0);
    if (Math.abs(d[2]) < 1e-6) continue;
    const t = -o[2] / d[2];
    if (t < 0) continue;
    const x = o[0] + t * d[0];
    const y = o[1] + t * d[1];
    if (Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && (!best || t < best.t)) best = { t, hit: q.hit };
  }
  return best ? best.hit : null;
}

export async function xrSupported(mode) {
  try {
    if (!window.isSecureContext || !navigator.xr?.isSessionSupported) return false;
    return await navigator.xr.isSessionSupported(mode);
  } catch {
    return false;
  }
}

/** WebXR 세션을 열고 매 프레임 buildScene이 돌려준 사각형을 그린다. */
export async function startXrSession({ mode, clearColor, buildScene, onSelect, onEnd }) {
  const session = await navigator.xr.requestSession(mode, { optionalFeatures: ['local-floor'] });
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true, antialias: true });
  if (gl.makeXRCompatible) await gl.makeXRCompatible();
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
  let space;
  let floorY = 0;
  try {
    space = await session.requestReferenceSpace('local-floor');
  } catch {
    space = await session.requestReferenceSpace('local');
    floorY = -1.3;
  }
  const renderer = createQuadRenderer(gl);
  let quads = [];
  session.addEventListener('select', (event) => {
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, space);
    if (!pose) return;
    const m = pose.transform.matrix;
    const hit = raycastQuads(quads, [m[12], m[13], m[14]], [-m[8], -m[9], -m[10]]);
    if (hit) onSelect?.(hit);
  });
  session.addEventListener('end', () => {
    renderer.dispose();
    onEnd?.();
  });
  const onFrame = (time, frame) => {
    session.requestAnimationFrame(onFrame);
    const pose = frame.getViewerPose(space);
    if (!pose) return;
    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.clearColor(...clearColor);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    quads = buildScene({ renderer, floorY, time });
    for (const view of pose.views) {
      const vp = layer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      renderer.draw(mat4.multiply(view.projectionMatrix, view.transform.inverse.matrix), quads);
    }
  };
  session.requestAnimationFrame(onFrame);
  return session;
}

// ───────────────────────── 구역 1 무대 ─────────────────────────

const WEARER_TASK = '눈앞에 보이는 카드 색과 기호를 말로 전해 주고, 안내자와 합의한 순서대로 배치하세요.';
const GUIDE_TASK = '착용자 화면은 보이지 않습니다. 조건표를 보고 필요한 정보만 질문해서 순서를 함께 맞추세요.';
const ROOM_PHOTO = '/assets/mr-meeting-room.webp';
const STAGE_TITLES = ['1단계 · 우선순위 복구', '2단계 · 오해 풀기', '3단계 · 마감 직전 변수'];
const BORDER_HEX = { red: '#e2483d', gray: '#9b9b9b', blue: '#2f6fde' };
const FONT = "'SYNK Sans','SUIT',system-ui,sans-serif";

export function createMrStage({ root, api, toast, onChange, onRole }) {
  const st = {
    role: 'wearer',
    backdrop: 'photo', // 'photo' | 'shape'
    data: null,
    slots: [null, null, null],
    codes: { 104: '', 209: '', 315: '', 422: '' },
    pickedTask: null,
    stampedTask: null,
    timer: null, // { phase, base: performance.now() 기준 경과 0 시점, total }
    alarmed: false,
    structureKey: '',
    xrSession: null,
    xrSupported: false,
    xrVersion: 0,
    busy: false,
    resetVersion: null,
    reqSeq: 0,
  };
  let tickHandle = null;
  let roomPhoto = null; // 착용자 보드를 처음 그릴 때만 만든다(안내자 화면은 그림을 부르지도 않는다)

  xrSupported('immersive-ar').then((ok) => {
    st.xrSupported = ok;
    if (root.isConnected) render(true);
  });

  async function load() {
    // 응답이 늦게 와도 그사이 역할이 바뀌었거나 더 새 요청이 있으면 버린다(착용자 보드가 안내자 화면에 스치지 않게).
    const reqRole = st.role;
    st.reqSeq += 1;
    const reqSeq = st.reqSeq;
    try {
      const data = await api(reqRole === 'wearer' ? '/api/mr/wearer' : '/api/mr/guide');
      if (st.role !== reqRole || st.reqSeq !== reqSeq || data?.role !== reqRole) return;
      applyData(data);
    } catch (error) {
      if (st.role !== reqRole || st.reqSeq !== reqSeq) return;
      toast(error.message);
    }
  }

  function timerFromServer(timer) {
    if (!timer) return null;
    const live = timer.phase === 'running' || timer.phase === 'extension';
    if (!live) return { phase: timer.phase, base: null, paused: false };
    const limit = 30000 + (timer.phase === 'extension' ? 15000 : 0);
    const elapsed = timer.elapsedMs ?? (limit - (timer.remainingMs ?? 0));
    return { phase: timer.phase, base: performance.now() - elapsed, paused: Boolean(timer.paused) };
  }

  function clearBoard() {
    st.slots = [null, null, null];
    st.codes = { 104: '', 209: '', 315: '', 422: '' };
    st.pickedTask = null;
    st.stampedTask = null;
    st.alarmed = false;
  }

  function applyData(data) {
    const prevStage = st.data?.stage;
    const prevPhase = st.timer?.phase ?? null;
    // 진행자가 보드를 리셋하면 단계가 같아 보여도 놓아 둔 카드와 입력을 모두 비운다.
    const wasReset = st.resetVersion !== null && data.resetVersion !== st.resetVersion;
    st.resetVersion = data.resetVersion;
    st.data = data;
    if (wasReset) clearBoard();
    else if (prevStage && prevStage !== data.stage) st.slots = [null, null, null];
    const timer = timerFromServer(data.stage3.timer);
    if (timer?.phase === 'idle') { st.pickedTask = null; st.stampedTask = null; st.alarmed = false; }
    if (timer?.phase === 'extension' && !st.alarmed) {
      // 실시간 방송으로 연장이 먼저 도착해도, 방금까지 30초 진행 중이었다면 경고음을 한 번 울린다.
      if (prevPhase === 'running') {
        beep({ times: 3 });
        toast('30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.');
      }
      st.alarmed = true;
    }
    st.timer = timer;
    render();
    ensureTick();
    st.xrVersion += 1;
    onChange?.();
  }

  function ensureTick() {
    const live = st.timer && (st.timer.phase === 'running' || st.timer.phase === 'extension') && !st.timer.paused;
    if (live && !tickHandle) tickHandle = setInterval(tick, 100);
    if (!live && tickHandle) { clearInterval(tickHandle); tickHandle = null; }
    updateGauge();
  }

  function elapsedNow() {
    if (!st.timer || st.timer.base === null) return 0;
    return performance.now() - st.timer.base;
  }

  function tick() {
    const elapsed = elapsedNow();
    if (st.timer.phase === 'running' && elapsed > 30000) {
      st.timer.phase = 'extension';
      if (!st.alarmed) {
        st.alarmed = true;
        beep({ times: 3 });
        toast('30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.');
      }
      render(true);
    } else if (elapsed > 45200) {
      clearInterval(tickHandle);
      tickHandle = null;
      load();
      return;
    }
    updateGauge();
    if (Math.floor(elapsed / 1000) !== st.lastSecond) {
      st.lastSecond = Math.floor(elapsed / 1000);
      st.xrVersion += 1;
    }
  }

  function remainingSeconds() {
    if (!st.timer || st.timer.base === null) return null;
    const elapsed = elapsedNow();
    const total = st.timer.phase === 'extension' ? 45000 : 30000;
    return Math.max(0, Math.ceil((total - elapsed) / 1000));
  }

  function updateGauge() {
    const gauge = root.querySelector('.gauge');
    if (!gauge) return;
    const fill = gauge.querySelector('.gauge-bar>i');
    const num = gauge.querySelector('b');
    const phase = st.timer?.phase ?? 'idle';
    gauge.dataset.phase = phase;
    if (phase === 'running' || phase === 'extension') {
      const elapsed = elapsedNow();
      const ratio = phase === 'running' ? 1 - elapsed / 30000 : 1 - (elapsed - 30000) / 15000;
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
      num.textContent = `${remainingSeconds()}초`;
    } else {
      fill.style.transform = phase === 'idle' ? 'scaleX(1)' : 'scaleX(0)';
      num.textContent = phase === 'idle' ? '30초' : '0초';
    }
  }

  async function act(path, body, after) {
    if (st.busy) return;
    st.busy = true;
    try {
      // 지금 보고 있는 보드 번호를 함께 보내, 그사이 초기화됐으면 서버가 409로 거른다.
      const result = await api(path, { method: 'POST', body: { ...body, resetVersion: st.data?.resetVersion } });
      after?.(result);
    } catch (error) {
      toast(error.message);
    } finally {
      st.busy = false;
      await load();
    }
  }

  // ── 착용자 동작 ──
  function placeCard(id) {
    const at = st.slots.indexOf(id);
    if (at !== -1) st.slots[at] = null;
    else {
      const empty = st.slots.indexOf(null);
      if (empty === -1) { toast('세 자리가 모두 찼습니다. 자리를 눌러 비운 뒤 다시 놓아 주세요.'); return; }
      st.slots[empty] = id;
    }
    render(true);
    st.xrVersion += 1;
  }
  function submitStage1() {
    if (st.slots.includes(null)) { toast('세 자리에 카드를 모두 놓아 주세요.'); return; }
    act('/api/mr/stage1', { order: st.slots }, (r) => {
      toast(r.correct ? '순서가 맞았습니다. 2단계로 넘어갑니다.' : `순서가 맞지 않습니다. 오답 ${r.errors}/3`);
      if (!r.correct) st.slots = [null, null, null];
    });
  }
  function submitStage2() {
    act('/api/mr/stage2', { mapping: { ...st.codes } }, (r) => {
      toast(r.correct ? '용어 합의가 맞았습니다. 3단계로 넘어갑니다.' : `코드명이 엇갈렸습니다. 오답 ${r.errors}/3`);
    });
  }
  function startStage3() {
    unlockAudio();
    st.alarmed = false;
    act('/api/mr/stage3/start', {});
  }
  function stampTask() {
    if (!st.pickedTask) { toast('버릴 작업 카드 하나를 먼저 골라 주세요.'); return; }
    const picked = st.pickedTask;
    act('/api/mr/stage3/submit', { taskId: picked }, (r) => {
      if (r.correct) st.stampedTask = picked;
      else { toast('그 작업은 오늘 마감에 영향이 큽니다. 안내자와 다시 맞춰 보세요.'); st.pickedTask = null; }
    });
  }

  // ── 그리기 ──
  function requestRole(role) {
    if (onRole) onRole(role); // 사이드바 강조와 주소(#mr:wearer, #mr:guide)를 함께 맞춘다
    else setRole(role);
  }

  function head() {
    const xrBtn = h('button', {
      class: 'btn primary', type: 'button', disabled: !st.xrSupported || st.role !== 'wearer' || Boolean(st.xrSession),
      onclick: enterXr,
    }, 'MR 패스스루로 열기');
    return h('div', { class: 'view-head' },
      h('div', {}, h('h1', {}, '구역 1 · 끊긴 인수인계')),
      h('div', {},
        h('div', { class: 'head-tools' },
          h('div', { class: 'seg', role: 'group', 'aria-label': '역할' },
            h('button', { type: 'button', 'aria-pressed': String(st.role === 'wearer'), onclick: () => requestRole('wearer') }, '착용자 보드'),
            h('button', { type: 'button', 'aria-pressed': String(st.role === 'guide'), onclick: () => requestRole('guide') }, '안내자 지침서')),
          xrBtn),
        st.xrSupported ? null : h('p', { class: 'xr-note' }, '이 기기는 MR 패스스루를 열 수 없어 화면 미리보기로 진행합니다.')));
  }

  function steps(data) {
    return h('div', { class: 'steps' }, STAGE_TITLES.map((title, i) => {
      const n = i + 1;
      const done = n === 1 ? data.stage1.solved : n === 2 ? data.stage2.solved : data.stage3.timer.phase === 'completed';
      return h('div', { class: 'step', dataset: { state: done ? 'done' : data.stage === n ? 'now' : 'later' } }, title);
    }));
  }

  function card(c, { pressed = false, disabled = false, onclick } = {}) {
    return h('button', {
      class: 'board-card', type: 'button', dataset: { border: c.border, card: c.id },
      'aria-pressed': String(pressed), disabled,
      'aria-label': `${c.id} ${c.borderLabel} ${c.symbol}${c.urgent ? ' 긴급 표시' : ''}`,
      onclick,
    },
    h('span', { class: 'cid' }, c.id),
    c.urgent ? h('span', { class: 'urgent' }, '긴급') : null,
    h('span', { class: 'sym', 'aria-hidden': 'true' }, c.symbol));
  }

  /** 착용자 보드 무대. 실사 배경이면 회의실 사진을 보드 뒤에 깐다. */
  function deskScene(...content) {
    const photo = st.backdrop === 'photo';
    if (photo) roomPhoto ??= scenePhoto(ROOM_PHOTO);
    return h('div', { class: 'desk-scene', dataset: { backdrop: st.backdrop } },
      photo ? roomPhoto : null,
      h('div', { class: 'desk' }, content));
  }

  function wearerBody(data) {
    const locked = data.locked || data.stopped;
    const parts = [backdropToggle(root, st.backdrop, (value) => { st.backdrop = value; render(true); })];
    if (data.stage === 1) {
      const byId = Object.fromEntries(data.stage1.cards.map((c) => [c.id, c]));
      parts.push(deskScene(
        h('p', { class: 'desk-label' }, '보드 위 일정 카드 6장'),
        h('div', { class: 'card-grid' }, data.stage1.cards.map((c) => card(c, {
          pressed: st.slots.includes(c.id), disabled: locked, onclick: () => placeCard(c.id),
        }))),
        h('div', { class: 'slots' }, st.slots.map((id, i) => {
          const c = id ? byId[id] : null;
          return h('button', {
            class: `slot${c ? ' filled' : ''}`, type: 'button', disabled: locked || !c,
            'aria-label': c ? `${i + 1}번 자리 ${c.id}, 눌러서 비우기` : `${i + 1}번 자리 비어 있음`,
            onclick: () => c && placeCard(c.id),
          }, c ? h('span', { class: 'sym' }, c.symbol) : null, c ? `${i + 1}번 · ${c.id}` : `${i + 1}번 자리`);
        }))));
      parts.push(h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', type: 'button', disabled: locked, onclick: submitStage1 }, '순서 확정하기'),
        h('button', { class: 'btn', type: 'button', disabled: locked, onclick: () => { st.slots = [null, null, null]; render(true); } }, '자리 비우기')));
    } else if (data.stage === 2) {
      parts.push(deskScene(
        h('p', { class: 'desk-label' }, '보드 위 숫자 카드 4장'),
        h('div', { class: 'card-grid four' }, data.stage2.numbers.map((num) => h('div', { class: 'board-card', dataset: { border: 'none' } },
          h('span', { class: 'num' }, num))))));
      parts.push(h('div', { class: 'code-form' }, data.stage2.numbers.map((num) => h('label', {}, num,
        h('input', {
          class: 'field', type: 'text', value: st.codes[num], maxlength: '12', autocomplete: 'off', disabled: locked,
          placeholder: '합의한 코드명', 'aria-label': `${num}의 합의한 코드명`,
          oninput: (e) => { st.codes[num] = e.target.value; },
        })))));
      parts.push(h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', type: 'button', disabled: locked, onclick: submitStage2 }, '용어 합의 제출')));
    } else {
      const phase = st.timer?.phase ?? 'idle';
      const live = phase === 'running' || phase === 'extension';
      const cards = data.stage3Cards; // 시작 전에는 서버가 null을 보낸다
      parts.push(deskScene(
        h('p', { class: 'desk-label' }, cards ? '마감 2분 전, 새 요청이 들어왔습니다' : '준비가 되면 30초 마감 상황을 시작하세요. 시작하면 새 요청과 지금 작업 3개가 나타납니다.'),
        !cards ? null : h('div', { class: 'card-grid' },
          h('div', { class: 'board-card request' }, h('span', { class: 'cid' }, cards.request.id), h('span', { class: 'ttl' }, cards.request.title)),
          cards.tasks.map((t) => h('button', {
            class: 'board-card', type: 'button',
            'aria-pressed': String(st.pickedTask === t.id && !st.stampedTask), disabled: locked || !live,
            dataset: { border: 'gray', card: t.id, picked: String(st.pickedTask === t.id) },
            onclick: () => { st.pickedTask = t.id; render(true); st.xrVersion += 1; },
          }, h('span', { class: 'cid' }, t.id), h('span', { class: 'ttl' }, t.title),
          st.stampedTask === t.id ? h('span', { class: 'stamp' }, '버림') : null)))));
      parts.push(h('div', { class: 'gauge', dataset: { phase } },
        h('div', { class: 'gauge-top' }, h('span', {}, phase === 'extension' ? '비상 연장' : '합의 제한 시간'), h('b', {}, '30초')),
        h('div', { class: 'gauge-bar' }, h('i'))));
      parts.push(h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', disabled: locked || phase !== 'idle', onclick: startStage3 }, '30초 마감 상황 시작'),
        h('button', { class: 'btn primary', type: 'button', disabled: locked || !live, onclick: stampTask }, '버릴 작업 도장 찍기')));
      parts.push(...stage3Notices());
    }
    return parts;
  }

  function stage3Notices() {
    const phase = st.timer?.phase ?? 'idle';
    const result = st.data?.stage3.timer.result ?? null;
    if (phase === 'extension') return [h('p', { class: 'notice warn', role: 'alert' }, '30초가 지났습니다. 비상 연장 15초 안에 버릴 1가지를 합의해 주세요.')];
    if (phase === 'incomplete') return [h('p', { class: 'notice warn' }, '비상 연장 15초까지 합의하지 못해 미완료로 마쳤습니다. 잠시 뒤 정리 시간에 왜 합의가 멈췄는지 함께 돌아봅니다.')];
    if (phase === 'completed') {
      return [h('p', { class: 'notice' }, result === 'within30s' ? '30초 안에 버릴 작업을 합의해 도장을 찍었습니다. 구역 1을 모두 마쳤습니다.' : '비상 연장 안에 버릴 작업을 합의해 도장을 찍었습니다. 구역 1을 모두 마쳤습니다.')];
    }
    return [];
  }

  function guideBody(data) {
    const now = (n) => (data.stage === n ? 'now' : 'later');
    const phase = st.timer?.phase ?? data.stage3.timer.phase;
    return [h('div', { class: 'sheet' },
      h('div', { class: 'sheet-sec', dataset: { state: now(1) } }, h('h3', {}, data.stage1.title), h('div', {}, h('p', {}, ruleText(data.stage1.rule)))),
      h('div', { class: 'sheet-sec', dataset: { state: now(2) } }, h('h3', {}, data.stage2.title), h('div', {},
        h('p', {}, ruleText(data.stage2.rule)),
        h('div', { class: 'codebook' }, data.stage2.codebook.map(([digit, name]) => h('div', {}, h('b', {}, `${digit}…`), name))))),
      h('div', { class: 'sheet-sec', dataset: { state: now(3) } }, h('h3', {}, data.stage3.title), h('div', {},
        h('p', {}, data.stage3.rule ? ruleText(data.stage3.rule) : '1단계와 2단계를 마치면 3단계 기준이 열립니다.'),
        h('div', { class: 'gauge', dataset: { phase } },
          h('div', { class: 'gauge-top' }, h('span', {}, phase === 'extension' ? '비상 연장' : '합의 제한 시간'), h('b', {}, '30초')),
          h('div', { class: 'gauge-bar' }, h('i'))),
        ...stage3Notices()))),
    ];
  }

  function render(force = false) {
    const data = st.data;
    if (!data || data.role !== st.role) return;
    const key = JSON.stringify([st.role, data.resetVersion, data.stage, data.locked, data.stopped, data.errors, st.timer?.phase, data.stage3.timer.result, st.slots, st.pickedTask, st.stampedTask, st.xrSupported, Boolean(st.xrSession)]);
    if (!force && key === st.structureKey) { updateGauge(); return; }
    st.structureKey = key;
    const active = document.activeElement;
    const focusedLabel = active && root.contains(active) ? active.getAttribute('aria-label') : null;
    root.replaceChildren(...[
      head(),
      h('p', { class: 'task-line' }, h('b', {}, '할 일'), h('span', {}, st.role === 'wearer' ? WEARER_TASK : GUIDE_TASK)),
      steps(data),
      data.locked ? h('p', { class: 'notice halt', role: 'alert' }, data.lockMessage) : null,
      ...(st.role === 'wearer' ? wearerBody(data) : guideBody(data)),
    ].filter(Boolean));
    if (focusedLabel) root.querySelector(`[aria-label="${CSS.escape(focusedLabel)}"]`)?.focus();
    updateGauge();
  }

  function setRole(role) {
    if (st.role === role) return;
    st.role = role;
    st.structureKey = '';
    // 다른 역할의 화면을 한순간도 남기지 않는다.
    st.data = null;
    if (st.xrSession && role !== 'wearer') st.xrSession.end().catch(() => {});
    root.replaceChildren(h('p', { class: 'notice', role: 'status' }, role === 'guide' ? '안내자 지침서를 불러오는 중입니다.' : '착용자 보드를 불러오는 중입니다.'));
    onChange?.();
    load();
  }

  // ── WebXR 패스스루(착용자 보드만) ──
  function texCard(ctx, w, hgt, c, { picked } = {}) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, hgt);
    ctx.strokeStyle = picked ? '#0a0a0a' : BORDER_HEX[c.border] ?? '#9b9b9b';
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, w - 22, hgt - 22);
    ctx.fillStyle = '#0a0a0a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${c.symbol ? 120 : 34}px ${FONT}`;
    if (c.symbol) ctx.fillText(c.symbol, w / 2, hgt / 2 + 6);
    else fillWrapped(ctx, c.title, w / 2, hgt / 2 - 20, w - 60, 42, 3);
    ctx.font = `700 28px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b6b6b';
    ctx.fillText(c.id, 34, 46);
    if (c.urgent) {
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(w - 112, 30, 80, 40);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('긴급', w - 102, 51);
    }
  }

  /** 흰 바탕 단추 한 장을 그린다. */
  function texButton(ctx, w, hh, label, { fill = '#ffffff', ink = '#0a0a0a', size = 38 } = {}) {
    ctx.fillStyle = fill; ctx.fillRect(0, 0, w, hh);
    ctx.fillStyle = ink; ctx.font = `800 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, hh / 2);
  }

  /** 헤드셋 안 상태줄: 잠금 · 멈춤 · 3단계 30초/연장/결과를 한 줄로 보여 준다. */
  function hudState(data) {
    if (data.stopped) return { tone: 'stop', text: '진행자가 모든 체험을 멈췄습니다. 헤드셋을 천천히 벗어 주세요.' };
    if (data.locked) return { tone: 'stop', text: `잠김 · 오답 ${data.errors}/${data.maxErrors} · 진행자에게 리셋을 요청하세요` };
    const phase = st.timer?.phase ?? 'idle';
    if (data.stage === 3) {
      if (phase === 'running') return { tone: 'live', text: `30초 안에 버릴 1가지 합의 · 남은 ${remainingSeconds()}초` };
      if (phase === 'extension') return { tone: 'warn', text: `경고 · 비상 연장 15초 · 남은 ${remainingSeconds()}초` };
      if (phase === 'incomplete') return { tone: 'warn', text: '비상 연장까지 합의하지 못해 미완료로 마쳤습니다' };
      if (phase === 'completed') return { tone: 'live', text: '버릴 작업 합의 완료 · 구역 1을 마쳤습니다' };
      return { tone: 'live', text: '준비되면 30초 마감 상황을 시작하세요' };
    }
    return { tone: 'live', text: `오답 ${data.errors}/${data.maxErrors} · 3번 틀리면 보드가 잠깁니다` };
  }

  function buildArScene({ renderer, floorY }) {
    const data = st.data;
    if (!data || data.role !== 'wearer') return [];
    const v = st.xrVersion;
    const quads = [];
    const blocked = data.locked || data.stopped;
    const board = mat4.chain(mat4.translation(0, floorY + 0.95, -0.55), mat4.rotX(-0.95));
    const place = (x, y, w, hh, z = 0.002) => mat4.chain(board, mat4.translation(x, y, z), mat4.scale(w, hh, 1));
    quads.push({ model: mat4.chain(board, mat4.scale(0.78, 0.6, 1)), color: [0.04, 0.04, 0.04, 0.82] });
    const header = renderer.texture('hdr', 1024, 128, `${v}:${data.stage}:${st.timer?.phase}:${remainingSeconds()}`, (ctx, w, hh) => {
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, w, hh);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 48px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(STAGE_TITLES[data.stage - 1], 32, hh / 2);
      const sec = remainingSeconds();
      if (sec !== null) {
        ctx.textAlign = 'right';
        ctx.fillStyle = st.timer.phase === 'extension' ? '#fed027' : '#ffffff';
        ctx.fillText(`${sec}초`, w - 32, hh / 2);
      }
    });
    quads.push({ model: place(0, 0.255, 0.72, 0.07), texture: header });
    // 상태줄(잠금, 멈춤, 30초와 비상 연장)
    const hud = hudState(data);
    const hudFill = { stop: '#e2483d', warn: '#fed027', live: '#ffffff' }[hud.tone];
    const hudInk = hud.tone === 'stop' ? '#ffffff' : '#0a0a0a';
    quads.push({
      model: place(0, 0.195, 0.72, 0.045),
      texture: renderer.texture('hud', 1024, 64, `${hud.tone}:${hud.text}`, (ctx, w, hh) => {
        ctx.fillStyle = hudFill; ctx.fillRect(0, 0, w, hh);
        ctx.fillStyle = hudInk; ctx.font = `800 30px ${FONT}`; ctx.textBaseline = 'middle';
        ctx.fillText(hud.text, 24, hh / 2);
      }),
    });
    if (data.stage === 1) {
      data.stage1.cards.forEach((c, i) => {
        const x = -0.24 + (i % 3) * 0.24;
        const y = 0.11 - Math.floor(i / 3) * 0.125;
        const at = st.slots.indexOf(c.id);
        quads.push({
          model: place(x, y, 0.19, 0.11),
          texture: renderer.texture(`c-${c.id}`, 256, 168, 'card', (ctx, w, hh) => texCard(ctx, w, hh, c, {})),
          color: [1, 1, 1, at !== -1 ? 0.3 : 1],
          hit: blocked ? undefined : { type: 'card', id: c.id },
        });
        if (at !== -1) {
          quads.push({
            model: place(x, y, 0.06, 0.06, 0.004),
            texture: renderer.texture(`c-${c.id}-n`, 64, 64, `${at}`, (ctx, w, hh) => texButton(ctx, w, hh, String(at + 1), { fill: '#0a0a0a', ink: '#ffffff', size: 40 })),
          });
        }
      });
      // 배치 순서 1·2·3번 자리(누르면 그 자리를 비운다)
      st.slots.forEach((id, i) => {
        const c = id ? data.stage1.cards.find((x) => x.id === id) : null;
        quads.push({
          model: place(-0.24 + i * 0.24, -0.135, 0.2, 0.075),
          texture: renderer.texture(`slot-${i}`, 384, 144, `${id}`, (ctx, w, hh) => {
            ctx.fillStyle = c ? '#ffffff' : 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, w, hh);
            ctx.strokeStyle = c ? BORDER_HEX[c.border] : '#ffffff'; ctx.lineWidth = 8; ctx.setLineDash(c ? [] : [14, 10]);
            ctx.strokeRect(4, 4, w - 8, hh - 8);
            ctx.fillStyle = c ? '#0a0a0a' : '#ffffff'; ctx.font = `800 44px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(c ? `${i + 1}번 ${c.symbol}` : `${i + 1}번 자리`, w / 2, hh / 2);
          }),
          hit: c && !blocked ? { type: 'card', id: c.id } : undefined,
        });
      });
      const ok = renderer.texture('ok', 512, 96, `${st.slots.join()}`, (ctx, w, hh) => texButton(ctx, w, hh, `순서 확정하기 (${st.slots.filter(Boolean).length}/3)`, { size: 40 }));
      quads.push({ model: place(0, -0.235, 0.4, 0.06), texture: ok, hit: blocked ? undefined : { type: 'confirm1' } });
    } else if (data.stage === 2) {
      data.stage2.numbers.forEach((num, i) => {
        const code = st.codes[num]?.trim() ?? '';
        quads.push({
          model: place(-0.27 + i * 0.18, 0.06, 0.16, 0.16),
          texture: renderer.texture(`n-${num}`, 256, 256, code, (ctx, w, hh) => {
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, hh);
            ctx.fillStyle = '#0a0a0a'; ctx.font = `800 88px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(num, w / 2, hh / 2 - 30);
            ctx.fillStyle = code ? '#0a0a0a' : '#9b9b9b'; ctx.font = `700 34px ${FONT}`;
            ctx.fillText(code || '미입력', w / 2, hh / 2 + 66);
          }),
        });
      });
      const filled = data.stage2.numbers.every((num) => st.codes[num]?.trim());
      // 코드명은 손으로 적어야 하므로 화면 입력으로 바로 넘어갈 수 있게 한다.
      quads.push({
        model: place(-0.18, -0.15, 0.34, 0.07),
        texture: renderer.texture('to2d', 512, 104, 'to2d', (ctx, w, hh) => texButton(ctx, w, hh, '화면에서 코드명 입력', { size: 36 })),
        hit: blocked ? undefined : { type: 'to2d' },
      });
      quads.push({
        model: place(0.18, -0.15, 0.34, 0.07),
        texture: renderer.texture('submit2', 512, 104, `${filled}`, (ctx, w, hh) => texButton(ctx, w, hh, '용어 합의 제출', { fill: filled ? '#ffffff' : '#6b6b6b', size: 36 })),
        hit: blocked || !filled ? undefined : { type: 'submit2' },
      });
    } else {
      const live = st.timer && (st.timer.phase === 'running' || st.timer.phase === 'extension');
      const cards = data.stage3Cards;
      if (cards) {
        quads.push({
          model: place(0, 0.12, 0.66, 0.07),
          texture: renderer.texture('r1', 1024, 128, cards.request.title, (ctx, w, hh) => {
            ctx.fillStyle = '#fed027'; ctx.fillRect(0, 0, w, hh);
            ctx.fillStyle = '#0a0a0a'; ctx.font = `800 44px ${FONT}`; ctx.textBaseline = 'middle';
            ctx.fillText(`새 요청 · ${cards.request.title}`, 32, hh / 2);
          }),
        });
        cards.tasks.forEach((t, i) => {
          const picked = st.pickedTask === t.id;
          quads.push({
            model: place(-0.23 + i * 0.23, -0.02, 0.21, 0.13),
            texture: renderer.texture(`t-${t.id}`, 256, 168, `${picked}:${st.stampedTask}`, (ctx, w, hh) => texCard(ctx, w, hh, { ...t, border: 'gray' }, { picked })),
            hit: live && !blocked ? { type: 'task', id: t.id } : undefined,
          });
        });
      }
      const phase = st.timer?.phase ?? 'idle';
      if (phase === 'idle' || live) {
        quads.push({
          model: place(0, -0.19, 0.44, 0.07),
          texture: renderer.texture('s3btn', 512, 96, phase, (ctx, w, hh) => texButton(ctx, w, hh, phase === 'idle' ? '30초 마감 상황 시작' : '버릴 작업 도장 찍기')),
          hit: blocked ? undefined : { type: phase === 'idle' ? 'start3' : 'stamp' },
        });
      }
    }
    if (blocked) {
      quads.push({
        model: place(0, -0.03, 0.74, 0.4, 0.006), // 잠기거나 멈추면 조작부를 어둡게 덮는다(상태줄은 그대로 보인다)
        color: [0, 0, 0, 0.55],
      });
    }
    return quads;
  }

  async function enterXr() {
    if (st.xrSession) return;
    unlockAudio();
    try {
      st.xrSession = await startXrSession({
        mode: 'immersive-ar',
        clearColor: [0, 0, 0, 0],
        buildScene: buildArScene,
        onSelect: (hit) => {
          if (hit.type === 'card') placeCard(hit.id);
          else if (hit.type === 'confirm1') submitStage1();
          else if (hit.type === 'task') { st.pickedTask = hit.id; st.xrVersion += 1; render(true); }
          else if (hit.type === 'start3') startStage3();
          else if (hit.type === 'submit2') submitStage2();
          else if (hit.type === 'to2d') {
            toast('헤드셋을 잠시 내려 화면에서 코드명을 입력한 뒤 다시 MR 패스스루로 열어 주세요.');
            st.xrSession?.end().catch(() => {});
          }
          else if (hit.type === 'stamp') stampTask();
        },
        onEnd: () => { st.xrSession = null; render(true); },
      });
      render(true);
    } catch (error) {
      st.xrSession = null;
      toast(`MR 패스스루를 열지 못했습니다. 화면 미리보기로 진행해 주세요. (${error.message})`);
    }
  }

  return {
    load,
    get role() { return st.role; },
    setRole,
    /** 첫 불러오기 전에 주소(#mr:guide 등)로 역할을 먼저 정한다. 불러오기는 하지 않는다. */
    initRole(role) {
      if (role === 'wearer' || role === 'guide') st.role = role;
    },
    /** 진행자 상태가 바뀌면 다시 불러온다(역할 화면에 맞는 주소만 부른다). */
    refresh: load,
    halt() {
      if (st.xrSession) st.xrSession.end().catch(() => {});
      if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
    },
    summary() {
      const d = st.data;
      if (!d) return null;
      return {
        role: st.role,
        stage: d.stage,
        errors: d.errors,
        locked: d.locked,
        phase: st.timer?.phase ?? 'idle',
        result: d.stage3.timer.result ?? null,
      };
    },
  };
}
