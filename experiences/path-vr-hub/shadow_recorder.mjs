// Browser-local voice shadowing recorder and practiced-phrase store.
// Audio stays strictly in page memory (Blob URLs) and never leaves the browser.

export const PRACTICED_STORAGE_KEY = 'synk-path-vr-practiced';
export const MAX_RECORD_MS = 12000;
export const PLAYBACK_SPEEDS = Object.freeze([1, 0.8]);

export function normalizeSpeed(value) {
  const n = Number(value);
  return Math.abs(n - 0.8) < 0.05 ? 0.8 : 1;
}

export function readPracticed(validIds = [], storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return {};
  try {
    const raw = store.getItem(PRACTICED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const allow = validIds.length ? new Set(validIds) : null;
    const out = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (allow && !allow.has(id)) continue;
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        out[id] = { at: typeof entry.at === 'string' ? entry.at : '' };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function markPracticed(phraseId, validIds = [], storage = null, date = new Date()) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store || !phraseId) return null;
  if (validIds.length && !validIds.includes(phraseId)) return null;
  try {
    const current = readPracticed(validIds, store);
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const next = { ...current, [phraseId]: { at: iso } };
    store.setItem(PRACTICED_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export function clearPracticed(storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    store.removeItem(PRACTICED_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function pickRecorderMime(Recorder = globalThis.MediaRecorder) {
  if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (Recorder.isTypeSupported(mime)) return mime;
    } catch {}
  }
  return '';
}

export function createShadowRecorder({
  nav = globalThis.navigator,
  Recorder = globalThis.MediaRecorder,
  urlApi = globalThis.URL,
  maxMs = MAX_RECORD_MS,
  onStateChange = () => {},
} = {}) {
  const recordings = new Map(); // phraseId -> { url, blob }
  let activeRecorder = null;
  let activeStream = null;
  let activeId = null;
  let pendingId = null;
  let sessionSeq = 0;
  let discardBelowSeq = 0;
  let autoTimer = null;

  function isSupported() {
    return Boolean(nav?.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function' && typeof Recorder === 'function');
  }

  function stopTracks(stream) {
    if (!stream) return;
    try {
      for (const track of stream.getTracks()) track.stop();
    } catch {}
  }

  function releaseStream() {
    clearTimeout(autoTimer);
    autoTimer = null;
    stopTracks(activeStream);
    activeStream = null;
  }

  function revoke(phraseId) {
    const prev = recordings.get(phraseId);
    if (prev && prev.url && urlApi?.revokeObjectURL) {
      try { urlApi.revokeObjectURL(prev.url); } catch {}
    }
    recordings.delete(phraseId);
  }

  function clearAll() {
    sessionSeq += 1;
    discardBelowSeq = sessionSeq;
    pendingId = null;
    stop();
    for (const id of [...recordings.keys()]) revoke(id);
  }

  function stop() {
    sessionSeq += 1;
    pendingId = null;
    const rec = activeRecorder;
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch {}
    } else {
      releaseStream();
      activeRecorder = null;
      activeId = null;
      onStateChange({ recordingId: null });
    }
  }

  async function start(phraseId) {
    if (!phraseId) return { ok: false, reason: 'invalid' };
    if (!isSupported()) return { ok: false, reason: 'unsupported' };
    if (activeId || pendingId) stop();

    const mySeq = ++sessionSeq;
    pendingId = phraseId;
    onStateChange({ recordingId: null, pendingId: phraseId });

    let stream = null;
    try {
      stream = await nav.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (mySeq === sessionSeq) {
        pendingId = null;
        onStateChange({ recordingId: null, pendingId: null });
      }
      if (mySeq !== sessionSeq) return { ok: false, reason: 'cancelled' };
      const name = err && err.name ? String(err.name) : '';
      return { ok: false, reason: name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'unavailable' };
    }

    if (mySeq !== sessionSeq) {
      stopTracks(stream);
      return { ok: false, reason: 'cancelled' };
    }
    pendingId = null;

    const mime = pickRecorderMime(Recorder);
    let recorder = null;
    try {
      recorder = mime ? new Recorder(stream, { mimeType: mime }) : new Recorder(stream);
    } catch {
      try {
        recorder = new Recorder(stream);
      } catch {
        stopTracks(stream);
        return { ok: false, reason: 'unsupported' };
      }
    }

    const chunks = [];
    activeStream = stream;
    activeRecorder = recorder;
    activeId = phraseId;
    onStateChange({ recordingId: phraseId, pendingId: null });

    return await new Promise((resolve) => {
      let settled = false;
      const done = (payload) => {
        if (settled) return;
        settled = true;
        resolve(payload);
      };

      recorder.addEventListener('dataavailable', (ev) => {
        if (ev?.data && ev.data.size > 0) chunks.push(ev.data);
      });

      recorder.addEventListener('error', () => {
        if (activeRecorder === recorder) {
          releaseStream();
          activeRecorder = null;
          activeId = null;
        } else {
          stopTracks(stream);
        }
        onStateChange({ recordingId: activeId });
        done({ ok: false, reason: 'error' });
      });

      recorder.addEventListener('stop', () => {
        if (activeRecorder === recorder) {
          releaseStream();
          activeRecorder = null;
          activeId = null;
        } else {
          stopTracks(stream);
        }
        if (mySeq < discardBelowSeq) {
          onStateChange({ recordingId: activeId });
          done({ ok: false, reason: 'cancelled' });
          return;
        }
        const blob = new Blob(chunks, { type: mime || recorder.mimeType || 'audio/webm' });
        if (blob.size > 0 && urlApi?.createObjectURL) {
          revoke(phraseId);
          const url = urlApi.createObjectURL(blob);
          recordings.set(phraseId, { url, blob });
          onStateChange({ recordingId: activeId, savedId: phraseId });
          done({ ok: true, phraseId, url, size: blob.size });
        } else {
          onStateChange({ recordingId: activeId });
          done({ ok: false, reason: 'empty' });
        }
      });

      try {
        recorder.start();
        autoTimer = setTimeout(() => {
          if (activeRecorder === recorder && recorder.state !== 'inactive') {
            try { recorder.stop(); } catch {}
          }
        }, maxMs);
      } catch {
        releaseStream();
        activeRecorder = null;
        activeId = null;
        onStateChange({ recordingId: null });
        done({ ok: false, reason: 'error' });
      }
    });
  }

  return {
    isSupported,
    isBusy: () => Boolean(activeId || pendingId),
    getRecordingId: () => activeId,
    getPendingId: () => pendingId,
    getUrl: (phraseId) => recordings.get(phraseId)?.url || null,
    hasRecording: (phraseId) => recordings.has(phraseId),
    start,
    stop,
    revoke,
    clearAll,
  };
}
