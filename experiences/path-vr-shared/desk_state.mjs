// Shared, deterministic engine for the six document-desk shifts (trade, medical, K-beauty, cafe, startup, airport):
// a lead's orientation, three live-action cases and the lead's closing words.
// No DOM and no timers: the app feeds clip events, prop touches, order picks and recognised speech,
// and an injectable clock (options.now) measures each case, so everything is testable in Node.
// Each workplace keeps only its own words in its src/<job>_state.mjs and calls defineDeskShift().
// The hotel front desk assigns rooms instead of orders and keeps its own state file.

export const CASE_ORDER = Object.freeze(['c1', 'c2', 'c3']);
// After this share of the orientation clip the phone starts glowing; touching it earlier still works.
export const PHONE_HINT_RATIO = 0.55;

export const APOLOGY_KEYWORDS = Object.freeze([
  '죄송', '사과', '미안', '유감', '송구', '사죄', '죄송합니다', '죄송해요'
]);

// Phrases the speech model is known to invent from silence or room noise.
const HALLUCINATIONS = [
  '시청해주셔서감사합니다', '시청해주셔서고맙습니다', '구독과좋아요', '구독좋아요', 'mbc뉴스', 'kbs뉴스', '자막제공', '자막by'
];

// joinThousands reads "5,104" as one number instead of two.
function normalizeText(text, joinThousands) {
  const spoken = String(text ?? '')
    .normalize('NFC')
    .replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|♪/g, ' ')
    .toLowerCase();
  return (joinThousands ? spoken.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '') : spoken)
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

function pascal(id) {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function hasOrderReading(display, compact, reading, shortReadingPrefix) {
  if (!reading) return false;
  if (!/\D/.test(reading)) return new RegExp(`(?<!\\d)${reading}(?!\\d)`).test(display);
  if (shortReadingPrefix && reading.length <= 2) {
    // Guard 2-syllable Korean readings (e.g. 백일/백이/백삼) so nouns like 피드백이/여백이/공백이/롤백이
    // or standalone 100 ("글자 수가 백이 넘습니다") never false-match as a ticket number.
    const withSuffix = new RegExp(`(?<![가-힣])${reading}\\s*(?:번|호|티켓|으로|로)(?=$|\\s|[가-힣])`);
    const withPrefix = new RegExp(`(?:티켓|번호|${shortReadingPrefix})\\s*${reading}(?=$|\\s|번|호|티켓|으로|로|에|를|을|는|은|도|만|요|입니다|이에요|예요)`);
    return withSuffix.test(display) || withPrefix.test(display);
  }
  return compact.includes(reading);
}

/** One case's phases. Waiting steps loop the quiet listening clip of that person. */
function casePhases(id, { poster, speak, listen, happy, cold }, waitSteps) {
  const rows = [[`${id}_speak`, { caseId: id, step: 'speak', clip: speak, poster }]];
  for (const step of waitSteps) rows.push([`${id}_${step}`, { caseId: id, step, clip: listen, poster }]);
  rows.push([`${id}_happy`, { caseId: id, step: 'end', clip: happy, poster }]);
  if (cold) rows.push([`${id}_cold`, { caseId: id, step: 'end', clip: cold, poster }]);
  return rows;
}

/**
 * Build one workplace's shift.
 *  steps: { doc, list, item } names of the three desk steps, e.g. chart, emr, card.
 *  lead: { poster, orient, handover, debrief }; people: { c1, c2, c3 } with { poster, speak, listen, happy, cold? }.
 *  prefix, targetOrder, wrongDigits, defaultKeywords: the order code family and what counts as saying it.
 *  shortReadingPrefix: spoken prefixes (regex source) for codes whose readings can be two syllables long.
 *  voiceWaitsForClip: a late speech result never slips in while a warning or impatient clip plays.
 */
export function defineDeskShift({
  steps,
  lead,
  people,
  rushLabel,
  prefix,
  targetOrder,
  wrongDigits,
  defaultKeywords,
  badges,
  completeTitle,
  shortReadingPrefix = '',
  joinThousands = false,
  voiceWaitsForClip = true
}) {
  const { doc: DOC, list: LIST, item: ITEM } = steps;
  const targetDigits = targetOrder.replace(/\D/g, '');
  const waitSteps = { c1: [DOC, LIST, ITEM, 'voice'], c2: ['apology', LIST, ITEM, 'voice'], c3: [DOC, LIST, ITEM, 'voice'] };

  // caseId: whose desk visit the phase belongs to; step: what the phase asks of the visitor.
  const PHASE_INFO = Object.freeze(Object.fromEntries([
    ['title', { clip: null, poster: lead.poster }],
    ['orient_speak', { clip: lead.orient, poster: lead.poster }],
    ['orient_phone', { clip: lead.orient, poster: lead.poster, hold: true }],
    ['orient_handover', { clip: lead.handover, poster: lead.poster }],
    ...CASE_ORDER.flatMap((id) => casePhases(id, people[id], waitSteps[id])),
    ['debrief_speak', { clip: lead.debrief, poster: lead.poster }],
    ['complete', { clip: lead.debrief, poster: lead.poster, hold: true }]
  ]));
  const PHASES = Object.freeze(Object.keys(PHASE_INFO));
  const STEP_PHASE = Object.fromEntries(CASE_ORDER.map((id) => [id, Object.fromEntries(['speak', ...waitSteps[id]].map((step) => [step, `${id}_${step}`]))]));
  // Steps where the person at the desk stands waiting on the visitor (patience runs, interruptions may play).
  const WAITING_STEPS = Object.freeze([DOC, 'apology', LIST, ITEM, 'voice']);
  const modeSet = Object.freeze({
    standard: { label: '기본 근무', patienceSec: 22, phone: false },
    rush: { label: rushLabel, patienceSec: 13, phone: true, phoneCases: ['c2', 'c3'] }
  });
  const normalizeSpeech = (text) => normalizeText(text, joinThousands);

  /** 'MD-2104', 'md2104' or '2104' -> 'MD-2104'. */
  function orderId(no) {
    const d = String(no ?? '').replace(/\D/g, '');
    return d ? `${prefix}-${d}` : '';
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
   * fail, and so does naming another order of the first case without the approved one
   * ('wrong-order'). */
  function matchVoiceApproval(text, {
    keywords = defaultKeywords,
    minHangul = 4,
    target = targetDigits,
    wrongOrders = wrongDigits
  } = {}) {
    const b = speechBasics(text);
    if (b.fail) return b.fail;
    const { display, compact } = b;
    const goal = String(target).replace(/\D/g, '');
    const goalReadings = orderReadings(goal);
    const said = (reading) => hasOrderReading(display, compact, reading, shortReadingPrefix);
    if (!goalReadings.some(said)) {
      const others = wrongOrders.map((x) => String(x).replace(/\D/g, '')).filter((x) => x && x !== goal);
      if (others.flatMap(orderReadings).some(said)) return { matched: false, reason: 'wrong-order', text: display, hits: [] };
    }
    // Keep the same number boundaries for keywords and readings as for the wrong-order check.
    const heard = (k) => {
      const word = normalizeSpeech(k).replace(/\s+/g, '');
      if (!word) return false;
      if (/^\d|\d$/.test(word)) {
        // Allow spacing around a number, never inside one run of digits.
        const pattern = word.match(/\d+|\D/gu)
          .map(part => part.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')).join('\\s*');
        return new RegExp('(?<!\\d)' + pattern + '(?!\\d)').test(display);
      }
      return compact.includes(word);
    };
    const hits = [...new Set([...keywords.filter(heard), ...goalReadings.filter(said)])];
    if (hits.length > 0) return { matched: true, reason: 'keyword', text: display, hits };
    // One syllable repeated ("아아아아", "음음음음") is a filler, not speech.
    if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, reason: 'speech', text: display, hits };
    return { matched: false, reason: 'noise', text: display, hits };
  }

  /** The second case's apology step: an apology word sounds 'sincere'; other real speech is 'plain'; silence and
   * noise fail and ask again. */
  function matchApologySpeech(text, { keywords = APOLOGY_KEYWORDS, minHangul = 4 } = {}) {
    const b = speechBasics(text);
    if (b.fail) return { ...b.fail, sincere: false };
    const hits = keywords.filter((k) => b.compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
    if (hits.length > 0) return { matched: true, sincere: true, reason: 'keyword', text: b.display, hits };
    if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, sincere: false, reason: 'speech', text: b.display, hits };
    return { matched: false, sincere: false, reason: 'noise', text: b.display, hits };
  }

  function createState(pilot = {}, { now = () => Date.now() } = {}) {
    const cases = Object.fromEntries((pilot.cases || []).map((c) => [c.id, c]));
    const modes = { ...modeSet, ...(pilot.modes || {}) };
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
        docOpen: false,
        listOpen: false,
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
      s.interruptAt = clip ? (s.interruptAt ?? now()) : null;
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
      s.docOpen = false;
      s.listOpen = false;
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
      if (id === 'c1' && r.approvedOrder === targetOrder) {
        if (!r.misassigned && !r.hadDelay) award(badges.clean);
        if (r.misassigned) award(badges.recovered);
      }
      if (id === 'c2' && r.outcome === 'happy') award(badges.trust);
      if (id === 'c3') {
        const target = orderOf(k, r.approvedOrder);
        const allPerks = (k.perks || []).every((p) => r.perks[p.id]);
        if (target?.correct && allPerks && !r.misassigned) award(badges.perfect);
      }
    }

    function activeProp() {
      switch (step()) {
        case DOC: return s.docOpen ? LIST : DOC;
        case LIST: return LIST;
        case ITEM: return ITEM;
        default:
          if (s.phase === 'orient_speak') return s.clipProgress >= PHONE_HINT_RATIO ? 'phone' : null;
          if (s.phase === 'orient_phone') return 'phone';
          return null;
      }
    }

    function interactiveProps() {
      if (s.phase === 'orient_speak' || s.phase === 'orient_phone') return ['phone'];
      switch (step()) {
        case 'speak': return kase()?.docCard ? [DOC] : [];
        case DOC: return s.docOpen ? [DOC, LIST] : [DOC];
        case LIST: return [LIST];
        case ITEM: return [ITEM];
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
      // A case may word the prompt and the fallback button for the order that was just approved.
      const approved = kind === 'approval' ? r?.approvedOrder || null : null;
      const approvalPrompt = (approved && v.voicePromptByOrder?.[approved]) || v.voicePrompt || '';
      const approvalSkip = (approved && v.voiceSkipByOrder?.[approved]) || v.voiceSkip || '';
      return {
        phase: s.phase,
        mode: s.mode,
        modeLabel: modes[s.mode]?.label || '',
        caseId: caseId(),
        caseIndex: caseId() ? CASE_ORDER.indexOf(caseId()) + 1 : 0,
        caseCount: CASE_ORDER.length,
        caseName: k?.name || '',
        // 1 while the lead speaks (orientation and closing words), 2..4 for the three cases.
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
        [`${DOC}Open`]: step() === DOC && s.docOpen,
        [`${LIST}Open`]: step() === LIST && s.listOpen,
        orders: (k?.orders || []).map((o) => ({ ...o })),
        orderHint: s.orderHint,
        perkOptions: (k?.perks || []).map((p) => ({ ...p, on: Boolean(r?.perks[p.id]) })),
        perks: { ...(r?.perks || {}) },
        approvedOrder: r?.approvedOrder || null,
        sincereApology: Boolean(r?.sincereApology),
        voiceOn: Boolean(kind) && !s.interrupt,
        voiceKind: kind,
        voicePrompt: kind === 'apology' ? k.apologyPrompt || '' : kind === 'approval' ? approvalPrompt : '',
        voiceSkipLabel: kind === 'apology' ? k.apologySkip || '' : kind === 'approval' ? approvalSkip : '',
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
        case 'c1_speak': go(STEP_PHASE.c1[DOC]); return result(true);
        case 'c1_happy': go('c2_speak'); return result(true);
        case 'c2_speak': go('c2_apology'); return result(true);
        case 'c2_happy':
        case 'c2_cold': go('c3_speak'); return result(true);
        case 'c3_speak': go(STEP_PHASE.c3[DOC]); return result(true);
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

    function openDoc() {
      s.docOpen = true;
      return result(true, { opened: DOC });
    }

    function confirmDoc() {
      if (step() !== DOC) return result(false);
      go(STEP_PHASE[caseId()][LIST]);
      return result(true);
    }

    function openList() {
      s.listOpen = true;
      s.orderHint = null;
      return result(true, { opened: LIST });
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
        case DOC:
          if (step() === 'speak' && kase()?.docCard) {
            // The paper is already on the desk; skipping the rest of the line is fine.
            go(STEP_PHASE[id][DOC]);
            return openDoc();
          }
          if (step() === DOC) return openDoc();
          return result(false);
        case LIST:
          if (step() === DOC) {
            if (!s.docOpen) return result(false, { hint: DOC, caseId: id });
            confirmDoc();
            return openList();
          }
          if (step() === LIST) return openList();
          return result(false);
        case ITEM:
          if (step() === ITEM) {
            go(STEP_PHASE[id].voice);
            return result(true, { sound: ITEM });
          }
          return result(false);
        default:
          return result(false);
      }
    }

    function closeList() {
      s.listOpen = false;
      return snapshot();
    }

    function togglePerk(perkId, on) {
      const k = kase();
      if (step() !== LIST || !k?.perks?.some((p) => p.id === perkId)) return result(false);
      const r = rec();
      r.perks[perkId] = on === undefined ? !r.perks[perkId] : Boolean(on);
      if (s.orderHint?.perk && k.perks.every((p) => r.perks[p.id])) s.orderHint = null;
      return result(true, { perk: perkId, on: r.perks[perkId] });
    }

    function selectOrder(no) {
      if (step() !== LIST) return result(false);
      const k = kase();
      const r = rec();
      const order = orderOf(k, orderId(no));
      if (!order) return result(false);
      if (order.warn) {
        // The customer catches the wrong pick on film; the list panel stays open so it can be fixed at once.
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
      go(STEP_PHASE[caseId()][ITEM]);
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
      if (voiceWaitsForClip && s.interrupt) return result(false, { match: { matched: false, reason: 'busy', text: '', hits: [] } });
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
        go(STEP_PHASE[caseId()][LIST]);
        return result(true, { match });
      }
      if (kind !== 'approval') return result(false, { match: matchVoiceApproval('') });
      const v = k.voice || {};
      const target = r.approvedOrder || v.target || targetOrder;
      const targetId = orderId(target);
      const wrongOrders = [...new Set([
        ...(v.wrongOrders || []),
        ...(k.orders || []).map((o) => o.no)
      ].map(orderId).filter((id) => id && id !== targetId))];
      const match = matchVoiceApproval(text, {
        keywords: v.keywords || defaultKeywords,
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
      award(badges.voice);
      finishCase();
      return result(true, { match });
    }

    function skipVoice() {
      if (voiceWaitsForClip && s.interrupt) return result(false);
      const kind = voiceKind();
      const r = rec();
      if (kind === 'apology') {
        // Without the microphone the apology is handed over, but the customer does not hear it in the visitor's voice.
        r.sincereApology = false;
        r.apologyMethod = 'hand';
        go(STEP_PHASE[caseId()][LIST]);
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
        title: pilot.complete?.title || completeTitle,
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
      [`confirm${pascal(DOC)}`]: confirmDoc,
      [`close${pascal(LIST)}`]: closeList,
      togglePerk,
      selectOrder,
      submitVoice,
      skipVoice,
      buildDebrief,
      reset
    };
  }

  return { PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES: modeSet, TARGET_ORDER: targetOrder, APOLOGY_KEYWORDS, normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech, createState };
}
