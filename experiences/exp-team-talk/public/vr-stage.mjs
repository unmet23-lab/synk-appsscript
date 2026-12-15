// 구역 2 · 자리 바꿔 듣는 면담 — 캔버스 3D 면담 방, WebXR immersive-vr, 기기 안 녹음과 즉시 삭제.
// 음성은 이 기기 메모리(Blob)에만 있고, 서버에는 삭제 완료 같은 상태 값만 보낸다.

import { h, unlockAudio, mat4, fillWrapped, startXrSession, xrSupported, scenePhoto, backdropToggle } from './mr-stage.mjs';

const AUTO_PURGE_MS = 5 * 60 * 1000;
// 수행 부서 자리 앞, 상대 얼굴을 가리지 않게 양옆에 띄우는 알림 네 자리(x, y)
const NOTIFY_SPOTS = [[-0.62, 1.16], [-0.5, 0.98], [0.5, 0.98], [0.62, 1.16]];
// 장면마다 두 자리에서 본 실사 배경. self는 말하는 사람 자리, counter는 맞은편(듣는 사람) 자리다.
const SCENE_PHOTOS = {
  scene1: { self: '/assets/vr-meeting-1on1.webp', counter: '/assets/vr-meeting-1on1-counter.webp' },
  scene2: { self: '/assets/vr-request-desk-counter.webp', counter: '/assets/vr-request-desk.webp' },
};
const PHOTO_FADE_MS = 600; // styles.css의 .scene-photo.leaving 전환 시간과 같다
const FONT = "'SYNK Sans','SUIT',system-ui,sans-serif";
const TEXT = {
  title: '구역 2 · 자리 바꿔 듣는 면담',
  xr: 'VR 면담 방으로 들어가기',
  consentTitle: '내 목소리 듣기 동의 확인',
  consentBody: '동의하시면 방금 하신 말을 이 기기 안에서만 바로 듣고, 교대 전에 자동으로 지웁니다. 외부 서버로 보내지 않습니다.',
  agree: '동의하고 내 목소리로 체험',
  sample: '동의 없이 기본 샘플 대사로 체험',
  recStart: '말하기 녹음 시작',
  recStop: '녹음 멈추기',
  moveListen: '상대 자리로 옮겨 듣기',
  retry: '다시 말하기 단계로',
  purge: '교대 완료 및 녹음 즉시 삭제',
  replay: '다시 듣기',
  badge: '서버 전송 없음 · 교대 전 기기 메모리에서 자동 삭제',
  emotionGuide: '상대 자리에 앉아 들었을 때 가장 먼저 떠오른 느낌 하나를 골라 주세요.',
  purged: '기기 안의 임시 녹음을 완전히 지웠습니다. 다음 참가자와 교대해 주세요.',
};

// ── 기기 안에서 만드는 대체 소리(마이크가 없거나 허용되지 않을 때) ──
function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** 말소리 박자를 흉내 낸 짧은 음절 소리를 Web Audio로 합성해 로컬 Blob으로 만든다. */
export async function synthLocalBlob(seconds = 2) {
  const sampleRate = 22050;
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const syllables = Math.max(3, Math.round(seconds * 3.2));
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (Offline) {
    try {
      const ctx = new Offline(1, length, sampleRate);
      for (let i = 0; i < syllables; i += 1) {
        const t = (i / syllables) * seconds + 0.04;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150 + ((i * 37) % 90), t);
        osc.frequency.linearRampToValueAtTime(120 + ((i * 53) % 70), t + 0.2);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      }
      const rendered = await ctx.startRendering();
      return encodeWav(rendered.getChannelData(0), sampleRate);
    } catch { /* 아래 직접 계산으로 넘어간다 */ }
  }
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const phase = (t * syllables / seconds) % 1;
    const env = phase < 0.6 ? Math.sin((phase / 0.6) * Math.PI) : 0;
    samples[i] = 0.22 * env * Math.sin(2 * Math.PI * 140 * t);
  }
  return encodeWav(samples, sampleRate);
}

// ── 캔버스 원근 투영 ──
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

function makeCamera(t, width, height) {
  const th = t * Math.PI;
  const pos = [-1.45 * Math.sin(th), 1.2, -1.45 * Math.cos(th)];
  const target = [0.55 * Math.sin(th), 0.95, 0.55 * Math.cos(th)];
  const f = norm(sub(target, pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const focal = Math.min(width, height * 1.7) * 0.78;
  return {
    pos,
    project(p) {
      const d = sub(p, pos);
      const z = dot(d, f);
      if (z < 0.05) return null;
      return { x: width / 2 + (dot(d, r) / z) * focal, y: height * 0.46 - (dot(d, u) / z) * focal, z, s: focal / z };
    },
  };
}

export function createVrStage({ root, api, toast, onChange, onVoice }) {
  const st = {
    scene: 'scene1',
    backdrop: 'photo', // 'photo' | 'shape'
    scenes: null,
    emotions: [],
    consent: null, // 'voice' | 'sample'
    step: 'consent', // consent → speak → listen → retry → done
    camT: 0,
    camGoal: 0,
    /** 지금 앉은 자리. 카메라가 향하는 쪽에서 바로 읽어 도형 방과 어긋나지 않는다. */
    get seat() { return this.camGoal > 0.5 ? 'counter' : 'self'; },
    recording: false,
    fallback: false,
    recStartedAt: 0,
    recorder: null,
    stream: null,
    chunks: null,
    blob: null,
    url: null,
    audio: null,
    hasRecording: false,
    retryRecorded: false,
    emotion: null,
    autoPurgeAt: null,
    lineIndex: -1,
    playing: false,
    xrSession: null,
    xrSupported: false,
    xrVersion: 0,
    active: false,
  };
  let raf = null;
  let autoTimer = null;
  // 녹음 요청마다 올라가는 세대 번호. 마이크 허용을 기다리는 사이 멈춤·교대·화면 이동이 있으면 늦게 온 마이크를 바로 닫는다.
  let recGen = 0;
  let lineTimer = null;
  let canvas = null;
  let countdownEl = null;
  let voiceActive = false;
  const photos = {};
  // 실사 배경 방은 다시 그릴 때도 떼지 않고 재사용한다(떼었다 붙이면 자리 전환 효과가 끊긴다).
  const photoRoom = h('div', { class: 'room', dataset: { backdrop: 'photo' } });
  let shownPhoto = null;

  xrSupported('immersive-vr').then((ok) => { st.xrSupported = ok; render(); });

  /** 지금 장면의 두 자리 실사 배경 { self, counter }. 배경이 없는 장면이거나 도형 보기면 null이다. */
  function currentPhotos() {
    const src = SCENE_PHOTOS[st.scene];
    if (st.backdrop !== 'photo' || !src) return null;
    // 두 장을 함께 불러 두어 자리를 바꿀 때 빈 화면이 보이지 않게 한다.
    photos[st.scene] ??= { self: scenePhoto(src.self), counter: scenePhoto(src.counter) };
    return photos[st.scene];
  }

  /** 새 자리 사진을 아래에 깔고, 앞 자리 사진을 그 위에서 흐려 보낸 뒤 뗀다. */
  function showPhoto(next) {
    const prev = shownPhoto;
    if (prev === next) return;
    shownPhoto = next;
    next.classList.remove('leaving');
    photoRoom.prepend(next);
    if (!prev) return;
    prev.classList.add('leaving');
    setTimeout(() => {
      if (prev === shownPhoto) return;
      prev.remove();
      prev.classList.remove('leaving');
    }, PHOTO_FADE_MS);
  }

  /** 실사 배경 위 상태 칩 문구. 녹음도 재생도 아니면 null이다. */
  function voiceChip() {
    if (st.recording) return '녹음 중';
    if (!st.playing) return null;
    return st.consent === 'sample' ? '샘플 대사 재생 중' : '상대 자리에서 재생 중';
  }

  /** 화면을 새 내용으로 바꾸되, 이미 붙어 있는 실사 배경 방은 제자리에 둔다. */
  function mount(parts) {
    const at = parts.indexOf(photoRoom);
    if (at === -1 || photoRoom.parentNode !== root) { root.replaceChildren(...parts); return; }
    for (const node of [...root.childNodes]) if (node !== photoRoom) node.remove();
    photoRoom.before(...parts.slice(0, at));
    photoRoom.after(...parts.slice(at + 1));
  }

  /** 녹음 중이거나 들려주는 중인지가 바뀔 때만 알린다(배경음을 멈추고 되살리는 신호). */
  function syncVoice() {
    const active = st.recording || st.playing;
    if (active === voiceActive) return;
    voiceActive = active;
    onVoice?.(active);
  }

  const scene = () => st.scenes?.find((s) => s.id === st.scene);

  async function load() {
    try {
      const data = await api('/api/vr/scenes');
      st.scenes = data.scenes;
      st.emotions = data.emotions;
      render();
    } catch (error) {
      toast(error.message);
    }
  }

  async function report(body) {
    try {
      await api('/api/vr/event', { method: 'POST', body: { scene: st.scene, ...body } });
    } catch (error) {
      toast(error.message);
    }
  }

  // ── 녹음 ──
  function releaseStream() {
    if (st.stream) for (const track of st.stream.getTracks()) track.stop();
    st.stream = null;
  }

  function armAutoPurge() {
    if (st.autoPurgeAt) return;
    st.autoPurgeAt = Date.now() + AUTO_PURGE_MS;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => purge('timer'), AUTO_PURGE_MS);
  }

  async function startRecording() {
    if (st.recording) return;
    unlockAudio();
    stopPlayback();
    recGen += 1;
    const myGen = recGen;
    st.recording = true;
    syncVoice(); // 마이크를 열기 전에 배경음부터 멈춘다
    st.recStartedAt = performance.now();
    // 자동 삭제 시계는 녹음을 시작한 순간부터 돈다(멈춘 뒤가 아니라).
    if (st.consent === 'voice') armAutoPurge();
    render();
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (myGen !== recGen || !st.recording) {
        // 허용을 기다리는 사이 멈춤, 교대, 화면 이동이 있었다. 늦게 받은 마이크는 바로 닫고 녹음하지 않는다.
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      st.stream = stream;
      st.chunks = [];
      st.recorder = new MediaRecorder(st.stream);
      st.recorder.ondataavailable = (e) => { if (e.data && e.data.size && st.chunks) st.chunks.push(e.data); };
      st.recorder.onstop = () => {
        const type = st.recorder?.mimeType || 'audio/webm';
        const blob = new Blob(st.chunks ?? [], { type });
        st.chunks = null;
        st.recorder = null;
        releaseStream();
        finalize(blob);
      };
      st.recorder.start();
      st.fallback = false;
    } catch {
      if (myGen !== recGen || !st.recording) return;
      releaseStream();
      st.recorder = null;
      st.fallback = true;
      toast('마이크를 쓸 수 없어 이 기기 안에서 만든 연습 소리로 대신합니다.');
    }
    render();
  }

  async function stopRecording() {
    if (!st.recording) return;
    recGen += 1;
    st.recording = false;
    if (st.recorder && st.recorder.state !== 'inactive') {
      st.recorder.stop();
    } else {
      const secs = Math.min(8, Math.max(1.2, (performance.now() - st.recStartedAt) / 1000));
      finalize(await synthLocalBlob(secs));
    }
    render();
  }

  function finalize(blob) {
    if (st.step === 'done' || st.consent !== 'voice') return; // 이미 지운 뒤 늦게 도착한 조각은 버린다
    if (st.url) URL.revokeObjectURL(st.url);
    st.blob = blob;
    st.url = URL.createObjectURL(blob);
    st.hasRecording = true;
    armAutoPurge(); // 녹음 시작 때 이미 켜 둔 시계를 그대로 둔다(없을 때만 켠다)
    if (st.step === 'retry' && !st.retryRecorded) {
      st.retryRecorded = true;
      report({ retryCompleted: true, consentMode: 'voice' });
    }
    render();
  }

  function stopPlayback() {
    if (st.audio) {
      st.audio.pause();
      st.audio.removeAttribute('src');
      st.audio.load();
      st.audio = null;
    }
    clearInterval(lineTimer);
    lineTimer = null;
    st.playing = false;
    st.lineIndex = -1;
  }

  function playVoice() {
    if (!st.url) return;
    stopPlayback();
    const audio = new Audio();
    audio.src = st.url;
    audio.onended = () => { st.playing = false; render(); };
    st.audio = audio;
    st.playing = true;
    syncVoice();
    audio.play().catch(() => { st.playing = false; toast('재생을 시작하지 못했습니다. 한 번 더 눌러 주세요.'); render(); });
  }

  function playSample() {
    stopPlayback();
    const lines = scene()?.sampleLines ?? [];
    st.lineIndex = 0;
    st.playing = true;
    syncVoice();
    const ctx = unlockAudio();
    const cue = () => {
      if (!ctx) return;
      const t = ctx.currentTime + 0.01;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 520;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    };
    cue();
    lineTimer = setInterval(() => {
      st.lineIndex += 1;
      if (st.lineIndex >= lines.length) {
        clearInterval(lineTimer);
        lineTimer = null;
        st.playing = false;
        st.lineIndex = -1;
      } else {
        cue();
      }
      render();
    }, 2800);
    render();
  }

  /** 기기 안의 녹음을 완전히 지운다. 서버에는 지웠다는 상태만 보낸다. */
  async function purge(reason = 'button') {
    recGen += 1;
    if (st.recording) {
      st.recording = false;
      if (st.recorder && st.recorder.state !== 'inactive') {
        st.recorder.onstop = null;
        st.recorder.ondataavailable = null;
        st.recorder.stop();
      }
    }
    st.recorder = null;
    releaseStream();
    stopPlayback();
    if (st.url) URL.revokeObjectURL(st.url);
    const hadVoice = st.consent === 'voice' && (st.hasRecording || st.autoPurgeAt !== null);
    const sampleRetry = st.consent === 'sample' && st.step === 'retry';
    st.url = null;
    st.blob = null;
    st.chunks = null;
    st.hasRecording = false;
    st.autoPurgeAt = null;
    clearTimeout(autoTimer);
    autoTimer = null;
    const wasActive = st.step !== 'consent' && st.step !== 'done';
    st.step = 'done';
    st.camGoal = 0;
    render();
    if (hadVoice) await report({ localAudioPurged: true, consentMode: 'voice' });
    if (sampleRetry && reason === 'button') await report({ retryCompleted: true, consentMode: 'sample' });
    if (wasActive || hadVoice) toast(TEXT.purged);
    onChange?.();
  }

  // ── 단계 이동 ──
  function choose(consent) {
    unlockAudio();
    st.consent = consent;
    st.step = 'speak';
    st.emotion = null;
    st.retryRecorded = false;
    st.camGoal = 0;
    render();
    onChange?.();
  }
  function moveToListener() {
    if (st.recording) return;
    st.step = 'listen';
    st.camGoal = 1;
    replay();
    onChange?.();
  }
  /** 상대 자리에서 한 번 더 듣는다(재생이 실패했거나 다시 듣고 싶을 때). */
  function replay() {
    if (st.step !== 'listen') return;
    if (st.consent === 'voice') playVoice();
    else playSample();
    render();
  }
  function backToSpeak() {
    stopPlayback();
    st.step = 'retry';
    st.camGoal = 0;
    render();
    onChange?.();
  }
  function pickEmotion(emotion) {
    if (st.emotion) return;
    st.emotion = emotion;
    report({ emotion, consentMode: st.consent });
    render();
    onChange?.();
  }
  function selectScene(id) {
    if (st.scene === id) return;
    if (st.hasRecording || st.recording) purge('scene');
    stopPlayback();
    st.scene = id;
    st.step = 'consent';
    st.consent = null;
    st.emotion = null;
    st.camGoal = 0;
    render();
    onChange?.();
  }
  function nextParticipant() {
    st.step = 'consent';
    st.consent = null;
    st.emotion = null;
    render();
    onChange?.();
  }

  // ── 캔버스 면담 방 ──
  function drawRoom() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(rect.width * dpr);
    const H = Math.round(rect.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, W, H);
    const cam = makeCamera(st.camT, W, H);
    const line = (a, b, color = 'rgba(255,255,255,.14)', width = 1) => {
      const p = cam.project(a); const q = cam.project(b);
      if (!p || !q) return;
      ctx.strokeStyle = color; ctx.lineWidth = width * dpr;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    };
    const poly = (pts, fill, stroke) => {
      const ps = pts.map((p) => cam.project(p));
      if (ps.some((p) => !p)) return;
      ctx.beginPath();
      ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = dpr; ctx.stroke(); }
    };
    // 바닥 격자와 벽
    for (let i = -3; i <= 3; i += 0.5) {
      line([i, 0, -3], [i, 0, 3]);
      line([-3, 0, i], [3, 0, i]);
    }
    for (const z of [-3, 3]) {
      poly([[-3, 0, z], [3, 0, z], [3, 2.6, z], [-3, 2.6, z]], null, 'rgba(255,255,255,.14)');
    }
    const items = [];
    const sc = scene();
    const speakerSeat = [0, 0, -0.95];
    const listenerSeat = [0, 0, 0.95];
    const camDist = (seat) => Math.hypot(cam.pos[0] - seat[0], cam.pos[2] - seat[2]);
    const person = (seat, label, speaking) => ({
      depth: cam.project([seat[0], 1.0, seat[2]])?.z ?? -1,
      draw() {
        const head = cam.project([seat[0], 1.24, seat[2]]);
        const shoulderL = cam.project([seat[0] - 0.24, 1.06, seat[2]]);
        const shoulderR = cam.project([seat[0] + 0.24, 1.06, seat[2]]);
        const hipL = cam.project([seat[0] - 0.2, 0.62, seat[2]]);
        const hipR = cam.project([seat[0] + 0.2, 0.62, seat[2]]);
        if (!head || !shoulderL || !shoulderR || !hipL || !hipR) return;
        ctx.fillStyle = '#f5f5f5';
        ctx.beginPath();
        ctx.moveTo(shoulderL.x, shoulderL.y); ctx.lineTo(shoulderR.x, shoulderR.y);
        ctx.lineTo(hipR.x, hipR.y); ctx.lineTo(hipL.x, hipL.y); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(head.x, head.y, 0.11 * head.s, 0, Math.PI * 2); ctx.fill();
        if (speaking) {
          const phase = (performance.now() / 600) % 1;
          ctx.strokeStyle = `rgba(254,208,39,${1 - phase})`;
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath(); ctx.arc(head.x, head.y, (0.15 + phase * 0.2) * head.s, -0.6, 0.6); ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(Math.max(11, 0.07 * head.s))}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(label, head.x, head.y - 0.17 * head.s);
      },
    });
    const playingSpeaker = st.playing && st.step === 'listen';
    if (camDist(speakerSeat) > 0.8) items.push(person(speakerSeat, sc ? sc.speaker : '', playingSpeaker));
    if (camDist(listenerSeat) > 0.8) items.push(person(listenerSeat, sc ? sc.listener : '', false));
    items.push({
      depth: cam.project([0, 0.74, 0])?.z ?? 0,
      draw() {
        poly([[-0.8, 0.74, -0.4], [0.8, 0.74, -0.4], [0.8, 0.74, 0.4], [-0.8, 0.74, 0.4]], '#111111', 'rgba(255,255,255,.5)');
        for (const [x, z] of [[-0.75, -0.35], [0.75, -0.35], [0.75, 0.35], [-0.75, 0.35]]) line([x, 0, z], [x, 0.74, z], 'rgba(255,255,255,.35)');
        poly([[-0.25, 0.745, -0.15], [0.25, 0.745, -0.15], [0.25, 0.745, 0.15], [-0.25, 0.745, 0.15]], null, 'rgba(255,255,255,.3)');
      },
    });
    if (sc && sc.notifications.length) {
      const near = st.camT > 0.5;
      sc.notifications.forEach((text, i) => {
        const [x, y] = NOTIFY_SPOTS[i];
        const z = 0.25;
        items.push({
          depth: cam.project([x, y, z])?.z ?? 0,
          draw() {
            const pts = [[x - 0.15, y - 0.065, z], [x + 0.15, y - 0.065, z], [x + 0.15, y + 0.065, z], [x - 0.15, y + 0.065, z]];
            poly(pts, near ? '#ffffff' : 'rgba(255,255,255,.08)', 'rgba(255,255,255,.4)');
            if (!near) return;
            const c = cam.project([x, y, z]);
            if (!c) return;
            ctx.fillStyle = '#fed027';
            ctx.beginPath(); ctx.arc(c.x - 0.12 * c.s, c.y, 0.01 * c.s, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#0a0a0a';
            ctx.font = `700 ${Math.round(Math.max(10, 0.026 * c.s))}px ${FONT}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            fillWrapped(ctx, text, c.x - 0.1 * c.s, c.y - 0.015 * c.s, 0.24 * c.s, 0.032 * c.s, 2);
            ctx.textBaseline = 'alphabetic';
          },
        });
      });
    }
    items.sort((a, b) => b.depth - a.depth).forEach((item) => item.draw());
  }

  function loop() {
    raf = null;
    if (!st.active) return;
    const diff = st.camGoal - st.camT;
    if (Math.abs(diff) > 0.002) st.camT += diff * 0.08;
    else st.camT = st.camGoal;
    drawRoom();
    if (countdownEl) countdownEl.textContent = countdownText();
    raf = requestAnimationFrame(loop);
  }

  function countdownText() {
    if (!st.autoPurgeAt) return '녹음 없음';
    const left = Math.max(0, st.autoPurgeAt - Date.now());
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    return `자동 삭제까지 ${m}:${String(s).padStart(2, '0')}`;
  }

  // ── 화면 ──
  function render() {
    if (!st.scenes) return;
    syncVoice();
    const sc = scene();
    const perspective = st.camGoal > 0.5 ? sc.listener : sc.speaker;
    const voice = st.consent === 'voice';
    const inFlow = st.step === 'speak' || st.step === 'listen' || st.step === 'retry';
    const speaking = st.step === 'speak' || st.step === 'retry';

    const scenePhotos = currentPhotos();
    const roomWrap = scenePhotos ? photoRoom : h('div', { class: 'room', dataset: { backdrop: 'shape' } });
    if (scenePhotos) {
      canvas = null; // 사진 위에 도형 방을 겹쳐 그리지 않는다
      const opposite = st.camGoal > 0.5 ? sc.speaker : sc.listener;
      for (const node of [...photoRoom.children]) if (!node.classList.contains('scene-photo')) node.remove();
      showPhoto(scenePhotos[st.seat]);
      const chip = voiceChip();
      if (chip) roomWrap.append(h('p', { class: 'room-chip' }, chip));
      // 방해 알림은 도형 방과 같이 상대 자리에 앉았을 때만 띄운다.
      if (st.camGoal > 0.5 && sc.notifications.length) {
        roomWrap.append(h('ul', { class: 'room-alerts', 'aria-label': '업무 알림' }, sc.notifications.map((text) => h('li', {}, text))));
      }
      roomWrap.append(h('p', { class: 'room-cap' }, h('span', {}, '지금 자리 ', h('b', {}, perspective)), h('span', {}, '맞은편 ', h('b', {}, opposite))));
    } else {
      canvas = h('canvas', { 'aria-label': `면담 방, 지금 자리: ${perspective}`, role: 'img' });
      roomWrap.append(canvas, h('p', { class: 'room-cap' }, '지금 자리 ', h('b', {}, perspective)));
    }

    const parts = [
      h('div', { class: 'view-head' },
        h('div', {}, h('h1', {}, TEXT.title)),
        h('div', {},
          h('button', { class: 'btn primary', type: 'button', disabled: !st.xrSupported || Boolean(st.xrSession), onclick: enterXr }, TEXT.xr),
          st.xrSupported ? null : h('p', { class: 'xr-note' }, '이 기기는 VR을 열 수 없어 화면 미리보기로 진행합니다.'))),
      h('div', { class: 'scene-pick', role: 'group', 'aria-label': '장면 선택' },
        st.scenes.map((s) => h('button', { type: 'button', 'aria-pressed': String(st.scene === s.id), onclick: () => selectScene(s.id) }, s.title))),
      backdropToggle(root, st.backdrop, (value) => { st.backdrop = value; render(); }),
      roomWrap,
      h('p', { class: 'badge' }, TEXT.badge),
    ];

    if (st.step === 'consent') {
      parts.push(h('section', { class: 'consent', 'aria-labelledby': 'consent-title' },
        h('h2', { id: 'consent-title' }, TEXT.consentTitle),
        h('p', {}, TEXT.consentBody),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => choose('voice') }, TEXT.agree),
          h('button', { class: 'btn', type: 'button', onclick: () => choose('sample') }, TEXT.sample))));
    } else if (st.step === 'done') {
      parts.push(h('p', { class: 'notice', role: 'status' }, TEXT.purged));
      parts.push(h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', onclick: nextParticipant }, '다음 참가자 시작')));
    } else {
      countdownEl = h('span', {}, countdownText());
      const stateText = st.recording ? '녹음 중' : speaking ? (voice ? '말할 차례' : '샘플 대사를 소리 내어 읽을 차례') : st.playing ? '상대 자리에서 듣는 중' : '들은 느낌 고르기';
      parts.push(h('div', { class: 'rec-panel' },
        h('div', { class: 'rec-state' }, h('span', {}, h('b', {}, voice ? '내 목소리 모드' : '기본 샘플 대사 모드'), ` · ${stateText}`), voice ? countdownEl : null),
        voice ? null : h('div', { class: 'lines' }, sc.sampleLines.map((text, i) => h('p', { class: st.lineIndex === i ? 'now' : null }, text))),
        h('div', { class: 'btn-row' },
          voice ? h('button', { class: 'btn', type: 'button', disabled: !speaking || st.recording, onclick: startRecording }, TEXT.recStart) : null,
          voice ? h('button', { class: 'btn', type: 'button', disabled: !st.recording, onclick: stopRecording }, TEXT.recStop) : null,
          h('button', { class: 'btn primary', type: 'button', disabled: st.step !== 'speak' || st.recording || (voice && !st.hasRecording), onclick: moveToListener }, TEXT.moveListen),
          st.step === 'listen' ? h('button', { class: 'btn', type: 'button', disabled: st.playing || (voice && !st.url), onclick: replay }, TEXT.replay) : null,
          h('button', { class: 'btn', type: 'button', disabled: st.step !== 'listen' || !st.emotion, onclick: backToSpeak }, TEXT.retry),
          h('button', { class: 'btn point', type: 'button', disabled: !inFlow, onclick: () => purge('button') }, TEXT.purge))));
      if (st.step === 'listen') {
        parts.push(h('p', { class: 'emo-guide' }, TEXT.emotionGuide));
        parts.push(h('div', { class: 'emotions', role: 'group', 'aria-label': '감정 카드' },
          st.emotions.map((e) => h('button', { type: 'button', 'aria-pressed': String(st.emotion === e), disabled: Boolean(st.emotion) && st.emotion !== e, onclick: () => pickEmotion(e) }, e))));
      }
    }
    mount(parts);
    st.xrVersion += 1;
    drawRoom();
    if (st.active && !raf) raf = requestAnimationFrame(loop);
  }

  // ── WebXR 면담 방 ──
  function vrButtons() {
    const voice = st.consent === 'voice';
    const speaking = st.step === 'speak' || st.step === 'retry';
    const list = [];
    if (st.step === 'consent') {
      list.push({ label: TEXT.agree, act: () => choose('voice') }, { label: TEXT.sample, act: () => choose('sample') });
    } else if (st.step === 'done') {
      list.push({ label: '다음 참가자 시작', act: nextParticipant });
    } else {
      if (voice && speaking) list.push(st.recording ? { label: TEXT.recStop, act: stopRecording } : { label: TEXT.recStart, act: startRecording });
      if (st.step === 'speak' && !st.recording && (!voice || st.hasRecording)) list.push({ label: TEXT.moveListen, act: moveToListener });
      if (st.step === 'listen' && !st.playing && (!voice || st.url)) list.push({ label: TEXT.replay, act: replay });
      if (st.step === 'listen' && st.emotion) list.push({ label: TEXT.retry, act: backToSpeak });
      list.push({ label: TEXT.purge, act: () => purge('button') });
    }
    return list;
  }

  function buildVrScene({ renderer, floorY }) {
    const quads = [];
    const sc = scene();
    if (!sc) return quads;
    const diff = st.camGoal - st.camT;
    st.camT = Math.abs(diff) > 0.002 ? st.camT + diff * 0.05 : st.camGoal;
    const room = mat4.chain(mat4.translation(0, floorY, -0.95), mat4.rotY(Math.PI + st.camT * Math.PI));
    const inRoom = (...ms) => mat4.chain(room, ...ms);
    quads.push({ model: inRoom(mat4.rotX(-Math.PI / 2), mat4.scale(6, 6, 1)), color: [0.06, 0.06, 0.06, 1] });
    // 실사 배경이면 앞뒤 벽에 그 자리에서 마주 보는 사진을 세운다(말하는 자리 앞은 self, 맞은편 자리 앞은 counter).
    const scenePhotos = currentPhotos();
    const wall = (seat, ...place) => {
      const photo = scenePhotos?.[seat];
      if (!photo?.complete || !photo.naturalWidth) return;
      const texture = renderer.texture(`photo-${seat}`, 1344, 756, st.scene, (ctx, w, hh) => ctx.drawImage(photo, 0, 0, w, hh));
      quads.push({ model: inRoom(...place, mat4.scale(6.4, 3.6, 1)), texture });
    };
    wall('self', mat4.translation(0, 1.5, 2.95), mat4.rotY(Math.PI));
    wall('counter', mat4.translation(0, 1.5, -2.95));
    quads.push({ model: inRoom(mat4.translation(0, 0.74, 0), mat4.rotX(-Math.PI / 2), mat4.scale(1.6, 0.8, 1)), color: [0.067, 0.067, 0.067, 1] });
    quads.push({ model: inRoom(mat4.translation(0, 0.37, -0.4), mat4.scale(1.6, 0.74, 1)), color: [0.1, 0.1, 0.1, 1] });
    quads.push({ model: inRoom(mat4.translation(0, 0.37, 0.4), mat4.rotY(Math.PI), mat4.scale(1.6, 0.74, 1)), color: [0.1, 0.1, 0.1, 1] });
    const personTex = (label) => renderer.texture(`p-${label}`, 256, 512, label, (ctx, w, hh) => {
      ctx.fillStyle = '#f5f5f5';
      ctx.beginPath(); ctx.arc(w / 2, 150, 62, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(40, 250); ctx.lineTo(w - 40, 250); ctx.lineTo(w - 70, hh); ctx.lineTo(70, hh); ctx.closePath(); ctx.fill();
      // 밝은 실사 배경 위에서도 흰 이름이 읽히게 어두운 바탕을 먼저 깐다.
      ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tagW = Math.min(w, ctx.measureText(label).width + 32);
      ctx.fillStyle = 'rgba(10, 10, 10, 0.78)'; ctx.fillRect((w - tagW) / 2, 14, tagW, 64);
      ctx.fillStyle = '#ffffff'; ctx.fillText(label, w / 2, 47, w - 32);
    });
    if (st.camT > 0.5) quads.push({ model: inRoom(mat4.translation(0, 0.95, -0.95), mat4.scale(0.5, 1.0, 1)), texture: personTex(sc.speaker) });
    else quads.push({ model: inRoom(mat4.translation(0, 0.95, 0.95), mat4.rotY(Math.PI), mat4.scale(0.5, 1.0, 1)), texture: personTex(sc.listener) });
    // 방해 알림은 2D 화면처럼 상대(수행 부서) 자리에 앉았을 때만 띄운다(화자 자리 시야를 가리지 않게).
    if (st.camT > 0.5) sc.notifications.forEach((text, i) => {
      quads.push({
        model: inRoom(mat4.translation(NOTIFY_SPOTS[i][0], NOTIFY_SPOTS[i][1], 0.25), mat4.scale(0.3, 0.13, 1)),
        texture: renderer.texture(`n-${i}`, 512, 216, text, (ctx, w, hh) => {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, hh);
          ctx.fillStyle = '#fed027'; ctx.beginPath(); ctx.arc(40, hh / 2, 14, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#0a0a0a'; ctx.font = `700 40px ${FONT}`; ctx.textBaseline = 'middle';
          fillWrapped(ctx, text, 72, hh / 2 - 24, w - 96, 48, 2);
        }),
      });
    });
    // 몸 앞 조작판(방이 돌아도 제자리)
    const panel = mat4.chain(mat4.translation(0, floorY + 1.05, -0.42), mat4.rotX(-0.6));
    // 헤드셋을 쓴 채로도 녹음 고지(기기 안에서만 듣고 교대 전 자동 삭제, 서버 전송 없음)를 읽고 고르게 한다.
    if (st.step === 'consent') {
      quads.push({
        model: mat4.chain(mat4.translation(0, floorY + 1.45, -0.8), mat4.scale(0.9, 0.42, 1)),
        texture: renderer.texture('consent', 1024, 478, `${TEXT.consentTitle}|${TEXT.consentBody}|${TEXT.badge}`, (ctx, w, hh) => {
          ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, hh);
          ctx.fillStyle = '#ffffff'; ctx.font = `800 44px ${FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
          ctx.fillText(TEXT.consentTitle, 36, 32);
          ctx.font = `600 36px ${FONT}`;
          fillWrapped(ctx, TEXT.consentBody, 36, 110, w - 72, 50, 4);
          ctx.fillStyle = '#fed027'; ctx.fillRect(28, hh - 96, w - 56, 68);
          ctx.fillStyle = '#0a0a0a'; ctx.font = `800 30px ${FONT}`; ctx.textBaseline = 'middle';
          fillWrapped(ctx, TEXT.badge, 48, hh - 62, w - 96, 40, 1);
        }),
      });
    }
    // 샘플 대사 모드면 말하기·듣기·다시 말하기 모두 헤드셋 안에서 대사판을 읽을 수 있게 띄운다.
    if (st.consent === 'sample' && (st.step === 'speak' || st.step === 'listen' || st.step === 'retry')) {
      const lines = sc.sampleLines;
      quads.push({
        model: mat4.chain(mat4.translation(0.62, floorY + 1.48, -0.72), mat4.rotY(-0.55), mat4.scale(0.6, 0.34, 1)),
        texture: renderer.texture('lines', 1024, 580, `${sc.id}:${st.step}:${st.lineIndex}`, (ctx, w, hh) => {
          ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, hh);
          ctx.fillStyle = '#ffffff'; ctx.font = `800 40px ${FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
          ctx.fillText(st.step === 'listen' ? `${sc.speaker}의 말 듣기` : '샘플 대사를 소리 내어 읽어 주세요', 32, 28);
          lines.forEach((text, i) => {
            const y = 110 + i * 150;
            const now = st.lineIndex === i;
            if (now) { ctx.fillStyle = '#fed027'; ctx.fillRect(20, y - 12, w - 40, 138); }
            ctx.fillStyle = now ? '#0a0a0a' : '#f5f5f5';
            ctx.font = `700 36px ${FONT}`;
            fillWrapped(ctx, `${i + 1}. ${text}`, 36, y, w - 72, 46, 3);
          });
        }),
      });
    }
    const status = `${sc.title} · 지금 자리 ${st.camGoal > 0.5 ? sc.listener : sc.speaker}${st.recording ? ' · 녹음 중' : ''}`;
    quads.push({
      model: mat4.chain(panel, mat4.translation(0, 0.1, 0), mat4.scale(0.6, 0.06, 1)),
      texture: renderer.texture('status', 1024, 102, status, (ctx, w, hh) => {
        ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, hh);
        ctx.fillStyle = '#ffffff'; ctx.font = `700 38px ${FONT}`; ctx.textBaseline = 'middle';
        ctx.fillText(status, 24, hh / 2);
      }),
    });
    const buttons = vrButtons();
    buttons.forEach((b, i) => {
      quads.push({
        model: mat4.chain(panel, mat4.translation(0, 0.03 - i * 0.065, 0), mat4.scale(0.5, 0.055, 1)),
        texture: renderer.texture(`b-${i}`, 1024, 112, b.label, (ctx, w, hh) => {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, hh);
          ctx.fillStyle = '#0a0a0a'; ctx.font = `800 42px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(b.label, w / 2, hh / 2);
        }),
        hit: { type: 'button', act: b.act },
      });
    });
    if (st.step === 'listen' && !st.emotion) {
      st.emotions.forEach((e, i) => {
        quads.push({
          model: mat4.chain(panel, mat4.translation(-0.4 + (i % 3) * 0.4, -0.3 - Math.floor(i / 3) * 0.07, 0), mat4.scale(0.36, 0.055, 1)),
          texture: renderer.texture(`e-${i}`, 768, 112, e, (ctx, w, hh) => {
            ctx.fillStyle = '#f5f5f5'; ctx.fillRect(0, 0, w, hh);
            ctx.fillStyle = '#0a0a0a'; ctx.font = `700 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(e, w / 2, hh / 2);
          }),
          hit: { type: 'button', act: () => pickEmotion(e) },
        });
      });
    }
    return quads;
  }

  async function enterXr() {
    if (st.xrSession) return;
    unlockAudio();
    try {
      st.xrSession = await startXrSession({
        mode: 'immersive-vr',
        clearColor: [0.04, 0.04, 0.04, 1],
        buildScene: buildVrScene,
        onSelect: (hit) => hit.act?.(),
        onEnd: () => { st.xrSession = null; render(); },
      });
      render();
    } catch (error) {
      st.xrSession = null;
      toast(`VR 면담 방을 열지 못했습니다. 화면 미리보기로 진행해 주세요. (${error.message})`);
    }
  }

  window.addEventListener('resize', () => drawRoom());
  window.addEventListener('pagehide', () => { if (st.hasRecording || st.recording) purge('pagehide'); });

  return {
    load,
    setActive(active) {
      const wasActive = st.active;
      st.active = active;
      if (active && !raf) { drawRoom(); raf = requestAnimationFrame(loop); }
      if (!active && raf) { cancelAnimationFrame(raf); raf = null; }
      if (!active && wasActive) {
        // 다른 탭으로 옮기면 녹음과 재생을 안전하게 멈춘다(녹음은 자동 삭제 시계가 계속 지킨다).
        if (st.recording) stopRecording();
        else recGen += 1;
        if (st.playing) { stopPlayback(); render(); }
      }
    },
    /** 비상정지: XR을 닫고 기기 안 녹음을 바로 지운다. */
    halt() {
      recGen += 1;
      if (st.xrSession) st.xrSession.end().catch(() => {});
      if (st.step !== 'consent' && st.step !== 'done') purge('halt');
      else if (st.hasRecording) purge('halt');
    },
    summary() {
      return { scene: st.scene, step: st.step, consent: st.consent, hasRecording: st.hasRecording, emotion: st.emotion, recording: st.recording };
    },
    purge: () => purge('button'),
  };
}
