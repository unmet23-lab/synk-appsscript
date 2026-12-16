// 기억의 소풍 클라이언트: 주소 쿼리로 진행자 제어판, 어르신 좌석 관람, 대형 TV 함께 보기 세 화면을 고른다.
// 좌석 기기는 서버가 끊겨도 스스로 지키는 안전망(로컬 480초 하드 종료, 5초 두절 보호막)을 가진다.
// 어르신 시점을 밖에서 돌리는 기능은 두지 않는다(고정 수평선 정면 시점).

import * as E from '/engine/rest-engine.mjs';

const Q = new URLSearchParams(location.search);
const ROLE = ['host', 'seat', 'tv'].includes(Q.get('role')) ? Q.get('role') : 'host';
const ROOM = /^[A-Z0-9]{4,12}$/.test(Q.get('room') || '') ? Q.get('room') : null;
const KEY = Q.get('key') || '';
const SEAT = /^[1-4]$/.test(Q.get('seat') || '') ? Number(Q.get('seat')) : null;
const SIWOO_SRC = '/shared-artist/siwoo.webp';
const BGM_SRC = '/shared-bgm/rest-ambient.wav';
const BGM_VOLUME = 0.22;

document.body.dataset.role = ROLE;
const root = document.getElementById('root');

// ───── 작은 도우미
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...solid(kids).map((c) => (c.nodeType ? c : String(c))));
  return el;
}
// 빈 자리(null, undefined, false)는 걸러 낸다. 그대로 넘기면 화면에 글자로 찍힌다
const solid = (kids) => kids.flat(Infinity).filter((c) => c != null && c !== false && c !== '');
function setChildren(node, ...kids) { node.replaceChildren(...solid(kids)); return node; }
// 이미 그린 화면을 새 모양에 맞춰 달라진 글자와 속성만 고친다. 같은 id의 단추는 그대로 남아 키보드 초점이 유지된다
function paint(node, ...kids) {
  const next = node.cloneNode(false);
  next.append(...solid(kids));
  morphKids(node, next);
}
function morphKids(cur, next) {
  const old = [...cur.childNodes];
  const byId = new Map(old.filter((c) => c.id).map((c) => [c.id, c]));
  const free = old.filter((c) => !c.id);
  const list = [...next.childNodes].map((n) => {
    const m = n.id ? byId.get(n.id) : free.shift();
    if (!m || m.nodeName !== n.nodeName) return n;
    if (n.nodeType === 3) { if (m.data !== n.data) m.data = n.data; return m; }
    for (const a of [...m.attributes]) if (!n.hasAttribute(a.name)) m.removeAttribute(a.name);
    for (const a of n.attributes) if (m.getAttribute(a.name) !== a.value) m.setAttribute(a.name, a.value);
    morphKids(m, n);
    return m;
  });
  for (const c of old) if (!list.includes(c)) c.remove();
  list.forEach((c, i) => { if (cur.childNodes[i] !== c) cur.insertBefore(c, cur.childNodes[i] || null); });
}
// 같은 카드를 두 번 보내도 한 번만 남게 붙이는 무작위 번호. 영문 소문자만 써서 전화번호처럼 보이는 숫자열이 생기지 않는다
// (HTTP 현장망에서도 쓰는 getRandomValues만 쓴다)
const newSubmissionId = () => 'sub_' + Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => String.fromCharCode(97 + (b % 26))).join('');
// 받침에 맞는 조사: 받침이 있으면 으로, 없거나 ㄹ이면 로
const ro = (word) => {
  const jong = (word.charCodeAt(word.length - 1) - 0xAC00) % 28;
  return /[가-힣]$/.test(word) && jong !== 0 && jong !== 8 ? '으로' : '로';
};
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function toast(text, bad = false) {
  const box = document.getElementById('toasts');
  const t = h('div', { class: bad ? 'toast bad' : 'toast', text });
  box.append(t);
  setTimeout(() => t.classList.add('out'), 3000);
  setTimeout(() => t.remove(), 3300);
}

// ───── 실시간 연결: 2초마다 ping, 끊기면 1초 뒤 다시 잇는다
class Link {
  constructor(params, handlers) {
    this.params = params; this.h = handlers;
    this.ws = null; this.open = false; this.lastRxPerf = 0; this.seq = 0; this.waiters = new Map();
    this.offsetMs = 0; // 서버 시계 - 이 기기 단조 시계(기기 시각을 고쳐도 흔들리지 않는다)
    this.closed = false;
    this.connect();
    this.pinger = setInterval(() => this.ping(), E.HOST_HEARTBEAT_INTERVAL_MS);
  }
  connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws?${new URLSearchParams(this.params)}`);
    this.ws = ws;
    ws.onopen = () => { this.open = true; this.lastRxPerf = performance.now(); this.h.status?.(true); this.ping(); };
    ws.onmessage = (ev) => {
      this.lastRxPerf = performance.now();
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (typeof msg.serverNowMs === 'number') this.offsetMs = msg.serverNowMs - performance.now();
      if (msg.type === 'state') this.h.state?.(msg.view);
      else if (msg.type === 'result' && this.waiters.has(msg.id)) { this.waiters.get(msg.id)(msg); this.waiters.delete(msg.id); }
      else this.h.event?.(msg);
    };
    ws.onclose = () => { if (this.ws === ws) this.lost(); };
    ws.onerror = () => {};
  }
  lost() {
    if (this.closed) return;
    this.ws = null; this.open = false; this.h.status?.(false);
    setTimeout(() => { if (!this.closed) this.connect(); }, 1000);
  }
  close() { this.closed = true; this.open = false; clearInterval(this.pinger); const ws = this.ws; this.ws = null; ws?.close(); }
  ping() {
    if (!this.open) return;
    // 무선이 소리 없이 끊긴 연결은 닫힘 신호가 오지 않으므로 스스로 버리고 다시 잇는다
    if (this.silentMs() >= E.HEARTBEAT_TIMEOUT_MS * 2) { const ws = this.ws; this.lost(); ws.close(); return; }
    this.ws.send(JSON.stringify({ type: 'ping', role: ROLE, t: Date.now() }));
  }
  serverNow() { return performance.now() + this.offsetMs; }
  silentMs() { return this.open ? performance.now() - this.lastRxPerf : Infinity; }
  action(action) {
    if (!this.open) return Promise.resolve({ ok: false, error: 'offline' });
    const id = ++this.seq;
    this.ws.send(JSON.stringify({ type: 'action', id, action }));
    return new Promise((resolve) => {
      this.waiters.set(id, resolve);
      setTimeout(() => { if (this.waiters.delete(id)) resolve({ ok: false, error: 'timeout' }); }, 4000);
    });
  }
}

// ───── 기기 자율 안전망(좌석과 TV가 함께 쓴다): 판정은 엔진의 createLocalSafety가 맡고 시험도 같은 함수를 돌린다
const localSafety = (link) => E.createLocalSafety({ silentMs: () => link.silentMs(), now: () => performance.now() });

function courseFor(view, phase) {
  if (!view) return null;
  if (phase === 'scene1' || phase === 'waiting') return E.COURSES[view.courses[0]];
  if (phase === 'scene2' || phase === 'completed') return E.COURSES[view.courses[1]];
  return null;
}
function veilCopy(phase) {
  if (phase === 'mid_rest') return { title: E.COPY.restTitle, body: E.COPY.restLine, cls: 'rest' };
  if (phase === 'completed') return { title: E.COPY.endTitle, body: E.COPY.endBody, cls: 'end' };
  if (phase === 'halted') return { title: E.COPY.stopTitle, body: E.COPY.stopBody, cls: 'stop' };
  if (phase === 'lost') return { title: E.COPY.lostTitle, body: E.COPY.lostBody, cls: 'lost' };
  return null;
}

// ═════ 어르신 좌석 화면
function bootSeat() {
  if (!ROOM || !SEAT) { root.append(h('div', { class: 'seat' }, h('div', { class: 'veil lost' }, h('h1', { text: E.COPY.lostTitle }), h('p', { text: E.COPY.lostBody })))); return; }
  const audio = h('audio', { src: BGM_SRC, loop: true, preload: 'auto' });
  audio.volume = BGM_VOLUME;
  const scene = h('img', { class: 'seat-scene', alt: '', draggable: 'false' });
  const line = h('p', { class: 'companion-line' });
  const companion = h('div', { class: 'seat-companion' },
    h('img', { class: 'avatar', src: SIWOO_SRC, alt: '' }),
    h('div', {}, h('div', { class: 'companion-head', text: E.COPY.companionName }), line));
  const time = h('div', { class: 'seat-time', 'aria-live': 'off', hidden: true });
  const waitLabel = h('div', { class: 'wait-label', text: E.COPY.waitingLabel, hidden: true });
  const veilTitle = h('h1'); const veilBody = h('p');
  const veil = h('div', { class: 'veil' }, veilTitle, veilBody);
  const headVeil = h('div', { class: 'head-veil' });
  const stage = h('div', { class: 'seat', 'aria-live': 'polite' }, scene, companion, time, veil, waitLabel, headVeil, audio);
  root.append(stage);

  let headOffsetCm = 0;
  let xr = null;
  const link = new Link({ room: ROOM, role: 'seat', seat: String(SEAT) }, {
    state: (v) => { safety.onView(v); render(); },
    event: (m) => {
      // 즉시 중단과 진행자 두절은 화면 상태를 기다리지 않고 그 자리에서 막는다
      if (m.type === 'emergency_stop' || m.type === 'host_lost') { safety.forceStop(m.type === 'host_lost' ? 'lost' : 'halted'); stopAudio(); render(); }
    },
    status: () => render(),
  });
  const safety = localSafety(link);

  function stopAudio() { audio.pause(); audio.muted = true; }
  function render() {
    const { phase, audioOn } = safety.output();
    const v = safety.view();
    const playing = phase === 'scene1' || phase === 'scene2';
    const waiting = phase === 'waiting';
    const c = courseFor(v, phase);
    if (c && scene.getAttribute('src') !== c.background) scene.src = c.background;
    scene.hidden = !c;
    scene.classList.toggle('dim', waiting);
    waitLabel.hidden = !waiting;
    const cp = veilCopy(phase);
    if (waiting) {
      // 기다리는 동안에는 꺼진 화면처럼 보이지 않게 첫 풍경을 어둡게 깔고 인사말을 크게 보여 준다
      veil.hidden = false; veil.className = 'veil waiting';
      veilTitle.textContent = '';
      veilTitle.hidden = true;
      veilBody.textContent = E.COPY.waitingLine;
    } else if (cp) {
      veil.hidden = false; veil.className = `veil ${cp.cls}`;
      veilTitle.hidden = false; veilTitle.textContent = cp.title; veilBody.textContent = cp.body;
    } else veil.hidden = true;
    companion.hidden = !playing;
    if (c) line.textContent = c.line;
    time.hidden = !playing;
    if (playing) time.textContent = mmss(safety.remainingMs());
    // 소리: 재생 단계이면서 진행자가 배경음을 켰을 때만. 그 밖에는 즉시 멈춘다.
    if (audioOn) { audio.muted = false; if (audio.paused) audio.play().catch(() => {}); }
    else stopAudio();
    headVeil.style.opacity = String(E.computeHeadVeilOpacity(headOffsetCm));
    xr?.update({ phase, course: c, copy: cp, tripStartedAtMs: v?.startedAtMs ?? null });
    staff.hidden = !(waiting && xrSupported && !xr);
    seatBase.hidden = !(waiting && xr);
  }
  // 기기 자체 시계로 0.2초마다 다시 판정한다(서버가 조용해도 225초, 480초, 5초 두절을 스스로 건다)
  setInterval(render, 200);

  // 헤드셋을 씌우기 전 준비 요원이 한 번 눌러 몰입 보기와 소리를 켠다. 재생이 시작되면 사라진다.
  let xrSupported = false;
  const staff = h('button', { class: 'staff-xr', hidden: true, onclick: async () => {
    audio.muted = true; audio.play().then(() => audio.pause()).catch(() => {});
    try { xr = await startXr({ onHead: (cm) => { headOffsetCm = cm; headVeil.style.opacity = String(E.computeHeadVeilOpacity(cm)); }, onEnd: () => { xr = null; headOffsetCm = 0; render(); } }); render(); }
    catch { toast('헤드셋 몰입 보기를 켜지 못했습니다', true); }
  } }, '준비 요원 전용: 헤드셋 몰입 보기 켜기');
  // 씌워 드린 뒤 자리를 다시 맞춘다. 시작하는 순간에도 한 번 저절로 맞춘다
  const seatBase = h('button', { class: 'staff-xr', hidden: true, onclick: () => xr?.alignSeat() }, '준비 요원 전용: 착석 기준점 맞춤');
  stage.append(staff, seatBase);
  navigator.xr?.isSessionSupported?.('immersive-vr').then((ok) => { xrSupported = ok; render(); }).catch(() => {});

  // 머리 이탈 시야 덮기 점검 막대(?debugComfort=1일 때만). 실제 좌석 자리 하나를 그대로 쓴다
  if (Q.get('debugComfort') === '1') {
    const out = h('span', { text: '0cm' });
    const slider = h('input', { type: 'range', min: '0', max: '80', value: '0', step: '1', 'aria-label': '머리 이탈 거리 점검(cm)', oninput: () => {
      headOffsetCm = Number(slider.value); out.textContent = `${headOffsetCm}cm 덮임 ${E.computeHeadVeilOpacity(headOffsetCm).toFixed(2)}`; render();
    } });
    stage.append(h('div', { class: 'debug-comfort' }, h('span', { text: '머리 이탈 점검' }), slider, out));
  }
  render();
}

// ───── WebXR 몰입 보기: 앞쪽 3m에 고정한 풍경 판 하나를 그린다. 카메라 이동과 외부 회전은 없다.
// 시작하는 순간의 머리 자리와 수평 방향을 착석 기준점으로 잡고, 거기서 벗어난 거리(cm)를 computeHeadVeilOpacity에 넣어 화면을 어둡게 덮는다.
async function startXr({ onHead, onEnd }) {
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local'] });
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: false });
  await gl.makeXRCompatible?.();
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
  const ref = await session.requestReferenceSpace('local');
  let base = null;       // 착석 기준점
  let baseStale = true;  // 다음 프레임에 기준점을 새로 잡는다
  ref.addEventListener?.('reset', () => { baseStale = true; });

  const vs = 'attribute vec3 p;attribute vec2 u;uniform mat4 P;uniform mat4 V;varying vec2 t;void main(){t=u;gl_Position=P*V*vec4(p,1.0);}';
  const fs = 'precision mediump float;varying vec2 t;uniform sampler2D S;uniform float B;void main(){gl_FragColor=vec4(texture2D(S,t).rgb*B,1.0);}';
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
  const W = 4.8, H = 2.7, Z = -3; // 16:9 판, 눈높이 정면 3m
  const data = new Float32Array([-W / 2, -H / 2, Z, 0, 1, W / 2, -H / 2, Z, 1, 1, -W / 2, H / 2, Z, 0, 0, W / 2, H / 2, Z, 1, 0]);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const aP = gl.getAttribLocation(prog, 'p'), aU = gl.getAttribLocation(prog, 'u');
  const uP = gl.getUniformLocation(prog, 'P'), uV = gl.getUniformLocation(prog, 'V'), uB = gl.getUniformLocation(prog, 'B');
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // 풍경과 자막을 한 장의 캔버스에 합쳐 판에 올린다
  const comp = document.createElement('canvas'); comp.width = 2048; comp.height = 1152;
  const cx = comp.getContext('2d');
  const images = new Map();
  let key = '', headVeil = 0;
  const img = (src) => { if (!images.has(src)) { const i = new Image(); i.onload = () => { key = ''; }; i.src = src; images.set(src, i); } return images.get(src); };
  const wrap = (text, x, y, maxW, lh) => {
    let lineText = '';
    for (const word of text.split(' ')) {
      const next = lineText ? `${lineText} ${word}` : word;
      if (lineText && cx.measureText(next).width > maxW) { cx.fillText(lineText, x, y); y += lh; lineText = word; }
      else lineText = next;
    }
    if (lineText) cx.fillText(lineText, x, y);
  };
  const drawScene = (course, alpha) => {
    const i = img(course.background);
    if (!i.complete || !i.naturalWidth) return;
    const s = Math.max(comp.width / i.naturalWidth, comp.height / i.naturalHeight);
    cx.globalAlpha = alpha;
    cx.drawImage(i, (comp.width - i.naturalWidth * s) / 2, (comp.height - i.naturalHeight * s) / 2, i.naturalWidth * s, i.naturalHeight * s);
    cx.globalAlpha = 1;
  };
  function compose(state) {
    cx.fillStyle = '#0a0a0a'; cx.fillRect(0, 0, comp.width, comp.height);
    cx.textAlign = 'center';
    if (state.course && (state.phase === 'scene1' || state.phase === 'scene2')) {
      drawScene(state.course, 1);
      cx.fillStyle = 'rgba(10,10,10,.8)'; cx.fillRect(0, comp.height - 250, comp.width, 250);
      cx.fillStyle = '#ffffff'; cx.font = '700 46px "SYNK Sans", sans-serif';
      wrap(state.course.line, comp.width / 2, comp.height - 180, comp.width - 240, 66);
    } else if (state.phase === 'waiting') {
      if (state.course) drawScene(state.course, 0.36);
      cx.fillStyle = '#ffffff'; cx.font = '700 34px "SYNK Sans", sans-serif';
      cx.fillText(E.COPY.waitingLabel, comp.width / 2, 130);
      cx.font = '700 60px "SYNK Sans", sans-serif';
      wrap(E.COPY.waitingLine, comp.width / 2, 440, 1500, 94);
    } else {
      const text = state.copy;
      cx.fillStyle = state.phase === 'lost' ? '#fed027' : '#ffffff'; cx.font = '800 64px "SYNK Sans", sans-serif';
      if (text.title) wrap(text.title, comp.width / 2, 440, comp.width - 300, 86);
      cx.fillStyle = '#ffffff'; cx.font = '400 46px "SYNK Sans", sans-serif';
      wrap(text.body, comp.width / 2, 600, comp.width - 360, 70);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, comp);
  }
  let current = { phase: 'waiting', course: null, copy: null, tripStartedAtMs: null };
  // 착석 기준점을 판의 자리로 옮기는 행렬과 눈 행렬의 곱(열 우선). 기준점은 수직축 둘레로만 돈다
  function seatedView(view) {
    const c = Math.cos(base.heading), n = Math.sin(base.heading);
    const m = [c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, base.x, base.y, base.z, 1];
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 4; k++) out[col * 4 + row] += view[k * 4 + row] * m[col * 4 + k];
    }
    return out;
  }
  function frame(t, xf) {
    const s = xf.session; s.requestAnimationFrame(frame);
    const pose = xf.getViewerPose(ref);
    const layer = s.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.clearColor(0.039, 0.039, 0.039, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!pose) return;
    const p = pose.transform.position;
    const here = E.seatedBaseFrom(p, pose.transform.orientation, base?.heading);
    const waiting = current.phase === 'waiting';
    // 서서 켜고 씌워 드리는 동안에는 인사말이 옆이나 뒤에 남지 않게, 크게 벗어나면 정면으로 다시 놓는다
    if (base && waiting) {
      const turn = Math.abs(Math.atan2(Math.sin(here.heading - base.heading), Math.cos(here.heading - base.heading)));
      if (turn > 0.8 || E.offsetFromBaseCm(base, p) > 50) baseStale = true;
    }
    if (!base || baseStale) { base = here; baseStale = false; }
    const cm = waiting ? 0 : E.offsetFromBaseCm(base, p);
    headVeil = E.computeHeadVeilOpacity(cm);
    onHead(cm);
    const k = `${current.phase}|${current.course?.id}|${current.copy?.title}`;
    if (k !== key) { key = k; compose(current); }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(aU); gl.vertexAttribPointer(aU, 2, gl.FLOAT, false, 20, 12);
    gl.uniform1f(uB, 1 - headVeil);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const view of pose.views) {
      const vp = layer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      gl.uniformMatrix4fv(uP, false, view.projectionMatrix);
      gl.uniformMatrix4fv(uV, false, seatedView(view.transform.inverse.matrix));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  session.requestAnimationFrame(frame);
  session.addEventListener('end', () => onEnd());
  const alignSeat = () => { if (current.phase === 'waiting') baseStale = true; };
  session.addEventListener('select', alignSeat); // 준비 요원이 컨트롤러 방아쇠로도 맞출 수 있다(기다리는 동안만)
  return {
    update(state) {
      // 1부가 시작되는 그 순간의 첫 프레임을 착석 기준점으로 삼는다
      if (state.tripStartedAtMs != null && state.tripStartedAtMs !== current.tripStartedAtMs) baseStale = true;
      current = state;
    },
    alignSeat,
    end: () => session.end(),
  };
}

// ═════ 대형 TV 함께 보기 화면
function bootTv() {
  const scene = h('img', { class: 'tv-scene', alt: '', src: E.COURSES[E.DEFAULT_COURSES[0]].background });
  const status = h('div', { class: 'tv-status', hidden: true });
  const caption = h('div', { class: 'tv-say' });
  const speaker = h('div', { class: 'companion-head', text: E.COPY.companionName }); // 시우가 하는 말에만 이름을 붙인다
  const question = h('div', { class: 'tv-question', hidden: true });
  root.append(h('div', { class: 'tv' }, scene, status, h('div', { class: 'tv-board' },
    h('div', { class: 'tv-talk' }, h('img', { class: 'avatar', src: SIWOO_SRC, alt: '' }),
      h('div', {}, speaker, caption)),
    question)));
  const notice = (text) => { speaker.hidden = true; scene.classList.add('dim'); question.hidden = true; status.hidden = true; setChildren(caption, h('p', { class: 'tv-caption', text })); };
  const NEED_ROOM = '방 번호가 있는 대형 TV 링크로 열어 주세요';
  if (!ROOM) { notice(NEED_ROOM); return; }
  let noRoom = false;
  const link = new Link({ room: ROOM, role: 'tv' }, {
    state: (v) => { safety.onView(v); render(); },
    event: (m) => { if (m.type === 'emergency_stop' || m.type === 'host_lost') { safety.forceStop(m.type === 'host_lost' ? 'lost' : 'halted'); render(); } },
    status: async (on) => {
      render();
      if (on) return;
      // 서버는 켜져 있는데 그런 방이 없으면 계속 연결 중으로 두지 않고 알린다
      const res = await fetch(`/api/rooms/${ROOM}/view?role=tv`).catch(() => null);
      if (res) { noRoom = res.status === 404; lastKey = ''; render(); }
    },
  });
  const safety = localSafety(link);
  let lastKey = '';
  function render() {
    const v = safety.view();
    if (!v || noRoom) {
      const text = noRoom ? NEED_ROOM : '서버와 연결하는 중입니다';
      if (lastKey !== text) { lastKey = text; notice(text); }
      return;
    }
    const phase = safety.phase();
    const playing = phase === 'scene1' || phase === 'scene2';
    const talk = E.COURSES[E.talkCourseId(v, phase)];
    status.hidden = !playing;
    if (playing) status.textContent = `${talk.title}  ${mmss(safety.remainingMs())}`;
    const key = `${phase}|${talk.id}`;
    if (key === lastKey) return;
    lastKey = key;
    if (scene.getAttribute('src') !== talk.background) scene.src = talk.background;
    scene.classList.toggle('dim', !playing && phase !== 'waiting');
    const cp = veilCopy(phase);
    speaker.hidden = Boolean(cp);
    if (cp) setChildren(caption, h('p', { class: `tv-caption-title${phase === 'halted' ? ' stop' : ''}`, text: cp.title }), h('p', { class: 'tv-sub', text: cp.body }));
    else setChildren(caption, h('p', { class: 'tv-caption', text: playing ? talk.line : E.COPY.waitingLine }));
    question.hidden = false;
    setChildren(question, h('small', { text: '함께 나눌 이야기' }), h('p', { text: talk.question }));
  }
  setInterval(render, 250);
  render();
}

// ═════ 진행자 중앙 제어판
function bootHost() {
  const st = {
    view: null, connected: false, room: ROOM, key: KEY, link: null, tab: 'safety', frozenMs: 0,
    roomError: Boolean(Q.get('room')) && (!ROOM || !KEY), // 열쇠나 방 번호가 빠진 주소
    courses: [...E.DEFAULT_COURSES], sessionInput: 12, shredConfirmed: false,
  };
  const el = {};
  const app = h('div', { class: 'app' });
  root.append(app);

  // 제목줄
  el.title = h('header', { class: 'titlebar' },
    h('div', { class: 'brand' }, h('strong', { text: E.COPY.appTitle }), h('span', { text: E.COPY.subtitle })),
    h('span', { class: 'badge', text: E.COPY.badge }),
    h('button', { class: 'cmd-hint', onclick: () => openPalette() }, '명령', h('kbd', { text: 'Ctrl' }), h('kbd', { text: 'K' })));
  el.side = h('nav', { class: 'side', 'aria-label': '방과 코스' });
  // 좌석과 TV QR 단추(사이드바 연결 링크 옆)를 한 곳에서 받는다
  el.side.addEventListener('click', (e) => {
    for (let n = e.target; n && n !== el.side; n = n.parentNode) {
      const href = n.getAttribute?.('data-qr');
      if (href) { openQr(href, n.getAttribute('data-qr-label') || 'QR'); return; }
    }
  });
  el.stage = h('main', { class: 'stage' });
  el.ops = h('aside', { class: 'ops', 'aria-label': '점검칸' });
  el.status = h('footer', { class: 'statusbar' });
  app.append(el.title, el.side, el.stage, el.ops, el.status);

  // ── 화면 켜짐 유지: 진행 중 태블릿 화면이 꺼지면 심장박동이 끊겨 모든 좌석이 보호막으로 덮인다
  let wake = null, wakePending = false;
  st.wakeLimited = false;
  function setWakeLimited(on) { if (st.wakeLimited !== on) { st.wakeLimited = on; renderStage(); } }
  async function holdWake() {
    if (!st.room || st.roomError || wake || wakePending || document.visibilityState !== 'visible') return;
    if (!navigator.wakeLock?.request) { setWakeLimited(true); return; }
    wakePending = true;
    try {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener?.('release', () => { wake = null; });
      setWakeLimited(false);
    } catch { wake = null; setWakeLimited(true); }
    finally { wakePending = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') holdWake(); });
  const wakeNote = () => (st.wakeLimited ? h('div', { class: 'wake-note', id: 'st-wake', role: 'note' }, '이 브라우저에서는 화면 자동 꺼짐 방지가 제한됩니다. 소풍 시작 전 태블릿 설정에서 화면 자동 잠금을 꺼 주세요.') : null);

  // ── 오프라인 QR 입장: 좌석과 대형 TV 주소를 이 서버의 QR 생성기로 그려, 태블릿 화면을 헤드셋 카메라에 바로 비춘다
  let qrLib = null;
  // 열려 있는 QR 확대 화면을 닫는 함수(없으면 null). 안전 중단, 확인창, 명령창이 먼저 이것을 부른다
  let qrClose = null;
  // 모달이 열려 있는 동안 잠그는 뒤 화면
  const QR_BEHIND = ['root', 'legal'];
  async function openQr(href, label) {
    const url = new URL(href, location.origin).href;
    let mod;
    try { mod = await (qrLib ||= import('/shared-qr/qr-svg.mjs')); }
    catch { qrLib = null; toast('QR 코드를 만들지 못했습니다. 링크를 직접 열어 주세요', true); return; }
    // 안전 중단 중이거나 확인창이 떠 있으면 QR 화면을 띄우지 않는다
    if (st.view?.phase === 'halted' || asking) return;
    closePalette();
    // 이미 떠 있는 모달은 리스너까지 정리하고, 처음 누른 단추로 돌아갈 자리는 이어 받는다
    const prevReturn = qrClose ? qrClose({ restore: false }) : null;
    document.getElementById('qr-back')?.remove();
    const returnTo = prevReturn || document.activeElement;
    // 화면을 다시 그려 단추가 바뀌어도 같은 단추를 다시 찾을 수 있게 id를 적어 둔다
    const targetId = returnTo?.id || '';
    const big = h('div', { class: 'qr-big' });
    big.innerHTML = mod.renderQrSvg(url, { label });
    const loopback = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname);
    const close = h('button', { id: 'qr-close', type: 'button', class: 'btn', onclick: () => done() }, '닫기');
    const copy = h('button', { id: 'qr-copy', type: 'button', class: 'btn btn-primary', onclick: async () => {
      try { await navigator.clipboard.writeText(url); toast('주소를 복사했습니다'); }
      catch { toast('이 기기에서는 자동 복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요', true); }
    } }, '주소 복사');
    const back = h('div', { class: 'qr-back', id: 'qr-back', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'qr-title', 'data-qr-target': targetId },
      h('div', { class: 'qr-sheet' },
        h('div', { class: 'qr-head' }, h('h2', { id: 'qr-title', text: `${label} QR 코드` }), close),
        big,
        st.room ? h('p', { class: 'qr-code', text: `방 코드 ${st.room}` }) : null,
        h('p', { class: 'qr-url', text: url }),
        loopback ? h('p', { class: 'qr-warn', text: '이 화면이 이 PC 안 주소(localhost)로 열려 있어 다른 기기가 찍어도 들어오지 못합니다. 현장 런처 대시보드의 공유기 주소로 진행자 화면을 다시 열어 주세요.' }) : null,
        h('div', { class: 'ask-act' }, copy)));
    const onKey = (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); return; }
      if (e.key === 'Tab') {
        // 모달 안에서만 초점이 돈다
        const order = [close, copy], i = order.indexOf(document.activeElement);
        e.preventDefault(); order[(i + (e.shiftKey ? order.length - 1 : 1) + order.length) % order.length].focus();
        return;
      }
      // Ctrl+K 같은 화면 단축키는 모달이 열린 동안 받지 않는다(복사 Ctrl+C 같은 기본 동작은 그대로 둔다)
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) e.preventDefault();
      e.stopPropagation();
    };
    function done({ restore = true } = {}) {
      if (qrClose !== done) return null;
      qrClose = null;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      for (const id of QR_BEHIND) { const n = document.getElementById(id); if (n) n.inert = false; }
      if (!restore) return returnTo;
      const target = returnTo?.isConnected ? returnTo : (targetId && document.getElementById(targetId));
      target?.focus?.({ preventScroll: true });
      return null;
    }
    qrClose = done;
    document.addEventListener('keydown', onKey, true);
    document.body.append(back);
    for (const id of QR_BEHIND) { const n = document.getElementById(id); if (n) n.inert = true; }
    close.focus();
  }

  // ── 페이지 안 확인 대화상자: 브라우저 확인창과 달리 열어 두어도 2초 심장박동이 멈추지 않는다
  let asking = 0; // 열려 있는 확인창 수. 그동안에는 명령창을 겹쳐 열지 않는다
  function askConfirm(message) {
    closePalette();
    qrClose?.(); // 확인창이 뜨면 QR 확대 화면은 바로 닫는다
    asking++;
    return new Promise((resolve) => {
      const returnTo = document.activeElement;
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === 'Tab') {
          // 대화상자 안에서만 초점이 돈다
          const order = [cancel, ok], i = order.indexOf(document.activeElement);
          e.preventDefault(); order[(i + (e.shiftKey ? order.length - 1 : 1)) % order.length].focus();
        }
      };
      function done(value) {
        document.removeEventListener('keydown', onKey, true);
        asking--;
        back.remove();
        returnTo?.focus?.({ preventScroll: true });
        resolve(value);
      }
      const ok = h('button', { id: 'ask-ok', class: 'btn btn-primary', onclick: () => done(true) }, '확인');
      const cancel = h('button', { id: 'ask-cancel', class: 'btn', onclick: () => done(false) }, '취소');
      const back = h('div', { class: 'palette-back', onclick: (e) => { if (e.target === back) done(false); } },
        h('div', { class: 'ask', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ask-text' },
          h('p', { id: 'ask-text', text: message }), h('div', { class: 'ask-act' }, cancel, ok)));
      document.addEventListener('keydown', onKey, true);
      document.body.append(back);
      cancel.focus();
    });
  }
  function resetChecklist() {
    checklist = { day: todayKst(), items: [] };
    saveChecklist(checklist);
    // 시작 단추가 잠긴 까닭이 바로 보이게 점검 칸을 열고 무대도 함께 고친다
    st.tab = 'safety';
    renderOps(); renderStage();
  }

  // 보낸 일이 끝나기 전에 같은 단추를 또 눌러도 한 번만 보낸다(즉시 중단은 잠그지 않는다)
  const busy = new Set();
  async function once(name, fn) {
    if (busy.has(name)) return undefined;
    busy.add(name);
    try { return await fn(); } finally { busy.delete(name); }
  }
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);

  // ── 방 만들기와 연결
  async function createRoom() {
    const r = await post('/api/rooms', { courses: currentCourses() });
    if (!r?.ok) return toast('방을 만들지 못했습니다', true);
    st.link?.close();
    Object.assign(st, { room: r.id, key: r.hostKey, view: null, connected: false, roomError: false, frozenMs: 0 });
    history.replaceState(null, '', r.links.host);
    // 새 방은 새 조를 맞는다. 착용 제외 확인과 손 들기 연습부터 다시 점검한다
    resetChecklist();
    connect();
    renderAll();
    toast(`새 방(${r.id})을 열었습니다. 안전 사전 점검을 확인해 주세요`);
  }
  function connect() {
    const link = new Link({ room: st.room, role: 'host', key: st.key }, {
      state: (v) => { const prev = st.view?.phase; if (v.phase === 'halted') qrClose?.(); st.view = v; st.courses = [...v.courses]; if (prev && prev !== v.phase) announce(v); syncOnline(); renderAll(); holdWake(); },
      event: (m) => {
        if (m.type === 'survey_stop_alert') { toast('질문지에서 불편 응답이 나왔습니다. 다음 회차를 멈춥니다', true); refreshSurvey(); }
        if (m.type === 'mid_check_invalidated') toast(`좌석 ${m.seat}번이 새로 연결됐습니다. 착용 어르신 안부를 다시 확인해 주세요`, true);
      },
      status: (ok) => { syncOnline(); if (!ok) checkRoom(link); },
    });
    st.link = link;
    holdWake();
  }
  // 서버는 켜져 있는데 방이 없거나 열쇠가 맞지 않으면 끝없이 다시 잇지 않고 새 방으로 안내한다
  async function checkRoom(link) {
    const res = await fetch(`/api/rooms/${st.room}/view?role=host&key=${encodeURIComponent(st.key)}`).catch(() => null);
    if (st.link !== link || !res || (res.status !== 403 && res.status !== 404)) return;
    link.close();
    Object.assign(st, { link: null, view: null, connected: false, roomError: true });
    renderAll();
  }
  // 연결이 끊기거나 5초 넘게 조용하면 그 자리에서 시계를 멈추고 무대에 크게 알린다
  function syncOnline() {
    const on = Boolean(st.link) && st.link.silentMs() < E.HEARTBEAT_TIMEOUT_MS;
    if (on === st.connected) return;
    if (!on) st.frozenMs = elapsedNow();
    st.connected = on;
    renderStage(); renderStatus();
  }
  function announce(v) {
    const msg = { scene1: '1부 풍경을 열었습니다', mid_rest: '눈 휴식 막을 덮었습니다. 착용 어르신 안부를 확인해 주세요', scene2: '2부 풍경을 열었습니다', completed: '8분 소풍을 마쳤습니다', halted: v.hostDisconnectedVeil ? '진행자 연결이 끊겨 모든 좌석을 보호막으로 덮었습니다' : '전체 즉시 중단했습니다', waiting: '대기 상태입니다' }[v.phase];
    if (msg) toast(msg, v.phase === 'halted');
  }
  async function act(action, okText) {
    if (!st.link) { toast('먼저 방을 만들어 주세요', true); return { ok: false }; }
    const r = await st.link.action(action);
    if (!r.ok) toast(errorText(r.error), true);
    else if (okText) toast(okText);
    return r;
  }
  const errorText = (code) => ({
    offline: '서버와 연결되지 않았습니다', timeout: '서버 응답이 늦습니다', not_waiting: '대기 상태에서만 시작할 수 있습니다',
    safety_rehearsal_required: '안전 잠금이 켜져 있습니다. 원인 확인과 안전 리허설 통과가 필요합니다', not_mid_rest: '눈 휴식 시간에만 확인할 수 있습니다',
    cause_not_checked: '원인을 확인한 뒤 되돌려 주세요', not_now: '재생 중에는 바꿀 수 없습니다', courses_must_differ: '1부와 2부는 다른 풍경으로 골라 주세요',
    rehearsal_not_passed: '안전 리허설 통과 확인이 필요합니다',
    stale_lock_seq: '그사이 새 안전 잠금이 걸렸습니다. 새 원인을 확인하고 다시 리허설해 주세요', bad_lock_seq: '화면을 새로 고친 뒤 다시 시도해 주세요',
    not_locked: '안전 잠금이 이미 풀려 있습니다', store_error: '안전 잠금 기록을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요',
    stale_halt_seq: '중단 상태가 바뀌었습니다. 화면을 확인한 뒤 다시 시도해 주세요',
    seats_changed: '연결된 좌석 구성이 바뀌었습니다. 현재 착용 좌석을 다시 확인해 주세요', bad_seats: '확인할 좌석 정보가 올바르지 않습니다',
  }[code] || '요청을 처리하지 못했습니다');

  let checklist = loadChecklist();
  const checklistDone = () => {
    if (checklist.day !== todayKst()) checklist = { day: todayKst(), items: [] };
    return CHECK_ITEMS.every((_, i) => checklist.items[i]);
  };
  // 안전 잠금은 방이 없을 때도 걸려 있을 수 있다(질문지 집계가 함께 알려 준다)
  const lockNow = () => (st.view ? st.view.safetyLock : surveySummary?.safetyLock) ?? null;
  // 무대 단추와 명령창이 같은 잠금 조건을 쓴다
  function can() {
    const v = st.view, phase = v?.phase;
    const live = Boolean(v) && st.connected;
    return {
      start: live && phase === 'waiting' && !lockNow() && checklistDone(),
      confirm: live && (phase === 'mid_rest' || (phase === 'scene2' && v.unconfirmedSeats?.length > 0)) && !v.midCheckConfirmed,
      stop: Boolean(v) && phase !== 'halted',
      bgm: live,
      resume: live && phase === 'halted',
      reset: live && phase === 'completed',
      clear: Boolean(lockNow()) && phase !== 'halted' && !E.isPlayingPhase(phase),
    };
  }
  const cmd = {
    create: () => once('create', createRoom),
    start: () => once('start', () => {
      if (!checklistDone()) { st.tab = 'safety'; renderOps(); renderStage(); return toast('안전 사전 점검 아홉 항목을 먼저 모두 확인해 주세요', true); }
      return act({ type: 'start_trip' });
    }),
    confirm: () => once('confirm', () => act({ type: 'confirm_mid_check', seats: (st.view?.seatRoster || []).map(({ seat, joinSeq }) => ({ seat, joinSeq })) })),
    stop: () => { qrClose?.(); return act({ type: 'emergency_stop' }); },
    bgm: () => once('bgm', () => act({ type: 'set_bgm', on: !st.view?.bgmOn }, st.view?.bgmOn ? '배경음을 껐습니다' : '배경음을 켰습니다')),
    resume: () => once('resume', async () => {
      const rehearsal = st.view?.needsRehearsal === true;
      const lockSeq = lockNow()?.lockSeq, haltSeq = st.view?.haltSeq; // 확인창을 연 그때의 잠금과 중단만 푼다
      if (!await askConfirm(rehearsal ? '어르신 모두 헤드셋을 벗으셨고, 멈춘 원인을 고친 뒤 내부 안전 리허설 1회를 사고 없이 통과했나요? 대기 상태로 되돌립니다.'
        : '멈춘 원인을 확인했고 어르신 모두 헤드셋을 벗으셨나요? 대기 상태로 되돌립니다.')) return undefined;
      return act({ type: 'resume_room', causeChecked: true, rehearsalPassed: rehearsal, ...(Number.isInteger(haltSeq) && { haltSeq }), ...(Number.isInteger(lockSeq) && { lockSeq }) }).then(refreshSurvey);
    }),
    reset: () => once('reset', async () => {
      const r = await act({ type: 'reset_room' }, '다음 조를 맞을 준비가 됐습니다. 안전 사전 점검을 다시 확인해 주세요');
      // 다음 조나 오후 회차 전에 안전 사전 점검을 처음부터 다시 받는다
      if (r?.ok) resetChecklist();
      return r;
    }),
    clearAlert: () => once('clear', async () => {
      const lockSeq = lockNow()?.lockSeq;
      if (!await askConfirm('원인을 고치고 내부 안전 리허설 1회를 사고 없이 통과했나요?')) return;
      const flags = { causeChecked: true, rehearsalPassed: true, lockSeq };
      const r = st.view ? await st.link.action({ type: 'clear_safety_alert', ...flags }) : await post('/api/safety/clear', flags);
      // 다른 화면이 먼저 푼 잠금은 실패가 아니라 이미 풀렸다고 알린다
      if (r?.ok) toast('안전 잠금을 풀었습니다');
      else toast(errorText(r?.error), r?.error !== 'not_locked');
      await refreshSurvey();
    }),
  };

  // ── 사이드바
  const currentCourses = () => [...(st.view?.courses || st.courses)];
  async function changeCourse(i, id) {
    const before = currentCourses(), next = [...before];
    next[i] = id;
    // 같은 풍경을 두 번 고르면 나머지 한쪽에 바꾸기 전 풍경을 넣어 서로 맞바꾼다
    const swapped = next[0] === next[1];
    if (swapped) next[1 - i] = before[i];
    if (st.view) await act({ type: 'set_courses', courses: next }, swapped ? '1부와 2부 풍경을 서로 바꿨습니다' : '풍경 순서를 바꿨습니다');
    else { st.courses = next; if (swapped) toast('1부와 2부 풍경을 서로 바꿨습니다'); }
    renderSide(); renderStage();
  }
  function renderSide() {
    const v = st.view;
    const editable = !v || v.phase === 'waiting' || v.phase === 'completed';
    const courses = currentCourses();
    const sel = (i) => h('select', { id: `course-${i + 1}`, onchange: (e) => changeCourse(i, e.target.value), disabled: !editable },
      E.COURSE_IDS.map((id) => h('option', { value: id }, E.COURSES[id].title)));
    const roomSec = st.room && !st.roomError
      ? h('section', { class: 'sec', id: 'sec-room' }, h('h2', { class: 'sec-h', text: '방' }),
        h('div', { class: 'kv' }, h('span', { text: '방 번호' }), h('b', { text: st.room })),
        h('div', { class: 'kv' }, h('span', { text: '동시 착용' }), h('b', { text: `최대 ${E.MAX_SEATS}석` })))
      : h('section', { class: 'sec', id: 'sec-new' }, h('h2', { class: 'sec-h', text: '방' }), h('button', { id: 'side-create', class: 'btn btn-primary btn-block', onclick: cmd.create }, '방 만들기'));
    const links = v?.links;
    const pres = v?.presence;
    // QR 단추는 주소를 속성(data-qr)에만 담는다. 화면을 다시 그려도 속성이 새 방 주소로 바뀌어 옛 방 QR이 뜨지 않는다
    const linkRow = (id, href, label, on) => h('li', {}, h('a', { id, href, target: '_blank', rel: 'noopener' }, label),
      h('span', { class: 'link-tail' },
        h('button', { id: `qr-${id}`, type: 'button', class: 'btn btn-small qr-btn', 'data-qr': href, 'data-qr-label': label, 'aria-label': `${label} QR 코드 보기` }, 'QR'),
        h('span', { class: on ? 'presence on' : 'presence', text: on ? '연결됨' : '미연결' })));
    const linkSec = links ? h('section', { class: 'sec', id: 'sec-links' }, h('h2', { class: 'sec-h', text: '기기 연결 링크 (새 탭)' }),
      h('ul', { class: 'links' },
        [1, 2, 3, 4].map((n) => linkRow(`link-${n}`, links.seats[n], `좌석 ${n}`, pres?.seats[n])),
        linkRow('link-tv', links.tv, '대형 TV 함께 보기', pres?.tv),
        h('li', {}, h('a', { id: 'link-debug', href: `${links.seats[1]}&debugComfort=1`, target: '_blank', rel: 'noopener' }, '좌석 1 머리 이탈 점검'), h('span', { class: 'presence', text: '좌석 1 자리 사용' }))))
      : null;
    paint(el.side, roomSec,
      h('section', { class: 'sec', id: 'sec-course' }, h('h2', { class: 'sec-h', text: '풍경 코스' }),
        h('label', { class: 'field' }, h('span', { text: '1부 풍경 (3분 45초)' }), sel(0)),
        h('label', { class: 'field' }, h('span', { text: '2부 풍경 (최대 3분 45초)' }), sel(1))),
      linkSec);
    // 고른 값은 속성이 아니라 지금 상태로 다시 맞춘다(서버가 거절하면 원래 풍경으로 돌아온다)
    courses.forEach((id, i) => { document.getElementById(`course-${i + 1}`).value = id; });
  }

  // ── 중앙 무대
  const PHASE_NAME = { waiting: '착석과 안경 확인 대기', scene1: '1부 풍경 관람 중', mid_rest: '눈 휴식과 안부 확인', scene2: '2부 풍경 관람 중', completed: '8분 소풍 끝', halted: '전체 즉시 중단됨' };
  function elapsedNow() {
    const v = st.view;
    if (!v || v.startedAtMs == null) return 0;
    if (v.phase === 'halted' || v.phase === 'completed') return v.elapsedMs;
    if (!st.connected) return st.frozenMs;
    return Math.max(0, Math.min(E.TOTAL_PLAYBACK_MS, st.link.serverNow() - v.startedAtMs));
  }
  function lockBox() {
    const lock = lockNow();
    if (!lock) return null;
    const survey = E.lockHasSurvey(lock);
    return h('div', { class: 'alert-box', id: 'st-lock', role: 'alert' }, survey ? '질문지 불편 응답으로 안전 잠금이 켜졌습니다' : '즉시 중단으로 안전 잠금이 켜졌습니다',
      h('p', { text: `${survey ? '어지러움이나 불편 응답이 1건 이상 나왔습니다. ' : ''}오늘 남은 회차를 멈추고, 원인을 고친 뒤 내부 안전 리허설을 통과해야 다시 열 수 있습니다.` }),
      st.view?.phase === 'halted' ? null : h('div', { class: 'alert-act' }, h('button', { id: 'act-clear', class: 'btn btn-small', onclick: cmd.clearAlert, disabled: !can().clear }, '리허설 통과 후 잠금 풀기')));
  }
  function renderStage() {
    const v = st.view;
    const empty = (title, text, label) => paint(el.stage, h('div', { class: 'empty', id: 'st-empty' }, wakeNote(), lockBox(),
      title && h('h2', { text: title }), h('p', { text }),
      label && h('div', {}, h('button', { id: 'stage-create', class: 'btn btn-primary', onclick: cmd.create }, label))));
    if (st.roomError) return empty('이 주소로는 방을 열 수 없습니다', '방이 이미 닫혔거나 진행자 열쇠가 맞지 않습니다. 새 방을 만들어 이어 가 주세요.', '새 방 만들기');
    if (!st.room) return empty('방을 만들면 좌석 네 대와 대형 TV를 함께 움직일 수 있습니다', '왼쪽에서 1부와 2부 풍경을 고른 뒤 방을 만들어 주세요. 좌석 링크를 헤드셋에서 열고, TV 링크는 프로그램실 앞 큰 화면에서 엽니다.', '방 만들기');
    if (!v) return empty(null, '서버와 연결하는 중입니다');
    const phase = v.phase, ok = can();
    const c = phase === 'scene1' ? E.COURSES[v.courses[0]] : phase === 'scene2' ? E.COURSES[v.courses[1]] : null;
    const cp = veilCopy(phase === 'halted' && v.hostDisconnectedVeil ? 'lost' : phase);
    const bg = E.COURSES[E.talkCourseId(v)];
    const preview = h('div', { class: 'preview', id: 'st-preview' },
      h('img', { src: bg.background, alt: bg.title }),
      c ? h('div', { class: 'preview-caption', id: 'pv-line', text: c.line })
        : h('div', { class: 'veil-note', id: 'pv-veil' }, h('strong', { text: cp ? cp.title : bg.title }), h('p', { text: cp ? cp.body : E.COPY.waitingLine })));
    const pct = (ms) => `${ms / E.TOTAL_PLAYBACK_MS * 100}%`;
    const offline = st.connected ? null : h('div', { class: 'alert-box big', id: 'st-offline', role: 'alert' }, '서버 연결이 끊어졌습니다. 좌석 화면은 자율 보호막으로 전환됩니다.');
    const lostBox = phase === 'halted' && v.hostDisconnectedVeil ? h('div', { class: 'alert-box', id: 'st-lost' }, '진행자 제어판 연결이 끊겨 모든 좌석을 보호막으로 덮었습니다',
      h('p', { text: '어르신 상태를 먼저 확인한 뒤 대기로 되돌려 다시 시작해 주세요.' })) : null;
    const controls = h('div', { class: 'controls', id: 'st-controls' },
      h('button', { id: 'act-start', class: 'btn btn-primary', onclick: cmd.start, disabled: !ok.start }, '소풍 시작 (8분 상한)'),
      h('button', { id: 'act-confirm', class: 'btn', onclick: cmd.confirm, disabled: !ok.confirm }, v.midCheckConfirmed && phase === 'mid_rest' ? '안부 확인 완료, 30초가 지나면 2부가 열립니다' : '착용 어르신 전원 안부 확인 완료, 2부 풍경 열기'),
      h('button', { id: 'act-bgm', class: 'btn', onclick: cmd.bgm, disabled: !ok.bgm }, v.bgmOn ? '배경음 끄기' : '배경음 켜기'),
      phase === 'halted' ? h('button', { id: 'act-resume', class: 'btn', onclick: cmd.resume, disabled: !ok.resume }, '원인 확인 후 대기로 되돌리기')
        : h('button', { id: 'act-reset', class: 'btn', onclick: cmd.reset, disabled: !ok.reset }, '다음 조 맞이하기'),
      h('button', { id: 'act-stop', class: 'btn btn-stop wide', onclick: cmd.stop, disabled: !ok.stop }, '전체 즉시 중단 (검은 보호막)'));
    const pres = v.presence || { seats: {}, tv: 0 };
    const cell = (name, on) => h('div', { class: 'seat-cell' }, h('span', { class: 'muted', text: name }), h('b', { text: on ? '연결됨' : '미연결' }));
    const e = elapsedNow();
    paint(el.stage, h('div', { class: 'stage-inner', id: 'st-main' },
      wakeNote(), offline, lockBox(), lostBox,
      h('div', { class: 'phase-row', id: 'st-phase' },
        h('div', {}, h('div', { class: 'phase-name', text: PHASE_NAME[phase] }), h('div', { class: 'phase-sub', text: phaseSub(v) })),
        h('div', { class: 'clock' }, h('span', { id: 'clock-left', text: mmss(E.TOTAL_PLAYBACK_MS - e) }), h('small', { id: 'clock-gone', text: `지난 시간 ${mmss(e)}` }))),
      h('div', { id: 'st-track' },
        h('div', { class: 'track' }, h('div', { class: 'track-fill', id: 'track-fill', style: `width:${pct(e)}` }), h('div', { class: 'track-rest', style: `left:${pct(E.MID_REST_START_MS)};width:${pct(E.REST_BREAK_MS)}` })),
        h('div', { class: 'track-legend' }, h('span', { text: '0:00' }),
          h('span', { class: 'before', style: `left:${pct(E.MID_REST_START_MS)}`, text: '3:45 눈 휴식' }),
          h('span', { style: `left:${pct(E.MID_REST_MIN_END_MS)}`, text: '4:15' }), h('span', { class: 'before', style: 'left:100%', text: '8:00 종료' }))),
      controls, preview,
      h('div', { class: 'seat-grid', id: 'st-seats' }, [1, 2, 3, 4].map((n) => cell(`좌석 ${n}`, pres.seats[n])), cell('대형 TV', pres.tv))));
    return undefined;
  }
  function phaseSub(v) {
    if (v.phase === 'waiting') {
      const [from, to] = v.courses.map((id) => E.COURSES[id].title);
      return `${from}에서 ${to}${ro(to)} 이어집니다`;
    }
    if (v.phase === 'mid_rest') return v.midCheckConfirmed ? '안부 확인을 마쳤습니다' : '안부 확인 전에는 2부가 열리지 않습니다. 8분이 되면 그대로 끝납니다';
    if (v.phase === 'halted') return '모든 좌석에 검은 보호막을 덮고 소리를 멈췄습니다';
    if (v.phase === 'completed') return '헤드셋을 천천히 벗겨 드리고 어지러움을 확인해 주세요';
    if (v.phase === 'scene2' && v.unconfirmedSeats?.length > 0) return `새로 연결된 좌석 ${v.unconfirmedSeats.map((n) => `${n}번`).join(', ')}은 안부 확인 전이라 휴식 막으로 기다립니다`;
    return `${E.COURSES[v.phase === 'scene1' ? v.courses[0] : v.courses[1]].title}`;
  }
  function tickClock() {
    const left = document.getElementById('clock-left');
    if (!left || !st.view) return;
    const e = elapsedNow();
    left.textContent = mmss(E.TOTAL_PLAYBACK_MS - e);
    document.getElementById('clock-gone').textContent = `지난 시간 ${mmss(e)}`;
    document.getElementById('track-fill').style.width = `${e / E.TOTAL_PLAYBACK_MS * 100}%`;
  }

  // ── 상태줄
  function renderStatus() {
    const v = st.view;
    paint(el.status,
      h('span', {}, h('i', { class: st.connected ? 'dot on' : 'dot bad' }), st.connected ? '서버 연결됨' : (st.room && !st.roomError ? '서버 연결 끊김' : '방 만들기 전')),
      h('span', {}, '진행자 신호 ', h('b', { text: st.connected ? `${(st.link.silentMs() / 1000).toFixed(1)}초 전` : '없음' })),
      h('span', {}, '방 ', h('b', { text: (!st.roomError && st.room) || '없음' })),
      h('span', {}, '단계 ', h('b', { text: v ? PHASE_NAME[v.phase] : '대기' })),
      h('span', {}, '배경음 ', h('b', { text: v?.bgmOn ? '켜짐' : '꺼짐' })),
      h('span', { class: 'push' }, `오늘 회차 ${v?.tripCount ?? 0}`));
  }

  // ── 점검칸: 현장에서 꼭 필요한 안전 점검을 먼저 열고, 사내 손익은 맨 뒤에 둔다
  const TABS = [['safety', '안전 점검'], ['survey', '질문지 집계'], ['quote', '사전 손익 계산']];
  const openTab = (id) => { st.tab = id; renderOps(); if (id === 'survey') refreshSurvey(); };
  function renderOps() {
    const focusId = document.activeElement?.id;
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([id, label]) => h('button', { id: `tab-${id}`, class: 'tab', role: 'tab', 'aria-selected': String(st.tab === id), 'aria-controls': 'tab-body', onclick: () => openTab(id) }, label)));
    const panel = { quote: quotePanel, survey: surveyPanel, safety: safetyPanel }[st.tab];
    setChildren(el.ops, tabs, h('div', { class: 'tab-body', id: 'tab-body', role: 'tabpanel', 'aria-labelledby': `tab-${st.tab}` }, panel()));
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }

  const quoteIn = { mode: 'single', headcount: 12, pricingBasis: 'conservative', costMultiplier: 1, leadPrepHours: 2, assistPrepHoursTotal: 6, confirmedSupply: '', incidentRefundAmount: 0 };
  function quotePanel() {
    const out = h('div');
    const numIn = (k, step, min, max) => h('input', { id: `q-${k}`, type: 'number', step, min, max, value: quoteIn[k], oninput: (e) => { quoteIn[k] = e.target.value === '' ? '' : Number(e.target.value); calc(); } });
    function calc() {
      const input = { mode: quoteIn.mode, pricingBasis: quoteIn.pricingBasis, costMultiplier: Number(quoteIn.costMultiplier), leadPrepHours: Number(quoteIn.leadPrepHours), assistPrepHoursTotal: Number(quoteIn.assistPrepHoursTotal), incidentRefundAmount: Number(quoteIn.incidentRefundAmount) || 0 };
      if (quoteIn.mode === 'single') input.headcount = Number(quoteIn.headcount);
      if (quoteIn.confirmedSupply !== '' && quoteIn.confirmedSupply != null) input.confirmedSupply = Number(quoteIn.confirmedSupply);
      let r;
      try { r = E.calculateSeniorTripQuote(input); }
      catch (e) {
        setChildren(out, h('div', { class: 'verdict fail', text: e.code === 'below_minimum_fee' ? `확정 순매출이 산식 최소 공급가 ${won(e.minimumSupply)}보다 낮습니다` : '입력값을 다시 확인해 주세요' }));
        return;
      }
      const row = (a, b, cls) => h('tr', { class: cls }, h('td', { text: a }), h('td', { text: b }));
      setChildren(out, h('table', { class: 'calc-table' },
        row('조 편성', r.mode === 'single' ? `${r.groups.join(', ')}명 (${r.rotations}회전 ${r.sessionMinutes}분)` : '12명씩 2회 (90분씩)'),
        row('운영 대수와 대여 대수', `${r.operatedDevices}대 운영, ${r.rentedDevices}대 대여`),
        row('헤드셋 대여와 배송', won(r.rentalCost)),
        row('위생 소모품과 질문 카드', won(r.variableCost)),
        row('출장과 운영 예비', won(r.travelReserve)),
        row(`준비와 수습 인건비 (주 ${r.leadPrepHours}시간, 보조 합계 ${r.assistPrepHoursTotal}시간)`, won(r.prepLaborCost)),
        row(`본 진행 인건비 (현장 ${r.runHours}시간)`, won(r.runLaborCost)),
        row('총원가', won(r.totalCost), 'total'),
        row('산식 최소 공급가', won(r.supply)),
        row('확정 순매출 (부가세 별도)', won(r.confirmedSupply), 'total'),
        row('영업이익', `${r.profit >= 0 ? '+' : ''}${won(r.profit)} (${r.marginPct}%)`),
        r.incidentLoss ? row('사고와 운영 중단 손실 (따로 기록)', won(r.incidentLoss)) : null),
        h('div', { class: r.prepCapPassed ? 'verdict' : 'verdict fail', text: `준비와 수습 인건비 비중 ${r.prepRatioPct}% (상한 40% ${r.prepCapPassed ? '이내 통과' : '초과로 진행 불가'})` }),
        h('p', { class: 'note', text: '중단 환불액은 40% 계산의 분모에서 빼지 않고 손실로 따로 적습니다. 순매출 대비 이익률이 8% 아래로 내려가지 않도록 원가가 오르면 공급가를 만 원 단위로 올립니다.' }));
    }
    const pick = (k, options, onchange) => h('select', { id: `q-${k}`, onchange }, options.map(([v, t]) => h('option', { value: v, selected: String(quoteIn[k]) === String(v) }, t)));
    const modeSel = pick('mode', [['single', '단회 (12명에서 20명)'], ['double_same_day', '당일 2회 연속 (12명씩 2회)']], (e) => {
      quoteIn.mode = e.target.value;
      Object.assign(quoteIn, quoteIn.mode === 'double_same_day' ? { leadPrepHours: 2.5, assistPrepHoursTotal: 7 } : { leadPrepHours: 2, assistPrepHoursTotal: 6 });
      renderOps();
    });
    const basisSel = pick('pricingBasis', [['conservative', '보수 원가'], ['actual', '실측 대여가']], (e) => { quoteIn.pricingBasis = e.target.value; calc(); });
    const multSel = pick('costMultiplier', [[1, '그대로'], [1.1, '10% 상승'], [1.2, '20% 상승'], [1.25, '25% 상승']], (e) => { quoteIn.costMultiplier = Number(e.target.value); calc(); });
    const field = (label, input) => h('label', { class: 'field' }, h('span', { text: label }), input);
    calc();
    return h('div', {},
      h('p', { class: 'note top', text: '사내 사전 견적용입니다. 현장 진행 중에는 열어 두지 마세요.' }),
      field('편성', modeSel),
      quoteIn.mode === 'single' ? field('참여 인원 (12명에서 20명)', numIn('headcount', 1, 12, 20)) : null,
      h('div', { class: 'row2' }, field('원가 기준', basisSel), field('원가 상승 확인', multSel)),
      h('div', { class: 'row2' }, field('주 진행 준비 시간', numIn('leadPrepHours', 0.5, 0, 24)), field('보조 준비 시간 합계', numIn('assistPrepHoursTotal', 0.5, 0, 48))),
      h('div', { class: 'row2' }, field('확정 순매출 (비우면 산식값)', numIn('confirmedSupply', 10000, 0, 100000000)), field('중단 환불액', numIn('incidentRefundAmount', 10000, 0, 100000000))),
      out);
  }

  let surveySummary = null;
  const surveyDraft = {};
  let cardId = newSubmissionId(), sessionId = newSubmissionId(); // 저장에 성공하거나 내용이 바뀌면 새 번호를 쓴다
  async function refreshSurvey() {
    const s = await fetch('/api/survey/summary').then((x) => x.json()).catch(() => null);
    surveySummary = s?.ok ? s : null;
    if (st.tab === 'survey') renderOps();
    renderStage();
  }
  function surveyPanel() {
    const addBtn = h('button', { id: 'sv-add', class: 'btn btn-primary btn-block', disabled: !st.shredConfirmed, onclick: () => once('card', addCard) }, '카드 한 장 더하기');
    const shred = h('input', { id: 'sv-shred', type: 'checkbox', checked: st.shredConfirmed, onchange: () => { st.shredConfirmed = shred.checked; addBtn.disabled = !shred.checked; } });
    const group = (k, labels) => h('div', { class: 'q', role: 'radiogroup', 'aria-label': E.SURVEY_LABELS[k].question }, h('div', { class: 'q-title', text: E.SURVEY_LABELS[k].question }),
      h('div', { class: 'opts' }, E.SURVEY_OPTIONS[k].map((o, i) => h('label', { class: 'opt' },
        h('input', { id: `sv-${k}-${i}`, type: 'radio', name: `sv-${k}`, value: o, checked: surveyDraft[k] === o, onchange: () => { surveyDraft[k] = o; cardId = newSubmissionId(); } }), labels ? labels[o] : o))));
    async function addCard() {
      if (!st.shredConfirmed) return;
      if (!Object.keys(E.SURVEY_OPTIONS).every((k) => surveyDraft[k])) { toast('세 문항 모두 골라 주세요', true); return; }
      const r = await post('/api/survey/responses', { ...surveyDraft, submissionId: cardId });
      if (!r?.ok) { toast('카드를 더하지 못했습니다', true); return; }
      for (const k of Object.keys(surveyDraft)) delete surveyDraft[k];
      cardId = newSubmissionId();
      toast(r.immediateStopTriggered ? '불편 응답이 들어와 즉시 멈춤 경보를 켰습니다' : '카드 한 장을 더했습니다', r.immediateStopTriggered);
      await refreshSurvey();
    }
    const partIn = h('input', { id: 'sv-participants', type: 'number', min: 1, max: 40, step: 1, value: st.sessionInput, oninput: () => { st.sessionInput = partIn.value; sessionId = newSubmissionId(); } });
    async function addSession() {
      const r = await post('/api/survey/sessions', { participants: Number(st.sessionInput), submissionId: sessionId });
      if (!r?.ok) { toast('참가 인원을 더하지 못했습니다', true); return; }
      sessionId = newSubmissionId();
      toast(`누적 참가 인원 ${r.cumulativeParticipants}명`);
      await refreshSurvey();
    }
    const s = surveySummary;
    const summary = s ? h('div', { class: 'summary' },
      s.discomfortAlertCount > 0 ? h('div', { class: 'alert-box', text: `불편 응답 ${s.discomfortAlertCount}건${s.safetyLock ? ', 즉시 멈춤 경보' : ''}` }) : null,
      h('div', { class: 'kv' }, h('span', { text: '유효 응답 (중복 제외)' }), h('b', { text: `${s.valid}장 / 전체 ${s.total}장` })),
      h('div', { class: 'kv' }, h('span', { text: '누적 참가 인원' }), h('b', { text: s.cumulativeParticipants ? `${s.cumulativeParticipants}명 (${s.sharePct}%)` : '없음' })),
      s.meetsMinimum
        ? h('table', { class: 'calc-table' }, Object.entries(s.counts.comfortAfter).map(([k, n]) => h('tr', {}, h('td', { text: k }), h('td', { text: `${n}` }))))
        : h('p', { class: 'note', text: s.reason })) : null;
    return h('div', {},
      h('div', { class: 'row2 end' }, h('label', { class: 'field' }, h('span', { text: '이번 회차 참가 인원' }), partIn), h('button', { id: 'sv-add-session', class: 'btn', onclick: () => once('session', addSession) }, '참가 인원 더하기')),
      group('answeredBefore60d', E.SURVEY_LABELS.answeredBefore60d.options),
      group('comfortAfter'),
      group('discomfort'),
      h('label', { class: 'check' }, shred, h('span', { text: E.COPY.shredNotice })),
      addBtn,
      summary);
  }

  function safetyPanel() {
    const verdict = h('div');
    const paintVerdict = () => {
      const done = checklistDone();
      verdict.className = done ? 'verdict' : 'verdict fail';
      verdict.textContent = done ? '아홉 항목을 모두 확인했습니다' : '모두 확인해야 소풍을 시작할 수 있습니다';
    };
    paintVerdict();
    return h('div', {},
      CHECK_ITEMS.map((t, i) => h('label', { class: 'check' },
        h('input', { id: `ck-${i}`, type: 'checkbox', checked: !!checklist.items[i], onchange: (e) => { checklistDone(); checklist.items[i] = e.target.checked; saveChecklist(checklist); paintVerdict(); renderStage(); } }),
        h('span', { text: t }))),
      verdict);
  }

  // ── 명령창(Ctrl K). 한글 조합 중에는 단축키를 받지 않는다.
  let palette = null;
  function commands() {
    const ok = can();
    return [
      ['방 만들기', cmd.create, !st.room || st.roomError],
      ['소풍 시작 (8분 상한)', cmd.start, ok.start],
      ['착용 어르신 전원 안부 확인 완료, 2부 풍경 열기', cmd.confirm, ok.confirm],
      ['전체 즉시 중단 (검은 보호막)', cmd.stop, ok.stop, true],
      [st.view?.bgmOn ? '배경음 끄기' : '배경음 켜기', cmd.bgm, ok.bgm],
      ['다음 조 맞이하기', cmd.reset, ok.reset],
      ...TABS.map(([id, label]) => [`${label} 칸 열기`, () => openTab(id), true]),
    ];
  }
  function openPalette() {
    if (palette || asking || qrClose) return;
    const returnTo = document.activeElement;
    let idx = 0;
    const input = h('input', { placeholder: '할 일을 찾아 Enter', 'aria-label': '명령 찾기' });
    const list = h('ul', { role: 'listbox' });
    const back = h('div', { class: 'palette-back', onclick: (e) => { if (e.target === back) closePalette(); } }, h('div', { class: 'palette', role: 'dialog', 'aria-label': '명령창' }, input, list));
    const items = () => commands().filter(([t]) => t.includes(input.value.trim()));
    function draw() {
      const it = items();
      idx = Math.max(0, Math.min(idx, it.length - 1));
      setChildren(list, it.map(([t, , ok, danger], i) => h('li', { role: 'option', class: danger ? 'danger' : null, 'aria-selected': String(i === idx), 'aria-disabled': String(!ok), onclick: () => run(i) }, h('span', { text: t }))));
    }
    function run(i) { const c = items()[i]; if (!c || !c[2]) return; closePalette(); c[1](); }
    input.addEventListener('input', () => { idx = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown') { idx++; draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { idx--; draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { run(idx); e.preventDefault(); }
      else if (e.key === 'Escape') { closePalette(); e.preventDefault(); }
    });
    document.body.append(back);
    palette = { back, returnTo }; draw(); input.focus();
  }
  function closePalette() { palette?.back.remove(); palette?.returnTo?.focus?.(); palette = null; }
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); palette ? closePalette() : openPalette(); }
  });

  function renderAll() { renderSide(); renderStage(); renderStatus(); }
  setInterval(() => {
    syncOnline(); tickClock(); renderStatus();
    // 자정이 지나 한국 날짜가 바뀌면 점검을 처음부터 다시 받는다
    if (checklist.day !== todayKst()) { checklistDone(); renderStage(); if (st.tab === 'safety') renderOps(); }
  }, 250);
  renderAll(); renderOps(); refreshSurvey();
  if (st.room && !st.roomError) connect();
}

const CHECK_ITEMS = [
  '팔걸이 고정 의자 또는 바퀴를 잠근 휠체어만 준비했습니다',
  '회전의자와 잠금장치 없는 바퀴 의자가 한 개도 없습니다',
  '기관 담당자가 시작부터 끝까지 함께 있습니다',
  '착용 제외 여섯 항목을 기관 담당자가 확인해 해당 어르신을 TV 좌석으로 모셨습니다',
  '한 번에 착용하는 어르신은 네 분 이하이고 안전 보조 두 명이 곁에 있습니다',
  '안경 받침, 무게 분산 끈, 일회용 위생 커버를 모두 갖췄습니다',
  '손 들기 즉시 멈춤 신호를 어르신들과 함께 연습했습니다',
  '그날 피해야 할 대화 주제를 기관 담당자와 확인했습니다',
  '진행자 태블릿의 화면 자동 잠금을 껐고 충전 잔량을 확인했습니다',
];
const CHECK_STORE = 'rest-trip-checklist';
// 한국 날짜가 바뀌면 어제 점검은 쓰지 않는다. 판정할 때마다 오늘 날짜와 맞춰 본다
const todayKst = () => E.dayKey(Date.now());
function loadChecklist() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECK_STORE) || 'null');
    if (raw?.day === todayKst() && Array.isArray(raw.items)) return raw;
  } catch {}
  return { day: todayKst(), items: [] };
}
function saveChecklist(list) {
  try { localStorage.setItem(CHECK_STORE, JSON.stringify(list)); } catch {}
}

if (ROLE === 'seat') bootSeat();
else if (ROLE === 'tv') bootTv();
else bootHost();
