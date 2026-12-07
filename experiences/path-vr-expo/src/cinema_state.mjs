// Deterministic hotel front cinema shift: orientation, three live-action guests, a debrief.
// No DOM and no timers: the app feeds clip events, prop touches, room picks and recognised speech,
// and an injectable clock (options.now) measures each guest's time, so everything is testable in Node.

export const PHASES = Object.freeze([
  'title',
  'orient_speak', 'orient_bell', 'orient_handover',
  'g1_speak', 'g1_passport', 'g1_pms', 'g1_encoder', 'g1_voice', 'g1_happy',
  'g2_speak', 'g2_apology', 'g2_pms', 'g2_encoder', 'g2_voice', 'g2_happy', 'g2_cold',
  'g3_speak', 'g3_vipcard', 'g3_pms', 'g3_encoder', 'g3_voice', 'g3_happy',
  'debrief_speak', 'complete'
]);

// guest: which guest the phase belongs to; step: what the phase asks of the visitor.
export const PHASE_INFO = Object.freeze({
  title: { clip: null, poster: 'eunjeong' },
  orient_speak: { clip: 'c01_orient', poster: 'eunjeong' },
  orient_bell: { clip: 'c01_orient', poster: 'eunjeong', hold: true },
  orient_handover: { clip: 'c02_handover', poster: 'eunjeong' },
  g1_speak: { guest: 'g1', step: 'speak', clip: 'c03_junho_in', poster: 'junho' },
  g1_passport: { guest: 'g1', step: 'id', clip: 'c03b_junho_listen', poster: 'junho' },
  g1_pms: { guest: 'g1', step: 'pms', clip: 'c03b_junho_listen', poster: 'junho' },
  g1_encoder: { guest: 'g1', step: 'encoder', clip: 'c03b_junho_listen', poster: 'junho' },
  g1_voice: { guest: 'g1', step: 'voice', clip: 'c03b_junho_listen', poster: 'junho' },
  g1_happy: { guest: 'g1', step: 'end', clip: 'c04_junho_happy', poster: 'junho' },
  g2_speak: { guest: 'g2', step: 'speak', clip: 'g2_in', poster: 'taejun' },
  g2_apology: { guest: 'g2', step: 'apology', clip: 'g2_listen', poster: 'taejun' },
  g2_pms: { guest: 'g2', step: 'pms', clip: 'g2_listen', poster: 'taejun' },
  g2_encoder: { guest: 'g2', step: 'encoder', clip: 'g2_listen', poster: 'taejun' },
  g2_voice: { guest: 'g2', step: 'voice', clip: 'g2_listen', poster: 'taejun' },
  g2_happy: { guest: 'g2', step: 'end', clip: 'g2_happy', poster: 'taejun' },
  g2_cold: { guest: 'g2', step: 'end', clip: 'g2_cold', poster: 'taejun' },
  g3_speak: { guest: 'g3', step: 'speak', clip: 'g3_in', poster: 'seojin' },
  g3_vipcard: { guest: 'g3', step: 'id', clip: 'g3_listen', poster: 'seojin' },
  g3_pms: { guest: 'g3', step: 'pms', clip: 'g3_listen', poster: 'seojin' },
  g3_encoder: { guest: 'g3', step: 'encoder', clip: 'g3_listen', poster: 'seojin' },
  g3_voice: { guest: 'g3', step: 'voice', clip: 'g3_listen', poster: 'seojin' },
  g3_happy: { guest: 'g3', step: 'end', clip: 'g3_happy', poster: 'seojin' },
  debrief_speak: { clip: 'c05_debrief', poster: 'eunjeong' },
  complete: { clip: 'c05_debrief', poster: 'eunjeong', hold: true }
});

export const GUEST_ORDER = Object.freeze(['g1', 'g2', 'g3']);
const STEP_PHASE = Object.freeze({
  g1: { speak: 'g1_speak', id: 'g1_passport', pms: 'g1_pms', encoder: 'g1_encoder', voice: 'g1_voice' },
  g2: { speak: 'g2_speak', apology: 'g2_apology', pms: 'g2_pms', encoder: 'g2_encoder', voice: 'g2_voice' },
  g3: { speak: 'g3_speak', id: 'g3_vipcard', pms: 'g3_pms', encoder: 'g3_encoder', voice: 'g3_voice' }
});
// Steps where the guest stands waiting on the visitor (patience runs, interruptions may play).
export const WAITING_STEPS = Object.freeze(['id', 'apology', 'pms', 'encoder', 'voice']);

// After this share of c01 the bell starts glowing; touching it earlier still works.
export const BELL_HINT_RATIO = 0.55;

export const MODES = Object.freeze({
  standard: { label: '기본 근무', patienceSec: 22, phone: false },
  rush: { label: '러시아워', patienceSec: 13, phone: true }
});

const DEFAULT_KEYWORDS = [
  '802', '팔공이', '팔백이', '조용', '고층', '안쪽', '키', '카드', '체크인', '객실', '방', '안내',
  '준비', '김준호', '손님', '고객님', '안녕하세요', '회의', '편안', '감사'
];

export const APOLOGY_KEYWORDS = Object.freeze([
  '죄송', '사과', '불편', '미안', '놀라', '유감', '양해', '실망', '죄송합니다', '죄송해요'
]);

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
const UNIT_KO = ['', '십', '백', '천'];

/** Sino-Korean reading of 1..9999: 802 -> 팔백이, 1102 -> 천백이. */
function sinoNumber(digits) {
  const n = digits.replace(/^0+/, '');
  let out = '';
  for (let i = 0; i < n.length; i++) {
    const d = Number(n[i]);
    const unit = UNIT_KO[n.length - 1 - i];
    if (d === 0) continue;
    out += (d === 1 && unit ? '' : DIGIT_KO[d]) + unit;
  }
  return out;
}

/** Ways a room number is read aloud: 802 -> 802, 팔공이, 팔백이; 1102 -> 1102, 일일공이, 천백이. */
export function roomReadings(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length < 3 || d.length > 4) return [d].filter(Boolean);
  const byDigit = d.split('').map((x) => DIGIT_KO[Number(x)]).join('');
  return [...new Set([d, byDigit, sinoNumber(d)])];
}

function speechBasics(text) {
  const display = normalizeSpeech(text);
  const compact = display.replace(/\s+/g, '');
  if (!compact) return { fail: { matched: false, reason: 'empty', text: '', hits: [] } };
  if (HALLUCINATIONS.some((h) => compact.includes(h)) && compact.length <= 24) {
    return { fail: { matched: false, reason: 'noise', text: display, hits: [] } };
  }
  const syllables = compact.match(/[가-힣]/g) || [];
  return { display, compact, hangul: syllables.length, distinct: new Set(syllables).size };
}

/** Decide whether recognised Korean speech is a check-in handover. Lenient by design: any keyword,
 * or at least `minHangul` Hangul syllables of real speech, counts. Empty input and noise fail, and so
 * does naming another room without the assigned one ('wrong-room'). The assigned room is dynamic
 * (802, 901, 704, 1102 ...). */
export function matchVoiceCheckin(text, {
  keywords = DEFAULT_KEYWORDS,
  minHangul = 4,
  assignedRoom = '802',
  wrongRooms = ['604', '701', '805']
} = {}) {
  const b = speechBasics(text);
  if (b.fail) return b.fail;
  const { display, compact } = b;
  const assigned = String(assignedRoom);
  const assignedSaid = roomReadings(assigned).some((r) => compact.includes(r));
  if (!assignedSaid) {
    const displayNoTime = normalizeSpeech(String(text ?? '').replace(/(?<!\d)\d{1,2}\s*:\s*\d{2}(?!\d)/g, ' '));
    const otherDigits = (displayNoTime.match(/(?<!\d)\d{3,4}(?!\d)/g) || []).some((n) => n !== assigned);
    const otherSpoken = wrongRooms.filter((r) => String(r) !== assigned).flatMap(roomReadings)
      .some((r) => /\D/.test(r) && compact.includes(r));
    if (otherDigits || otherSpoken) return { matched: false, reason: 'wrong-room', text: display, hits: [] };
  }
  const keyList = [...new Set([...keywords, ...roomReadings(assigned)])];
  const hits = keyList.filter((k) => compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, reason: 'keyword', text: display, hits };
  // One syllable repeated ("아아아아", "음음음음") is a filler, not speech.
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, reason: 'speech', text: display, hits };
  return { matched: false, reason: 'noise', text: display, hits };
}

/** Park Taejun's apology step: apology, empathy or an immediate fix sounds 'warm'; other real speech is
 * 'brief'; silence and noise fail. */
export function matchApologySpeech(text, { keywords = APOLOGY_KEYWORDS, minHangul = 4 } = {}) {
  const b = speechBasics(text);
  if (b.fail) return { ...b.fail, quality: null };
  const hits = keywords.filter((k) => b.compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, quality: 'warm', reason: 'keyword', text: b.display, hits };
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, quality: 'brief', reason: 'speech', text: b.display, hits };
  return { matched: false, quality: null, reason: 'noise', text: b.display, hits };
}

export function createCinemaState(pilot = {}, { now = () => Date.now() } = {}) {
  const guests = Object.fromEntries((pilot.guests || []).map((g) => [g.id, g]));
  const modes = { ...MODES, ...(pilot.modes || {}) };
  const badgeLabels = pilot.badges || {};
  const commonKeywords = pilot.voice?.keywords || DEFAULT_KEYWORDS;
  const minHangul = pilot.voice?.minHangul || 4;
  const apologyKeywords = pilot.apology?.keywords || APOLOGY_KEYWORDS;

  let s;
  function freshGuest() {
    return {
      startedAt: null,
      endedAt: null,
      waitStart: null,
      impatientShown: false,
      hadDelay: false,
      misassigned: false,
      assignedRoom: null,
      method: null,
      apology: null,
      perks: {},
      perkHintShown: false,
      spokenLines: [],
      outcome: null
    };
  }
  function fresh(mode = s?.mode || 'standard') {
    s = {
      phase: 'title',
      mode: modes[mode] ? mode : 'standard',
      clipProgress: 0,
      idOpen: false,
      pmsOpen: false,
      roomHint: null,
      voiceHint: null,
      interrupt: null,
      impatientCount: 0,
      badges: [],
      shiftStart: null,
      shiftEnd: null,
      g: { g1: freshGuest(), g2: freshGuest(), g3: freshGuest() },
      steps: 0
    };
  }
  fresh('standard');

  const info = () => PHASE_INFO[s.phase];
  const guestId = () => info().guest || null;
  const guest = () => (guestId() ? guests[guestId()] : null);
  const rec = () => (guestId() ? s.g[guestId()] : null);
  const step = () => info().step || null;

  function award(id) {
    if (!s.badges.includes(id)) s.badges.push(id);
  }

  function go(phase) {
    s.phase = phase;
    s.clipProgress = 0;
    s.steps += 1;
    s.idOpen = false;
    s.pmsOpen = false;
    s.roomHint = null;
    s.voiceHint = null;
    const cur = PHASE_INFO[phase];
    // Interruptions belong to the waiting loop; a new spoken clip replaces them.
    if (!WAITING_STEPS.includes(cur.step)) s.interrupt = null;
    const r = cur.guest ? s.g[cur.guest] : null;
    if (r) {
      if (cur.step === 'speak' && r.startedAt === null) r.startedAt = now();
      if (WAITING_STEPS.includes(cur.step) && r.waitStart === null) r.waitStart = now();
      if (cur.step === 'end' && r.endedAt === null) {
        r.endedAt = now();
        r.outcome = phase.endsWith('_cold') ? 'cold' : 'happy';
        guestBadges(cur.guest, r);
      }
    }
    if (phase === 'orient_speak' && s.shiftStart === null) s.shiftStart = now();
    if (phase === 'complete') {
      s.shiftEnd = now();
      if (s.mode === 'rush') award('rushDone');
    }
    return snapshot();
  }

  function guestBadges(id, r) {
    if (id === 'g1') {
      if (!r.hadDelay && !r.misassigned) award('fastFirst');
      if (r.misassigned && r.assignedRoom === '802') award('calmFix');
    }
    if (id === 'g2' && r.outcome === 'happy') award('claimCalm');
    if (id === 'g3' && r.assignedRoom === '1102' && r.perks.breakfast && r.perks.lateCheckout) award('vipDetail');
  }

  function currentRooms() {
    return (guest()?.rooms || []).map((r) => ({ ...r }));
  }

  function activeProp() {
    switch (step()) {
      case 'id': return s.idOpen ? 'pms' : 'passport';
      case 'pms': return 'pms';
      case 'encoder': return 'encoder';
      default:
        if (s.phase === 'orient_speak') return s.clipProgress >= BELL_HINT_RATIO ? 'bell' : null;
        if (s.phase === 'orient_bell') return 'bell';
        return null;
    }
  }

  function interactiveProps() {
    if (s.phase === 'orient_speak' || s.phase === 'orient_bell') return ['bell'];
    const g = guest();
    switch (step()) {
      case 'speak': return g?.idCard ? ['passport'] : [];
      case 'id': return s.idOpen ? ['passport', 'pms'] : ['passport'];
      case 'pms': return ['pms'];
      case 'encoder': return ['encoder'];
      default: return [];
    }
  }

  function voiceKind() {
    if (step() === 'apology') return 'apology';
    if (step() === 'voice') return 'checkin';
    return null;
  }

  function patience() {
    const r = rec();
    if (!r || !WAITING_STEPS.includes(step()) || r.waitStart === null) return { ratio: 0, waiting: false };
    const limit = (modes[s.mode]?.patienceSec || 22) * 1000;
    return { ratio: Math.max(0, Math.min(1, (now() - r.waitStart) / limit)), waiting: true };
  }

  function snapshot() {
    const media = info();
    const clip = s.interrupt || media.clip;
    const g = guest();
    const r = rec();
    const kind = voiceKind();
    const assigned = r?.assignedRoom || null;
    return {
      phase: s.phase,
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      guestId: guestId(),
      guestIndex: guestId() ? GUEST_ORDER.indexOf(guestId()) + 1 : 0,
      guestCount: GUEST_ORDER.length,
      guestName: g?.name || '',
      step: step(),
      interactiveProps: interactiveProps(),
      clip,
      interrupt: s.interrupt,
      clipHold: !s.interrupt && Boolean(media.hold),
      clipLoop: Boolean(clip && pilot.clips?.[clip]?.loop),
      poster: (clip && pilot.clips?.[clip]?.poster) || media.poster,
      activeProp: activeProp(),
      idCard: g?.idCard || null,
      idOpen: s.idOpen,
      passportOpen: s.idOpen,
      pmsOpen: step() === 'pms' && s.pmsOpen,
      rooms: currentRooms(),
      roomHint: s.roomHint,
      perkOptions: (g?.perks || []).map((p) => ({ ...p, on: Boolean(r?.perks[p.id]) })),
      perks: { ...(r?.perks || {}) },
      assignedRoom: assigned,
      voiceKind: kind,
      voicePrompt: kind === 'apology' ? g.apologyPrompt : kind === 'checkin' ? (assigned ? `${assigned}호 안내를 직접 말씀해 주세요` : g.voicePrompt) : '',
      voiceSkipLabel: kind === 'apology' ? g.apologySkip : kind === 'checkin' ? g.voiceSkip : '',
      voiceHint: s.voiceHint,
      voiceText: r?.spokenLines[r.spokenLines.length - 1] || '',
      method: r?.method || null,
      impatientCount: s.impatientCount,
      badges: [...s.badges],
      steps: s.steps
    };
  }

  const result = (ok, extra = {}) => ({ ok, ...extra, snapshot: snapshot() });

  function setMode(mode) {
    if (s.phase !== 'title' || !modes[mode]) return result(false);
    s.mode = mode;
    return result(true);
  }

  function start(mode) {
    if (s.phase !== 'title') return result(false);
    if (mode) setMode(mode);
    go('orient_speak');
    return result(true);
  }

  function clipProgress(clip, ratio) {
    if (s.interrupt || info().clip !== clip || info().hold) return snapshot();
    s.clipProgress = Math.max(s.clipProgress, Math.min(1, Number(ratio) || 0));
    return snapshot();
  }

  /** A clip finished (or its safety timer fired). Stale clip names are ignored. */
  function clipEnded(clip) {
    if (s.interrupt && clip === s.interrupt) {
      // Back to the guest's quiet waiting loop; everything the visitor did is kept.
      s.interrupt = null;
      return result(true, { resumed: true });
    }
    if (info().clip !== clip || s.interrupt) return result(false);
    switch (s.phase) {
      case 'orient_speak': go('orient_bell'); return result(true);
      case 'orient_handover': go('g1_speak'); return result(true);
      case 'g1_speak': go('g1_passport'); return result(true);
      case 'g1_happy': go('g2_speak'); return result(true);
      case 'g2_speak': go('g2_apology'); return result(true);
      case 'g2_happy':
      case 'g2_cold': go('g3_speak'); return result(true);
      case 'g3_speak': go('g3_vipcard'); return result(true);
      case 'g3_happy': go('debrief_speak'); return result(true);
      case 'debrief_speak': go('complete'); return result(true);
      default: return result(false);
    }
  }

  /** The waiting guest presses the visitor once (g1, g2). Returns the clip to play, or ok=false. */
  function triggerImpatience() {
    const id = guestId();
    const g = guest();
    const r = rec();
    if (!g?.clips?.impatient || !WAITING_STEPS.includes(step()) || r.impatientShown || s.interrupt) return result(false);
    r.impatientShown = true;
    r.hadDelay = true;
    r.waitStart = now();
    s.impatientCount += 1;
    s.interrupt = g.clips.impatient;
    return result(true, { clip: s.interrupt, guest: id });
  }

  function openId() {
    s.idOpen = true;
    return result(true, { opened: guest()?.idCard?.kind || 'passport' });
  }

  function confirmId() {
    if (step() !== 'id') return result(false);
    go(STEP_PHASE[guestId()].pms);
    return result(true);
  }

  function openPms() {
    s.pmsOpen = true;
    s.roomHint = null;
    return result(true, { opened: 'pms' });
  }

  function triggerProp(propId) {
    const id = guestId();
    switch (propId) {
      case 'bell':
        if (s.phase === 'orient_speak' || s.phase === 'orient_bell') {
          go('orient_handover');
          return result(true, { sound: 'bell' });
        }
        return result(false, { sound: 'bell' });
      case 'passport':
        if (step() === 'speak' && guest()?.idCard) {
          // The guest already set the card down; skipping the rest of the line is fine.
          go(STEP_PHASE[id].id);
          return openId();
        }
        if (step() === 'id') return openId();
        return result(false);
      case 'pms':
        if (step() === 'id') {
          if (!s.idOpen) return result(false, { hint: guest().idCard.kind });
          confirmId();
          return openPms();
        }
        if (step() === 'pms') return openPms();
        return result(false);
      case 'encoder':
        if (step() === 'encoder') {
          go(STEP_PHASE[id].voice);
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

  function togglePerk(perkId, on) {
    const g = guest();
    if (step() !== 'pms' || !g?.perks?.some((p) => p.id === perkId)) return result(false);
    const r = rec();
    r.perks[perkId] = on === undefined ? !r.perks[perkId] : Boolean(on);
    if (s.roomHint?.perk && g.perks.every((p) => r.perks[p.id])) s.roomHint = null;
    return result(true, { perk: perkId, on: r.perks[perkId] });
  }

  function selectRoom(no) {
    if (step() !== 'pms') return result(false);
    const g = guest();
    const r = rec();
    const room = (g.rooms || []).find((x) => x.no === String(no));
    if (!room) return result(false);
    if (room.warn) {
      // The guest notices and asks back on film; the panel stays open to fix it.
      r.misassigned = true;
      s.roomHint = { no: room.no, text: room.reason };
      if (g.clips?.warn) s.interrupt = g.clips.warn;
      return result(false, { hint: room.reason, room: room.no, warn: true, clip: s.interrupt });
    }
    if (!room.correct) {
      s.roomHint = { no: room.no, text: room.reason };
      return result(false, { hint: room.reason, room: room.no });
    }
    const missing = (g.perks || []).filter((p) => !r.perks[p.id]);
    if (missing.length) {
      r.perkHintShown = true;
      s.roomHint = { no: room.no, text: g.perkHint, perk: true };
      return result(false, { hint: g.perkHint, room: room.no, perks: missing.map((p) => p.id) });
    }
    r.assignedRoom = room.no;
    if (s.interrupt && s.interrupt === g.clips?.warn) s.interrupt = null;
    go(STEP_PHASE[guestId()].encoder);
    return result(true, { room: room.no, upgrade: Boolean(room.upgrade) });
  }

  function finishGuest() {
    const id = guestId();
    const r = rec();
    if (id === 'g2') {
      const warm = r.apology === 'warm';
      return go(warm && (r.assignedRoom === '901' || !r.hadDelay) ? 'g2_happy' : 'g2_cold');
    }
    return go(`${id}_happy`);
  }

  function submitVoice(text) {
    const kind = voiceKind();
    const r = rec();
    if (kind === 'apology') {
      const match = matchApologySpeech(text, { keywords: apologyKeywords, minHangul });
      if (!match.matched) {
        s.voiceHint = match.reason;
        return result(false, { match });
      }
      r.apology = match.quality;
      r.spokenLines.push(match.text);
      award('ownVoice');
      go(STEP_PHASE[guestId()].pms);
      return result(true, { match });
    }
    if (kind !== 'checkin') return result(false, { match: matchVoiceCheckin('') });
    const g = guest();
    const assigned = r.assignedRoom;
    const match = matchVoiceCheckin(text, {
      keywords: [...commonKeywords, ...(g.keywords || [])],
      minHangul,
      assignedRoom: assigned,
      wrongRooms: (g.rooms || []).map((x) => x.no).filter((no) => no !== assigned)
    });
    if (!match.matched) {
      s.voiceHint = match.reason;
      return result(false, { match });
    }
    r.spokenLines.push(match.text);
    r.method = 'voice';
    award('ownVoice');
    finishGuest();
    return result(true, { match });
  }

  function skipVoice() {
    const kind = voiceKind();
    const r = rec();
    if (kind === 'apology') {
      // The visitor delivers the apology without a microphone; that still counts as a sincere one.
      r.apology = 'warm';
      go(STEP_PHASE[guestId()].pms);
      return result(true);
    }
    if (kind !== 'checkin') return result(false);
    r.method = 'key';
    finishGuest();
    return result(true);
  }

  /** The shift record for the closing card. No ranking words; reactions, rooms, time and own words. */
  function buildDebrief() {
    const sec = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
    const list = GUEST_ORDER.map((id) => {
      const g = guests[id] || {};
      const r = s.g[id];
      const reaction = r.outcome ? g.reactionLabels?.[r.outcome] || '' : '';
      return {
        id,
        name: g.name || '',
        situation: g.situation || '',
        outcome: r.outcome,
        reaction,
        room: r.assignedRoom,
        upgrade: Boolean((g.rooms || []).find((x) => x.no === r.assignedRoom)?.upgrade),
        perks: (g.perks || []).filter((p) => r.perks[p.id]).map((p) => p.label),
        elapsedSec: sec(r.startedAt, r.endedAt),
        method: r.method,
        apology: r.apology,
        hadDelay: r.hadDelay,
        misassigned: r.misassigned,
        spokenLines: [...r.spokenLines],
        tip: g.tip || ''
      };
    });
    return {
      title: pilot.complete?.title || '첫 출근 실전 근무를 마쳤습니다',
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      totalSec: sec(s.shiftStart, s.shiftEnd ?? (s.shiftStart === null ? null : now())),
      impatientCount: s.impatientCount,
      badges: s.badges.map((id) => ({ id, label: badgeLabels[id] || id })),
      guests: list
    };
  }

  function reset(mode) {
    fresh(mode || s.mode);
    return snapshot();
  }

  return {
    snapshot,
    start,
    setMode,
    clipProgress,
    clipEnded,
    triggerProp,
    triggerImpatience,
    patience,
    confirmPassport: confirmId,
    confirmId,
    closePassport: confirmId,
    closePms,
    togglePerk,
    selectRoom,
    submitVoice,
    skipVoice,
    buildDebrief,
    reset
  };
}
