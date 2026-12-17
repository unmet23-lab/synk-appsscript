// EXPERIENCE 가견적 계산 · 팝업 손익 계산 · 사전 알림 입력 검증 (순수 모듈, 입출력 없음).
// 숫자의 정본: docs/오리진/EXPERIENCE/기업_반나절_공감소통_설계_20261215.md 1절·5절,
//             docs/오리진/EXPERIENCE/주말_우주정거장_팝업_설계_20261215.md 5절.

export class QuoteError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ───────────── 기업 반나절 워크숍 ─────────────

export const TEAM_TALK_LIMITS = Object.freeze({ min: 12, max: 30 });
export const TEAM_TALK_KEYS = Object.freeze(['headcount', 'venue', 'region', 'pricingBasis']);

export const TEAM_TALK_VENUES = Object.freeze({
  onsite: { label: '귀사 방문', area: null, fee: 0 },
  gongchae: { label: '홍대·상수 공채', area: '27평', fee: 300_000 },
  yourspace: { label: '성수 뚝섬 유어스페이스성수', area: '25평', fee: 400_000 },
  alligreen: { label: '홍대·연희 올리그린', area: '22평', fee: 150_000 },
});

export const TEAM_TALK_REGIONS = Object.freeze({
  metro: { label: '수도권', travelMin: 0, travelMax: 0 },
  outside: { label: '수도권 외(출장 실비 협의)', travelMin: 150_000, travelMax: 300_000 },
});

export const PRICING_BASES = Object.freeze({
  conservative: { label: '보수 상한(35,000원/대 + 배송 30,000원)' },
  actual: { label: '2026-12-15 실측 포인트렌탈(32,500원/대, 10대 이상 배송 무료)' },
});

export const PRICE_PER_PERSON = 80_000;
export const MINIMUM_PROGRAM_FEE = 1_000_000;
export const PREP_CAP_RATIO = 0.4;

const TEAM_TALK_DEFAULTS = Object.freeze({ venue: 'onsite', region: 'metro', pricingBasis: 'conservative' });

/** 오류 문구에 넣을 값 이름. 객체({ toString: null } 등)는 문자열로 바꾸지 않아 500 대신 400이 나간다. */
export function safeValueLabel(v) {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v;
}

function pickEnum(value, table, field, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !Object.hasOwn(table, value)) {
    throw new QuoteError(400, `invalid_${field}`, `${field} 값이 올바르지 않습니다: ${safeValueLabel(value)}`);
  }
  return value;
}

function rejectUnknownKeys(input, allowed) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new QuoteError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  }
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw new QuoteError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
  }
}

/** 세 조 분배: 12→[4,4,4], 14→[5,5,4], 20→[7,7,6], 30→[10,10,10]. */
export function splitIntoGroups(n) {
  const base = Math.floor(n / 3);
  const rem = n % 3;
  return [0, 1, 2].map((i) => base + (i < rem ? 1 : 0));
}

/** 운영 대수와 대여 대수(예비 포함). 12→5, 13~15→7, 20→9, 30→12. */
export function headsetPlan(n) {
  const groups = splitIntoGroups(n);
  const maxGroup = Math.max(...groups);
  const operating = 2 * Math.ceil(maxGroup / 2);
  const spare = n >= 30 ? 2 : 1;
  return { groups, maxGroup, operating, spare, rentUnits: operating + spare };
}

export function headsetRentalCost(rentUnits, pricingBasis) {
  if (pricingBasis === 'actual') return rentUnits * 32_500 + (rentUnits >= 10 ? 0 : 30_000);
  return rentUnits * 35_000 + 30_000;
}

const pct1 = (part, whole) => Math.round((part / whole) * 1000) / 10;

export function calculateTeamTalkQuote(input = {}) {
  rejectUnknownKeys(input, TEAM_TALK_KEYS);
  const n = input.headcount;
  if (!Number.isInteger(n) || n < TEAM_TALK_LIMITS.min || n > TEAM_TALK_LIMITS.max) {
    throw new QuoteError(400, 'invalid_headcount', '참가 인원은 12~30명 사이의 정수여야 합니다.');
  }
  const venue = pickEnum(input.venue, TEAM_TALK_VENUES, 'venue', TEAM_TALK_DEFAULTS.venue);
  const region = pickEnum(input.region, TEAM_TALK_REGIONS, 'region', TEAM_TALK_DEFAULTS.region);
  const pricingBasis = pickEnum(input.pricingBasis, PRICING_BASES, 'pricingBasis', TEAM_TALK_DEFAULTS.pricingBasis);
  if (venue !== 'onsite' && region === 'outside') {
    throw new QuoteError(400, 'invalid_region_for_venue', '서울 대관 옵션을 선택한 경우 지역은 수도권으로 고정됩니다.');
  }

  const plan = headsetPlan(n);
  const programSupply = Math.max(MINIMUM_PROGRAM_FEE, n * PRICE_PER_PERSON);
  const minimumApplied = n * PRICE_PER_PERSON < MINIMUM_PROGRAM_FEE;
  const venueFee = TEAM_TALK_VENUES[venue].fee;
  const vat = Math.round(programSupply * 0.1);
  const travel = TEAM_TALK_REGIONS[region];

  const headsetCost = headsetRentalCost(plan.rentUnits, pricingBasis);
  const hygieneCost = n * 4_000;
  const reserveCost = 100_000;
  const prepCost = n >= 30 ? 300_000 : 275_000;
  const runCost = 300_000;
  const totalCost = headsetCost + hygieneCost + reserveCost + prepCost + runCost;
  const profit = programSupply - totalCost;

  return {
    input: { headcount: n, venue, region, pricingBasis },
    groups: plan.groups,
    maxGroup: plan.maxGroup,
    headsets: { operating: plan.operating, spare: plan.spare, rentUnits: plan.rentUnits },
    staff: { lead: 1, assistants: 2 },
    pricing: {
      perPerson: PRICE_PER_PERSON,
      minimumApplied,
      programSupply,
      vat,
      programTotalWithVat: programSupply + vat,
      venueFee,
      venueLabel: TEAM_TALK_VENUES[venue].label,
      venueArea: TEAM_TALK_VENUES[venue].area,
      travelMin: travel.travelMin,
      travelMax: travel.travelMax,
      regionLabel: travel.label,
      // 장소비는 실비 별도 정산이라 부가세 계산에 넣지 않는다.
      estimateMin: programSupply + vat + venueFee + travel.travelMin,
      estimateMax: programSupply + vat + venueFee + travel.travelMax,
    },
    internalEconomics: {
      pricingBasis,
      headsetCost,
      hygieneCost,
      reserveCost,
      prepCost,
      runCost,
      totalCost,
      profit,
      marginPct: pct1(profit, programSupply),
      prepRatioPct: pct1(prepCost, programSupply),
      prepCapPassed: prepCost / programSupply <= PREP_CAP_RATIO,
    },
  };
}

const won = (v) => `${v.toLocaleString('ko-KR')}원`;

/** 메일이나 메신저에 붙여 넣을 문의 초안. 서버에 저장하지 않는다. */
export function buildInquiryDraft(quote, meta = {}) {
  const company = typeof meta.company === 'string' && meta.company.trim() ? meta.company.trim().slice(0, 60) : '';
  const date = typeof meta.date === 'string' && meta.date.trim() ? meta.date.trim().slice(0, 40) : '';
  const p = quote.pricing;
  const n = quote.input.headcount;
  const lines = [
    '[SYNK EXPERIENCE 팀 소통 XR 워크숍 가견적 문의]',
    '',
    `회사명: ${company || '(입력 전)'}`,
    `희망일: ${date || '(협의)'}`,
    `참가 인원: ${n}명 (세 조 ${quote.groups.join('·')}명)`,
    `장소: ${p.venueLabel}${p.venueArea ? ` ${p.venueArea}` : ''}`,
    `지역: ${p.regionLabel}`,
    '',
    `프로그램비(부가세 별도): ${won(p.programSupply)}${p.minimumApplied ? ' (최소 진행비 적용)' : ` (1인 ${won(p.perPerson)})`}`,
    `부가세 10%: ${won(p.vat)}`,
  ];
  if (p.venueFee) lines.push(`대관료(장소 실비 별도): ${won(p.venueFee)}`);
  if (p.travelMax) lines.push(`수도권 외 출장 실비: ${won(p.travelMin)} ~ ${won(p.travelMax)} 협의`);
  lines.push(
    p.estimateMin === p.estimateMax
      ? `예상 합계: ${won(p.estimateMin)}`
      : `예상 합계: ${won(p.estimateMin)} ~ ${won(p.estimateMax)}`,
    '',
    `포함: 헤드셋 ${quote.headsets.rentUnits}대 대여와 사전 세팅, 진행자 1명과 보조 2명, 위생 커버와 소독 용품, 현장 워크시트, 7일 뒤 익명 적용률 요약 보고`,
    '',
    '위 조건으로 일정과 최종 견적을 문의드립니다.',
    '(사전 검토본 · 발송 전 금액 최종 확인)',
  );
  return lines.join('\n');
}

// ───────────── 팝업 「궤도 04」 손익 ─────────────

export const ORBIT_KEYS = Object.freeze(['venue', 'rental', 'ticketPrice', 'expectedGuests']);
export const ORBIT_CAPACITY = 160; // 20시간대 × 2존 × 4명
export const ORBIT_VENUES = Object.freeze({
  gongchae: { label: '홍대·상수 공채 27평(주말 2일)', cost: 600_000 },
  yourspace: { label: '성수 뚝섬 유어스페이스성수 25평(2일)', cost: 800_000 },
  conservative: { label: '보수 가정치', cost: 900_000 },
});
export const ORBIT_RENTALS = Object.freeze({
  actual: { label: '포인트렌탈 10대(배송 0원)', cost: 325_000 },
  actual_discount: { label: '포인트렌탈 10대 20% 할인', cost: 260_000 },
  conservative: { label: '보수 가정치 10대', cost: 380_000 },
});
export const ORBIT_TICKET_PRICES = Object.freeze([35_000, 30_000]);
export const ORBIT_FIXED_PARTS = Object.freeze({ bannerLan: 60_000, prepLabor: 450_000, onsiteLabor: 1_440_000 });
export const ORBIT_PRESETS = Object.freeze({ rate60: 96, rate80: 128 });
export const ORBIT_CANCEL = Object.freeze({ decisionDaysBefore: 9, venueFullRefundDaysBefore: 8, minimumRate: 0.3 });

export function calculateOrbitPopupQuote(input = {}) {
  rejectUnknownKeys(input, ORBIT_KEYS);
  const venue = pickEnum(input.venue, ORBIT_VENUES, 'venue', 'conservative');
  const rental = pickEnum(input.rental, ORBIT_RENTALS, 'rental', 'conservative');
  const ticketPrice = input.ticketPrice === undefined ? 35_000 : input.ticketPrice;
  if (!ORBIT_TICKET_PRICES.includes(ticketPrice)) {
    throw new QuoteError(400, 'invalid_ticketPrice', '티켓 가격은 35,000원 또는 30,000원입니다.');
  }
  const guests = input.expectedGuests === undefined ? ORBIT_PRESETS.rate60 : input.expectedGuests;
  if (!Number.isInteger(guests) || guests < 0 || guests > ORBIT_CAPACITY) {
    throw new QuoteError(400, 'invalid_expectedGuests', `예상 인원은 0~${ORBIT_CAPACITY}명 사이의 정수여야 합니다.`);
  }

  const venueCost = ORBIT_VENUES[venue].cost;
  const rentalCost = ORBIT_RENTALS[rental].cost;
  const fixedCost = venueCost + rentalCost + ORBIT_FIXED_PARTS.bannerLan + ORBIT_FIXED_PARTS.prepLabor + ORBIT_FIXED_PARTS.onsiteLabor;
  const netPerGuest = ticketPrice / 1.1;
  const variablePerGuest = Math.round(ticketPrice * 0.033) + 1000;
  const contribution = netPerGuest - variablePerGuest;
  const breakEvenGuests = Math.ceil(fixedCost / contribution);
  const netRevenue = guests * netPerGuest;
  const variableCost = guests * variablePerGuest;
  const profit = Math.round(netRevenue - fixedCost - variableCost);
  const minimumGuests = Math.ceil(ORBIT_CAPACITY * ORBIT_CANCEL.minimumRate);

  return {
    input: { venue, rental, ticketPrice, expectedGuests: guests },
    capacity: ORBIT_CAPACITY,
    venueLabel: ORBIT_VENUES[venue].label,
    rentalLabel: ORBIT_RENTALS[rental].label,
    venueCost,
    rentalCost,
    fixedCost,
    netPerGuest: Math.round(netPerGuest),
    variablePerGuest,
    contribution: Math.round(contribution * 100) / 100,
    breakEvenGuests,
    breakEvenRatePct: pct1(breakEvenGuests, ORBIT_CAPACITY),
    breakEvenReachable: breakEvenGuests <= ORBIT_CAPACITY,
    salesRatePct: pct1(guests, ORBIT_CAPACITY),
    netRevenue: Math.round(netRevenue),
    grossRevenue: guests * ticketPrice,
    variableCost,
    profit,
    prepRatioPct: guests > 0 ? pct1(ORBIT_FIXED_PARTS.prepLabor, netRevenue) : null,
    cancelRule: {
      decisionDaysBefore: ORBIT_CANCEL.decisionDaysBefore,
      venueFullRefundDaysBefore: ORBIT_CANCEL.venueFullRefundDaysBefore,
      minimumGuests,
      belowMinimum: guests < minimumGuests,
      text: `행사 ${ORBIT_CANCEL.decisionDaysBefore}일 전 예매가 ${minimumGuests}명(30%) 미만이면 취소합니다. 대관은 이용 ${ORBIT_CANCEL.venueFullRefundDaysBefore}일 전까지 100% 환불됩니다.`,
    },
  };
}

// ───────────── 팝업 사전 알림 입력 검증 ─────────────

export const WAITLIST_KEYS = Object.freeze(['email', 'teamSize', 'ageOver14', 'consentOnce']);
export const WAITLIST_FORBIDDEN_KEYS = Object.freeze(['name', 'phone', 'birth', 'address']);
export const WAITLIST_MESSAGES = Object.freeze({
  underAge: '만 14세 미만은 법정대리인 동의 없이 사전 알림을 신청할 수 없습니다. 보호자 동반 현장 안내를 확인해 주세요.',
  noConsent: '사전 검증판 익명 수요 집계 안내 확인에 동의해 주세요.',
});
const EMAIL_RE = /^[a-z0-9._%+-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return null;
  const local = email.slice(0, email.indexOf('@'));
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  return email;
}

/** 순서: 형식(400) → 나이(403) → 동의(400) → 이메일(400). 미성년 차단은 다른 칸보다 먼저 판정한다. */
export function validateWaitlistInput(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new QuoteError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  }
  for (const key of Object.keys(input)) {
    if (WAITLIST_FORBIDDEN_KEYS.includes(key)) {
      throw new QuoteError(400, 'forbidden_field', `이름, 연락처, 생년월일, 주소(${key})는 받지 않습니다.`);
    }
    if (!WAITLIST_KEYS.includes(key)) throw new QuoteError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
  }
  if (input.ageOver14 !== 'yes' && input.ageOver14 !== 'no') {
    throw new QuoteError(400, 'invalid_ageOver14', '만 14세 이상 여부를 골라 주세요.');
  }
  if (input.ageOver14 !== 'yes') throw new QuoteError(403, 'under_14', WAITLIST_MESSAGES.underAge);
  if (input.consentOnce !== true) throw new QuoteError(400, 'consent_required', WAITLIST_MESSAGES.noConsent);
  if (![2, 3, 4].includes(input.teamSize)) throw new QuoteError(400, 'invalid_teamSize', '팀 인원은 2, 3, 4명 중에서 골라 주세요.');
  const email = normalizeEmail(input.email);
  if (!email) throw new QuoteError(400, 'invalid_email', '이메일 형식을 확인해 주세요.');
  return { email, teamSize: input.teamSize };
}

// ───────────── 시니어 기관 방문 「기억의 소풍」 ─────────────
// 숫자의 정본: docs/오리진/EXPERIENCE/시니어_기관공급_VR쉼여행_설계_20261216.md 5절.
// 공급가는 부가세 별도 순매출이고, 완전 원가 대비 순매출 영업이익률 8.0% 이상을 만 원 단위 올림으로 지킨다.

export const REST_TRIP_LIMITS = Object.freeze({ min: 12, max: 20, doubleHeadcount: 24 });
export const REST_TRIP_KEYS = Object.freeze(['mode', 'headcount', 'region', 'pricingBasis', 'costIncreasePct', 'proposedBudget']);
export const REST_TRIP_MODES = Object.freeze({
  single: { label: '단회 방문 (12~20명)', baseFee: 850_000, perExtra: 45_000 },
  double: { label: '당일 오전·오후 2회 연속 (24명)', baseFee: 1_300_000, perExtra: 0 },
});
export const REST_TRIP_DISCLAIMER = '이 프로그램은 어르신의 여가와 정서적 쉼을 돕는 문화 체험이며, 치매 예방이나 인지 재활, 우울증 치료 등 의학적 진단이나 치료를 목적으로 하지 않습니다.';
export const REST_TRIP_MIN_MARGIN_RATIO = 0.08;
export const REST_TRIP_COST_INCREASE_MAX = 30;
export const REST_TRIP_BUDGET_MAX = 100_000_000;

const REST_CONCURRENT = 4; // 동시 착용 최대 4명 고정
const REST_HEADSETS = Object.freeze({ operating: 4, spare: 1, rentUnits: 5 });
const REST_HYGIENE_PER_PERSON = 3_500;
const REST_RESERVE = 80_000;

/** 공급가 ≥ 완전 원가 ÷ 0.92 를 만 원 단위 올림. 정수 원가를 100배 해 920,000으로 나눠 부동소수 오차를 줄인다. */
export const restTripMinSupplyForMargin = (cost) => Math.ceil((cost * 100) / 920_000) * 10_000;
const scaleCost = (cost, pct) => Math.round((cost * (100 + pct)) / 100);

function restHeadsetCost(pricingBasis) {
  return pricingBasis === 'actual' ? REST_HEADSETS.rentUnits * 32_500 + 30_000 : REST_HEADSETS.rentUnits * 35_000 + 30_000;
}

function restRunCost(mode, n) {
  if (mode === 'double') return 400_000;
  return n >= 17 ? 250_000 : 200_000;
}

/** 단회 조 편성: 4명씩 채우고 남은 인원을 마지막 조로 둔다. 12→[4,4,4], 14→[4,4,4,2], 17→[4,4,4,4,1]. */
export function restTripGroups(n) {
  const groups = [];
  for (let left = n; left > 0; left -= REST_CONCURRENT) groups.push(Math.min(REST_CONCURRENT, left));
  return groups;
}

export function calculateRestTripQuote(input = {}) {
  rejectUnknownKeys(input, REST_TRIP_KEYS);
  const mode = pickEnum(input.mode, REST_TRIP_MODES, 'mode', 'single');
  let n;
  if (mode === 'double') {
    n = input.headcount === undefined ? REST_TRIP_LIMITS.doubleHeadcount : input.headcount;
    if (n !== REST_TRIP_LIMITS.doubleHeadcount) {
      throw new QuoteError(400, 'invalid_headcount', '당일 2회 연속은 오전 12명과 오후 12명, 총 24명 기준입니다.');
    }
  } else {
    n = input.headcount;
    if (!Number.isInteger(n) || n < REST_TRIP_LIMITS.min || n > REST_TRIP_LIMITS.max) {
      throw new QuoteError(400, 'invalid_headcount', '단회 방문 인원은 12~20명 사이의 정수여야 합니다.');
    }
  }
  const region = pickEnum(input.region, TEAM_TALK_REGIONS, 'region', 'metro');
  const pricingBasis = pickEnum(input.pricingBasis, PRICING_BASES, 'pricingBasis', 'conservative');
  const costIncreasePct = input.costIncreasePct === undefined ? 0 : input.costIncreasePct;
  if (!Number.isInteger(costIncreasePct) || costIncreasePct < 0 || costIncreasePct > REST_TRIP_COST_INCREASE_MAX) {
    throw new QuoteError(400, 'invalid_costIncreasePct', `원가 상승률은 0~${REST_TRIP_COST_INCREASE_MAX} 사이의 정수(%)여야 합니다.`);
  }
  const proposedBudget = input.proposedBudget === undefined || input.proposedBudget === null ? null : input.proposedBudget;
  if (proposedBudget !== null && (!Number.isInteger(proposedBudget) || proposedBudget < 1 || proposedBudget > REST_TRIP_BUDGET_MAX)) {
    throw new QuoteError(400, 'invalid_proposedBudget', '기관 제시 예산은 1원 이상 100,000,000원 이하의 정수여야 합니다.');
  }

  // 회전 · 시간 · 조 편성
  const double = mode === 'double';
  const rotations = double ? 6 : Math.ceil(n / REST_CONCURRENT);
  const durationMinutes = double ? 180 : 15 + rotations * 18 + 21;
  const sessions = double ? 2 : 1;
  const groups = double ? [4, 4, 4, 4, 4, 4] : restTripGroups(n);

  // 완전 원가(항목은 기본값, 상승률은 합계에 한 번만 반영)
  const headsetCost = restHeadsetCost(pricingBasis);
  const hygieneCost = n * REST_HYGIENE_PER_PERSON;
  const reserveCost = REST_RESERVE;
  const basePrepCost = double ? 300_000 : 250_000;
  const runCost = restRunCost(mode, n);
  const baseTotalCost = headsetCost + hygieneCost + reserveCost + basePrepCost + runCost;
  const totalCost = scaleCost(baseTotalCost, costIncreasePct);
  const prepCost = scaleCost(basePrepCost, costIncreasePct);

  // 동적 최소 공급가
  const modeInfo = REST_TRIP_MODES[mode];
  let baseSupply;
  let recommendedSupply;
  let minFee12 = null;
  if (double) {
    baseSupply = modeInfo.baseFee;
    recommendedSupply = Math.max(modeInfo.baseFee, restTripMinSupplyForMargin(totalCost));
  } else {
    const c12 = scaleCost(headsetCost + 12 * REST_HYGIENE_PER_PERSON + REST_RESERVE + 250_000 + 200_000, costIncreasePct);
    minFee12 = Math.max(modeInfo.baseFee, restTripMinSupplyForMargin(c12));
    baseSupply = modeInfo.baseFee + (n - 12) * modeInfo.perExtra;
    recommendedSupply = Math.max(minFee12 + (n - 12) * modeInfo.perExtra, restTripMinSupplyForMargin(totalCost));
  }
  const dynamicFloorRaised = recommendedSupply > baseSupply;
  const perSessionSupply = double ? Math.round(recommendedSupply / 2) : null;

  // 같은 원가 기준과 상승률로 계산한 당일 2회 연속 최소 공급가(단회 거절 안내와 편성 버튼 보조 문구에 쓴다)
  const doubleTotalCost = double
    ? totalCost
    : scaleCost(headsetCost + REST_TRIP_LIMITS.doubleHeadcount * REST_HYGIENE_PER_PERSON + REST_RESERVE + 300_000 + restRunCost('double', REST_TRIP_LIMITS.doubleHeadcount), costIncreasePct);
  const doubleMinSupply = Math.max(REST_TRIP_MODES.double.baseFee, restTripMinSupplyForMargin(doubleTotalCost));
  const doublePerSession = Math.round(doubleMinSupply / 2);
  let singleMinFee12 = minFee12;
  if (double) {
    const c12 = scaleCost(headsetCost + 12 * REST_HYGIENE_PER_PERSON + REST_RESERVE + 250_000 + 200_000, costIncreasePct);
    singleMinFee12 = Math.max(REST_TRIP_MODES.single.baseFee, restTripMinSupplyForMargin(c12));
  }

  const travel = TEAM_TALK_REGIONS[region];
  const vat = Math.round(recommendedSupply * 0.1);
  const profit = recommendedSupply - totalCost;

  let budgetCheck = null;
  if (proposedBudget !== null) {
    const accepted = proposedBudget >= recommendedSupply;
    const budgetWon = won(proposedBudget);
    const floorWon = won(recommendedSupply);
    let message;
    if (accepted && travel.travelMax > 0) message = `제시 예산 ${budgetWon}은 프로그램 최소 공급가(${floorWon}) 이상이라 진행 가능합니다(수도권 외 출장 실비 ${won(travel.travelMin)}~${won(travel.travelMax)} 별도 협의).`;
    else if (accepted) message = `제시 예산 ${budgetWon}은 최소 공급가(${floorWon}) 이상이라 진행 가능합니다.`;
    else if (double) message = `제시 예산 ${budgetWon}은 당일 2회 연속 최소 공급가(${floorWon}) 미만이라 진행이 어렵습니다. 안전 보조 2명(1대2 밀착)을 줄여 단가를 낮추지 않습니다.`;
    else message = `제시 예산 ${budgetWon}은 최소 공급가(${floorWon}) 미만이라 단독 진행이 어렵습니다. 안전 보조 2명(1대2 밀착)을 줄여 단가를 낮추지 않으며, 회당 예산이 부족한 기관에는 당일 오전과 오후 2회 연속 편성(회당 ${won(doublePerSession)} 기준, 합산 ${won(doubleMinSupply)} 이상)을 안내합니다.`;
    budgetCheck = { proposedBudget, accepted, shortfall: accepted ? 0 : recommendedSupply - proposedBudget, message };
  }

  return {
    input: { mode, headcount: n, region, pricingBasis, costIncreasePct, proposedBudget },
    modeLabel: modeInfo.label,
    sessions,
    rotations,
    durationMinutes,
    groups,
    maxConcurrent: REST_CONCURRENT,
    headsets: { ...REST_HEADSETS },
    staff: { lead: 1, safetyAssistants: 2, institutionStaff: 1 },
    pricing: {
      baseSupply,
      minFee12,
      perExtra: modeInfo.perExtra,
      recommendedSupply,
      dynamicFloorRaised,
      perSessionSupply,
      vat,
      supplyWithVat: recommendedSupply + vat,
      travelMin: travel.travelMin,
      travelMax: travel.travelMax,
      regionLabel: travel.label,
      estimateMin: recommendedSupply + vat + travel.travelMin,
      estimateMax: recommendedSupply + vat + travel.travelMax,
    },
    internalEconomics: {
      pricingBasis,
      costIncreasePct,
      headsetCost,
      hygieneCost,
      reserveCost,
      basePrepCost,
      runCost,
      baseTotalCost,
      prepCost,
      totalCost,
      profit,
      marginPct: pct1(profit, recommendedSupply),
      prepRatioPct: pct1(prepCost, recommendedSupply),
      prepCapPassed: BigInt(prepCost) * 10n <= BigInt(recommendedSupply) * 4n,
    },
    budgetCheck,
    doubleReference: { recommendedSupply: doubleMinSupply, perSessionSupply: doublePerSession },
    singleReference: { minFee12: singleMinFee12 },
    disclaimer: REST_TRIP_DISCLAIMER,
  };
}

/** 기관에 보낼 제안 · 문의 초안. 서버에 저장하지 않으며 가운뎃점과 줄표를 쓰지 않는다. */
const cleanDraftText = (v) => v
  .replace(/[·—]/g, ', ')
  .replace(/\s*,(?:\s*,)+/g, ',')
  .replace(/\s*,\s*/g, ', ')
  .replace(/^[,\s]+|[,\s]+$/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();

export function buildRestTripInquiryDraft(quote, meta = {}) {
  const institution = typeof meta.institution === 'string' ? cleanDraftText(meta.institution.trim().slice(0, 60)) : '';
  const date = typeof meta.date === 'string' ? cleanDraftText(meta.date.trim().slice(0, 40)) : '';
  const p = quote.pricing;
  const double = quote.input.mode === 'double';
  const lines = [
    '[SYNK EXPERIENCE 기억의 소풍 기관 방문 가견적 문의]',
    '',
    `기관명: ${institution || '(입력 전)'}`,
    `희망일: ${date || '(협의)'}`,
    `편성: ${double
      ? '당일 오전과 오후 2회 연속 24명 (회당 12명, 총 180분)'
      : `단회 방문 ${quote.input.headcount}명 (${quote.rotations}회전, ${quote.durationMinutes}분)`}`,
    `지역: ${p.regionLabel}`,
    '',
    `공급가(부가세 별도): ${won(p.recommendedSupply)}${double ? ` (회당 ${won(p.perSessionSupply)})` : ''}`,
    `부가세 10%: ${won(p.vat)}`,
  ];
  if (p.travelMax) lines.push(`수도권 외 출장 실비: ${won(p.travelMin)} ~ ${won(p.travelMax)} 협의`);
  lines.push(
    p.estimateMin === p.estimateMax
      ? `예상 합계: ${won(p.estimateMin)}`
      : `예상 합계: ${won(p.estimateMin)} ~ ${won(p.estimateMax)}`,
    '',
    '포함: 헤드셋 5대(운영 4대, 예비 1대), 주 진행자 1명과 안전 보조 2명(전 구간 1대2 밀착), 일회용 위생 커버와 저자극 소독 용품, 대형 TV 함께 보기 화면, 큰 글씨 무기명 질문 카드(당일 현장 파쇄)',
    '필수 조건: 기관 담당자 1명 이상 상시 동석, 팔걸이 고정 의자 또는 브레이크 잠금 휠체어, 프로그램실 대형 TV 또는 프로젝터',
    '',
    REST_TRIP_DISCLAIMER,
    '',
    '위 조건으로 일정과 최종 견적을 문의드립니다.',
    '(사전 검토본, 발송 전 금액과 일정을 최종 확인합니다)',
  );
  return lines.join('\n');
}
