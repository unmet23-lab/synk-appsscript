// Deterministic hotel front cinema pilot state machine. No DOM, no timers: the app feeds it
// clip events, prop touches, room picks and recognised speech, and renders snapshot().

export const PHASES = Object.freeze([
  'title',
  'orient_speak',
  'orient_bell',
  'orient_handover',
  'guest_speak',
  'guest_passport',
  'guest_pms',
  'guest_encoder',
  'guest_voice',
  'guest_happy',
  'complete'
]);

// Which clip plays in each phase, and whether the stage should hold it (last frame) or loop it.
export const PHASE_CLIP = Object.freeze({
  title: { clip: null, poster: 'eunjeong' },
  orient_speak: { clip: 'c01_orient', poster: 'eunjeong' },
  orient_bell: { clip: 'c01_orient', poster: 'eunjeong', hold: true },
  orient_handover: { clip: 'c02_handover', poster: 'eunjeong' },
  guest_speak: { clip: 'c03_junho_in', poster: 'junho' },
  guest_passport: { clip: 'c03b_junho_listen', poster: 'junho' },
  guest_pms: { clip: 'c03b_junho_listen', poster: 'junho' },
  guest_encoder: { clip: 'c03b_junho_listen', poster: 'junho' },
  guest_voice: { clip: 'c03b_junho_listen', poster: 'junho' },
  guest_happy: { clip: 'c04_junho_happy', poster: 'junho' },
  complete: { clip: 'c04_junho_happy', poster: 'junho', hold: true }
});

// After this share of c01 the bell starts glowing; touching it earlier still works.
export const BELL_HINT_RATIO = 0.55;

const DEFAULT_KEYWORDS = [
  '802', '팔공이', '팔백이', '조용', '고층', '안쪽', '키', '카드', '체크인', '객실', '방', '안내',
  '준비', '김준호', '손님', '고객님', '안녕하세요', '회의', '편안', '감사'
];

// Phrases the speech model is known to invent from silence or room noise.
const HALLUCINATIONS = [
  '시청해주셔서감사합니다', '시청해주셔서고맙습니다', '구독과좋아요', '구독좋아요', 'mbc뉴스', 'kbs뉴스', '자막제공', '자막by'
];

export function normalizeSpeech(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|♪/g, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DIGIT_KO = ['공', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];

/** Ways a three digit room number is read aloud: 802 -> 802, 팔공이, 팔백이. */
export function roomReadings(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length !== 3) return [d].filter(Boolean);
  const [h, t, o] = d.split('').map(Number);
  const byDigit = d.split('').map((x) => DIGIT_KO[Number(x)]).join('');
  const hundred = (h === 1 ? '' : DIGIT_KO[h]) + '백';
  const tens = t === 0 ? '' : (t === 1 ? '' : DIGIT_KO[t]) + '십';
  const ones = o === 0 ? '' : DIGIT_KO[o];
  return [...new Set([d, byDigit, hundred + tens + ones])];
}

/** Decide whether recognised Korean speech is a check-in handover. Lenient by design: any keyword,
 * or at least `minHangul` Hangul syllables of real speech, counts. Empty input and noise fail, and so
 * does naming another room without the assigned one ('wrong-room'). */
export function matchVoiceCheckin(text, {
  keywords = DEFAULT_KEYWORDS,
  minHangul = 4,
  assignedRoom = '802',
  wrongRooms = ['604', '701', '805']
} = {}) {
  const display = normalizeSpeech(text);
  const compact = display.replace(/\s+/g, '');
  if (!compact) return { matched: false, reason: 'empty', text: '', hits: [] };
  if (HALLUCINATIONS.some((h) => compact.includes(h)) && compact.length <= 24) {
    return { matched: false, reason: 'noise', text: display, hits: [] };
  }
  const assignedSaid = roomReadings(assignedRoom).some((r) => compact.includes(r));
  if (!assignedSaid) {
    const otherDigits = (compact.match(/(?<!\d)\d{3}(?!\d)/g) || []).some((n) => n !== String(assignedRoom));
    const otherSpoken = wrongRooms.flatMap(roomReadings).some((r) => /\D/.test(r) && compact.includes(r));
    if (otherDigits || otherSpoken) return { matched: false, reason: 'wrong-room', text: display, hits: [] };
  }
  const hits = keywords.filter((k) => compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, reason: 'keyword', text: display, hits };
  const hangul = (compact.match(/[가-힣]/g) || []).length;
  // One syllable repeated ("아아아아", "음음음음") is a filler, not speech.
  const distinct = new Set(compact.match(/[가-힣]/g) || []).size;
  if (hangul >= minHangul && distinct >= 2) return { matched: true, reason: 'speech', text: display, hits };
  return { matched: false, reason: 'noise', text: display, hits };
}

export function createCinemaState(pilot = {}) {
  const rooms = (pilot.rooms || []).map((r) => ({ ...r }));
  const correctRoom = rooms.find((r) => r.correct)?.no || '802';
  const voiceOptions = {
    keywords: pilot.voice?.keywords || DEFAULT_KEYWORDS,
    minHangul: pilot.voice?.minHangul || 4,
    wrongRooms: rooms.filter((r) => r.no !== correctRoom).map((r) => r.no)
  };

  let s;
  function fresh() {
    s = {
      phase: 'title',
      clipProgress: 0,
      passportOpen: false,
      passportChecked: false,
      pmsOpen: false,
      roomHint: null,
      assignedRoom: null,
      voiceText: '',
      voiceHint: null,
      method: null,
      steps: 0
    };
  }
  fresh();

  function go(phase) {
    s.phase = phase;
    s.clipProgress = 0;
    s.steps += 1;
    return snapshot();
  }

  function activeProp() {
    switch (s.phase) {
      case 'orient_speak': return s.clipProgress >= BELL_HINT_RATIO ? 'bell' : null;
      case 'orient_bell': return 'bell';
      case 'guest_passport': return s.passportOpen ? 'pms' : 'passport';
      case 'guest_pms': return 'pms';
      case 'guest_encoder': return 'encoder';
      default: return null;
    }
  }

  function interactiveProps() {
    switch (s.phase) {
      case 'orient_speak':
      case 'orient_bell': return ['bell'];
      case 'guest_speak': return ['passport'];
      case 'guest_passport': return s.passportOpen ? ['passport', 'pms'] : ['passport'];
      case 'guest_pms': return ['pms'];
      case 'guest_encoder': return ['encoder'];
      default: return [];
    }
  }

  function snapshot() {
    const media = PHASE_CLIP[s.phase];
    return {
      phase: s.phase,
      interactiveProps: interactiveProps(),
      clip: media.clip,
      clipHold: Boolean(media.hold),
      clipLoop: Boolean(media.clip && pilot.clips?.[media.clip]?.loop),
      poster: media.poster,
      activeProp: activeProp(),
      passportOpen: s.passportOpen,
      passportChecked: s.passportChecked,
      pmsOpen: s.phase === 'guest_pms' && s.pmsOpen,
      roomHint: s.roomHint,
      assignedRoom: s.assignedRoom,
      voiceText: s.voiceText,
      voiceHint: s.voiceHint,
      method: s.method,
      rooms: rooms.map((r) => ({ ...r })),
      steps: s.steps
    };
  }

  const result = (ok, extra = {}) => ({ ok, ...extra, snapshot: snapshot() });

  function start() {
    if (s.phase !== 'title') return result(false);
    go('orient_speak');
    return result(true);
  }

  function clipProgress(clip, ratio) {
    if (PHASE_CLIP[s.phase].clip !== clip || PHASE_CLIP[s.phase].hold) return snapshot();
    s.clipProgress = Math.max(s.clipProgress, Math.min(1, Number(ratio) || 0));
    return snapshot();
  }

  /** A clip finished (or its safety timer fired). Stale clip names are ignored. */
  function clipEnded(clip) {
    if (PHASE_CLIP[s.phase].clip !== clip) return result(false);
    switch (s.phase) {
      case 'orient_speak': go('orient_bell'); return result(true);
      case 'orient_handover': go('guest_speak'); return result(true);
      case 'guest_speak': go('guest_passport'); return result(true);
      case 'guest_happy': go('complete'); return result(true);
      default: return result(false);
    }
  }

  function openPassport() {
    s.passportOpen = true;
    return result(true, { opened: 'passport' });
  }

  function confirmPassport() {
    if (s.phase !== 'guest_passport') return result(false);
    s.passportOpen = false;
    s.passportChecked = true;
    go('guest_pms');
    return result(true);
  }

  function openPms() {
    s.pmsOpen = true;
    s.roomHint = null;
    return result(true, { opened: 'pms' });
  }

  function triggerProp(propId) {
    switch (propId) {
      case 'bell':
        if (s.phase === 'orient_speak' || s.phase === 'orient_bell') {
          go('orient_handover');
          return result(true, { sound: 'bell' });
        }
        return result(false, { sound: 'bell' });
      case 'passport':
        if (s.phase === 'guest_speak') {
          // The guest already set the passport down; skipping the rest of the line is fine.
          go('guest_passport');
          return openPassport();
        }
        if (s.phase === 'guest_passport') return openPassport();
        return result(false);
      case 'pms':
        if (s.phase === 'guest_passport') {
          if (!s.passportOpen) return result(false, { hint: 'passport' });
          confirmPassport();
          return openPms();
        }
        if (s.phase === 'guest_pms') return openPms();
        return result(false);
      case 'encoder':
        if (s.phase === 'guest_encoder') {
          go('guest_voice');
          return result(true, { sound: 'encode' });
        }
        return result(false);
      default:
        return result(false);
    }
  }

  function closePms() {
    s.pmsOpen = false;
    return snapshot();
  }

  function selectRoom(no) {
    if (s.phase !== 'guest_pms') return result(false);
    const room = rooms.find((r) => r.no === String(no));
    if (!room) return result(false);
    if (room.no !== correctRoom) {
      s.roomHint = { no: room.no, text: room.reason };
      return result(false, { hint: room.reason, room: room.no });
    }
    s.roomHint = null;
    s.pmsOpen = false;
    s.assignedRoom = room.no;
    go('guest_encoder');
    return result(true, { room: room.no });
  }

  function submitVoice(text) {
    if (s.phase !== 'guest_voice') return result(false, { match: matchVoiceCheckin('') });
    const match = matchVoiceCheckin(text, { ...voiceOptions, assignedRoom: s.assignedRoom || correctRoom });
    if (!match.matched) {
      s.voiceHint = match.reason;
      return result(false, { match });
    }
    s.voiceText = match.text;
    s.voiceHint = null;
    s.method = 'voice';
    go('guest_happy');
    return result(true, { match });
  }

  function skipVoice() {
    if (s.phase !== 'guest_voice') return result(false);
    s.voiceText = '';
    s.voiceHint = null;
    s.method = 'key';
    go('guest_happy');
    return result(true);
  }

  function reset() {
    fresh();
    return snapshot();
  }

  return {
    snapshot,
    start,
    clipProgress,
    clipEnded,
    triggerProp,
    confirmPassport,
    closePassport: confirmPassport,
    closePms,
    selectRoom,
    submitVoice,
    skipVoice,
    reset
  };
}
