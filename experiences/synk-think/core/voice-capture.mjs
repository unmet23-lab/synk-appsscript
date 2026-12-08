// SYNK Think 음성 받아쓰기 (선택형 보조 진입)
//
// 지키는 약속 (계약서 3.1 voice-capture)
// 1. 기본 주 진입은 글로 적기다. 음성은 고지 문구를 화면에 띄운 뒤에만 시작한다(markNoticeShown).
// 2. 브라우저가 SpeechRecognition.available을 지원하고 한국어가 'available'일 때만 processLocally = true.
//    지원하지 않거나, 기기 인식 중 language-not-supported가 나면 processLocally = false로 다시 잇는다.
// 3. 이 모듈은 마이크 스트림을 따로 열지 않는다. 링은 인식 이벤트 박자(onsoundstart, onspeechstart, onresult)로만 움직인다.
//    녹음, 오디오 파일, 기기 낭독은 만들지 않는다.
// 4. 어떤 오류나 끊김이 나도 지금까지 확정된 전사와 마지막 잠정 문장을 그대로 돌려준다(fallbackReason 표시).
// 5. 정상 종료(말하기 마치기, 90초 만료)는 stop() 뒤 최대 400ms 동안 onend나 마지막 확정 결과를 기다려 이어 붙인다.

export const FINALIZE_WAIT_MS = 400;
export const AVAILABILITY_TIMEOUT_MS = 1500;
export const DEFAULT_LANG = 'ko-KR';

export const FALLBACK_REASONS = Object.freeze([
  'unsupported',
  'start-exception',
  'not-allowed',
  'service-not-allowed',
  'network',
  'no-speech',
  'aborted',
  'audio-capture',
  'language-not-supported',
  'bad-grammar',
  'unexpected-end',
]);

export function getRecognitionCtor(env) {
  if (!env) return null;
  return env.SpeechRecognition || env.webkitSpeechRecognition || null;
}

export function isVoiceSupported(env) {
  return typeof getRecognitionCtor(env) === 'function';
}

// 기기 안 인식 가능 여부. 'available'일 때만 true. 그 밖(미지원, 예외, 시간 초과)은 모두 false.
export async function resolveLocalProcessing(Ctor, lang = DEFAULT_LANG, {
  timeoutMs = AVAILABILITY_TIMEOUT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!Ctor || typeof Ctor.available !== 'function') {
    return { processLocally: false, availability: 'api-missing' };
  }
  let timer = null;
  try {
    const result = await Promise.race([
      Promise.resolve(Ctor.available({ langs: [lang], processLocally: true })),
      new Promise((resolve) => { timer = setTimer(() => resolve('timeout'), timeoutMs); }),
    ]);
    const availability = typeof result === 'string' ? result : 'unknown';
    return { processLocally: availability === 'available', availability };
  } catch (_) {
    return { processLocally: false, availability: 'error' };
  } finally {
    if (timer != null) clearTimer(timer);
  }
}

// 확정 전사와 잠정 문장을 모으는 그릇. 인식기를 다시 열어도 앞서 모인 글은 committed로 넘겨 잃지 않는다.
export function createTranscriptBuffer() {
  const committed = [];
  let finals = new Map();
  // 잠정 문장도 결과 번호별로 들고 있어, resultIndex > 0인 부분 갱신에도 앞쪽 잠정 구절이 사라지지 않는다.
  let interims = new Map();
  const ordered = (m) => [...m.keys()].sort((a, b) => a - b).map((k) => m.get(k));
  const interimText = () => ordered(interims).join('');

  return {
    applyResultEvent(event) {
      if (!event || !event.results) return;
      const results = event.results;
      const from = Number.isInteger(event.resultIndex) ? event.resultIndex : 0;
      for (let i = from; i < results.length; i += 1) {
        const r = results[i];
        if (!r) continue;
        const alt = r[0] || (typeof r.item === 'function' ? r.item(0) : null);
        const t = alt && typeof alt.transcript === 'string' ? alt.transcript : '';
        if (r.isFinal) {
          finals.set(i, t);
          interims.delete(i);
        } else {
          interims.set(i, t);
        }
      }
      // 인식기가 결과 목록을 줄였으면 범위 밖 잠정 구절은 버린다.
      for (const k of [...interims.keys()]) if (k >= results.length) interims.delete(k);
    },
    // 인식기를 새로 열기 전에 지금까지 모인 글(잠정 포함)을 확정 쪽으로 옮긴다.
    commitSession() {
      for (const t of ordered(finals)) committed.push(t);
      const interim = interimText();
      if (interim) committed.push(interim);
      finals = new Map();
      interims = new Map();
    },
    get interim() { return interimText(); },
    finalText() {
      return joinParts([...committed, ...ordered(finals)]);
    },
    text() {
      return joinParts([...committed, ...ordered(finals), interimText()]);
    },
  };
}

function joinParts(parts) {
  return parts.map((p) => String(p || '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export class VoiceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VoiceError';
    this.code = code;
  }
}

export function createVoiceCapture({
  env = globalThis,
  lang = DEFAULT_LANG,
  finalizeWaitMs = FINALIZE_WAIT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  onPulse,
  onTranscript,
  onFinish,
  onListeningStart,
} = {}) {
  let status = 'idle'; // idle → starting → listening → stopping → done
  let noticeShown = false;
  let rec = null;
  let processLocally = false;
  let availability = 'unchecked';
  let retryRemote = false;
  let finalizeTimer = null;
  let buffer = createTranscriptBuffer();
  let result = null;
  let runId = 0;
  let listeningAnnounced = false;

  const pulse = (kind) => {
    if (typeof onPulse === 'function') onPulse({ kind });
  };
  // 한 번의 start()마다 인식기가 실제로 듣기 시작한 첫 순간만 알린다(기기 인식 실패 뒤 다시 열 때는 알리지 않는다).
  const listening = () => {
    if (listeningAnnounced) return;
    listeningAnnounced = true;
    if (typeof onListeningStart === 'function') onListeningStart();
  };
  const report = () => {
    if (typeof onTranscript === 'function') onTranscript({ finalText: buffer.finalText(), interim: buffer.interim, text: buffer.text() });
  };

  function detach(r) {
    if (!r) return;
    r.onresult = null;
    r.onerror = null;
    r.onstart = null;
    r.onend = null;
    r.onaudiostart = null;
    r.onsoundstart = null;
    r.onspeechstart = null;
    r.onspeechend = null;
    r.onsoundend = null;
  }

  function settle(fallbackReason, endedBy) {
    if (status === 'done') return result;
    status = 'done';
    if (finalizeTimer != null) { clearTimer(finalizeTimer); finalizeTimer = null; }
    const r = rec;
    detach(r);
    rec = null;
    // 끝난 뒤에도 마이크를 쥐고 있지 않도록 확실히 놓는다(이미 끝난 인식기에는 아무 일도 없다).
    if (r && typeof r.abort === 'function') {
      try { r.abort(); } catch (_) { /* 이미 끝남 */ }
    }
    result = {
      text: buffer.text(),
      fallbackReason: fallbackReason || null,
      endedBy,
      processLocally,
      availability,
    };
    if (typeof onFinish === 'function') onFinish(result);
    return result;
  }

  function build(Ctor, local) {
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.processLocally = Boolean(local);

    r.onstart = () => listening();
    r.onaudiostart = () => { listening(); pulse('audio'); };
    r.onsoundstart = () => pulse('sound');
    r.onspeechstart = () => pulse('speech');
    r.onspeechend = () => pulse('quiet');
    r.onsoundend = () => pulse('quiet');
    r.onresult = (event) => {
      buffer.applyResultEvent(event);
      pulse('result');
      report();
    };
    r.onerror = (event) => {
      const code = event && typeof event.error === 'string' ? event.error : 'unexpected-end';
      // 말하기 마치기 중의 no-speech, aborted는 정상 종료로 본다.
      if (status === 'stopping' && (code === 'no-speech' || code === 'aborted')) {
        settle(null, 'end');
        return;
      }
      if (code === 'language-not-supported' && processLocally && status === 'listening') {
        // 기기 안 인식이 한국어를 못 받으면 processLocally = false로 다시 잇는다. onend에서 새로 연다.
        retryRemote = true;
        return;
      }
      settle(FALLBACK_REASONS.includes(code) ? code : 'unexpected-end', 'error');
    };
    r.onend = () => {
      if (status === 'stopping') { settle(null, 'end'); return; }
      if (status === 'listening' && retryRemote) {
        retryRemote = false;
        buffer.commitSession();
        processLocally = false;
        open(Ctor, false);
        return;
      }
      if (status === 'listening') settle('unexpected-end', 'end');
    };
    return r;
  }

  function open(Ctor, local) {
    try {
      rec = build(Ctor, local);
      rec.start();
      status = 'listening';
      return true;
    } catch (_) {
      settle('start-exception', 'error');
      return false;
    }
  }

  return {
    get status() { return status; },
    get processLocally() { return processLocally; },
    get availability() { return availability; },
    get transcript() { return buffer.text(); },
    get noticeShown() { return noticeShown; },

    // 화면이 외부 전송 고지 문구를 실제로 띄운 뒤에 부른다.
    markNoticeShown() { noticeShown = true; },

    async start() {
      if (!noticeShown) throw new VoiceError('NOTICE_REQUIRED', '음성 시작 전에 외부 전송 고지를 먼저 보여 줘야 합니다.');
      if (status !== 'idle' && status !== 'done') throw new VoiceError('BUSY', '이미 듣는 중입니다.');
      status = 'starting';
      runId += 1;
      const myRun = runId;
      buffer = createTranscriptBuffer();
      result = null;
      retryRemote = false;
      listeningAnnounced = false;
      processLocally = false;
      availability = 'unchecked';

      const Ctor = getRecognitionCtor(env);
      if (typeof Ctor !== 'function') return settle('unsupported', 'error');

      const local = await resolveLocalProcessing(Ctor, lang, { setTimer, clearTimer });
      // 고르는 사이 취소되었거나, 취소 뒤 새로 시작한 실행이 있으면 이 실행은 인식기를 열지 않는다.
      if (myRun !== runId || status !== 'starting') return myRun === runId ? result : null;
      processLocally = local.processLocally;
      availability = local.availability;
      open(Ctor, processLocally);
      return status === 'done' ? result : null;
    },

    // 정상 종료: stop() 후 최대 400ms 동안 onend나 마지막 확정 결과를 기다린다.
    finish() {
      if (status === 'starting') return settle(null, 'stopped-early');
      if (status !== 'listening') return result;
      status = 'stopping';
      finalizeTimer = setTimer(() => { finalizeTimer = null; settle(null, 'timeout'); }, finalizeWaitMs);
      try {
        rec.stop();
      } catch (_) {
        settle(null, 'stop-exception');
      }
      return null;
    },

    // 새 생각 시작이나 기록 지우기: 결과를 넘기지 않고 조용히 놓는다.
    cancel() {
      runId += 1;
      if (finalizeTimer != null) { clearTimer(finalizeTimer); finalizeTimer = null; }
      const r = rec;
      detach(r);
      rec = null;
      if (r && typeof r.abort === 'function') {
        try { r.abort(); } catch (_) { /* 이미 끝남 */ }
      }
      status = 'idle';
      buffer = createTranscriptBuffer();
      result = null;
    },
  };
}
