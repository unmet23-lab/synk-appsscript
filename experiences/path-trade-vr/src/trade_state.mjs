// Deterministic export desk shift: team lead orientation, then one urgent shipment check with
// Kang Minjae before the 3 pm Ho Chi Minh cutoff.
// No DOM and no timers: the app feeds clip events, prop touches, order picks and recognised speech,
// and an injectable clock (options.now) measures the case, so everything is testable in Node.

export const PHASES = Object.freeze([
  'title',
  'orient_speak', 'orient_phone', 'orient_handover',
  'c1_speak', 'c1_docs', 'c1_erp', 'c1_stamp', 'c1_voice', 'c1_happy',
  'complete'
]);

// step: what the phase asks of the visitor. Waiting steps loop the quiet listening clip.
export const PHASE_INFO = Object.freeze({
  title: { clip: null, poster: 'soyeon' },
  orient_speak: { clip: 't01_orient', poster: 'soyeon' },
  orient_phone: { clip: 't01_orient', poster: 'soyeon', hold: true },
  orient_handover: { clip: 't02_handover', poster: 'soyeon' },
  c1_speak: { caseId: 'c1', step: 'speak', clip: 't03_minjae_in', poster: 'minjae' },
  c1_docs: { caseId: 'c1', step: 'docs', clip: 't03b_minjae_listen', poster: 'minjae' },
  c1_erp: { caseId: 'c1', step: 'erp', clip: 't03b_minjae_listen', poster: 'minjae' },
  c1_stamp: { caseId: 'c1', step: 'stamp', clip: 't03b_minjae_listen', poster: 'minjae' },
  c1_voice: { caseId: 'c1', step: 'voice', clip: 't03b_minjae_listen', poster: 'minjae' },
  c1_happy: { caseId: 'c1', step: 'end', clip: 't04_minjae_happy', poster: 'minjae' },
  complete: { clip: 't04_minjae_happy', poster: 'minjae', hold: true }
});

export const WAITING_STEPS = Object.freeze(['docs', 'erp', 'stamp', 'voice']);

// After this share of t01 the phone starts glowing; touching it earlier still works.
export const PHONE_HINT_RATIO = 0.55;

export const MODES = Object.freeze({
  standard: { label: '기본 근무', patienceSec: 22, phone: false },
  rush: { label: '선적 마감 러시', patienceSec: 13, phone: true }
});

export const TARGET_ORDER = 'EX-1204';

const DEFAULT_KEYWORDS = [
  '1204', '일이공사', '승인', '도장', '서류', '일치', '확인', '선적', '진행', '호치민',
  '오타', '철자', '보내', '완료', '마감', '대리', '민재', '감사', '바로', '드릴게요'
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
const UNIT_KO = ['', '십', '백', '천'];

/** Sino-Korean reading of 1..9999: 1204 -> 천이백사. */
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

/** Ways an order number is read aloud: EX-1204 -> 1204, 일이공사, 천이백사. */
export function orderReadings(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length < 3 || d.length > 4) return [d].filter(Boolean);
  const byDigit = d.split('').map((x) => DIGIT_KO[Number(x)]).join('');
  return [...new Set([d, byDigit, sinoNumber(d)])];
}

/** 'EX-1204', 'ex1204' or '1204' -> 'EX-1204'. */
export function orderId(no) {
  const d = String(no ?? '').replace(/\D/g, '');
  return d ? `EX-${d}` : '';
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

/** Did the visitor tell Minjae the approval is done? Lenient by design: any keyword, or at least
 * `minHangul` Hangul syllables of real speech, counts. Empty input and noise fail, and so does
 * naming another order (1201, 1202, 1203) without 1204 ('wrong-order'). */
export function matchVoiceApproval(text, {
  keywords = DEFAULT_KEYWORDS,
  minHangul = 4,
  target = '1204',
  wrongOrders = ['1201', '1202', '1203']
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

export function createTradeState(pilot = {}, { now = () => Date.now() } = {}) {
  const cases = Object.fromEntries((pilot.cases || []).map((c) => [c.id, c]));
  const modes = { ...MODES, ...(pilot.modes || {}) };
  const badgeLabels = pilot.badges || {};

  let s;
  function freshCase() {
    return {
      startedAt: null,
      endedAt: null,
      waitStart: null,
      misassigned: false,
      warnCount: 0,
      wrongPicks: [],
      approvedOrder: null,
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
      docsOpen: false,
      erpOpen: false,
      orderHint: null,
      voiceHint: null,
      interrupt: null,
      badges: [],
      shiftStart: null,
      shiftEnd: null,
      c: { c1: freshCase() },
      steps: 0
    };
  }
  fresh('standard');

  const info = () => PHASE_INFO[s.phase];
  const caseId = () => info().caseId || null;
  const kase = () => (caseId() ? cases[caseId()] : null);
  const rec = () => (caseId() ? s.c[caseId()] : null);
  const step = () => info().step || null;

  function award(id) {
    if (!s.badges.includes(id)) s.badges.push(id);
  }

  function go(phase) {
    s.phase = phase;
    s.clipProgress = 0;
    s.steps += 1;
    s.docsOpen = false;
    s.erpOpen = false;
    s.orderHint = null;
    s.voiceHint = null;
    const cur = PHASE_INFO[phase];
    // The warning belongs to the waiting loop; a new spoken clip replaces it.
    if (!WAITING_STEPS.includes(cur.step)) s.interrupt = null;
    const r = cur.caseId ? s.c[cur.caseId] : null;
    if (r) {
      if (cur.step === 'speak' && r.startedAt === null) r.startedAt = now();
      if (WAITING_STEPS.includes(cur.step) && r.waitStart === null) r.waitStart = now();
      if (cur.step === 'end' && r.endedAt === null) {
        r.endedAt = now();
        r.outcome = 'happy';
        caseBadges(r);
      }
    }
    if (phase === 'orient_speak' && s.shiftStart === null) s.shiftStart = now();
    if (phase === 'complete') {
      s.shiftEnd = now();
      if (s.mode === 'rush') award('rushFinish');
    }
    return snapshot();
  }

  function caseBadges(r) {
    if (r.approvedOrder !== TARGET_ORDER) return;
    if (!r.misassigned) award('cleanCatch');
    else award('quickRecover');
  }

  function activeProp() {
    switch (step()) {
      case 'docs': return s.docsOpen ? 'erp' : 'docs';
      case 'erp': return 'erp';
      case 'stamp': return 'stamp';
      default:
        if (s.phase === 'orient_speak') return s.clipProgress >= PHONE_HINT_RATIO ? 'phone' : null;
        if (s.phase === 'orient_phone') return 'phone';
        return null;
    }
  }

  function interactiveProps() {
    if (s.phase === 'orient_speak' || s.phase === 'orient_phone') return ['phone'];
    switch (step()) {
      case 'speak': return ['docs'];
      case 'docs': return s.docsOpen ? ['docs', 'erp'] : ['docs'];
      case 'erp': return ['erp'];
      case 'stamp': return ['stamp'];
      default: return [];
    }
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
    const k = kase();
    const r = rec();
    const v = k?.voice || {};
    const voiceOn = step() === 'voice';
    return {
      phase: s.phase,
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      caseId: caseId(),
      caseName: k?.name || '',
      // 1 while the team lead speaks, 2 once Minjae is at the desk.
      chapter: s.phase === 'title' ? 0 : caseId() || s.phase === 'complete' ? 2 : 1,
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
      docsOpen: step() === 'docs' && s.docsOpen,
      erpOpen: step() === 'erp' && s.erpOpen,
      orders: (k?.orders || []).map((o) => ({ ...o })),
      orderHint: s.orderHint,
      approvedOrder: r?.approvedOrder || null,
      voiceOn,
      voicePrompt: voiceOn ? v.voicePrompt || '' : '',
      voiceSkipLabel: voiceOn ? v.voiceSkip || '' : '',
      voiceHint: s.voiceHint,
      voiceText: r?.spokenLines[r.spokenLines.length - 1] || '',
      method: r?.method || null,
      misassigned: Boolean(r?.misassigned),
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
      // Back to Minjae's quiet waiting loop; the open ERP panel and every pick are kept.
      s.interrupt = null;
      return result(true, { resumed: true });
    }
    if (info().clip !== clip || s.interrupt) return result(false);
    switch (s.phase) {
      case 'orient_speak': go('orient_phone'); return result(true);
      case 'orient_handover': go('c1_speak'); return result(true);
      case 'c1_speak': go('c1_docs'); return result(true);
      case 'c1_happy': go('complete'); return result(true);
      default: return result(false);
    }
  }

  function openDocs() {
    s.docsOpen = true;
    return result(true, { opened: 'docs' });
  }

  function confirmDocs() {
    if (step() !== 'docs') return result(false);
    go('c1_erp');
    return result(true);
  }

  function openErp() {
    s.erpOpen = true;
    s.orderHint = null;
    return result(true, { opened: 'erp' });
  }

  function triggerProp(propId) {
    switch (propId) {
      case 'phone':
        if (s.phase === 'orient_speak' || s.phase === 'orient_phone') {
          s.phoneChecked = true;
          go('orient_handover');
          return result(true, { sound: 'phone' });
        }
        return result(false, { sound: 'phone' });
      case 'docs':
        if (step() === 'speak') {
          // Minjae already set the papers down; skipping the rest of the line is fine.
          go('c1_docs');
          return openDocs();
        }
        if (step() === 'docs') return openDocs();
        return result(false);
      case 'erp':
        if (step() === 'docs') {
          if (!s.docsOpen) return result(false, { hint: 'docs' });
          confirmDocs();
          return openErp();
        }
        if (step() === 'erp') return openErp();
        return result(false);
      case 'stamp':
        if (step() === 'stamp') {
          go('c1_voice');
          return result(true, { sound: 'stamp' });
        }
        return result(false);
      default:
        return result(false);
    }
  }

  function closeErp() {
    s.erpOpen = false;
    return snapshot();
  }

  function selectOrder(no) {
    if (step() !== 'erp') return result(false);
    const k = kase();
    const r = rec();
    const id = orderId(no);
    const order = (k.orders || []).find((o) => o.no === id);
    if (!order) return result(false);
    if (order.warn) {
      // Minjae catches the typo on film; the ERP panel stays open so it can be fixed at once.
      r.misassigned = true;
      r.warnCount += 1;
      if (!r.wrongPicks.includes(order.no)) r.wrongPicks.push(order.no);
      s.orderHint = { no: order.no, text: order.reason };
      if (k.clips?.warn) s.interrupt = k.clips.warn;
      return result(false, { hint: order.reason, order: order.no, warn: true, clip: s.interrupt });
    }
    if (!order.correct) {
      if (!r.wrongPicks.includes(order.no)) r.wrongPicks.push(order.no);
      s.orderHint = { no: order.no, text: order.reason };
      return result(false, { hint: order.reason, order: order.no });
    }
    r.approvedOrder = order.no;
    if (s.interrupt && s.interrupt === k.clips?.warn) s.interrupt = null;
    go('c1_stamp');
    return result(true, { order: order.no });
  }

  function submitVoice(text) {
    if (step() !== 'voice') return result(false, { match: matchVoiceApproval('') });
    const v = kase().voice || {};
    const r = rec();
    const match = matchVoiceApproval(text, {
      keywords: v.keywords || DEFAULT_KEYWORDS,
      minHangul: v.minHangul || 4,
      target: v.target || TARGET_ORDER,
      wrongOrders: v.wrongOrders || (kase().orders || []).map((o) => o.no).filter((no) => no !== TARGET_ORDER)
    });
    if (!match.matched) {
      s.voiceHint = match.reason;
      return result(false, { match });
    }
    // The closing card shows the visitor's own words as recognised, not the matching form.
    r.spokenLines.push(String(text).replace(/\s+/g, ' ').trim());
    r.method = 'voice';
    award('voiceBrief');
    go('c1_happy');
    return result(true, { match });
  }

  function skipVoice() {
    if (step() !== 'voice') return result(false);
    rec().method = 'hand';
    go('c1_happy');
    return result(true);
  }

  /** The record for the closing card. No ranking words: reaction, order, time and own words. */
  function buildDebrief() {
    const sec = (a, b) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
    const k = cases.c1 || {};
    const r = s.c.c1;
    return {
      title: pilot.complete?.title || '첫 선적 마감 응대를 마쳤습니다',
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      totalSec: sec(s.shiftStart, s.shiftEnd ?? (s.shiftStart === null ? null : now())),
      badges: s.badges.map((id) => ({ id, label: badgeLabels[id] || id })),
      case: {
        id: 'c1',
        name: k.name || '',
        situation: k.situation || '',
        outcome: r.outcome,
        reaction: r.outcome ? k.voice?.reactionLabels?.[r.outcome] || '' : '',
        order: r.approvedOrder,
        elapsedSec: sec(r.startedAt, r.endedAt),
        method: r.method,
        misassigned: r.misassigned,
        wrongPicks: [...r.wrongPicks],
        spokenLines: [...r.spokenLines],
        tip: k.voice?.tip || ''
      }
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
    patience,
    confirmDocs,
    closeErp,
    selectOrder,
    submitVoice,
    skipVoice,
    buildDebrief,
    reset
  };
}
