// Microphone + on-device Korean speech recognition for the Incheon Airport check-in counter. Audio never leaves the device:
// the same capture worklet and local speech worker as the PATH interview, mounted read-only under /speech/.
// Status codes for the UI: 'mic-missing', 'mic-denied', 'model-loading', 'model-failed', 'insecure', 'cancelled'.

export function defaultSpeechBase(platform = globalThis) {
  const pathname = String(platform?.location?.pathname || '');
  if (pathname.startsWith('/path/')) return '/path/interview/';
  return '/speech/interview/';
}
const SPEECH_LEVEL = 0.075;
const CANCELLED = Object.freeze({ text: '', code: 'cancelled', reason: 'cancel' });

export function createVoiceMic({
  base = null,
  platform = globalThis,
  silenceMs = 2200,
  finalTimeoutMs = 20000,
  modelFactory = null,
  onLevel = () => {},
  onPartial = () => {},
  onModel = () => {},
  onFinal = () => {}
} = {}) {
  let model = null;
  let modelStatus = 'idle';
  let warming = null;
  let session = null;

  const baseUrl = () => new URL(base || defaultSpeechBase(platform), platform.location?.href || 'http://localhost/');
  const dead = (active) => session !== active || active.closed || active.cancelled || Boolean(active.stopping);

  function setModel(status, detail) {
    modelStatus = status;
    try { onModel(status, detail); } catch {}
    if (status === 'ready' && session?.waitingModel && !dead(session)) void attachRecognizer(session);
    if (status === 'failed' && session?.waitingModel) {
      session.waitingModel = false;
      session.code = 'model-failed';
    }
  }

  async function createModel() {
    if (modelFactory) return modelFactory();
    const mod = await import(new URL('whisper-model.mjs', baseUrl()).href);
    return mod.createWhisperModel();
  }

  function warmup() {
    if (warming) return warming;
    if (!modelFactory && !platform.Worker) {
      setModel('failed', 'no-worker');
      warming = Promise.resolve(false);
      return warming;
    }
    setModel('loading');
    warming = (async () => {
      try {
        const created = await createModel();
        model = created;
        if (created.ready) { setModel('ready'); return true; }
        return await new Promise((resolve) => {
          const offLoad = created.on('load', (ev) => {
            offLoad(); offErr();
            if (ev?.result) { setModel('ready'); resolve(true); } else { setModel('failed', 'load'); resolve(false); }
          });
          const offErr = created.on('error', (ev) => {
            offLoad(); offErr();
            try { created.dispose(); } catch {}
            if (model === created) model = null;
            setModel('failed', ev?.error || 'error');
            resolve(false);
          });
        });
      } catch (err) {
        model = null;
        setModel('failed', err?.message || String(err));
        return false;
      }
    })();
    return warming;
  }

  function micCode(err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'mic-denied';
    return 'mic-missing';
  }

  function joinText(active) {
    return [...active.texts, active.partial].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  function levelLoop(active) {
    const buf = new Float32Array(active.analyser.fftSize);
    const tick = () => {
      if (dead(active)) return;
      active.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      try { onLevel(level); } catch {}
      const now = Date.now();
      if (level > SPEECH_LEVEL) {
        active.heardSpeech = true;
        active.lastVoiceAt = now;
      } else if (active.heardSpeech && now - active.lastVoiceAt >= silenceMs) {
        void stop('silence');
        return;
      }
      active.levelTimer = platform.setTimeout(tick, 50);
    };
    tick();
  }

  function closeMic(active) {
    active.closed = true;
    if (active.levelTimer) { platform.clearTimeout?.(active.levelTimer); active.levelTimer = null; }
    if (!active.stream || active.micStopped) return;
    active.micStopped = true;
    try { active.stream.getTracks().forEach((t) => t.stop()); } catch {}
  }

  async function cleanup(active) {
    closeMic(active);
    active.waitingModel = false;
    try { active.node?.port.postMessage({ type: 'dispose' }); } catch {}
    try { active.source?.disconnect(); } catch {}
    try { active.node?.disconnect(); } catch {}
    try { active.silencer?.disconnect(); } catch {}
    try { active.recognizer?.remove(); } catch {}
    try { active.node?.port.close(); } catch {}
    active.recognizer = null;
    active.node = null;
    if (active.context && active.context.state !== 'closed' && !active.contextClosing) {
      active.contextClosing = true;
      await active.context.close().catch(() => {});
    }
    if (session === active) session = null;
    try { onLevel(0); } catch {}
  }

  async function attachRecognizer(active) {
    if (!model?.ready || !platform.AudioWorkletNode || !platform.MessageChannel || active.recognizer || active.attaching) return false;
    active.waitingModel = false;
    active.attaching = true;
    try {
      if (!active.workletLoaded) {
        await active.context.audioWorklet.addModule(new URL('audio-worklet.js', baseUrl()).href);
        active.workletLoaded = true;
      }
      if (dead(active)) return false;
      const recognizer = new model.KaldiRecognizer(active.context.sampleRate);
      active.recognizer = recognizer;
      recognizer.setWords(true);
      recognizer.on('result', (ev) => {
        if (session !== active || active.cancelled) return;
        const text = String(ev?.result?.text || '').trim();
        if (text) active.texts.push(text);
        active.partial = '';
        try { onPartial(joinText(active)); } catch {}
        if (ev?.final) active.finalResolve?.(joinText(active));
      });
      recognizer.on('partialresult', (ev) => {
        if (session !== active || active.cancelled) return;
        active.partial = String(ev?.result?.partial || '').trim();
        try { onPartial(joinText(active)); } catch {}
      });
      recognizer.on('error', () => { active.finalResolve?.(joinText(active)); });
      const node = new platform.AudioWorkletNode(active.context, 'synk-interview-capture', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1]
      });
      active.node = node;
      const channel = new platform.MessageChannel();
      model.connectAudioPort(channel.port1);
      node.port.postMessage({ type: 'connect', port: channel.port2, recognizerId: recognizer.id }, [channel.port2]);
      active.silencer = active.context.createGain();
      active.silencer.gain.value = 0;
      active.source.connect(node);
      node.connect(active.silencer).connect(active.context.destination);
      active.code = null;
      return true;
    } catch (err) {
      try { active.recognizer?.remove(); } catch {}
      try { active.node?.disconnect(); } catch {}
      active.recognizer = null;
      active.node = null;
      // A stop, cancel or cleanup that closed the audio context is not a model failure.
      if (dead(active)) return false;
      active.code = 'model-failed';
      setModel('failed', err?.message || String(err));
      return false;
    } finally {
      active.attaching = false;
    }
  }

  async function start() {
    if (session?.stopping) await session.stopping.catch(() => {});
    if (session && !dead(session)) return { ok: true, recognizing: Boolean(session.recognizer), code: session.code };
    if (platform.isSecureContext === false) return { ok: false, code: 'insecure' };
    const md = platform.navigator?.mediaDevices;
    if (!md?.getUserMedia) return { ok: false, code: 'mic-missing' };
    const Context = platform.AudioContext || platform.webkitAudioContext;
    if (!Context) return { ok: false, code: 'mic-missing' };

    const active = { texts: [], partial: '', heardSpeech: false, lastVoiceAt: Date.now(), closed: false, cancelled: false, code: null };
    session = active;
    const abandon = async () => { await cleanup(active); return { ok: false, code: 'cancelled' }; };

    try {
      active.stream = await md.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
    } catch (err) {
      if (session === active) session = null;
      return { ok: false, code: active.cancelled ? 'cancelled' : micCode(err) };
    }
    if (dead(active)) return abandon();

    try {
      try { active.context = new Context({ sampleRate: 16000, latencyHint: 'interactive' }); }
      catch { active.context = new Context(); }
      await active.context.resume().catch(() => {});
      if (dead(active)) return abandon();
      try { active.source = active.context.createMediaStreamSource(active.stream); }
      catch {
        await active.context.close().catch(() => {});
        active.context = new Context();
        await active.context.resume().catch(() => {});
        if (dead(active)) return abandon();
        active.source = active.context.createMediaStreamSource(active.stream);
      }
      active.analyser = active.context.createAnalyser();
      active.analyser.fftSize = 1024;
      active.source.connect(active.analyser);
    } catch {
      await cleanup(active);
      return { ok: false, code: 'mic-missing' };
    }

    if (model?.ready) {
      await attachRecognizer(active);
      if (dead(active)) return abandon();
    } else if (modelStatus === 'loading' || modelStatus === 'idle') {
      active.waitingModel = true;
      active.code = 'model-loading';
      if (modelStatus === 'idle') void warmup();
    } else {
      active.code = 'model-failed';
    }
    levelLoop(active);
    return { ok: true, recognizing: Boolean(active.recognizer), code: active.code };
  }

  function stop(reason = 'user') {
    const active = session;
    if (!active) return Promise.resolve({ text: '', code: null, reason });
    if (active.stopping) return active.stopping;
    active.stopping = (async () => {
      closeMic(active);
      active.waitingModel = false;
      let text = joinText(active);
      if (active.recognizer && active.node && !active.cancelled) {
        text = await new Promise((resolve) => {
          active.finalResolve = resolve;
          active.finalTimer = platform.setTimeout(() => resolve(joinText(active)), finalTimeoutMs);
          try { active.node.port.postMessage({ type: 'flush' }); } catch { resolve(joinText(active)); }
        });
        platform.clearTimeout(active.finalTimer);
        active.finalTimer = null;
        active.finalResolve = null;
      }
      if (active.cancelled) return CANCELLED;
      await cleanup(active);
      if (active.cancelled) return CANCELLED;
      const out = { text: String(text || '').trim(), code: active.code, reason };
      try { onFinal(out); } catch {}
      return out;
    })();
    return active.stopping;
  }

  async function cancel() {
    const active = session;
    if (!active) return;
    active.cancelled = true;
    active.waitingModel = false;
    if (active.finalTimer) {
      platform.clearTimeout(active.finalTimer);
      active.finalTimer = null;
    }
    const pending = active.finalResolve;
    active.finalResolve = null;
    pending?.('');
    if (!active.stopping) active.stopping = Promise.resolve(CANCELLED);
    await cleanup(active);
  }

  function dispose() {
    void cancel();
    try { model?.dispose(); } catch {}
    model = null;
    warming = null;
    modelStatus = 'idle';
  }

  return {
    warmup,
    start,
    stop,
    cancel,
    dispose,
    get modelStatus() { return modelStatus; },
    get listening() { return Boolean(session && !dead(session)); },
    get recognizing() { return Boolean(session?.recognizer && !dead(session)); }
  };
}
