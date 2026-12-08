// Deterministic Incheon International Airport Terminal 2 check-in shift: senior manager orientation,
// then three live-action passengers (Kang Yuchan power-bank safety separation and baggage weight adjustment,
// Park Jayden missing transfer fragile equipment tag and priority boarding claim, Han Kyle VIP lounge and priority tag)
// and closing debrief. Pure logic (no DOM, no timers).

export const PHASES = Object.freeze([
  'title',
  'orient_speak', 'orient_phone', 'orient_handover',
  'c1_speak', 'c1_card', 'c1_pos', 'c1_tag', 'c1_voice', 'c1_happy',
  'c2_speak', 'c2_apology', 'c2_pos', 'c2_tag', 'c2_voice', 'c2_happy', 'c2_cold',
  'c3_speak', 'c3_card', 'c3_pos', 'c3_tag', 'c3_voice', 'c3_happy',
  'debrief_speak', 'complete'
]);

export const PHASE_INFO = Object.freeze({
  title: { clip: null, poster: 'yunseul' },
  orient_speak: { clip: 'f01_orient', poster: 'yunseul' },
  orient_phone: { clip: 'f01_orient', poster: 'yunseul', hold: true },
  orient_handover: { clip: 'f02_handover', poster: 'yunseul' },
  c1_speak: { caseId: 'c1', step: 'speak', clip: 'f03_yuchan_in', poster: 'yuchan' },
  c1_card: { caseId: 'c1', step: 'card', clip: 'f03b_yuchan_listen', poster: 'yuchan' },
  c1_pos: { caseId: 'c1', step: 'pos', clip: 'f03b_yuchan_listen', poster: 'yuchan' },
  c1_tag: { caseId: 'c1', step: 'tag', clip: 'f03b_yuchan_listen', poster: 'yuchan' },
  c1_voice: { caseId: 'c1', step: 'voice', clip: 'f03b_yuchan_listen', poster: 'yuchan' },
  c1_happy: { caseId: 'c1', step: 'end', clip: 'f04_yuchan_happy', poster: 'yuchan' },
  c2_speak: { caseId: 'c2', step: 'speak', clip: 'c2_in', poster: 'jayden' },
  c2_apology: { caseId: 'c2', step: 'apology', clip: 'c2_listen', poster: 'jayden' },
  c2_pos: { caseId: 'c2', step: 'pos', clip: 'c2_listen', poster: 'jayden' },
  c2_tag: { caseId: 'c2', step: 'tag', clip: 'c2_listen', poster: 'jayden' },
  c2_voice: { caseId: 'c2', step: 'voice', clip: 'c2_listen', poster: 'jayden' },
  c2_happy: { caseId: 'c2', step: 'end', clip: 'c2_happy', poster: 'jayden' },
  c2_cold: { caseId: 'c2', step: 'end', clip: 'c2_cold', poster: 'jayden' },
  c3_speak: { caseId: 'c3', step: 'speak', clip: 'c3_in', poster: 'kyle' },
  c3_card: { caseId: 'c3', step: 'card', clip: 'c3_listen', poster: 'kyle' },
  c3_pos: { caseId: 'c3', step: 'pos', clip: 'c3_listen', poster: 'kyle' },
  c3_tag: { caseId: 'c3', step: 'tag', clip: 'c3_listen', poster: 'kyle' },
  c3_voice: { caseId: 'c3', step: 'voice', clip: 'c3_listen', poster: 'kyle' },
  c3_happy: { caseId: 'c3', step: 'end', clip: 'c3_happy', poster: 'kyle' },
  debrief_speak: { clip: 'f05_debrief', poster: 'yunseul' },
  complete: { clip: 'f05_debrief', poster: 'yunseul', hold: true }
});

export const CASE_ORDER = Object.freeze(['c1', 'c2', 'c3']);
const STEP_PHASE = Object.freeze({
  c1: { speak: 'c1_speak', card: 'c1_card', pos: 'c1_pos', tag: 'c1_tag', voice: 'c1_voice' },
  c2: { speak: 'c2_speak', apology: 'c2_apology', pos: 'c2_pos', tag: 'c2_tag', voice: 'c2_voice' },
  c3: { speak: 'c3_speak', card: 'c3_card', pos: 'c3_pos', tag: 'c3_tag', voice: 'c3_voice' }
});

export const WAITING_STEPS = Object.freeze(['card', 'apology', 'pos', 'tag', 'voice']);
export const PHONE_HINT_RATIO = 0.55;

export const MODES = Object.freeze({
  standard: { label: '기본 근무', patienceSec: 22, phone: false },
  rush: { label: '오전 출국 러시', patienceSec: 13, phone: true, phoneCases: ['c2', 'c3'] }
});

export const TARGET_ORDER = 'ICN-5104';

const DEFAULT_KEYWORDS = [
  '5104', '보조배터리', '배터리', '기내', '분리', '위탁', '무게', '무료', '조정', '도쿄',
  '안전', '출발', '확인', '안내', '유찬', '감사', '바로'
];

export const APOLOGY_KEYWORDS = Object.freeze([
  '죄송', '사과', '미안', '유감', '송구', '사죄', '죄송합니다', '죄송해요'
]);

const HALLUCINATIONS = [
  '시청해주셔서감사합니다', '시청해주셔서고맙습니다', '구독과좋아요', '구독좋아요', 'mbc뉴스', 'kbs뉴스', '자막제공', '자막by'
];

export function normalizeSpeech(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|♪/g, ' ')
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DIGIT_KO = ['공', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const UNIT_KO = ['', '십', '백', '천'];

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

/** Ways a ticket code is read aloud: ICN-5104 -> 5104, 오일공사, 오천백사. */
export function orderReadings(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length < 3 || d.length > 4) return [d].filter(Boolean);
  const byDigit = d.split('').map((x) => DIGIT_KO[Number(x)]).join('');
  return [...new Set([d, byDigit, sinoNumber(d)])];
}

function hasOrderReading(display, compact, reading) {
  if (!reading) return false;
  if (!/\D/.test(reading)) return new RegExp(`(?<!\\d)${reading}(?!\\d)`).test(display);
  if (reading.length <= 2) {
    // Guard 2-syllable Korean readings (e.g. 백일/백이/백삼) so nouns like 피드백이/여백이/공백이/롤백이
    // or standalone 100 ("글자 수가 백이 넘습니다") never false-match as a ticket number.
    const withSuffix = new RegExp(`(?<![가-힣])${reading}\\s*(?:번|호|티켓|으로|로)(?=$|\\s|[가-힣])`);
    const withPrefix = new RegExp(`(?:티켓|번호|icn|아이씨엔)\\s*${reading}(?=$|\\s|번|호|티켓|으로|로|에|를|을|는|은|도|만|요|입니다|이에요|예요)`);
    return withSuffix.test(display) || withPrefix.test(display);
  }
  return compact.includes(reading);
}

/** 'ICN-5104', 'icn5104' or '5104' -> 'ICN-5104'. */
export function orderId(no) {
  const d = String(no ?? '').replace(/\D/g, '');
  return d ? `ICN-${d}` : '';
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

export function matchVoiceApproval(text, {
  keywords = DEFAULT_KEYWORDS,
  minHangul = 4,
  target = '5104',
  wrongOrders = ['5101', '5102', '5103']
} = {}) {
  const b = speechBasics(text);
  if (b.fail) return b.fail;
  const { display, compact } = b;
  const goal = String(target).replace(/\D/g, '');
  const goalReadings = orderReadings(goal);
  const targetSaid = goalReadings.some((r) => hasOrderReading(display, compact, r));
  if (!targetSaid) {
    const others = wrongOrders.map((x) => String(x).replace(/\D/g, '')).filter((x) => x && x !== goal);
    const otherHit = others.flatMap(orderReadings).some((r) => hasOrderReading(display, compact, r));
    if (otherHit) return { matched: false, reason: 'wrong-order', text: display, hits: [] };
  }
  const keywordHits = keywords.filter((k) => compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  const readingHits = goalReadings.filter((r) => hasOrderReading(display, compact, r));
  const hits = [...new Set([...keywordHits, ...readingHits])];
  if (hits.length > 0) return { matched: true, reason: 'keyword', text: display, hits };
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, reason: 'speech', text: display, hits };
  return { matched: false, reason: 'noise', text: display, hits };
}

export function matchApologySpeech(text, { keywords = APOLOGY_KEYWORDS, minHangul = 4 } = {}) {
  const b = speechBasics(text);
  if (b.fail) return { ...b.fail, sincere: false };
  const hits = keywords.filter((k) => b.compact.includes(normalizeSpeech(k).replace(/\s+/g, '')));
  if (hits.length > 0) return { matched: true, sincere: true, reason: 'keyword', text: b.display, hits };
  if (b.hangul >= minHangul && b.distinct >= 2) return { matched: true, sincere: false, reason: 'speech', text: b.display, hits };
  return { matched: false, sincere: false, reason: 'noise', text: b.display, hits };
}

export function createAirportState(pilot = {}, { now = () => Date.now() } = {}) {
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
      cardOpen: false,
      posOpen: false,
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
    s.cardOpen = false;
    s.posOpen = false;
    s.orderHint = null;
    s.voiceHint = null;
    const cur = PHASE_INFO[phase];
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
      if (!r.misassigned && !r.hadDelay) award('cleanCheck');
      if (r.misassigned) award('quickFix');
    }
    if (id === 'c2' && r.outcome === 'happy') award('trustRestored');
    if (id === 'c3') {
      const target = orderOf(k, r.approvedOrder);
      const allPerks = (k.perks || []).every((p) => r.perks[p.id]);
      if (target?.correct && allPerks && !r.misassigned) award('vipPerfect');
    }
  }

  function activeProp() {
    switch (step()) {
      case 'card': return s.cardOpen ? 'pos' : 'card';
      case 'pos': return 'pos';
      case 'tag': return 'tag';
      default:
        if (s.phase === 'orient_speak') return s.clipProgress >= PHONE_HINT_RATIO ? 'phone' : null;
        if (s.phase === 'orient_phone') return 'phone';
        return null;
    }
  }

  function interactiveProps() {
    if (s.phase === 'orient_speak' || s.phase === 'orient_phone') return ['phone'];
    switch (step()) {
      case 'speak': return kase()?.docCard ? ['card'] : [];
      case 'card': return s.cardOpen ? ['card', 'pos'] : ['card'];
      case 'pos': return ['pos'];
      case 'tag': return ['tag'];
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
    const ord = kind === 'approval' ? r?.approvedOrder || null : null;
    const approvalPrompt = (ord && v.voicePromptByOrder?.[ord]) || v.voicePrompt || '';
    const approvalSkip = (ord && v.voiceSkipByOrder?.[ord]) || v.voiceSkip || '';
    return {
      phase: s.phase,
      mode: s.mode,
      modeLabel: modes[s.mode]?.label || '',
      caseId: caseId(),
      caseIndex: caseId() ? CASE_ORDER.indexOf(caseId()) + 1 : 0,
      caseCount: CASE_ORDER.length,
      caseName: k?.name || '',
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
      cardOpen: step() === 'card' && s.cardOpen,
      posOpen: step() === 'pos' && s.posOpen,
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

  function clipEnded(clip) {
    if (s.interrupt && clip === s.interrupt) {
      clearInterrupt();
      return result(true, { resumed: true });
    }
    if (info().clip !== clip || s.interrupt) return result(false);
    switch (s.phase) {
      case 'orient_speak': go('orient_phone'); return result(true);
      case 'orient_handover': go('c1_speak'); return result(true);
      case 'c1_speak': go('c1_card'); return result(true);
      case 'c1_happy': go('c2_speak'); return result(true);
      case 'c2_speak': go('c2_apology'); return result(true);
      case 'c2_happy':
      case 'c2_cold': go('c3_speak'); return result(true);
      case 'c3_speak': go('c3_card'); return result(true);
      case 'c3_happy': go('debrief_speak'); return result(true);
      case 'debrief_speak': go('complete'); return result(true);
      default: return result(false);
    }
  }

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

  function openCard() {
    s.cardOpen = true;
    return result(true, { opened: 'card' });
  }

  function confirmCard() {
    if (step() !== 'card') return result(false);
    go(STEP_PHASE[caseId()].pos);
    return result(true);
  }

  function openPos() {
    s.posOpen = true;
    s.orderHint = null;
    return result(true, { opened: 'pos' });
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
      case 'card':
        if (step() === 'speak' && kase()?.docCard) {
          go(STEP_PHASE[id].card);
          return openCard();
        }
        if (step() === 'card') return openCard();
        return result(false);
      case 'pos':
        if (step() === 'card') {
          if (!s.cardOpen) return result(false, { hint: 'card', caseId: id });
          confirmCard();
          return openPos();
        }
        if (step() === 'pos') return openPos();
        return result(false);
      case 'tag':
        if (step() === 'tag') {
          go(STEP_PHASE[id].voice);
          return result(true, { sound: 'tag' });
        }
        return result(false);
      default:
        return result(false);
    }
  }

  function closePos() {
    s.posOpen = false;
    return snapshot();
  }

  function togglePerk(perkId, on) {
    const k = kase();
    if (step() !== 'pos' || !k?.perks?.some((p) => p.id === perkId)) return result(false);
    const r = rec();
    r.perks[perkId] = on === undefined ? !r.perks[perkId] : Boolean(on);
    if (s.orderHint?.perk && k.perks.every((p) => r.perks[p.id])) s.orderHint = null;
    return result(true, { perk: perkId, on: r.perks[perkId] });
  }

  function selectOrder(no) {
    if (step() !== 'pos') return result(false);
    const k = kase();
    const r = rec();
    const order = orderOf(k, orderId(no));
    if (!order) return result(false);
    if (order.warn) {
      r.misassigned = true;
      r.warnCount += 1;
      if (!r.wrongPicks.includes(order.no)) r.wrongPicks.push(order.no);
      s.orderHint = { no: order.no, text: order.reason };
      if (k.clips?.warn) setInterrupt(k.clips.warn);
      return result(false, { hint: order.reason, order: order.no, warn: true, clip: s.interrupt });
    }
    if (!order.correct) {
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
    go(STEP_PHASE[caseId()].tag);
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
      go(STEP_PHASE[caseId()].pos);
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
      r.sincereApology = false;
      r.apologyMethod = 'hand';
      go(STEP_PHASE[caseId()].pos);
      return result(true);
    }
    if (kind !== 'approval') return result(false);
    r.method = 'hand';
    finishCase();
    return result(true);
  }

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
      title: pilot.complete?.title || '첫 인천공항 체크인 근무를 마쳤습니다',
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
    confirmCard,
    closePos,
    togglePerk,
    selectOrder,
    submitVoice,
    skipVoice,
    buildDebrief,
    reset
  };
}
