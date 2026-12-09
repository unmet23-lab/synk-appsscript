// SYNK Think 90초 상태기계
// idle → dumping_text | dumping_voice → review_text → forking → card
// 음성이 끊기거나 마이크를 쓸 수 없으면 dumping_voice → dumping_text로 넘어가 모인 전사를 글로 이어 적는다.
// 시계는 주입받는다(now). 화면이 주기적으로 tick()을 불러 90초 만료를 확인한다.

export const STATES = Object.freeze({
  IDLE: 'idle',
  DUMPING_TEXT: 'dumping_text',
  DUMPING_VOICE: 'dumping_voice',
  REVIEW_TEXT: 'review_text',
  FORKING: 'forking',
  CARD: 'card',
});

export const DUMP_LIMIT_MS = 90_000;
export const PRESET_IDS = Object.freeze(['free', 'plan', 'decision', 'talk']);

const TRANSITIONS = Object.freeze({
  idle: ['dumping_text', 'dumping_voice', 'card'],
  dumping_text: ['review_text', 'idle'],
  dumping_voice: ['review_text', 'dumping_text', 'idle'],
  review_text: ['forking', 'idle'],
  forking: ['card', 'review_text', 'idle'],
  card: ['idle'],
});

export function canTransition(from, to) {
  return Boolean(TRANSITIONS[from] && TRANSITIONS[from].includes(to));
}

export class SessionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SessionError';
    this.code = code;
  }
}

export function createSessionEngine({ now = () => Date.now(), limitMs = DUMP_LIMIT_MS, onChange } = {}) {
  let state = STATES.IDLE;
  let preset = 'free';
  let startedAt = null;
  let text = '';
  let fallback = null;
  let expired = false;

  const snapshot = () => ({
    state,
    preset,
    text,
    fallback,
    expired,
    remainingMs: remainingMs(),
  });

  function emit(event) {
    if (typeof onChange === 'function') onChange({ ...snapshot(), event });
  }

  function go(to, event) {
    if (!canTransition(state, to)) {
      throw new SessionError('BAD_TRANSITION', `${state} 에서 ${to} 로 갈 수 없습니다.`);
    }
    state = to;
    emit(event || to);
  }

  function remainingMs() {
    if (startedAt == null) return limitMs;
    if (state !== STATES.DUMPING_TEXT && state !== STATES.DUMPING_VOICE) return expired ? 0 : limitMs;
    return Math.max(0, limitMs - (now() - startedAt));
  }

  return {
    get state() { return state; },
    get preset() { return preset; },
    get text() { return text; },
    get fallback() { return fallback; },
    snapshot,
    remainingMs,

    setPreset(id) {
      if (!PRESET_IDS.includes(id)) throw new SessionError('BAD_PRESET', '없는 상황입니다.');
      if (state !== STATES.IDLE) throw new SessionError('BAD_TRANSITION', '생각을 시작한 뒤에는 상황을 바꾸지 않습니다.');
      preset = id;
      emit('preset');
    },

    startText() {
      text = '';
      fallback = null;
      expired = false;
      startedAt = now();
      go(STATES.DUMPING_TEXT);
    },

    startVoice() {
      text = '';
      fallback = null;
      expired = false;
      startedAt = now();
      go(STATES.DUMPING_VOICE);
    },

    // 음성 인식기가 실제로 듣기 시작한 순간 90초를 다시 잡는다(권한 창, 가용성 확인 대기 시간을 깎지 않는다).
    markListeningStart() {
      if (state !== STATES.DUMPING_VOICE || expired) return false;
      startedAt = now();
      emit('listening');
      return true;
    },

    // 글로 적는 중 입력을 메모리에만 보관한다.
    updateText(value) {
      if (state !== STATES.DUMPING_TEXT && state !== STATES.REVIEW_TEXT) return;
      text = String(value ?? '');
    },

    // 글 입력을 마치고 확인 칸으로 넘긴다.
    submitText(value) {
      if (state !== STATES.DUMPING_TEXT) throw new SessionError('BAD_TRANSITION', '글로 적는 중이 아닙니다.');
      if (value !== undefined) text = String(value ?? '');
      // 음성에서 넘어온 글이면 폴백 안내는 적기 화면에서 이미 보였으니 확인 칸에서는 다시 띄우지 않는다.
      fallback = null;
      go(STATES.REVIEW_TEXT, 'submitted');
    },

    // 음성이 정상 종료되거나 오류로 끊긴 뒤, 모인 전사를 그대로 확인 칸에 넘긴다.
    finishVoice(transcript, { fallbackReason = null } = {}) {
      if (state !== STATES.DUMPING_VOICE) throw new SessionError('BAD_TRANSITION', '말하는 중이 아닙니다.');
      text = String(transcript ?? '');
      fallback = fallbackReason;
      go(STATES.REVIEW_TEXT, fallbackReason ? 'voice_fallback' : 'voice_done');
    },

    // 음성에서 글로 넘어간다(마이크 권한 꺼짐, 미지원 브라우저, 조용한 자리, 인식 끊김, 사용자가 직접 고름).
    // 모인 전사를 글 칸에 그대로 넘기고 글 정리 90초를 새로 잰다. 음성 90초가 이미 끝났으면 확인 칸으로 간다.
    switchToText(transcript, { fallbackReason = null } = {}) {
      if (state !== STATES.DUMPING_VOICE) throw new SessionError('BAD_TRANSITION', '말하는 중이 아닙니다.');
      text = String(transcript ?? '');
      fallback = fallbackReason;
      if (expired) {
        go(STATES.REVIEW_TEXT, fallbackReason ? 'voice_fallback' : 'voice_done');
        return;
      }
      startedAt = now();
      go(STATES.DUMPING_TEXT, 'voice_to_text');
    },

    // 90초 만료 확인. 글 모드는 바로 확인 칸으로, 음성 모드는 'voice_expired'를 알려 정상 종료(400ms 대기)를 시키게 한다.
    tick() {
      if (state !== STATES.DUMPING_TEXT && state !== STATES.DUMPING_VOICE) return { expired: false, remainingMs: remainingMs() };
      const left = remainingMs();
      if (left > 0 || expired) return { expired: false, remainingMs: left };
      expired = true;
      if (state === STATES.DUMPING_TEXT) {
        fallback = null;
        go(STATES.REVIEW_TEXT, 'text_expired');
        return { expired: true, mode: 'text', remainingMs: 0 };
      }
      emit('voice_expired');
      return { expired: true, mode: 'voice', remainingMs: 0 };
    },

    requestQuestions(value) {
      if (state !== STATES.REVIEW_TEXT) throw new SessionError('BAD_TRANSITION', '확인 칸에서만 질문을 받을 수 있습니다.');
      if (value !== undefined) text = String(value ?? '');
      if (!text.trim()) throw new SessionError('EMPTY_TEXT', '적힌 내용이 없습니다.');
      go(STATES.FORKING);
    },

    backToReview() {
      if (state !== STATES.FORKING) throw new SessionError('BAD_TRANSITION', '갈림길 질문 화면에서만 확인 칸으로 돌아갑니다.');
      go(STATES.REVIEW_TEXT, 'back');
    },

    completeCard() {
      if (state !== STATES.FORKING) throw new SessionError('BAD_TRANSITION', '갈림길 질문을 마친 뒤에만 카드를 만듭니다.');
      go(STATES.CARD);
    },

    restoreCard() {
      if (state !== STATES.IDLE) throw new SessionError('BAD_TRANSITION', '처음 화면에서만 저장한 카드를 엽니다.');
      go(STATES.CARD, 'restored');
    },

    reset() {
      state = STATES.IDLE;
      text = '';
      fallback = null;
      expired = false;
      startedAt = null;
      emit('reset');
    },
  };
}
