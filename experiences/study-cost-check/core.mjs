// 유학 60초 확인의 규칙. 순수 함수만 둔다(창, DOM을 쓰지 않는다. 저장소는 넘겨받은 것만 쓴다).
// 자료는 PATH 정본을 바이트 그대로 복사한 generated/에서 읽는다(sync-data.mjs). 새 금액이나 조건을 여기서 만들지 않는다.
import {
  RULES, PROGRAMS, MAX_TOPIK, financeRule, proofRule, announcedRules, staleItems, applyWindow, scholarshipAmount
} from './generated/study-data.mjs';
import { MAX_FUNDS_WON } from './generated/study-shape.mjs';
import { LANGS, CURRENCIES, t, pickData, formatWon, formatWonShort, formatGap, formatLocal, regionName, topikName } from './i18n.mjs?v=12';

export { RULES, PROGRAMS, MAX_TOPIK };
export const STORAGE_KEY = 'synk.studyCostCheck.v1';
export const STALE_DAYS = 90;
export const PAGE_URL = 'https://synk.im/study-abroad/check/';
export const APP_URL = 'https://synk.im/path/app/';
export const MAX_FUNDS_MANWON = Math.floor(MAX_FUNDS_WON / 10000);
export const MAX_LIVING_MANWON = 2000;
/** 초기 1회 정착비(보증금, 항공권, 유심, 초기 생활용품) 입력 상한(만 원) */
export const MAX_SETTLEMENT_MANWON = 5000;
/** 월 생활비 세부 네 칸(state의 <이름>Manwon). 하나라도 적으면 그 합이 livingManwon이 된다 */
export const LIVING_PARTS = Object.freeze(['housing', 'food', 'transit', 'healthIns']);
/**
 * 1클릭 참고 프리셋(만 원). 대학 공식 금액이 아니라 손님이 고쳐 쓰는 참고 예상치다(화면도 livingDetailNote로 그렇게 알린다).
 * 지방: 월 65만(20 + 25 + 10 + 10), 초기 150만. 수도권: 월 90만(40 + 30 + 10 + 10), 초기 250만.
 */
export const LIVING_PRESETS = Object.freeze({
  local: Object.freeze({ housing: 20, food: 25, transit: 10, healthIns: 10, settlement: 150 }),
  metro: Object.freeze({ housing: 40, food: 30, transit: 10, healthIns: 10, settlement: 250 })
});
export const MAX_FX_RATE = 10000000;

export const TRACKS = Object.freeze({
  undergraduate: Object.freeze({ level: 'undergraduate', visa: 'D-2', label: 'trackUndergraduate' }),
  language: Object.freeze({ level: 'language', visa: 'D-4', label: 'trackLanguage' })
});
export const TRACK_IDS = Object.freeze(Object.keys(TRACKS));
export const REGION_IDS = Object.freeze(['local', 'metro']);
export const CURRENCY_IDS = Object.freeze(CURRENCIES.map((c) => c.id));

export const DEFAULT_STATE = Object.freeze({
  lang: null, track: null, topik: null, fundsManwon: null, region: 'local',
  livingManwon: null, fxCurrency: 'MNT', fxRate: null, openOnly: false, screen: 'input',
  // 직접 고르신 것이 아니라 알려 주신 것으로 골라만 둔 칸(track, topik). 열 때마다 지금도 맞는지 다시 본다(app.js suggest)
  given: Object.freeze([]),
  // 내가 정하는 참고 예상치(대학 공식 금액 아님). 빈칸은 null, 0은 0원으로 받는다.
  housingManwon: null, foodManwon: null, transitManwon: null, healthInsManwon: null, settlementManwon: null
});

const intIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/**
 * 월 생활비 세부 네 칸의 그대로 합(만 원). 네 칸이 모두 비면(null) null.
 */
function rawLivingSum(s) {
  const parts = LIVING_PARTS.map((k) => s?.[k + 'Manwon']);
  if (parts.every((v) => v === null || v === undefined)) return null;
  return parts.reduce((sum, v) => sum + (Number.isInteger(v) ? v : 0), 0);
}

/** 세부 네 칸의 합이 MAX_LIVING_MANWON을 넘는가(화면은 이때 livingSumError를 띄우고 넘치게 한 값을 받지 않는다) */
export const isLivingSumOver = (s) => { const v = rawLivingSum(s); return v !== null && v > MAX_LIVING_MANWON; };

/**
 * 월 생활비 세부 네 칸의 합(만 원). 네 칸이 모두 비면(null) null을 돌려 livingManwon을 건드리지 않는다
 * (총액만 직접 적은 예전 상태를 그대로 둔다). 합이 MAX_LIVING_MANWON을 넘으면 말없이 자르지 않고 null이다(isLivingSumOver로 알린다).
 */
export function sumLivingParts(s) {
  const v = rawLivingSum(s);
  return v === null || v > MAX_LIVING_MANWON ? null : v;
}

/**
 * 세부 네 칸 입력 글(raws[k])을 한 칸만이 아니라 네 칸 모두 다시 읽어 state 변경을 만든다.
 * 네 칸의 맞는 값 합이 MAX_LIVING_MANWON 이하이면 네 칸을 모두 상태에 넣고(over: false),
 * 넘을 때만 지금 고친 칸(current)의 값을 받지 않고 over: true로 합계 오류를 알린다.
 * 그래서 넘친 뒤 다른 칸을 낮춰 합이 다시 상한 안으로 들어오면, 화면의 네 칸이 그대로 상태와 총액이 된다.
 * invalid[k]는 글은 있으나 금액으로 읽히지 않는 칸이다(그 칸은 null로 비운다).
 */
export function livingPartsPatch(raws, current) {
  const parsed = {};
  const invalid = {};
  for (const k of LIVING_PARTS) {
    const raw = String(raws?.[k] ?? '').trim();
    const v = raw === '' ? null : parseAmount(raw, { max: MAX_LIVING_MANWON });
    parsed[k] = v;
    invalid[k] = raw !== '' && v === null;
  }
  const values = LIVING_PARTS.map((k) => parsed[k]).filter((v) => v !== null);
  const over = values.length > 0 && values.reduce((a, b) => a + b, 0) > MAX_LIVING_MANWON;
  const patch = {};
  if (over) {
    if (LIVING_PARTS.includes(current)) patch[current + 'Manwon'] = null;
  } else {
    for (const k of LIVING_PARTS) patch[k + 'Manwon'] = parsed[k];
    // 네 칸이 모두 비면 합도 비운다(앞의 합을 남기지 않는다).
    if (values.length === 0) patch.livingManwon = null;
  }
  return { patch, over, invalid };
}

/** 프리셋 하나를 state 변경으로 바꾼다(세부 네 칸, 그 합인 월 생활비, 초기 정착비). 없는 이름이면 빈 변경. */
export function presetPatch(id) {
  const p = Object.hasOwn(LIVING_PRESETS, id) ? LIVING_PRESETS[id] : null;
  if (!p) return {};
  const patch = { settlementManwon: p.settlement };
  for (const k of LIVING_PARTS) patch[k + 'Manwon'] = p[k];
  patch.livingManwon = sumLivingParts(patch);
  return patch;
}

/** 예상치 비우기: 세부 네 칸, 월 생활비, 초기 정착비를 모두 null로 */
export function clearEstimatesPatch() {
  const patch = { livingManwon: null, settlementManwon: null };
  for (const k of LIVING_PARTS) patch[k + 'Manwon'] = null;
  return patch;
}

/** 저장된 값을 믿지 않고 하나씩 검사해 정한 꼴로 다시 짓는다. 틀린 칸은 기본값으로 둔다. */
export function normalizeState(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const s = { ...DEFAULT_STATE };
  if (LANGS.includes(r.lang)) s.lang = r.lang;
  if (TRACK_IDS.includes(r.track)) s.track = r.track;
  if (intIn(r.topik, 0, MAX_TOPIK)) s.topik = r.topik;
  s.given = ['track', 'topik'].filter((k) => Array.isArray(r.given) && r.given.includes(k) && s[k] !== null);
  if (intIn(r.fundsManwon, 0, MAX_FUNDS_MANWON)) s.fundsManwon = r.fundsManwon;
  if (REGION_IDS.includes(r.region)) s.region = r.region;
  if (intIn(r.livingManwon, 0, MAX_LIVING_MANWON)) s.livingManwon = r.livingManwon;
  for (const k of LIVING_PARTS) if (intIn(r[k + 'Manwon'], 0, MAX_LIVING_MANWON)) s[k + 'Manwon'] = r[k + 'Manwon'];
  if (intIn(r.settlementManwon, 0, MAX_SETTLEMENT_MANWON)) s.settlementManwon = r.settlementManwon;
  // 세부 칸을 하나라도 적었으면 월 생활비는 그 합이다(총액만 적은 상태는 위 값을 그대로 둔다).
  // 세부 합이 상한을 넘는 저장값은 자르지 않고 세부 칸과 월 생활비를 함께 비운다(총액과 세부 칸이 어긋나지 않게).
  if (isLivingSumOver(s)) {
    for (const k of LIVING_PARTS) s[k + 'Manwon'] = null;
    s.livingManwon = null;
  } else {
    const parts = sumLivingParts(s);
    if (parts !== null) s.livingManwon = parts;
  }
  if (CURRENCY_IDS.includes(r.fxCurrency)) s.fxCurrency = r.fxCurrency;
  if (typeof r.fxRate === 'number' && Number.isFinite(r.fxRate) && r.fxRate > 0 && r.fxRate <= MAX_FX_RATE) s.fxRate = r.fxRate;
  if (typeof r.openOnly === 'boolean') s.openOnly = r.openOnly;
  // 결과 화면은 세 가지를 모두 골랐을 때만 연다(app.js chooseFunds). 이미 연 결과 화면에서 자금 칸을 비우면
  // 과정 · 급수가 있는 한 결과 화면에 남아 「금액 입력 필요」로 내린다(이전 금액으로 판정하지 않는다).
  s.screen = r.screen === 'result' && canStayResult(s) ? 'result' : 'input';
  return s;
}

export const isReady = (s) => Boolean(s && s.track && s.topik !== null && s.fundsManwon !== null);
/** 결과 화면에 머물 수 있는가: 과정과 급수가 있으면 된다(자금이 비면 결과 화면은 「금액 입력 필요」만 보인다). */
export const canStayResult = (s) => Boolean(s && s.track && s.topik !== null);

/**
 * 입력값 보관. sessionStorage만 쓰고, 막혀 있으면(사생활 모드, 저장 거부) 이 탭의 메모리에만 둔다.
 * getStorage는 저장소를 돌려주는 함수다(창의 sessionStorage에 닿는 순간 던지는 브라우저가 있어 함수로 받는다).
 */
export function createStore(getStorage) {
  let storage = null;
  try {
    const s = getStorage();
    const probe = STORAGE_KEY + '.probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    storage = s;
  } catch { storage = null; }
  let memory = null;
  return {
    get persistent() { return storage !== null; },
    load() {
      if (storage) {
        try {
          const raw = storage.getItem(STORAGE_KEY);
          if (raw) return normalizeState(JSON.parse(raw));
        } catch { /* 깨진 값은 버리고 메모리로 */ }
      }
      return memory ? normalizeState(memory) : null;
    },
    save(state) {
      const clean = normalizeState(state);
      memory = clean;
      if (storage) {
        try { storage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch { storage = null; }
      }
      return clean;
    }
  };
}

/** 브라우저 언어로 첫 화면 언어를 정한다. 몽골어 · 한국어 · 영어 가운데 먼저 나온 것을 쓰고, 없으면 영어. */
export function detectLang(nav) {
  const list = [];
  try {
    if (nav && Array.isArray(nav.languages)) list.push(...nav.languages);
    else if (nav && nav.languages && typeof nav.languages.length === 'number') list.push(...Array.from(nav.languages));
    if (nav && typeof nav.language === 'string') list.push(nav.language);
  } catch { /* 읽을 수 없으면 영어 */ }
  for (const tag of list) {
    const primary = String(tag || '').trim().toLowerCase().split(/[-_]/)[0];
    if (LANGS.includes(primary)) return primary;
  }
  return 'en';
}

// 천 단위 쉼표는 맨 앞 숫자가 1~9일 때만 받는다(「0,680」을 680으로 읽으면 1,000배가 틀린다).
const THOUSANDS = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/;
/**
 * 숫자 칸의 글을 읽는다. 띄어쓰기는 무시하고, 쉼표는 천 단위 구분(1,400.5)일 때만 지운다.
 * 「0,68」 · 「0,680」 · 「00,100」처럼 앞자리가 0이거나 세 자리 단위가 아닌 쉼표는 잘못된 입력으로 거절한다(소수점은 마침표만). 틀리면 null.
 */
export function parseAmount(text, { max, decimal = false } = {}) {
  if (typeof text !== 'string' && typeof text !== 'number') return null;
  let s = String(text).replace(/\s/g, '');
  if (s.includes(',')) {
    if (!THOUSANDS.test(s)) return null;
    s = s.replace(/,/g, '');
  }
  if (!s || !(decimal ? /^\d+(?:\.\d+)?$/ : /^\d+$/).test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n > max) return null;
  if (decimal && n <= 0) return null;
  return decimal ? n : Math.trunc(n);
}

/** 재정 금액 규칙을 지금 공식 안내에서 같은 값으로 직접 읽었는가(PATH 앱 match.mjs의 firm과 같다). */
export const firmFinance = (r) => r.kind !== 'finance' || r.inCurrentGuide === true;

/** 판정에 쓸 수 있는 규칙: 시행 중(in-force)이고 확인한 날이 90일 안이며, 재정 금액은 지금 안내에서 직접 읽은 것. */
export function usableRules(rules = RULES, now = new Date()) {
  const old = new Set(staleItems(rules, [], now, STALE_DAYS).map((x) => x.id));
  return rules.filter((r) => r.status === 'in-force' && !old.has(r.id) && firmFinance(r));
}

/** 통화를 바꿀 때의 변경. 다른 통화로 바꾸면 앞 통화의 환율을 비운다(옛 환율로 새 통화를 셈하지 않는다). */
export function currencyPatch(state, currency) {
  if (!CURRENCY_IDS.includes(currency) || state?.fxCurrency === currency) return { fxCurrency: state?.fxCurrency ?? DEFAULT_STATE.fxCurrency };
  return { fxCurrency: currency, fxRate: null };
}

/** 실제 공개 과정만. 예시(example: true)는 쓰지 않는다. */
export function livePrograms(programs = PROGRAMS) {
  return programs.filter((p) => p.example === false);
}

/**
 * 빠른 자금 칩 4개. 시행 중(in-force)인 재정 규칙 금액에서 뽑고, 고른 과정의 비자 기준 둘(지방, 수도권)을 맨 앞에 둔다.
 * 칩은 금액을 고르는 손잡이일 뿐 판정이 아니므로, 확인한 날이 오래된 규칙도 금액은 쓴다(판정은 evaluate가 「확인 필요」로 내린다).
 */
export function fundChips(rules = RULES, track = null) {
  const visa = TRACKS[track]?.visa ?? 'D-2';
  const finance = rules.filter((r) => r.kind === 'finance' && r.status === 'in-force');
  const rank = (r) => (r.visa === visa ? 0 : 2) + (r.region === 'local' ? 0 : 1);
  const seen = new Set();
  const chips = [];
  for (const r of [...finance].sort((a, b) => rank(a) - rank(b) || a.won - b.won)) {
    const manwon = Math.round(r.won / 10000);
    if (seen.has(manwon)) continue;
    seen.add(manwon);
    chips.push({ manwon, won: r.won, visa: r.visa, region: r.region, ruleId: r.id });
    if (chips.length === 4) break;
  }
  return chips;
}

/** 지금 급수로 받는 가장 높은 장학 단계. 없으면 null. */
export function scholarshipStep(program, topik) {
  let best = null;
  for (const s of program.scholarship || []) if (s.topik <= topik) best = s;
  return best;
}

const OTHER_FEES = /기타\s*경비/;
/** 합계에 넣은 기숙사비에 식사가 들어 있는지. 기숙사 표시(dormLabel)의 영어 원문으로 본다. */
export const dormHasMeals = (program) => /meals included/i.test(program.dormLabel?.en || '');

/**
 * 대학이 공개한 첫 해 비용의 항목별 분해. 공개하지 않은 값(null)은 합계에 넣지 않고 빠진 항목으로 알린다.
 * stale(확인한 지 90일 경과)이면 장학금을 합계에서 빼지 않고 scholarshipPending으로만 알린다(옛 장학 기준으로 깎아 보이지 않는다).
 */
export function costBreakdown(program, topik, { stale = false } = {}) {
  const lines = [{ key: 'tuition', won: program.costs.tuition }];
  const missing = [];
  if (program.costs.dorm === null) missing.push('dorm');
  else lines.push({ key: 'dorm', won: program.costs.dorm, note: program.dormLabel || null });
  for (const item of program.oneTimeCosts || []) lines.push({ key: item.kind, won: item.won });
  const step = scholarshipStep(program, topik ?? 0);
  let scholarshipPending = null;
  if (step && stale) scholarshipPending = { level: step.topik, won: scholarshipAmount(program, step) };
  else if (step) lines.push({ key: 'scholarship', won: -scholarshipAmount(program, step), level: step.topik });
  // 합계에 넣은 기숙사비가 평일 식사를 포함하면 빠진 것은 주말 식비와 개인 경비뿐이다.
  if (program.costs.living === null) missing.push(program.costs.dorm !== null && dormHasMeals(program) ? 'livingWeekend' : 'living');
  if (!(program.oneTimeCosts || []).some((x) => x.kind === 'insurance')) missing.push('insurance');
  // 요강이 「기타경비는 들어 있지 않다」고 적은 과정은 그 항목도 빠진 것으로 알린다.
  if (OTHER_FEES.test(program.costsNote?.ko || '') || /other fees/i.test(program.costsNote?.en || '')) missing.push('other');
  const total = lines.reduce((sum, l) => sum + l.won, 0);
  return { lines, total, missing, scholarshipPending };
}

const kstToday = (now) => new Date((now instanceof Date ? now.getTime() : new Date(now).getTime()) + 9 * 3600000).toISOString().slice(0, 10);

/** 화면 전체의 계산. 조건을 바꾸면 이것만 다시 부른다. */
export function evaluate(state, { rules = RULES, programs = PROGRAMS, now = new Date() } = {}) {
  const s = normalizeState(state);
  const track = TRACKS[s.track] || TRACKS.undergraduate;
  const usable = usableRules(rules, now);
  const staleIds = new Set(staleItems(rules, programs, now, STALE_DAYS).map((x) => x.type + ':' + x.id));
  const fundsWon = s.fundsManwon === null ? null : s.fundsManwon * 10000;
  const topik = s.topik ?? 0;

  // 상단 판: 고른 과정의 비자와 고른 지역(지방 기본)의 시행 중 기준.
  const heroAny = financeRule(rules, track.visa, s.region);
  const heroRule = financeRule(usable, track.visa, s.region);
  const staleRule = heroAny && !heroRule ? heroAny : null;
  const hero = {
    visa: track.visa, region: s.region,
    rule: heroRule, staleRule,
    // 자동으로 견주지 않은 까닭: 지금 안내에서 직접 읽지 못한 금액이면 그 까닭을, 아니면 90일 경과를 알린다.
    reason: heroRule ? null : !staleRule ? 'noRule' : staleRule.inCurrentGuide !== true ? 'notInGuideReason' : 'staleReason',
    gap: heroRule && fundsWon !== null ? fundsWon - heroRule.won : null
  };
  const proof = proofRule(usable, track.visa);
  const waivers = announcedRules(rules, 'finance-waiver');

  // 0만 원도 적은 값이다(빈칸만 null).
  const living = s.livingManwon !== null ? s.livingManwon * 10000 * 12 : null;
  // 초기 1회 정착비(내 예상치). 0만 원도 적은 값이다.
  const settlementWon = s.settlementManwon !== null ? s.settlementManwon * 10000 : null;
  const items = livePrograms(programs).filter((p) => p.level === track.level).map((p) => {
    const stale = staleIds.has('program:' + p.id);
    const rule = financeRule(usable, p.visa, p.region);
    const need = p.requires.topik;
    // 확인한 지 90일이 지난 과정은 급수와 재정 판정을 「맞음」으로 보이지 않고 확인 필요로 내린다.
    const topikOk = stale ? null : topik >= need;
    const financeOk = stale || !rule || fundsWon === null ? null : fundsWon >= rule.won;
    const win = applyWindow(p, now);
    const costs = costBreakdown(p, topik, { stale });
    return {
      id: p.id, program: p, stale, window: win, closed: win.state === 'closed', open: win.state === 'open',
      topikNeed: need, topikOk, topikStatus: stale ? 'need-check' : topikOk ? 'met' : 'short',
      financeRule: rule, financeOk,
      financeStatus: financeOk === null ? 'need-check' : financeOk ? 'met' : 'short',
      financeShort: financeOk === false ? rule.won - fundsWon : 0,
      fit: !stale && topikOk === true && financeOk === true,
      costs,
      livingYear: living, settlementWon,
      myTotal: living !== null || settlementWon !== null ? costs.total + (living || 0) + (settlementWon || 0) : null
    };
  });
  // 「접수 중인 과정만 보기」를 켜면 화면과 복사표 모두 지금 접수 중(open)인 과정만 남긴다.
  const shown = s.openOnly ? items.filter((x) => x.open) : items;
  const hidden = items.filter((x) => !shown.includes(x));
  return {
    state: s, today: kstToday(now), track, fundsWon, hero, proof, waivers, settlementWon,
    programs: items,
    groups: { fit: shown.filter((x) => x.fit), review: shown.filter((x) => !x.fit) },
    hidden: {
      total: hidden.length,
      closed: hidden.filter((x) => x.window.state === 'closed').length,
      before: hidden.filter((x) => x.window.state === 'before').length,
      unknown: hidden.filter((x) => x.window.state === 'unknown').length
    },
    closedCount: items.filter((x) => x.closed).length,
    fx: s.fxRate ? { currency: s.fxCurrency, rate: s.fxRate } : null
  };
}

/** 내가 넣은 환율(1,000원당 현지 통화)로 바꾼 참고값. 환율이 없으면 null. */
export function toLocal(won, fx) {
  if (!fx || !(fx.rate > 0)) return null;
  const v = (won / 1000) * fx.rate;
  return fx.currency === 'USD' ? Math.round(v * 100) / 100 : Math.round(v);
}

/** 요강 장학금 안내에 예산 범위 안 조건부 감면이 적혀 있는가. */
export const hasConditionalScholarship = (program) => /예산 범위 안에서|within the budget/i.test((program?.scholarshipNote?.ko || '') + ' ' + (program?.scholarshipNote?.en || ''));

/** 요강 지원 조건에 TOPIK 대체 조건(어학당 수료 · 자체 시험 등)이 적혀 있는가. */
export const hasTopikAlternative = (program) => /대체|자체\s*시험|없어도.*지원할 수 있|으로도 지원할 수 있|alternatives|also qualifies/i.test((program?.requiresNote?.ko || '') + ' ' + (program?.requiresNote?.en || ''));

/** 요강 접수 일정 안내에 이번 마지막 마감일 이후의 다음 학기 접수 기간이 이미 공개돼 있는가. */
export function hasNextPublishedSchedule(program) {
  const ko = program?.applyNote?.ko || '';
  const en = program?.applyNote?.en || '';
  const rounds = Array.isArray(program?.applyRounds) ? program.applyRounds : [];
  const lastClose = rounds.length ? rounds[rounds.length - 1][1] : (program?.applyCloses || '');
  const koMatch = ko.match(/(?:이번 접수를 놓치면|다음\s*학기)[^.]*?접수[^.]*?(\d{4}-\d{2}-\d{2})/);
  const enMatch = en.match(/(?:if you miss|next term)[^.]*?takes applications from (\d{4}-\d{2}-\d{2})/i);
  const nextDate = koMatch?.[1] || enMatch?.[1] || null;
  if (!nextDate) return false;
  return !lastClose || nextDate > lastClose;
}

/** 접수 상태 한 줄. */
export function windowText(item, lang) {
  const w = item.window;
  const rounds = item.program.applyRounds;
  if (w.state === 'open') {
    const closes = rounds ? rounds[(w.round || 1) - 1][1] : item.program.applyCloses;
    if (!closes) return t(lang, 'windowUnknown');
    return w.round ? t(lang, 'windowOpenRound', { round: w.round, date: closes }) : t(lang, 'windowOpen', { date: closes });
  }
  if (w.state === 'before') {
    const opens = rounds ? rounds[(w.round || 1) - 1][0] : item.program.applyOpens;
    return w.round ? t(lang, 'windowBeforeRound', { round: w.round, date: opens }) : t(lang, 'windowBefore', { date: opens });
  }
  if (w.state === 'closed') return t(lang, hasNextPublishedSchedule(item.program) ? 'closedBadgeSeeSchedule' : 'closedBadge');
  return t(lang, 'windowUnknown');
}

/** 비용 줄의 이름. */
export function lineLabel(line, lang) {
  if (line.key === 'scholarship') return line.level ? t(lang, 'scholarship', { level: line.level }) : t(lang, 'scholarshipAll');
  return t(lang, line.key);
}

const MISSING_KEYS = Object.freeze({
  living: 'missingLiving', livingWeekend: 'missingLivingWeekend', dorm: 'missingDorm', insurance: 'missingInsurance', other: 'missingOther'
});
export const missingNames = (keys, lang) => keys.map((k) => t(lang, MISSING_KEYS[k]));

/** 과정 카드의 조건 표시(한국어 · 재정). */
export function conditionTexts(item, lang) {
  const topik = item.stale ? t(lang, 'topikStale') : item.topikNeed === 0 ? t(lang, 'topikOkNone')
    : item.topikOk ? t(lang, 'topikOk', { need: item.topikNeed })
    : t(lang, hasTopikAlternative(item.program) ? 'topikLackAlt' : 'topikLack', { need: item.topikNeed });
  const finance = item.stale ? t(lang, 'financeStale') : item.financeOk === null ? t(lang, 'financeCheck')
    : item.financeOk ? t(lang, 'financeOk') : t(lang, 'financeLack', { amount: formatWonShort(item.financeShort, lang) });
  return [
    { kind: 'topik', ok: item.topikOk, text: topik },
    { kind: 'finance', ok: item.financeOk, text: finance }
  ];
}

const NOTE_KEYS = Object.freeze(['requiresNote', 'costsNote', 'scholarshipNote', 'applyNote']);
/** 과정 카드에 그대로 보이는 요강 설명(지원 조건, 비용 안내, 장학금, 접수 일정). 몽골어 화면은 영어 원문이다. */
export function programNotes(program, lang) {
  return NOTE_KEYS.filter((k) => program[k]).map((k) => ({ key: k, label: t(lang, k), text: pickData(program[k], lang) }));
}

const GLOSS = Object.freeze([['glossJJ', /\bJJ-TOPIK\b/], ['glossKIIP', /\bKIIP\b/], ['glossEquiv', /equivalency exam/i]]);
/** 몽골어 화면에서 영어 요강 인용 아래 붙이는 용어 풀이 한 줄. 카드 요강에 나오는 용어만 적고, 없거나 다른 화면이면 null. */
export function glossaryText(program, lang) {
  if (lang !== 'mn') return null;
  const text = NOTE_KEYS.map((k) => pickData(program[k], lang)).join(' ');
  const items = GLOSS.filter(([, re]) => re.test(text)).map(([key]) => t(lang, key));
  return items.length ? t(lang, 'glossary', { items: items.join(' · ') }) : null;
}

/** 생활비나 초기 정착비를 적었을 때만 쓰는 따로 줄(대학 공개 비용과 내 예상치를 나눠 적는다). */
export function livingLine(item, lang) {
  if (item.myTotal === null) return null;
  const settlementWon = item.settlementWon ?? null;
  if (settlementWon !== null) {
    return t(lang, item.livingYear !== null ? 'totalLineFull' : 'totalLineSettlementOnly', {
      a: formatWon(item.costs.total, lang), b: item.livingYear !== null ? formatWon(item.livingYear, lang) : '',
      s: formatWon(settlementWon, lang), c: formatWon(item.myTotal, lang)
    });
  }
  return t(lang, 'livingLine', {
    a: formatWon(item.costs.total, lang), b: formatWon(item.livingYear, lang), c: formatWon(item.myTotal, lang)
  });
}

/** 비자별 잔고 증명 안내 한 줄(D-2 거래내역서 · D-4 잔고증명서, 둘 다 심사가 끝날 때까지 출금하지 않고 유지). */
export function proofText(proof, lang) {
  if (!proof) return null;
  return t(lang, proof.visa === 'D-4' ? 'proofD4' : 'proofD2', { issued: proof.issuedWithinDays, held: proof.heldDays });
}

/** 「접수 중인 과정만 보기」로 숨긴 과정 안내 한 줄. 마감 · 접수 전 · 일정 미확인 가운데 0개가 아닌 것만 적어 합이 숨긴 수와 같다. 없으면 null. */
export function hiddenText(result, lang) {
  const h = result.hidden;
  if (!h || !h.total) return null;
  const parts = [['closed', 'hiddenPartClosed'], ['before', 'hiddenPartBefore'], ['unknown', 'hiddenPartUnknown']]
    .filter(([k]) => h[k] > 0).map(([k, key]) => t(lang, key, { n: h[k] }));
  return t(lang, 'hiddenClosed', { n: h.total, parts: parts.join(', ') });
}

/** 90일 경과로 합계에서 빼지 않은 장학금 한 줄. 없으면 null. */
export function scholarshipPendingText(costs, lang) {
  const sp = costs.scholarshipPending;
  if (!sp) return null;
  return t(lang, 'scholarshipPending', { name: lineLabel({ key: 'scholarship', level: sp.level }, lang), amount: formatWon(sp.won, lang) });
}

/** 결과 화면의 약어 풀이 한 줄(대학 자료에 나오는 약어만). 한국어 화면이나 해당 약어가 없으면 null. */
export function abbrText(result, lang) {
  if (lang === 'ko') return null;
  const text = result.programs.map((x) => NOTE_KEYS.map((k) => pickData(x.program[k], lang)).join(' ')).join(' ');
  return /\bKIIP\b/.test(text) ? t(lang, 'abbrNote') : null;
}

/** 몽골어 화면의 영어 자료 안내(+ 약어 풀이). 다른 화면은 약어 풀이만, 둘 다 없으면 null. */
export function dataNoteText(result, lang) {
  const abbr = abbrText(result, lang);
  if (lang === 'mn') return t(lang, 'dataNote') + (abbr ? ' ' + abbr : '');
  return abbr;
}

/** 내 조건 한 줄 요약(좁은 화면의 접힌 조건 바). */
export function conditionsLine(state, lang) {
  const s = normalizeState(state);
  const track = TRACKS[s.track];
  const parts = [];
  if (track) parts.push(t(lang, track.label) + ' ' + track.visa);
  if (s.topik !== null) parts.push(topikName(s.topik, lang));
  if (s.fundsManwon !== null) parts.push(formatWonShort(s.fundsManwon * 10000, lang));
  return parts.join(', ');
}

/** 금액 옆에 붙이는 환산 참고값. */
export function localText(won, fx, lang) {
  const v = toLocal(won, fx);
  return v === null ? null : '≈ ' + formatLocal(v, fx.currency) + ' (' + t(lang, 'fxNote') + ')';
}

/** 복사할 「내 유학 조건표」. 화면에 보인 것과 같은 값만 쓴다. */
export function buildSummary(result, lang) {
  const s = result.state;
  const L = [];
  const fx = result.fx;
  const withFx = (won) => { const x = localText(won, fx, lang); return x ? formatWon(won, lang) + ' ' + x : formatWon(won, lang); };
  L.push(t(lang, 'summaryTitle') + ' (SYNK PATH)');
  L.push(t(lang, 'summaryTrack') + ': ' + t(lang, result.track.label) + ' ' + result.track.visa);
  L.push(t(lang, 'summaryTopik') + ': ' + topikName(s.topik, lang));
  if (result.fundsWon !== null) L.push(t(lang, 'summaryFunds') + ': ' + withFx(result.fundsWon));
  if (s.livingManwon !== null) L.push(t(lang, 'summaryLiving') + ': ' + formatWon(s.livingManwon * 10000, lang));
  if (s.settlementManwon !== null) L.push(t(lang, 'summarySettlement') + ': ' + formatWon(s.settlementManwon * 10000, lang));
  if (fx) L.push(t(lang, 'summaryFx') + ': ' + t(lang, 'summaryFxValue', { rate: fx.rate, currency: fx.currency }));
  L.push('');
  const h = result.hero;
  L.push(t(lang, 'heroKicker', { visa: h.visa }));
  if (h.rule) {
    L.push(t(lang, 'heroStandard', { region: regionName(h.region, lang) }) + ': ' + formatWonShort(h.rule.won, lang));
    if (h.gap !== null) L.push(t(lang, 'summaryGap') + ': ' + formatGap(h.gap, lang) + ' (' + gapSentence(h.gap, lang) + ')');
    L.push(t(lang, 'source') + ': ' + pickData(h.rule.source.title, lang) + ' ' + h.rule.source.url + ' (' + t(lang, 'checked') + ' ' + h.rule.checkedAt + ')');
  } else {
    L.push(t(lang, 'needsCheck') + ': ' + t(lang, h.reason));
    // 자동으로 견주지 않아도 직접 확인할 공식 출처와 확인일은 남긴다.
    const src = h.staleRule;
    if (src) L.push(t(lang, 'source') + ': ' + pickData(src.source.title, lang) + ' ' + src.source.url + ' (' + t(lang, 'checked') + ' ' + src.checkedAt + ')');
  }
  if (result.proof) L.push(proofText(result.proof, lang) + ' (' + t(lang, 'kvacName') + ': ' + result.proof.source.url + ')');
  for (const w of result.waivers) L.push(t(lang, 'waiver', { level: w.topik, date: w.basis }));
  const note = dataNoteText(result, lang);
  if (note) { L.push(''); L.push(note); }
  const hid = hiddenText(result, lang);
  if (hid) { L.push(''); L.push(t(lang, 'openOnly') + ': ' + hid); }
  for (const [key, list] of [['groupFit', result.groups.fit], ['groupReview', result.groups.review]]) {
    L.push('');
    L.push('[' + t(lang, key) + ']');
    if (!list.length) L.push('- ' + t(lang, 'groupEmpty'));
    for (const item of list) {
      const p = item.program;
      L.push('- ' + pickData(p.name, lang) + ' (' + pickData(p.place, lang) + ') / ' + windowText(item, lang));
      L.push('  ' + conditionTexts(item, lang).map((c) => c.text).join(', '));
      if (item.stale) L.push('  ' + t(lang, 'needsCheck') + ': ' + t(lang, 'staleReason'));
      L.push('  ' + t(lang, 'costTitle') + ': ' + withFx(item.costs.total));
      L.push('  ' + item.costs.lines.map((l) => lineLabel(l, lang) + ' ' + formatWon(l.won, lang)).join(', '));
      const pending = scholarshipPendingText(item.costs, lang);
      if (pending) L.push('  ' + pending);
      if (item.costs.missing.length) L.push('  ' + t(lang, 'missing') + ': ' + missingNames(item.costs.missing, lang).join(', '));
      // 금액만 옮기면 계열 · 기숙사 전제와 입학 뒤 조건이 빠지므로 요강 설명 네 가지를 모두 싣는다(화면은 장학금 · 접수 상세를 접어 둔다).
      for (const key of NOTE_KEYS) if (p[key]) L.push('  ' + t(lang, key) + ': ' + pickData(p[key], lang));
      const ll = livingLine(item, lang);
      if (ll) L.push('  ' + ll);
      L.push('  ' + t(lang, 'officialGuide') + ': ' + p.source.url + ' (' + t(lang, 'checked') + ' ' + p.checkedAt + ')');
    }
  }
  L.push('');
  L.push(t(lang, 'notice'));
  L.push(t(lang, 'summaryLink') + ': ' + PAGE_URL);
  return L.join('\n');
}

export function gapSentence(gap, lang) {
  if (gap > 0) return t(lang, 'heroAhead', { amount: formatWonShort(gap, lang) });
  if (gap < 0) return t(lang, 'heroShort', { amount: formatWonShort(-gap, lang) });
  return t(lang, 'heroEqual');
}
