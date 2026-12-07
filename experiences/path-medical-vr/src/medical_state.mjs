// Deterministic international clinic desk shift: the head coordinator's orientation, then three
// live-action patients (Lee Harin's allergy chart check, Song Hangyeol's 40 minute wait claim,
// Kim Chaewon's follow-up requests) and the head coordinator's closing words.
// No DOM and no timers: the app feeds clip events, prop touches, order picks and recognised speech,
// and an injectable clock (options.now) measures each case, so everything is testable in Node.

export const PHASES = Object.freeze([
  'title',
  'orient_speak', 'orient_phone', 'orient_handover',
  'c1_speak', 'c1_chart', 'c1_emr', 'c1_card', 'c1_voice', 'c1_happy',
  'c2_speak', 'c2_apology', 'c2_emr', 'c2_card', 'c2_voice', 'c2_happy', 'c2_cold',
  'c3_speak', 'c3_chart', 'c3_emr', 'c3_card', 'c3_voice', 'c3_happy',
  'debrief_speak', 'complete'
]);

// caseId: whose desk visit the phase belongs to; step: what the phase asks of the visitor.
// Waiting steps loop the quiet listening clip of that person.
export const PHASE_INFO = Object.freeze({
  title: { clip: null, poster: 'jiyu' },
  orient_speak: { clip: 'm01_orient', poster: 'jiyu' },
  orient_phone: { clip: 'm01_orient', poster: 'jiyu', hold: true },
  orient_handover: { clip: 'm02_handover', poster: 'jiyu' },
  c1_speak: { caseId: 'c1', step: 'speak', clip: 'm03_harin_in', poster: 'harin' },
  c1_chart: { caseId: 'c1', step: 'chart', clip: 'm03b_harin_listen', poster: 'harin' },
  c1_emr: { caseId: 'c1', step: 'emr', clip: 'm03b_harin_listen', poster: 'harin' },
  c1_card: { caseId: 'c1', step: 'card', clip: 'm03b_harin_listen', poster: 'harin' },
  c1_voice: { caseId: 'c1', step: 'voice', clip: 'm03b_harin_listen', poster: 'harin' },
  c1_happy: { caseId: 'c1', step: 'end', clip: 'm04_harin_happy', poster: 'harin' },
  c2_speak: { caseId: 'c2', step: 'speak', clip: 'c2_in', poster: 'hangyeol' },
  c2_apology: { caseId: 'c2', step: 'apology', clip: 'c2_listen', poster: 'hangyeol' },
  c2_emr: { caseId: 'c2', step: 'emr', clip: 'c2_listen', poster: 'hangyeol' },
  c2_card: { caseId: 'c2', step: 'card', clip: 'c2_listen', poster: 'hangyeol' },
  c2_voice: { caseId: 'c2', step: 'voice', clip: 'c2_listen', poster: 'hangyeol' },
  c2_happy: { caseId: 'c2', step: 'end', clip: 'c2_happy', poster: 'hangyeol' },
  c2_cold: { caseId: 'c2', step: 'end', clip: 'c2_cold', poster: 'hangyeol' },
  c3_speak: { caseId: 'c3', step: 'speak', clip: 'c3_in', poster: 'chaewon' },
  c3_chart: { caseId: 'c3', step: 'chart', clip: 'c3_listen', poster: 'chaewon' },
  c3_emr: { caseId: 'c3', step: 'emr', clip: 'c3_listen', poster: 'chaewon' },
  c3_card: { caseId: 'c3', step: 'card', clip: 'c3_listen', poster: 'chaewon' },
  c3_voice: { caseId: 'c3', step: 'voice', clip: 'c3_listen', poster: 'chaewon' },
  c3_happy: { caseId: 'c3', step: 'end', clip: 'c3_happy', poster: 'chaewon' },
  debrief_speak: { clip: 'm05_debrief', poster: 'jiyu' },
  complete: { clip: 'm05_debrief', poster: 'jiyu', hold: true }
});

export const CASE_ORDER = Object.freeze(['c1', 'c2', 'c3']);
const STEP_PHASE = Object.freeze({
  c1: { speak: 'c1_speak', chart: 'c1_chart', emr: 'c1_emr', card: 'c1_card', voice: 'c1_voice' },
  c2: { speak: 'c2_speak', apology: 'c2_apology', emr: 'c2_emr', card: 'c2_card', voice: 'c2_voice' },
  c3: { speak: 'c3_speak', chart: 'c3_chart', emr: 'c3_emr', card: 'c3_card', voice: 'c3_voice' }
});

// Steps where the person at the desk stands waiting on the visitor (patience runs, interruptions may play).
export const WAITING_STEPS = Object.freeze(['chart', 'apology', 'emr', 'card', 'voice']);

// After this share of m01 the phone starts glowing; touching it earlier still works.
export const PHONE_HINT_RATIO = 0.55;

export const MODES = Object.freeze({
  standard: { label: '기본 근무', patienceSec: 22, phone: false },
  rush: { label: '오전 진료 러시', patienceSec: 13, phone: true, phoneCases: ['c2', 'c3'] }
});

// Lee Harin's intake form matches only this chart.
export const TARGET_ORDER = 'MD-2104';

const DEFAULT_KEYWORDS = [
  '2104', '이일공사', '알레르기', '마취', '크림', '리도카인', '확인', '차트', '안내', '카드',
  '3번', '시술', '진행', '이하린', '환자', '감사', '바로', '드릴게요'
];

export const APOLOGY_KEYWORDS = Object.freeze([
  '죄송', '사과', '미안', '유감', '송구', '사죄', '죄송합니다', '죄송해요'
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

/** Sino-Korean reading of 1..9999: 2104 -> 이천백사. */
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

/** Ways an order number is read aloud: MD-2104 -> 2104, 이일공사, 이천백사. */
export function orderReadings(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length < 3 || d.length > 4) return [d].filter(Boolean);
  const byDigit = d.split('').map((x) => DIGIT_KO[Number(x)]).join('');
  return [...new Set([d, byDigit, sinoNumber(d)])];
}

/** 'MD-2104', 'md2104' or '2104' -> 'MD-2104'. */
export function orderId(no) {
  const d = String(no ?? '').replace(/\D/g, '');
  return d ? `MD-${d}` : '';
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

/** Did the visitor tell the person at the desk that the approval is done? Lenient by design: any
 * keyword, or at least `minHangul` Hangul syllables of real speech, counts. Empty input and noise
 * fail, and so does naming another order (2101, 2102, 2103 for Harin) without the approved one
 * ('wrong-order'). */
export function matchVoiceApproval(text, {
  keywords = DEFAULT_KEYWORDS,
  minHangul = 4,
  target = '2104',
  wrongOrders = ['2101', '2102', '2103']
} = {}) {
  const b = speechBasics(text);
  if (b.fail) return b.fail;
  const { display, compact } = b;
  const goal = String(target).replace(/\D/g, '');
  const targetSaid = orderReadings(goal).some((r) => (/\D/.test(r) ? compact.includes(r) : new RegExp(`(?<!\\d)${r}(?!\\d)`).test(display)));
  if (!targetSaid) {
    const others = wrongOrders.map((x) => String(x).replace(/\D/g, '')).filter((x) => x && x !== goal);
    const otherDigits = others.some((n) => new RegExp(`(?<!\\d)${n}(?!\\d)`).test(display));
    const otherSpoken = others.flatMap(orderReadings).some((r) => /\D/.test(r) && compact.includes(r));
    if (otherDigits || otherSpoken) return { matched: false, reason: 'wrong-order', text: display, hits: [] };
  }
  const keyList = [...new Set([...keywords, ...orderReadings(goal)])];
  const hits = keyList.filter((k) => compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, reason: 'keyword', text: display, hits };
  // One syllable repeated ("아아아아", "음음음음") is a filler, not speech.
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, reason: 'speech', text: display, hits };
  return { matched: false, reason: 'noise', text: display, hits };
}

/** Hangyeol's apology step: an apology word sounds 'sincere'; other real speech is 'plain'; silence and
 * noise fail and ask again. */
export function matchApologySpeech(text, { keywords = APOLOGY_KEYWORDS, minHangul = 4 } = {}) {
  const b = speechBasics(text);
  if (b.fail) return { ...b.fail, sincere: false };
  const hits = keywords.filter((k) => b.compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, sincere: true, reason: 'keyword', text: b.display, hits };
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, sincere: false, reason: 'speech', text: b.display, hits };
  return { matched: false, sincere: false, reason: 'noise', text: b.display, hits };
}

export function createMedicalState(pilot = {}, { now = () => Date.now() } = {}) {
  const cases = Object.fromEntries((pilot.cases || []).map((c) => [c.id, c]));
  const modes = { ...MODES, ...(pilot.modes || {}) };
  const badgeLabels = pilot.badges || {};

  let s;
  function freshCase() {
    return {
      startedAt: null,
      endedAt: null,
      waitStart: null,
      impatientShown: false,
      hadDelay: false,
      misassigned: false,
      warnCount: 0,
      wrongPicks: [],
      approvedOrder: null,
      sincereApology: false,
      apologyMethod: null,
      perks: {},
      perkHintShown: false,
      method: null,
      spokenLines: [],
      outcome: null
    };
  }
  function fresh(mode = s?.mode || 'standard') {
    s = {
      phase: 'title',
      mode: modes[mode] ? mode : 'standard',
      clipProgress: 0,
      phoneChecked: false,
      chartOpen: false,
      emrOpen: false,
      orderHint: null,
      voiceHint: null,
      interrupt: null,
      interruptAt: null,
      impatientCount: 0,
      badges: [],
      shiftStart: null,
      shiftEnd: null,
      c: { c1: freshCase(), c2: freshCase(), c3: freshCase() },
      steps: 0
    };
  }
  fresh('standard');

  const info = () => PHASE_INFO[s.phase];
  const caseId = () => info().caseId || null;
  const kase = () => (caseId() ? cases[caseId()] : null);
  const rec = () => (caseId() ? s.c[caseId()] : null);
  const step = () => info().step || null;
  const orderOf = (k, no) => (k?.orders || []).find((o) => o.no === no) || null;

  function award(id) {
    if (!s.badges.includes(id)) s.badges.push(id);
  }

  function setInterrupt(clip) {
    s.interrupt = clip || null;
    s.interruptAt = clip ? now() : null;
  }

  function clearInterrupt() {
    if (!s.interrupt) return;
    const paused = s.interruptAt === null ? 0 : Math.max(0, now() - s.interruptAt);
    const r = rec();
    if (r && r.waitStart !== null && paused > 0) r.waitStart += paused;
    s.interrupt = null;
    s.interruptAt = null;
  }

  function go(phase) {
    s.phase = phase;
    s.clipProgress = 0;
    s.steps += 1;
    s.chartOpen = false;
    s.emrOpen = false;
    s.orderHint = null;
    s.voiceHint = null;
    const cur = PHASE_INFO[phase];
    // Interruptions belong to the waiting loop; a new spoken clip replaces them.
    if (!WAITING_STEPS.includes(cur.step)) {
      s.interrupt = null;
      s.interruptAt = null;
    }
    const r = cur.caseId ? s.c[cur.caseId] : null;
    if (r) {
      if (cur.step === 'speak' && r.startedAt === null) r.startedAt = now();
      if (WAITING_STEPS.includes(cur.step) && r.waitStart === null) r.waitStart = now();
      if (cur.step === 'end' && r.endedAt === null) {
        r.endedAt = now();
        r.outcome = phase.endsWith('_cold') ? 'cold' : 'happy';
        caseBadges(cur.caseId, r);
      }
    }
    if (phase === 'orient_speak' && s.shiftStart === null) s.shiftStart = now();
    if (phase === 'complete') {
      s.shiftEnd = now();
      if (s.mode === 'rush') award('rushFinish');
    }
    return snapshot();
  }

  function caseBadges(id, r) {
    const k = cases[id] || {};
    if (id === 'c1' && r.approvedOrder === TARGET_ORDER) {
      if (!r.misassigned && !r.hadDelay) award('cleanChart');
      if (r.misassigned) award('quickFix');
    }
    if (id === 'c2' && r.outcome === 'happy') award('trustRestored');
    if (id === 'c3') {
      const target = orderOf(k, r.approvedOrder);
      const allPerks = (k.perks || []).every((p) => r.perks[p.id]);
      if (target?.correct && allPerks && !r.misassigned) award('followupPerfect');
    }
  }

  function activeProp() {
    switch (step()) {
      case 'chart': return s.chartOpen ? 'emr' : 'chart';
      case 'emr': return 'emr';
      case 'card': return 'card';
      default:
        if (s.phase === 'orient_speak') return s.clipProgress >= PHONE_HINT_RATIO ? 'phone' : null;
        if (s.phase === 'orient_phone') return 'phone';
        return null;
    }
  }

  function interactiveProps() {
    if (s.phase === 'orient_speak' || s.phase === 'orient_phone') return ['phone'];
    switch (step()) {
      case 'speak': return kase()?.docCard ? ['chart'] : [];
      case 'chart': return s.chartOpen ? ['chart', 'emr'] : ['chart'];
      case 'emr': return ['emr'];
      case 'card': return ['card'];
      default: return [];
    }
  }

  function voiceKind() {
    if (step() === 'apology') return 'apology';
    if (step() === 'voice') return 'approval';
    return null;
  }

  function patience() {
    const r = rec();
    if (!r || !WAITING_STEPS.includes(step()) || r.waitStart === null || s.interrupt) return { ratio: 0, waiting: false };
    const limit = (modes[s.mode]?.patienceSec || 22) * 1000;
    return { ratio: Math.max(0, Math.min(1, (now() - r.waitStart) / limit)), waiting: true };
  }

  function chapter() {
    if (s.phase === 'title') return 0;
    const id = caseId();
    if (id) return CASE_ORDER.indexOf(id) + 2;
    return 1;
  }

  function snapshot() {
    const media = info();
    const clip = s.interrupt || media.clip;
    const k = kase();
    const r = rec();
    const v = k?.voice || {};
    const kind = voiceKind();
    return {
      phase: s.phase,
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      caseId: caseId(),
      caseIndex: caseId() ? CASE_ORDER.indexOf(caseId()) + 1 : 0,
      caseCount: CASE_ORDER.length,
      caseName: k?.name || '',
      // 1 while the head coordinator speaks (orientation and closing words), 2..4 for the three cases.
      chapter: chapter(),
      step: step(),
      interactiveProps: interactiveProps(),
      clip,
      interrupt: s.interrupt,
      clipHold: !s.interrupt && Boolean(media.hold),
      clipLoop: Boolean(clip && pilot.clips?.[clip]?.loop),
      poster: (clip && pilot.clips?.[clip]?.poster) || media.poster,
      activeProp: activeProp(),
      phoneChecked: s.phoneChecked,
      docCard: k?.docCard || null,
      chartOpen: step() === 'chart' && s.chartOpen,
      emrOpen: step() === 'emr' && s.emrOpen,
      orders: (k?.orders || []).map((o) => ({ ...o })),
      orderHint: s.orderHint,
      perkOptions: (k?.perks || []).map((p) => ({ ...p, on: Boolean(r?.perks[p.id]) })),
      perks: { ...(r?.perks || {}) },
      approvedOrder: r?.approvedOrder || null,
      sincereApology: Boolean(r?.sincereApology),
      voiceOn: Boolean(kind) && !s.interrupt,
      voiceKind: kind,
      voicePrompt: kind === 'apology' ? k.apologyPrompt || '' : kind === 'approval' ? v.voicePrompt || '' : '',
      voiceSkipLabel: kind === 'apology' ? k.apologySkip || '' : kind === 'approval' ? v.voiceSkip || '' : '',
      voiceHint: s.voiceHint,
      voiceText: r?.spokenLines[r.spokenLines.length - 1] || '',
      method: r?.method || null,
      misassigned: Boolean(r?.misassigned),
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
      // Back to the quiet waiting loop; the open panel and every pick are kept.
      clearInterrupt();
      return result(true, { resumed: true });
    }
    if (info().clip !== clip || s.interrupt) return result(false);
    switch (s.phase) {
      case 'orient_speak': go('orient_phone'); return result(true);
      case 'orient_handover': go('c1_speak'); return result(true);
      case 'c1_speak': go('c1_chart'); return result(true);
      case 'c1_happy': go('c2_speak'); return result(true);
      case 'c2_speak': go('c2_apology'); return result(true);
      case 'c2_happy':
      case 'c2_cold': go('c3_speak'); return result(true);
      case 'c3_speak': go('c3_chart'); return result(true);
      case 'c3_happy': go('debrief_speak'); return result(true);
      case 'debrief_speak': go('complete'); return result(true);
      default: return result(false);
    }
  }

  /** The waiting person presses the visitor once (c1, c2). Returns the clip to play, or ok=false.
   * The app never calls this while the microphone is recording. */
  function triggerImpatience() {
    const id = caseId();
    const k = kase();
    const r = rec();
    if (!k?.clips?.impatient || !WAITING_STEPS.includes(step()) || r.impatientShown || s.interrupt) return result(false);
    r.impatientShown = true;
    r.hadDelay = true;
    r.waitStart = now();
    s.impatientCount += 1;
    setInterrupt(k.clips.impatient);
    return result(true, { clip: s.interrupt, caseId: id });
  }

  function openChart() {
    s.chartOpen = true;
    return result(true, { opened: 'chart' });
  }

  function confirmChart() {
    if (step() !== 'chart') return result(false);
    go(STEP_PHASE[caseId()].emr);
    return result(true);
  }

  function openEmr() {
    s.emrOpen = true;
    s.orderHint = null;
    return result(true, { opened: 'emr' });
  }

  function triggerProp(propId) {
    const id = caseId();
    switch (propId) {
      case 'phone':
        if (s.phase === 'orient_speak' || s.phase === 'orient_phone') {
          s.phoneChecked = true;
          go('orient_handover');
          return result(true, { sound: 'phone' });
        }
        return result(false, { sound: 'phone' });
      case 'chart':
        if (step() === 'speak' && kase()?.docCard) {
          // The intake form is already on the desk; skipping the rest of the line is fine.
          go(STEP_PHASE[id].chart);
          return openChart();
        }
        if (step() === 'chart') return openChart();
        return result(false);
      case 'emr':
        if (step() === 'chart') {
          if (!s.chartOpen) return result(false, { hint: 'chart', caseId: id });
          confirmChart();
          return openEmr();
        }
        if (step() === 'emr') return openEmr();
        return result(false);
      case 'card':
        if (step() === 'card') {
          go(STEP_PHASE[id].voice);
          return result(true, { sound: 'card' });
        }
        return result(false);
      default:
        return result(false);
    }
  }

  function closeEmr() {
    s.emrOpen = false;
    return snapshot();
  }

  function togglePerk(perkId, on) {
    const k = kase();
    if (step() !== 'emr' || !k?.perks?.some((p) => p.id === perkId)) return result(false);
    const r = rec();
    r.perks[perkId] = on === undefined ? !r.perks[perkId] : Boolean(on);
    if (s.orderHint?.perk && k.perks.every((p) => r.perks[p.id])) s.orderHint = null;
    return result(true, { perk: perkId, on: r.perks[perkId] });
  }

  function selectOrder(no) {
    if (step() !== 'emr') return result(false);
    const k = kase();
    const r = rec();
    const order = orderOf(k, orderId(no));
    if (!order) return result(false);
    if (order.warn) {
      // Harin catches the wrong chart on film; the chart panel stays open so it can be fixed at once.
      r.misassigned = true;
      r.warnCount += 1;
      if (!r.wrongPicks.includes(order.no)) r.wrongPicks.push(order.no);
      s.orderHint = { no: order.no, text: order.reason };
      if (k.clips?.warn) setInterrupt(k.clips.warn);
      return result(false, { hint: order.reason, order: order.no, warn: true, clip: s.interrupt });
    }
    if (!order.correct) {
      // A selectable but wrong line is a miss; a locked line only shows why it is locked.
      if (order.selectable) r.misassigned = true;
      if (!r.wrongPicks.includes(order.no)) r.wrongPicks.push(order.no);
      s.orderHint = { no: order.no, text: order.reason };
      return result(false, { hint: order.reason, order: order.no });
    }
    const missing = (k.perks || []).filter((p) => !r.perks[p.id]);
    if (missing.length) {
      r.perkHintShown = true;
      s.orderHint = { no: order.no, text: k.perkHint, perk: true };
      return result(false, { hint: k.perkHint, order: order.no, perks: missing.map((p) => p.id) });
    }
    r.approvedOrder = order.no;
    if (s.interrupt && s.interrupt === k.clips?.warn) clearInterrupt();
    go(STEP_PHASE[caseId()].card);
    return result(true, { order: order.no, upgrade: Boolean(order.upgrade) });
  }

  function finishCase() {
    const id = caseId();
    const r = rec();
    if (id === 'c2') {
      const upgrade = Boolean(orderOf(kase(), r.approvedOrder)?.upgrade);
      return go(r.sincereApology && upgrade ? 'c2_happy' : 'c2_cold');
    }
    return go(`${id}_happy`);
  }

  function submitVoice(text) {
    // While a warning or impatient clip plays the dock is closed; a late result must not slip in.
    if (s.interrupt) return result(false, { match: { matched: false, reason: 'busy', text: '', hits: [] } });
    const kind = voiceKind();
    const k = kase();
    const r = rec();
    if (kind === 'apology') {
      const match = matchApologySpeech(text, { keywords: k.apology?.keywords || APOLOGY_KEYWORDS, minHangul: k.voice?.minHangul || 4 });
      if (!match.matched) {
        s.voiceHint = match.reason;
        return result(false, { match });
      }
      r.sincereApology = match.sincere;
      r.apologyMethod = 'voice';
      r.spokenLines.push(String(text).replace(/\s+/g, ' ').trim());
      go(STEP_PHASE[caseId()].emr);
      return result(true, { match });
    }
    if (kind !== 'approval') return result(false, { match: matchVoiceApproval('') });
    const v = k.voice || {};
    const target = r.approvedOrder || v.target || TARGET_ORDER;
    const targetId = orderId(target);
    const wrongOrders = [...new Set([
      ...(v.wrongOrders || []),
      ...(k.orders || []).map((o) => o.no)
    ].map(orderId).filter((id) => id && id !== targetId))];
    const match = matchVoiceApproval(text, {
      keywords: v.keywords || DEFAULT_KEYWORDS,
      minHangul: v.minHangul || 4,
      target,
      wrongOrders
    });
    if (!match.matched) {
      s.voiceHint = match.reason;
      return result(false, { match });
    }
    // The closing card shows the visitor's own words as recognised, not the matching form.
    r.spokenLines.push(String(text).replace(/\s+/g, ' ').trim());
    r.method = 'voice';
    award('voiceGuide');
    finishCase();
    return result(true, { match });
  }

  function skipVoice() {
    if (s.interrupt) return result(false);
    const kind = voiceKind();
    const r = rec();
    if (kind === 'apology') {
      // Without the microphone the apology is handed over, but Hangyeol does not hear it in the visitor's voice.
      r.sincereApology = false;
      r.apologyMethod = 'hand';
      go(STEP_PHASE[caseId()].emr);
      return result(true);
    }
    if (kind !== 'approval') return result(false);
    r.method = 'hand';
    finishCase();
    return result(true);
  }

  /** The shift record for the closing card. No ranking words: reactions, orders, time and own words. */
  function buildDebrief() {
    const sec = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
    const list = CASE_ORDER.map((id) => {
      const k = cases[id] || {};
      const r = s.c[id];
      const order = orderOf(k, r.approvedOrder);
      return {
        id,
        name: k.name || '',
        situation: k.situation || '',
        outcome: r.outcome,
        reaction: r.outcome ? k.voice?.reactionLabels?.[r.outcome] || '' : '',
        order: r.approvedOrder,
        orderStatus: order?.status || '',
        upgrade: Boolean(order?.upgrade),
        perks: (k.perks || []).filter((p) => r.perks[p.id]).map((p) => p.label),
        elapsedSec: sec(r.startedAt, r.endedAt),
        method: r.method,
        sincereApology: r.sincereApology,
        hadDelay: r.hadDelay,
        misassigned: r.misassigned,
        wrongPicks: [...r.wrongPicks],
        spokenLines: [...r.spokenLines],
        tip: k.voice?.tip || ''
      };
    });
    return {
      title: pilot.complete?.title || '첫 국제진료실 실전 근무를 마쳤습니다',
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      totalSec: sec(s.shiftStart, s.shiftEnd ?? (s.shiftStart === null ? null : now())),
      impatientCount: s.impatientCount,
      badges: s.badges.map((id) => ({ id, label: badgeLabels[id] || id })),
      cases: list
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
    confirmChart,
    closeEmr,
    togglePerk,
    selectOrder,
    submitVoice,
    skipVoice,
    buildDebrief,
    reset
  };
}
