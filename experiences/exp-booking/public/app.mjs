// EXPERIENCE 가견적 · 사전 알림 클라이언트.
// 계산은 서버와 같은 순수 모듈로 그 자리에서 하고, 서버 계산과의 일치 여부는 뒤에서 확인해 상태줄에 알린다.
// 외부 주소로는 아무 요청도 보내지 않는다(같은 출처 /api만).

import {
  calculateTeamTalkQuote, calculateOrbitPopupQuote, buildInquiryDraft, TEAM_TALK_LIMITS, ORBIT_CAPACITY, WAITLIST_MESSAGES,
  calculateRestTripQuote, buildRestTripInquiryDraft, REST_TRIP_LIMITS, REST_TRIP_BUDGET_MAX,
} from '/src/quote-engine.mjs';
import { calculateRefund, evaluateLaborCap, REFUND_PRODUCTS, REFUND_REASONS, LABOR_STAGES } from '/src/prelaunch-calc.mjs';

const $ = (id) => document.getElementById(id);

// ── 운영자 인증 키(티켓 발급 · 체크인 · 환불 · 집계 전용) ──
// 운영자 접속 주소(#op=<키>)로 열면 바로 메모리로 읽고 주소창에서 지운다. localStorage · sessionStorage에는 저장하지 않는다.
let operatorToken = '';
let operatorTokenFromLink = false;
let operatorAuthState = 'none'; // none(키 없음) · set(키 있음) · ok(서버가 받음) · bad(서버가 거부)
{
  const m = /^#op=([^&]*)/.exec(location.hash);
  if (m) {
    try { operatorToken = decodeURIComponent(m[1]).trim(); } catch { operatorToken = ''; }
    operatorTokenFromLink = operatorToken !== '';
    operatorAuthState = operatorTokenFromLink ? 'set' : 'none';
    window.history.replaceState(null, '', location.pathname + location.search);
  }
}
const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('ko-KR')}원`;

const VIEWS = {
  team: '기업 반나절 가견적 계산기',
  waitlist: '궤도 04 팝업 사전 알림',
  orbit: '팝업 손익 시뮬레이터(운영자)',
  kit: '소개서 · 현장 인쇄 키트',
  prelaunch: '선행 관문 · 티켓 · 환불(운영자)',
  rest: '기억의 소풍 기관 가견적',
};
const VIEW_ORDER = Object.keys(VIEWS);
const KIT_URLS = { proposal: '/kit/proposal', 'print-pack': '/kit/print-pack', 'ops-manual': '/kit/ops-manual', 'rest-trip': '/kit/rest-trip', 'orbit04-venue': '/kit/orbit04-venue', brochure: '/kit/brochure' };
const KIT_ORDER = Object.keys(KIT_URLS);
const KIT_LINES = { proposal: '소개서 A4 1쪽', 'print-pack': '현장 인쇄 키트 A4 4쪽', 'ops-manual': '실견적 질문지 · 현장 매뉴얼 A4 2쪽', 'rest-trip': '기억의 소풍 기관·현장 키트 A4 4쪽', 'orbit04-venue': '궤도 04 공간 제휴 제안서 A4 1쪽', brochure: '3상품 통합 브로슈어 A4 4쪽' };
const KIT_GUIDES = {
  proposal: ['A4 세로 1쪽입니다.', '담당자에게 보내는 기업 워크숍 안내서입니다.', '여백 기본값, 배율 100%로 인쇄합니다.', '발송 전에 최종 금액을 확인합니다.'],
  'print-pack': ['A4 세로 4쪽입니다.', '1~2쪽은 큐시트와 MR 지침서입니다.', '3쪽 대체 카드는 점선을 따라 절취합니다.', '4쪽 만 14세 미만 보호자 동의서는 행사 뒤 보관 사유가 없으면 즉시 파기합니다.'],
  'ops-manual': ['A4 세로 2쪽입니다.', '1쪽은 서울 대관 3곳과 포인트렌탈 실견적 질문표입니다.', '2쪽은 당일 6단계 타임라인과 비상 중단·환불 기준입니다.', '전화로 확인할 때 바로 체크합니다.'],
  'rest-trip': ['A4 세로 4쪽입니다.', '1쪽은 기관 소개서, 4쪽은 사전 준비·안전 동석 확인서입니다.', '2쪽은 진행자 큐시트와 역할별 40% 인건비 관찰지입니다.', '3쪽 A5 큰 글씨 무기명 카드 2매는 점선을 따라 절취하고 당일 현장에서 즉시 파쇄합니다.'],
  'orbit04-venue': ['A4 세로 1쪽입니다.', '대관처와 백화점, 지자체 담당자에게 보내는 궤도 04 팝업 제안서입니다.', '여백 기본값, 배율 100%로 인쇄합니다.', '보내기 전에 일정과 대관 조건을 확인합니다.'],
  brochure: ['A4 세로 4쪽입니다.', '1쪽은 표지, 2~3쪽은 세 가지 체험 소개입니다.', '4쪽은 비교표와 공통 안전 기준, 도입 절차입니다.', '세 가지 체험을 처음 소개하는 기업과 기관에 함께 보냅니다.'],
};
const STORE_KEY = 'synk-exp-booking:v1';

// ───────────── 상태 ─────────────

const DEFAULT_STATE = {
  view: 'team',
  headcount: 14, venue: 'onsite', region: 'metro', pricingBasis: 'conservative',
  orbitVenue: 'gongchae', orbitRental: 'actual', orbitTicket: '35000', expectedGuests: 96,
  teamSize: '', kit: 'proposal',
  plProduct: 'team_talk', plReason: 'customer_cancel', plStage: 'pre_event', plTeam: '2', plRevisit: 'first_event',
  restMode: 'single', restHeadcount: 12, restRegion: 'metro', restBasis: 'conservative', restCostInc: 0,
};
const REVISIT_CHOICES = ['first_event', 'present_prior_code', 'no_prior_visit', 'unknown_unpresented'];

// 계산 입력 묶기. loadState()가 저장 상태를 검증할 때 먼저 부르므로 함수 선언으로 두어 선언 순서와 상관없이 쓸 수 있게 한다.
function teamInput(s) {
  return { headcount: s.headcount, venue: s.venue, region: s.region, pricingBasis: s.pricingBasis };
}
function orbitInput(s) {
  return { venue: s.orbitVenue, rental: s.orbitRental, ticketPrice: Number(s.orbitTicket), expectedGuests: s.expectedGuests };
}
// 당일 2회 연속은 24명 고정이라 단회 인원(restHeadcount)은 그대로 두고 계산에만 24명을 넣는다.
function restInput(s, proposedBudget = null) {
  return {
    mode: s.restMode,
    headcount: s.restMode === 'double' ? REST_TRIP_LIMITS.doubleHeadcount : s.restHeadcount,
    region: s.restRegion,
    pricingBasis: s.restBasis,
    costIncreasePct: s.restCostInc,
    proposedBudget,
  };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    const merged = { ...DEFAULT_STATE };
    // 이메일 같은 개인 입력은 저장하지 않는다. 계산 조건과 보던 화면만 이어 간다.
    for (const key of ['view', 'headcount', 'venue', 'region', 'pricingBasis', 'orbitVenue', 'orbitRental', 'orbitTicket', 'expectedGuests', 'kit',
      'plProduct', 'plReason', 'plStage', 'plTeam', 'plRevisit', 'restMode', 'restHeadcount', 'restRegion', 'restBasis', 'restCostInc']) {
      if (key in saved) merged[key] = saved[key];
    }
    calculateTeamTalkQuote(teamInput(merged));
    calculateOrbitPopupQuote(orbitInput(merged));
    if (!Number.isInteger(merged.restHeadcount) || merged.restHeadcount < REST_TRIP_LIMITS.min || merged.restHeadcount > REST_TRIP_LIMITS.max) throw new Error('bad rest');
    calculateRestTripQuote(restInput(merged));
    if (typeof merged.view !== 'string' || typeof merged.kit !== 'string' || !Object.hasOwn(VIEWS, merged.view) || !Object.hasOwn(KIT_URLS, merged.kit)) throw new Error('bad view');
    if (!REFUND_PRODUCTS.includes(merged.plProduct) || !REFUND_REASONS.includes(merged.plReason) || !LABOR_STAGES.includes(merged.plStage)
      || !['2', '3', '4'].includes(merged.plTeam) || !REVISIT_CHOICES.includes(merged.plRevisit)) throw new Error('bad prelaunch');
    return merged;
  } catch {
    return { ...DEFAULT_STATE };
  }
}

// 주소의 ?view= 가 허용된 화면이면 저장된 화면보다 먼저 연다(예: 궤도 04 대기 줄 화면의 ?view=waitlist).
function viewFromQuery(search) {
  let view = null;
  try { view = new URLSearchParams(search).get('view'); } catch { view = null; }
  return view && Object.hasOwn(VIEWS, view) ? view : null;
}

let state = loadState();
{
  const queryView = viewFromQuery(location.search);
  if (queryView) state = { ...state, view: queryView };
}
const undoHistory = [];

function persist() {
  const { teamSize, ...rest } = state;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(rest)); } catch { /* 저장 공간이 없어도 화면은 돈다 */ }
}

// 토스트에 쓰는 「고른 값」 이름. 분류명이 아니라 실제로 고른 값을 말한다.
const VALUE_NAMES = {
  venue: { onsite: '귀사 방문', alligreen: '홍대·연희 올리그린 대관', gongchae: '홍대·상수 공채 대관', yourspace: '성수 유어스페이스성수 대관' },
  region: { metro: '수도권', outside: '수도권 외 출장' },
  pricingBasis: { actual: '포인트렌탈 실측 원가', conservative: '보수 상한 원가' },
  orbitVenue: { gongchae: '공채 27평 대관', yourspace: '유어스페이스성수 대관', conservative: '보수 가정치 대관' },
  orbitRental: { actual: '포인트렌탈 헤드셋', actual_discount: '포인트렌탈 20% 할인 헤드셋', conservative: '보수 가정치 헤드셋' },
  plProduct: { team_talk: '기업 반나절 워크숍', orbit04: '궤도 04 팝업', rest_trip: '시니어 기억의 소풍' },
  restMode: { single: '단회 방문', double: '당일 2회 연속' },
  restRegion: { metro: '수도권', outside: '수도권 외 출장' },
  restBasis: { actual: '포인트렌탈 실측 원가', conservative: '보수 상한 원가' },
  plReason: { customer_cancel: '고객 취소', host_safety_stop: '주최 측 안전 중단', host_labor_cap_stop: '인건비 40% 초과 중단', host_equipment_fault: '장비·서버 장애', host_min_unmet: '최소 인원 미달', host_venue_cancel: '대관 취소' },
  plStage: { pre_event: '진행 전', in_progress: '진행 중', post_event: '종료 후' },
  plTeam: { 2: '팀 인원 2명', 3: '팀 인원 3명', 4: '팀 인원 4명' },
  plRevisit: { first_event: '1차 행사 첫 발급', present_prior_code: '이전 행사 코드 제시', no_prior_visit: '이전 방문 없음 확인', unknown_unpresented: '코드 미제시(확인 불가)' },
};
const LABELS = {
  headcount: (v) => `인원 ${v}명`,
  orbitTicket: (v) => `티켓 ${Number(v).toLocaleString('ko-KR')}원`,
  expectedGuests: (v) => `예상 ${v}명`,
  restHeadcount: (v) => `인원 ${v}명`,
  restCostInc: (v) => `원가 ${v}% 상승`,
};
for (const [key, names] of Object.entries(VALUE_NAMES)) LABELS[key] = (v) => names[v];

// 받침에 맞춰 「로」와 「으로」를 고른다. 받침이 없거나 ㄹ 받침이면 「로」다.
const DIGIT_HAS_FINAL = { 0: true, 1: false, 2: false, 3: true, 4: false, 5: false, 6: true, 7: false, 8: false, 9: false };
function withRo(word) {
  const text = String(word ?? '').trim();
  const last = text.at(-1) ?? '';
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const final = (code - 0xac00) % 28;
    return `${text}${final === 0 || final === 8 ? '로' : '으로'}`;
  }
  if (/[0-9]/.test(last)) return `${text}${DIGIT_HAS_FINAL[last] ? '으로' : '로'}`;
  return `${text}(으)로`;
}

function changeToast(key, value) {
  const name = LABELS[key]?.(value);
  return name ? `${withRo(name)} 바꿨습니다` : '조건을 바꿨습니다';
}

/** 계산 조건을 바꾼다. undoable이면 되돌리기 알림을 띄운다. */
function update(patch, { undoable = true, label } = {}) {
  const before = {};
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    if (state[key] !== value) { before[key] = state[key]; changed = true; }
  }
  if (!changed) return;
  if (undoable) undoHistory.push(before);
  if (undoHistory.length > 50) undoHistory.shift();
  state = { ...state, ...patch };
  persist();
  render();
  if (undoable) {
    const key = Object.keys(patch)[0];
    toast(label ?? changeToast(key, patch[key]), { undo: true });
  }
}

function undo() {
  const before = undoHistory.pop();
  if (!before) { toast('되돌릴 변경이 없습니다'); return; }
  state = { ...state, ...before };
  persist();
  render();
  toast('직전 변경을 되돌렸습니다');
}

// ───────────── 그리기 ─────────────

let teamQuote = null;
let orbitQuote = null;
let waitSummary = null;

function setSeg(name, value) {
  for (const group of document.querySelectorAll(`.seg[data-name="${name}"]`)) {
    for (const btn of group.querySelectorAll('button')) {
      const on = btn.dataset.value === String(value);
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on || (!value && btn === group.firstElementChild) ? 0 : -1;
    }
  }
}

function receipt(el, rows) {
  el.replaceChildren();
  for (const [label, value, cls = ''] of rows) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    if (cls) { dt.className = cls.includes('strong') ? 'strong' : ''; dd.className = cls; }
    el.append(dt, dd);
  }
}

function draftText() {
  return buildInquiryDraft(teamQuote, { company: $('meta-company').value, date: $('meta-date').value });
}

function renderTeam() {
  teamQuote = calculateTeamTalkQuote(teamInput(state));
  const q = teamQuote;
  const p = q.pricing;
  const e = q.internalEconomics;
  $('headcount-out').firstChild.textContent = String(state.headcount);
  $('headcount-range').value = String(state.headcount);
  for (const btn of document.querySelectorAll('.step[data-step]')) {
    const next = state.headcount + Number(btn.dataset.step);
    btn.disabled = next < TEAM_TALK_LIMITS.min || next > TEAM_TALK_LIMITS.max;
  }
  setSeg('venue', state.venue);
  setSeg('region', state.region);
  const regionLocked = state.venue !== 'onsite';
  for (const btn of document.querySelectorAll('.seg[data-name="region"] button[data-value="outside"]')) {
    btn.disabled = regionLocked;
    btn.setAttribute('aria-disabled', String(regionLocked));
  }
  $('region-lock').hidden = !regionLocked;
  setSeg('pricingBasis', state.pricingBasis);
  const cells = $('plan-row').children;
  q.groups.forEach((g, i) => { cells[i].textContent = `${g}명`; });
  cells[3].textContent = `${q.headsets.operating}대`;
  cells[4].textContent = `${q.headsets.rentUnits}대`;

  const range = p.estimateMin === p.estimateMax ? won(p.estimateMin) : `${won(p.estimateMin)} ~ ${won(p.estimateMax)}`;
  $('t-total').textContent = won(p.programSupply);
  $('t-total-sub').textContent = `${state.headcount}명 · ${p.minimumApplied ? '최소 진행비 적용' : `1인 ${won(p.perPerson)}`} · 부가세와 별도 항목을 더하면 ${range}`;
  const rows = [
    ['프로그램비 (부가세 별도)', won(p.programSupply)],
    ['부가세 10%', won(p.vat)],
    [`대관료 (${p.venueLabel}, 실비 별도)`, p.venueFee ? won(p.venueFee) : '0원'],
    [`출장 실비 (${state.region === 'metro' ? '수도권' : '수도권 외 협의'})`, p.travelMax ? `${won(p.travelMin)} ~ ${won(p.travelMax)}` : '0원'],
    ['예상 합계', range, 'strong'],
    ['헤드셋 대여', `${q.headsets.rentUnits}대 (운영 ${q.headsets.operating} · 예비 ${q.headsets.spare})`],
    ['진행 인력', '진행자 1명 · 보조 2명'],
  ];
  receipt($('t-receipt'), rows);

  $('basis-tag').textContent = state.pricingBasis === 'actual' ? '포인트렌탈 실측' : '보수 상한';
  receipt($('t-econ'), [
    ['헤드셋 대여 + 배송', won(e.headsetCost)],
    ['위생 · 인쇄 (1인 4,000원)', won(e.hygieneCost)],
    ['출장 · 운영 예비', won(e.reserveCost)],
    ['준비 · 수습 인건비', won(e.prepCost)],
    ['본 진행 인건비 (3시간)', won(e.runCost)],
    ['총원가', won(e.totalCost), 'strong'],
    ['영업이익 (마진율)', `${signed(e.profit)} (${e.marginPct}%)`, e.profit >= 0 ? 'ok' : 'bad'],
    ['준비 · 수습 비중 (상한 40%)', `${e.prepRatioPct}% ${e.prepCapPassed ? '통과' : '중단'}`, e.prepCapPassed ? 'ok' : 'bad'],
  ]);
  $('t-draft').textContent = draftText();
}

function renderOrbit() {
  orbitQuote = calculateOrbitPopupQuote(orbitInput(state));
  const o = orbitQuote;
  setSeg('orbitVenue', state.orbitVenue);
  setSeg('orbitRental', state.orbitRental);
  setSeg('orbitTicket', state.orbitTicket);
  $('guests-out').firstChild.textContent = String(state.expectedGuests);
  $('guests-range').value = String(state.expectedGuests);
  $('gauge-fill').style.width = `${(state.expectedGuests / ORBIT_CAPACITY) * 100}%`;
  $('gauge-bep').style.left = `${Math.min(100, (o.breakEvenGuests / ORBIT_CAPACITY) * 100)}%`;
  $('gauge-min').style.left = `${(o.cancelRule.minimumGuests / ORBIT_CAPACITY) * 100}%`;

  $('o-profit').textContent = signed(o.profit);
  $('o-profit').dataset.tone = o.profit < 0 ? 'loss' : 'gain';
  $('o-sub').textContent = `예상 ${o.input.expectedGuests}명 · 판매율 ${o.salesRatePct}% · 손익분기 ${o.breakEvenGuests}명(${o.breakEvenRatePct}%)`;
  receipt($('o-receipt'), [
    ['대관', won(o.venueCost)],
    ['헤드셋 10대', won(o.rentalCost)],
    ['배너 · 공유기', won(60_000)],
    ['준비 · 수습 인건비', won(450_000)],
    ['현장 운영 인건비 (이틀)', won(1_440_000)],
    ['고정비 합계', won(o.fixedCost), 'strong'],
    ['1인 순매출 / 변동비', `${won(o.netPerGuest)} / ${won(o.variablePerGuest)}`],
    ['순매출 (부가세 제외)', won(o.netRevenue)],
    ['변동비 합계', won(o.variableCost)],
    ['손익분기', `${o.breakEvenGuests}명 (${o.breakEvenRatePct}%)`, o.breakEvenReachable ? 'strong' : 'strong bad'],
  ]);
  $('o-cancel').textContent = `${o.cancelRule.text} 지금 조건이면 ${o.cancelRule.belowMinimum ? '최소 진행선 아래라 취소 대상입니다.' : '최소 진행선을 넘습니다.'}`;
  $('o-cancel').dataset.tone = o.cancelRule.belowMinimum ? 'warn' : '';
}

// ── 6. 기억의 소풍 기관 가견적 ──
let restQuote = null;

const REST_BUDGET_FORMAT_MSG = '예산은 숫자 하나로 입력해 주세요. (예: 850,000)';
/**
 * 기관 제시 예산 칸을 숫자 하나로만 읽는다. 앞뒤 공백과 끝의 「원」 한 개만 허용하고,
 * 「1,000원 2,000원」처럼 여러 값을 붙여 넣으면 합치지 않고 오류로 돌려준다.
 */
function parseRestBudget(rawValue) {
  const fail = { empty: false, invalid: true, value: null, message: REST_BUDGET_FORMAT_MSG };
  // 칸에서 자르지 않고 여기서 길이를 본다. 잘린 붙여넣기가 앞 금액 하나로 통과하는 일을 막는다.
  if (String(rawValue ?? '').length > 64) return fail;
  const raw = String(rawValue ?? '').trim();
  if (!raw) return { empty: true, invalid: false, value: null, message: '' };
  const body = raw.replace(/\s*원$/, '');
  if (/[\s원]/.test(body)) return fail;
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(body)) return fail;
  const value = Number(body.replace(/,/g, ''));
  if (!Number.isSafeInteger(value) || value < 1 || value > REST_TRIP_BUDGET_MAX) {
    return { ...fail, message: '기관 제시 예산은 1원 이상 100,000,000원 이하의 정수로 입력해 주세요.' };
  }
  return { empty: false, invalid: false, value, message: '' };
}
const readRestBudget = () => parseRestBudget($('rest-budget').value);
const REST_RUN_HOURS = { 200000: '2시간', 250000: '2.5시간', 400000: '4시간' };

function restDraftText() {
  return buildRestTripInquiryDraft(restQuote, { institution: $('rest-institution').value, date: $('rest-date').value });
}

function renderRest() {
  const budget = readRestBudget();
  const budgetOk = !budget.invalid;
  restQuote = calculateRestTripQuote(restInput(state, budgetOk ? budget.value : null));
  const q = restQuote;
  const p = q.pricing;
  const e = q.internalEconomics;
  const double = state.restMode === 'double';
  setSeg('restMode', state.restMode);
  // 편성 버튼 보조 문구도 지금 원가 기준과 상승률의 최소 공급가로 맞춘다.
  const singleSmall = document.querySelector('[data-name="restMode"] [data-value="single"] small');
  const doubleSmall = document.querySelector('[data-name="restMode"] [data-value="double"] small');
  if (singleSmall) singleSmall.textContent = `12~20명 · 최소 ${won(q.singleReference.minFee12)}`;
  if (doubleSmall) doubleSmall.textContent = `오전·오후 24명 · ${won(q.doubleReference.recommendedSupply)}`;
  setSeg('restRegion', state.restRegion);
  setSeg('restBasis', state.restBasis);

  $('rest-headcount-out').firstChild.textContent = String(q.input.headcount);
  const range = $('rest-headcount-range');
  range.value = String(state.restHeadcount);
  range.disabled = double;
  for (const btn of document.querySelectorAll('[data-rest-step]')) {
    const next = state.restHeadcount + Number(btn.dataset.restStep);
    btn.disabled = double || next < REST_TRIP_LIMITS.min || next > REST_TRIP_LIMITS.max;
  }
  $('rest-headcount-help').hidden = double;
  $('rest-double-note').hidden = !double;

  const cells = $('rest-plan-row').children;
  cells[0].textContent = `${q.maxConcurrent}명`;
  cells[1].textContent = double ? `오전 3회전 + 오후 3회전, ${q.durationMinutes}분` : `${q.rotations}회전, ${q.durationMinutes}분`;
  cells[2].textContent = `운영 ${q.headsets.operating}대, 예비 ${q.headsets.spare}대`;
  cells[3].textContent = '1대2 밀착, 기관 담당 상시 동석';
  $('rest-groups').textContent = `조 편성 ${q.groups.map((g) => `${g}명`).join(', ')}. 한 번에 최대 ${q.maxConcurrent}명만 착용합니다.`;

  const msg = $('rest-budget-msg');
  if (!budgetOk) {
    msg.textContent = budget.message;
    msg.dataset.tone = 'error';
  } else if (q.budgetCheck) {
    msg.textContent = q.budgetCheck.message;
    msg.dataset.tone = q.budgetCheck.accepted ? 'ok' : 'stop';
  } else {
    msg.textContent = '';
    msg.dataset.tone = '';
  }

  const total = p.estimateMin === p.estimateMax ? won(p.estimateMin) : `${won(p.estimateMin)} ~ ${won(p.estimateMax)}`;
  $('r-total').textContent = won(p.recommendedSupply);
  $('r-total-sub').textContent = double
    ? `당일 2회 연속 24명 · 회당 ${won(p.perSessionSupply)} · 부가세와 출장 실비를 더하면 ${total}`
    : `단회 방문 ${q.input.headcount}명 · 부가세와 출장 실비를 더하면 ${total}`;
  const floor = $('r-floor');
  if (!e.prepCapPassed) {
    floor.textContent = '준비·수습 인건비가 공급가의 40%를 넘어 이 조건으로는 계약을 열지 않습니다.';
    floor.dataset.tone = 'stop';
  } else if (p.dynamicFloorRaised) {
    floor.textContent = `실견적 원가 상승을 반영해 기본가 ${won(p.baseSupply)}보다 ${won(p.recommendedSupply - p.baseSupply)} 올린 최소 공급가입니다.`;
    floor.dataset.tone = 'raised';
  } else {
    floor.textContent = `기본가 ${won(p.baseSupply)}을 그대로 적용합니다.`;
    floor.dataset.tone = '';
  }
  const rows = [['공급가 (부가세 별도)', won(p.recommendedSupply)]];
  if (double) rows.push(['회당 공급가', won(p.perSessionSupply)]);
  rows.push(
    ['부가세 10%', won(p.vat)],
    [`출장 실비 (${state.restRegion === 'metro' ? '수도권' : '수도권 외 협의'})`, p.travelMax ? `${won(p.travelMin)} ~ ${won(p.travelMax)}` : '0원'],
    ['예상 합계', total, 'strong'],
    ['헤드셋', `${q.headsets.rentUnits}대 (운영 ${q.headsets.operating} · 예비 ${q.headsets.spare})`],
    ['진행 인력', '주 진행 1 · 안전 보조 2 · 기관 담당 1'],
  );
  receipt($('r-receipt'), rows);

  $('r-basis-tag').textContent = `${state.restBasis === 'actual' ? '포인트렌탈 실측' : '보수 상한'} · 원가 +${e.costIncreasePct}%`;
  $('rest-cost-inc').value = String(state.restCostInc);
  $('rest-cost-inc-out').textContent = `${state.restCostInc}%`;
  receipt($('r-econ'), [
    ['헤드셋 5대 대여 + 배송', won(e.headsetCost)],
    ['위생 · 큰 글씨 카드 (1인 3,500원)', won(e.hygieneCost)],
    ['출장 · 운영 예비', won(e.reserveCost)],
    ['준비 · 수습 인건비', won(e.basePrepCost)],
    [`본 진행 인건비 (현장 ${REST_RUN_HOURS[e.runCost] ?? '-'})`, won(e.runCost)],
    ['기본 원가 합계', won(e.baseTotalCost)],
    [`총원가 (원가 +${e.costIncreasePct}% 반영)`, won(e.totalCost), 'strong'],
    ['영업이익 (순매출 마진율)', `${signed(e.profit)} (${e.marginPct}%)`, e.profit >= 0 ? 'ok' : 'bad'],
    ['준비 · 수습 비중 (상한 40%)', `${e.prepRatioPct}% ${e.prepCapPassed ? '통과' : '중단'}`, e.prepCapPassed ? 'ok' : 'bad'],
  ]);
  $('r-draft').textContent = restDraftText();
}

function renderWaitSummary() {
  if (!waitSummary) return;
  $('w-total').textContent = `${waitSummary.totalCount}팀`;
  receipt($('w-by'), [
    ['2명 팀', `${waitSummary.byTeamSize['2']}팀`],
    ['3명 팀', `${waitSummary.byTeamSize['3']}팀`],
    ['4명 팀', `${waitSummary.byTeamSize['4']}팀`],
  ]);
}

// ── 5. 선행 관문 · 티켓 · 환불 ──
let refundResult = null;
let laborResult = null;
let ticketSummary = null;

/** 「1,120,000원」처럼 쉼표 · 공백 · 원을 붙여 써도 정수로 읽는다. 숫자가 아니면 NaN(계산 모듈이 거부한다). */
function readInt(id) {
  const text = $(id).value.replace(/[,\s원]/g, '');
  return /^\d{1,16}$/.test(text) ? Number(text) : Number.NaN;
}
function readHours() {
  const text = $('rf-hours').value.replace(/[\s시간]/g, '');
  return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

// 계산 모듈의 영문 항목명 오류를 화면 입력 이름으로 바꿔 알린다.
const CALC_ERRORS = {
  invalid_paidAmount: '결제 금액(원)은 1원 이상 100,000,000원 이하의 정수로 입력해 주세요.',
  invalid_hoursBeforeStart: '시작까지 남은 시간은 0 이상의 숫자로 입력해 주세요.',
  invalid_confirmedNetRevenue: '부가세 제외 확정 순매출(원)은 1원 이상의 정수로 입력해 주세요.',
  invalid_laborCost: '준비·수습 인건비(원)는 0원 이상의 정수로 입력해 주세요.',
  invalid_incidentRefundAmount: '주최 측 중단 환불액(안전·인건비 초과)은 0원 이상의 정수로 입력해 주세요.',
};
const calcError = (error) => CALC_ERRORS[error?.code] ?? error?.message ?? '계산하지 못했습니다.';

const LABOR_ACTIONS = { proceed: '진행', stop_immediately: '즉시 중단', block_next_run: '다음 진행 막음' };
const REVISIT_VERDICTS = {
  no_checkins: '체크인 전',
  confirmed_revisit: '유료 재방문 확인',
  unverifiable: '확인 불가(재방문 0건으로 단정하지 않음)',
  confirmed_zero: '재방문 확인된 0건',
};
const REVISIT_STATUS_NAMES = {
  first_event: '1차 행사 첫 발급', confirmed_revisit: '확인된 유료 재방문', confirmed_none: '이전 방문 없음 확인', unknown_unpresented: '확인 불가(미제시)',
};
const PAYMENT_MODE_NAMES = { prelaunch_stub: '사전 검증(결제 미연동)' };
const GATE_STATUS = {
  pending: ['미완료', 'stop'], locked: ['잠금', 'stop'], verified: ['검증 완료', ''], tool_ready: ['도구 준비 · 실기 대기', 'wait'],
};

// 40.0001%처럼 반올림하면 40%로 보이지만 넘은 경우는 「초과」를 붙여 판정과 숫자가 어긋나 보이지 않게 한다.
const laborPct = (l) => `${l.laborRatioPct}%${l.exceeded && l.laborRatioPct <= l.capPct ? ' 초과' : ''}`;

function refundInput() {
  const input = { product: state.plProduct, paidAmount: readInt('rf-paid'), hoursBeforeStart: readHours(), reason: state.plReason };
  // 주최 측 사유는 시각과 상관없이 100% 환불이라, 남은 시간 칸이 비어 있으면 시간을 넘기지 않고 바로 계산한다.
  if (state.plReason !== 'customer_cancel' && $('rf-hours').value.trim() === '') delete input.hoursBeforeStart;
  return input;
}
function laborInput() {
  return { confirmedNetRevenue: readInt('lc-net'), laborCost: readInt('lc-labor'), incidentRefundAmount: readInt('lc-incident'), stage: state.plStage };
}

function renderPrelaunch() {
  setSeg('plProduct', state.plProduct);
  setSeg('plReason', state.plReason);
  setSeg('plStage', state.plStage);
  setSeg('plTeam', state.plTeam);
  setSeg('plRevisit', state.plRevisit);
  const needPrior = state.plRevisit === 'present_prior_code';
  $('tk-prior').disabled = !needPrior;
  if (!needPrior) $('tk-prior').value = '';

  const rfOut = $('rf-result');
  try {
    refundResult = calculateRefund(refundInput());
    const r = refundResult;
    rfOut.textContent = `환불 ${r.refundRate}% · ${won(r.refundAmount)} (남는 금액 ${won(r.retainedAmount)}). ${r.ruleSummary}`;
    rfOut.dataset.tone = '';
  } catch (error) {
    refundResult = null;
    rfOut.textContent = calcError(error);
    rfOut.dataset.tone = 'error';
  }

  const lcOut = $('lc-result');
  try {
    laborResult = evaluateLaborCap(laborInput());
    lcOut.textContent = `인건비 비율 ${laborPct(laborResult)} (상한 ${laborResult.capPct}%) · ${LABOR_ACTIONS[laborResult.action]}. ${laborResult.note}`;
    lcOut.dataset.tone = laborResult.exceeded ? 'stop' : '';
  } catch (error) {
    laborResult = null;
    lcOut.textContent = calcError(error);
    lcOut.dataset.tone = 'error';
  }

  const r = refundResult;
  const l = laborResult;
  $('p-refund').textContent = r ? won(r.refundAmount) : '-';
  $('p-refund-sub').textContent = r
    ? `${VALUE_NAMES.plProduct[r.product]} · ${VALUE_NAMES.plReason[r.reason]} · 환불 ${r.refundRate}%`
    : '환불 조건을 확인해 주세요.';
  receipt($('p-receipt'), [
    ['결제 금액', r ? won(r.paidAmount) : '-'],
    ['환불률', r ? `${r.refundRate}%` : '-'],
    ['환불액', r ? won(r.refundAmount) : '-', 'strong'],
    ['환불 후 남는 금액', r ? won(r.retainedAmount) : '-'],
    ['인건비 비율 (상한 40%)', l ? laborPct(l) : '-', l ? (l.exceeded ? 'bad' : 'ok') : ''],
    ['중단 상한 판정', l ? `${VALUE_NAMES.plStage[l.stage]} · ${LABOR_ACTIONS[l.action]}` : '-', l ? (l.exceeded ? 'strong bad' : 'strong') : 'strong'],
    ['별도 사고·운영 중단 손실', l ? won(l.incidentLoss) : '-'],
  ]);
  renderTicketSummary();
}

let ticketSummaryNote = '';
function renderTicketSummary() {
  const t = ticketSummary;
  $('p-event-sub').textContent = t
    ? `${t.eventId} · 발급 ${t.issuedCount} · 체크인 ${t.checkedInCount} · 환불 ${t.refundedCount} · 체크인한 유료 티켓만 셉니다`
    : ticketSummaryNote || '행사 ID를 넣으면 체크인한 유료 티켓만 셉니다.';
  const rows = [
    ['확인된 유료 재방문', t ? `${t.confirmedRevisitCount}팀` : '-'],
    ['확인 불가(미제시)', t ? `${t.unknownUnpresentedCount}팀` : '-'],
    ['이전 방문 없음 확인', t ? `${t.confirmedNoneCount}팀` : '-'],
  ];
  // 1차 행사 첫 발급은 「이전 방문 없음 확인」과 섞지 않고 따로 적는다(항목 합계 = 체크인 합계).
  rows.push(['1차 행사 첫 발급', t ? `${t.firstEventCount}팀` : '-']);
  rows.push(['최종 판정', t ? REVISIT_VERDICTS[t.revisitVerdict] ?? t.revisitVerdict : '-', 'strong']);
  receipt($('p-revisit'), rows);
}

function renderGates(status) {
  const list = $('gates');
  list.replaceChildren();
  if (!status) {
    const li = document.createElement('li');
    li.className = 'gate-empty';
    li.textContent = '로컬 서버에 연결하지 못해 상태를 불러오지 못했습니다.';
    list.append(li);
    $('gate-mode').textContent = '';
    return;
  }
  for (const gate of status.gates) {
    const li = document.createElement('li');
    const label = document.createElement('b');
    label.textContent = gate.label;
    const st = document.createElement('span');
    const [text, tone] = GATE_STATUS[gate.status] ?? [gate.status, ''];
    st.className = 'st';
    st.textContent = text;
    st.dataset.tone = tone;
    const detail = document.createElement('span');
    detail.className = 'detail';
    detail.textContent = gate.detail;
    li.append(label, st, detail);
    list.append(li);
  }
  $('gate-mode').textContent = `결제 방식 ${PAYMENT_MODE_NAMES[status.paymentMode] ?? status.paymentMode} · 판매 ${status.salesOpen ? '열림' : '닫힘'}. ${status.note}`;
}

// 현장 앱 주소는 이 앱과 다른 로컬 포트라 화면을 연 기기 기준 127.0.0.1로 만든다(새 탭 일반 링크라 connect-src와 무관).
const LOCAL_ORIGIN = ['http:', '', '127.0.0.1'].join('/');
for (const link of document.querySelectorAll('#quick-links a[data-local-port]')) {
  link.href = `${LOCAL_ORIGIN}:${link.dataset.localPort}${link.dataset.localPath}`;
}

function renderKit() {
  for (const item of document.querySelectorAll('.kit-item')) {
    item.setAttribute('aria-selected', String(item.dataset.kit === state.kit));
  }
  const url = KIT_URLS[state.kit];
  const frame = $('kit-frame');
  if (state.view === 'kit' && frame.dataset.src !== url) {
    frame.dataset.src = url;
    frame.src = url;
  }
  $('kit-open').href = url;
  const guide = $('kit-guide');
  if (guide.dataset.kit !== state.kit) {
    guide.dataset.kit = state.kit;
    guide.replaceChildren(...KIT_GUIDES[state.kit].map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }));
  }
}

/** 키트 목록 화살표 이동 폭. 좁은 화면(1열)은 위아래 ±1, 넓은 화면(2열 3행 격자)은 좌우 ±1 · 위아래 ±2(행 이동). */
function kitStep(key, narrow) {
  const dir = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
  if (narrow) return dir;
  return key === 'ArrowDown' || key === 'ArrowUp' ? dir * 2 : dir;
}

function renderChrome() {
  for (const btn of document.querySelectorAll('.nav-item')) {
    const on = btn.dataset.view === state.view;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  }
  for (const view of document.querySelectorAll('.view')) view.hidden = view.dataset.view !== state.view;
  if (state.view !== 'prelaunch') hideIssuedCode(); // 다른 탭으로 가면 발급 코드를 바로 닫는다(한 번만 노출)
  for (const sum of document.querySelectorAll('.sum-view')) sum.hidden = sum.dataset.for !== state.view;
  $('crumb').textContent = VIEWS[state.view];
  document.title = `${VIEWS[state.view]} · SYNK EXPERIENCE`;

  const p = teamQuote.pricing;
  const teamLine = `가견적 ${state.headcount}명 · ${won(p.programSupply)} (부가세 별도)`;
  const lines = {
    team: teamLine,
    waitlist: waitSummary ? `사전 알림 ${waitSummary.totalCount}팀` : '사전 알림 집계 확인 중',
    orbit: `팝업 ${state.expectedGuests}명 · ${signed(orbitQuote.profit)} · 손익분기 ${orbitQuote.breakEvenGuests}명`,
    kit: KIT_LINES[state.kit],
    prelaunch: `환불 ${refundResult ? won(refundResult.refundAmount) : '-'} · 인건비 ${laborResult ? `${laborPct(laborResult)} ${LABOR_ACTIONS[laborResult.action]}` : '-'}`,
    rest: `기억의 소풍 ${restQuote.input.headcount}명 · ${won(restQuote.pricing.recommendedSupply)} (부가세 별도)`,
  };
  $('status-quote').textContent = state.view === 'team' ? teamLine : `${lines[state.view]} · ${teamLine}`;

  // 모바일 하단 줄: 금액 옆에 별도 항목(대관 · 출장 실비)을 같이 적어 총액으로 오해하지 않게 한다.
  // 390px 폭에서도 잘리지 않게 첫 줄은 인원과 금액만, 둘째 줄에 별도 항목을 적는다.
  const extras = ['부가세 별도'];
  if (p.venueFee > 0) extras.push('대관 별도');
  if (p.travelMax > 0) extras.push('출장 실비 별도');
  const onTeam = state.view === 'team';
  const onRest = state.view === 'rest';
  const rp = restQuote.pricing;
  const restExtras = ['부가세 별도'];
  if (rp.travelMax > 0) restExtras.push('출장 실비 별도');
  if (onRest) {
    $('dock-main').textContent = `${restQuote.input.headcount}명 · ${won(rp.recommendedSupply)}`;
    $('dock-extra').textContent = restExtras.join(' · ');
  } else {
    $('dock-main').textContent = onTeam ? `${state.headcount}명 · ${won(p.programSupply)}` : lines[state.view];
    $('dock-extra').textContent = onTeam ? extras.join(' · ') : '';
  }
  $('dock-extra').hidden = !onTeam && !onRest;
  $('dock-copy').hidden = !onTeam && !onRest;
  renderDockToggle();
}

// 요약 칸 열기 · 닫기 (860px 이하에서만 보이는 동작이다)
const isNarrow = () => window.matchMedia('(max-width: 860px)').matches;
function renderDockToggle() {
  const open = $('app').classList.contains('show-summary');
  $('dock-btn').textContent = open ? '요약 닫기' : '요약 보기';
  $('dock-btn').setAttribute('aria-expanded', String(open));
}
function setSummary(open) {
  $('app').classList.toggle('show-summary', open);
  renderDockToggle();
}

function render() {
  setSeg('teamSize', state.teamSize);
  renderTeam();
  renderOrbit();
  renderWaitSummary();
  renderKit();
  renderPrelaunch();
  renderRest();
  renderChrome();
  scheduleServerCheck();
}

// ───────────── 서버 ─────────────

function setConn(stateName, text) {
  $('conn').dataset.state = stateName;
  $('conn-text').textContent = text;
}

async function api(method, url, body, extraHeaders = null) {
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(extraHeaders ?? {}) };
  const res = await fetch(url, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    credentials: 'same-origin',
  });
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  return { status: res.status, json };
}

// 운영자 전용 티켓 API는 언제나 X-Operator-Token을 붙인다. 키가 없으면 서버에 보내지 않고 안내한다.
const OPERATOR_KEY_MISSING = '운영자 인증 키를 먼저 넣어 주세요. 서버를 켤 때 콘솔에 나온 운영자 키를 넣거나 운영자 접속 주소로 열면 됩니다.';
async function operatorApi(method, url, body) {
  if (!operatorToken) {
    return { status: 401, local: true, json: { ok: false, error: 'operator_auth_required', message: OPERATOR_KEY_MISSING } };
  }
  const result = await api(method, url, body, { 'X-Operator-Token': operatorToken });
  if (result.status === 401) operatorAuthState = 'bad';
  else if (result.json?.ok) operatorAuthState = 'ok';
  renderOperatorAuth();
  return result;
}
const operatorErrorText = (res, fallback) => (res.status === 401 && !res.local
  ? '운영자 인증 키가 맞지 않습니다. 서버 콘솔에 나온 운영자 키를 다시 확인해 주세요.'
  : res.json?.message ?? fallback);

let checkTimer = 0;
// 서버 대조 요청의 세대 번호. 입력이 바뀌거나 새 대조가 시작되면 올라가고, 늦게 온 옛 응답은 버린다.
let serverCheckSeq = 0;
function scheduleServerCheck() {
  serverCheckSeq += 1;
  clearTimeout(checkTimer);
  checkTimer = setTimeout(serverCheck, 250);
}

async function serverCheck() {
  serverCheckSeq += 1;
  const seq = serverCheckSeq;
  // 요청을 보낸 시점의 화면 계산을 붙잡아 두고, 응답은 그 스냅샷과만 비교한다.
  const teamSnap = teamQuote;
  const orbitSnap = orbitQuote;
  const restSnap = restQuote;
  const restIn = restInput(state, restSnap.input.proposedBudget);
  const onPrelaunch = state.view === 'prelaunch';
  const refundSnap = refundResult;
  const laborSnap = laborResult;
  const refundIn = refundSnap ? refundInput() : null;
  const laborIn = laborSnap ? laborInput() : null;
  try {
    const [team, orbit, rest] = await Promise.all([
      api('POST', '/api/quote/team-talk', teamInput(state)),
      api('POST', '/api/quote/orbit04', orbitInput(state)),
      api('POST', '/api/quote/rest-trip', restIn),
    ]);
    if (seq !== serverCheckSeq) return; // 그사이 입력이 바뀌었다: 이 응답은 버리고 최신 대조에 맡긴다
    let same = team.json?.ok && orbit.json?.ok && rest.json?.ok
      && team.json.pricing.programSupply === teamSnap.pricing.programSupply
      && team.json.internalEconomics.profit === teamSnap.internalEconomics.profit
      && orbit.json.profit === orbitSnap.profit
      && rest.json.pricing.recommendedSupply === restSnap.pricing.recommendedSupply
      && rest.json.internalEconomics.profit === restSnap.internalEconomics.profit
      && (rest.json.budgetCheck?.accepted ?? null) === (restSnap.budgetCheck?.accepted ?? null);
    // 선행 관문 화면에서는 환불 · 40% 상한도 서버 계산과 맞는지 함께 본다(입력이 올바를 때만).
    if (same && onPrelaunch) {
      const [refund, labor] = await Promise.all([
        refundIn ? api('POST', '/api/prelaunch/refund', refundIn) : null,
        laborIn ? api('POST', '/api/prelaunch/labor-cap', laborIn) : null,
      ]);
      if (seq !== serverCheckSeq) return;
      if (refund && !(refund.json?.ok && refund.json.refundAmount === refundSnap.refundAmount)) same = false;
      if (labor && !(labor.json?.ok && labor.json.exceeded === laborSnap.exceeded && labor.json.action === laborSnap.action)) same = false;
    }
    setConn(same ? 'open' : 'error', same ? '로컬 서버 연결 · 서버 계산 일치' : '로컬 서버 계산이 화면과 다릅니다');
  } catch {
    if (seq !== serverCheckSeq) return;
    setConn('error', '로컬 서버 연결 끊김 · 화면 계산만 표시');
  }
}

async function refreshWaitSummary() {
  try {
    const { json } = await api('GET', '/api/waitlist/orbit04/summary');
    if (json?.ok) {
      waitSummary = json;
      renderWaitSummary();
      renderChrome();
    }
  } catch { /* 상태줄이 연결 상태를 알린다 */ }
}

// ───────────── 사전 알림 ─────────────

function formMsg(id, text, tone = '') {
  const el = $(id);
  el.textContent = text;
  el.dataset.tone = tone;
}

$('waitlist-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    email: $('wait-email').value.trim(),
    teamSize: Number(state.teamSize),
    ageOver14: document.querySelector('input[name="wait-age"]:checked')?.value ?? '',
    consentOnce: $('wait-consent').checked,
  };
  if (!payload.email) { formMsg('wait-msg', '이메일을 입력해 주세요.', 'error'); $('wait-email').focus(); return; }
  if (!state.teamSize) { formMsg('wait-msg', '함께 올 인원을 골라 주세요.', 'error'); return; }
  // 확인이 빠지면 이메일을 서버로 보내지도 않는다(서버도 같은 규칙으로 403 · 400을 낸다).
  // 나이는 처음에 둘 다 비어 있다. 고르지 않은 것과 만 14세 미만을 고른 것을 따로 안내한다.
  if (!payload.ageOver14) { formMsg('wait-msg', '만 14세 이상 여부를 선택해 주세요.', 'error'); $('wait-age-over').focus(); return; }
  if (payload.ageOver14 !== 'yes') { formMsg('wait-msg', WAITLIST_MESSAGES.underAge, 'error'); return; }
  if (!payload.consentOnce) { formMsg('wait-msg', WAITLIST_MESSAGES.noConsent, 'error'); return; }
  $('wait-submit').disabled = true;
  formMsg('wait-msg', '보내는 중');
  try {
    const { status, json } = await api('POST', '/api/waitlist/orbit04', payload);
    if (status === 200 && json?.ok) {
      formMsg('wait-msg', json.notice ?? '희망 수요를 익명으로 집계했습니다.');
      $('token-value').textContent = json.cancelToken;
      $('token-box').hidden = false;
      $('wd-token').value = json.cancelToken;
      $('wait-email').value = '';
      toast('희망 수요를 익명으로 집계했습니다');
      refreshWaitSummary();
    } else {
      formMsg('wait-msg', json?.message ?? '신청하지 못했습니다.', 'error');
    }
  } catch {
    formMsg('wait-msg', '로컬 서버에 연결하지 못했습니다.', 'error');
  } finally {
    $('wait-submit').disabled = false;
  }
});

$('withdraw-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const { status, json } = await api('DELETE', '/api/waitlist/orbit04', { token: $('wd-token').value.trim() });
    if (status === 200 && json?.ok) {
      formMsg('wd-msg', '삭제했습니다. 이 신청은 더 이상 남아 있지 않습니다.');
      $('wd-token').value = '';
      $('token-box').hidden = true;
      toast('신청을 영구 삭제했습니다');
      refreshWaitSummary();
    } else {
      formMsg('wd-msg', json?.message ?? '삭제하지 못했습니다.', 'error');
    }
  } catch {
    formMsg('wd-msg', '로컬 서버에 연결하지 못했습니다.', 'error');
  }
});

$('token-copy').addEventListener('click', () => copyText($('token-value').textContent, '철회 번호를 복사했습니다'));

// ───────────── 선행 관문 · 티켓 ─────────────

async function refreshGates() {
  try {
    const { json } = await api('GET', '/api/prelaunch/status');
    renderGates(json?.ok ? json : null);
  } catch {
    renderGates(null);
  }
}

// ───────────── 출시 전 보안 잠금 상태와 모의 점검(운영자) ─────────────
// 서버 문자열은 모두 textContent로만 넣는다.
const SEC_MODE_NAMES = { prelaunch_stub: '사전 검증 차단', mock: '로컬 모의', live: '실서비스' };
const SEC_TEXT = {
  empty: '운영자 인증 키를 입력하면 여섯 가지 보안 잠금 조건과 모의 점검 결과를 확인할 수 있습니다.',
  running: '격리된 메모리 환경에서 여섯 단계 보안 점검을 실행하는 중입니다',
  passed: '여섯 단계 보안 점검을 모두 통과했습니다 (외부 통신 0건, 실제 저장소 영향 없음)',
  failed: '일부 보안 점검 항목에서 오류가 발생했습니다. 아래 세부 내용을 확인해 주세요.',
};
const SEC_CHECK_BADGE = { ok: ['충족', ''], no: ['잠금 대기', 'wait'] };
const SEC_STEP_BADGE = { ok: ['통과', ''], no: ['실패', 'stop'] };

function renderSecItems(list, items, badges) {
  list.replaceChildren(...items.map((item) => {
    const li = document.createElement('li');
    const label = document.createElement('b');
    label.textContent = String(item.label ?? '');
    const st = document.createElement('span');
    const [text, tone] = item.ok === true ? badges.ok : badges.no;
    st.className = 'st';
    st.textContent = text;
    st.dataset.tone = tone;
    const detail = document.createElement('span');
    detail.className = 'detail';
    detail.textContent = String(item.detail ?? '');
    li.append(label, st, detail);
    return li;
  }));
}

function renderSecurityEmpty(text) {
  const li = document.createElement('li');
  li.className = 'gate-empty';
  li.id = 'sec-status-empty';
  li.textContent = text;
  $('sec-checks').replaceChildren(li);
  $('sec-summary').textContent = '';
}

function renderSecurityStatus(status) {
  const checks = Array.isArray(status.sixChecks) ? status.sixChecks : [];
  renderSecItems($('sec-checks'), checks, SEC_CHECK_BADGE);
  const mode = (m) => SEC_MODE_NAMES[m] ?? String(m ?? '');
  $('sec-summary').textContent = `결제 모드 ${mode(status.paymentMode)} / 이메일 모드 ${mode(status.emailMode)} / 충족 ${Number(status.passedCount) || 0}건 (전체 ${Number(status.totalChecks) || checks.length}건)`;
}

let secStatusSeq = 0;
async function refreshSecurityLockStatus() {
  secStatusSeq += 1;
  const seq = secStatusSeq;
  if (!operatorToken) { renderSecurityEmpty(SEC_TEXT.empty); return; }
  try {
    const res = await operatorApi('GET', '/api/operator/security-lock/status');
    if (seq !== secStatusSeq) return; // 기다리는 동안 키가 바뀌었으면 옛 응답을 버린다
    if (res.json?.ok) renderSecurityStatus(res.json);
    else renderSecurityEmpty(res.status === 401 ? SEC_TEXT.empty : operatorErrorText(res, '보안 잠금 상태를 불러오지 못했습니다.'));
  } catch {
    if (seq === secStatusSeq) renderSecurityEmpty('로컬 서버에 연결하지 못해 보안 잠금 상태를 불러오지 못했습니다.');
  }
}

let secRehearsalBusy = false;
async function runSecurityRehearsal() {
  if (secRehearsalBusy) return;
  if (!operatorToken) {
    renderSecurityEmpty(SEC_TEXT.empty);
    formMsg('sec-msg', SEC_TEXT.empty, 'error');
    $('op-token').focus();
    return;
  }
  const btn = $('sec-rehearsal');
  secRehearsalBusy = true;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  formMsg('sec-msg', SEC_TEXT.running);
  try {
    const res = await operatorApi('POST', '/api/operator/security-lock/rehearsal', {});
    const r = res.json;
    if (r?.ok && Array.isArray(r.steps)) {
      const list = $('sec-rehearsal-steps');
      renderSecItems(list, r.steps, SEC_STEP_BADGE);
      list.hidden = false;
      const meta = $('sec-rehearsal-meta');
      meta.textContent = `소요 시간 ${Number(r.durationMs) || 0}ms, 통과 ${Number(r.passedSteps) || 0}단계 (전체 ${Number(r.totalSteps) || r.steps.length}단계)`;
      meta.hidden = false;
      const text = r.allPassed === true ? SEC_TEXT.passed : SEC_TEXT.failed;
      formMsg('sec-msg', text, r.allPassed === true ? '' : 'error');
      toast(text);
    } else {
      formMsg('sec-msg', res.status === 401 ? operatorErrorText(res, SEC_TEXT.empty) : operatorErrorText(res, SEC_TEXT.failed), 'error');
      if (res.status === 401) { renderSecurityEmpty(SEC_TEXT.empty); $('op-token').focus(); }
    }
  } catch {
    formMsg('sec-msg', '로컬 서버에 연결하지 못해 모의 보안 점검을 실행하지 못했습니다.', 'error');
  } finally {
    secRehearsalBusy = false;
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
}

$('sec-refresh').addEventListener('click', () => refreshSecurityLockStatus());
$('sec-rehearsal').addEventListener('click', () => runSecurityRehearsal());

const EVENT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const EVENT_ID_RULE = '영문 소문자 또는 숫자로 시작해 영문 소문자·숫자·-·_ 2~32자로 입력하세요.';
const eventId = () => $('tk-event').value.trim();

function renderOperatorAuth() {
  const el = $('op-state');
  const [text, tone] = {
    none: ['키 없음 · 티켓 기능을 쓰려면 운영자 키를 넣어 주세요', 'wait'],
    set: [operatorTokenFromLink ? '인증됨 · 운영자 접속 주소로 받은 키(이 창 메모리에만 보관)' : '키 입력됨 · 첫 요청 때 서버가 확인합니다', ''],
    ok: ['인증됨 · 서버가 운영자 키를 확인했습니다', ''],
    bad: ['인증 실패 · 운영자 키가 맞지 않습니다', 'error'],
  }[operatorAuthState];
  el.textContent = text;
  el.dataset.tone = tone;
}

/** 발급 코드는 한 번만 보여 준다: 다음 발급 시도 · 코드 소진 · 탭 이동 때 즉시 닫고 비운다. */
function hideIssuedCode() {
  $('tk-code-box').hidden = true;
  $('tk-code').textContent = '';
}

async function refreshTicketSummary() {
  const id = eventId();
  const fail = (note) => { ticketSummary = null; ticketSummaryNote = note; renderTicketSummary(); };
  if (!EVENT_ID_RE.test(id)) { fail(''); return; }
  try {
    const res = await operatorApi('GET', `/api/tickets/summary?eventId=${encodeURIComponent(id)}`);
    if (id !== eventId()) return; // 기다리는 동안 행사 ID가 바뀌었으면 버린다
    if (res.json?.ok) {
      ticketSummary = res.json.summary;
      ticketSummaryNote = '';
      renderTicketSummary();
    } else {
      // 인증 실패 · 서버 거부 때 옛 행사 숫자가 새 행사 이름으로 남지 않게 비운다.
      fail(res.status === 401 ? '운영자 인증 키를 넣으면 이 행사의 집계를 불러옵니다.' : operatorErrorText(res, '집계를 불러오지 못했습니다.'));
    }
  } catch {
    if (id !== eventId()) return;
    fail('로컬 서버에 연결하지 못해 집계를 불러오지 못했습니다.');
    setConn('error', '로컬 서버 연결 끊김 · 티켓 집계를 불러오지 못했습니다');
  }
}

async function tryPaymentSwitch() {
  formMsg('pay-msg', '서버에 전환을 요청하는 중');
  try {
    const { status, json } = await api('POST', '/api/prelaunch/payment-switch', {});
    if (status === 403 && json?.error === 't2_locked') {
      formMsg('pay-msg', `차단 확인 · 403 · ${json?.message ?? '서버가 실결제 전환을 막았습니다.'}`);
      toast('실결제 전환이 403으로 차단되는 것을 확인했습니다');
    } else if (status === 403 || status === 404 || status >= 500) {
      // 차단 응답(t2_locked)이 아닌 403 · 404 · 500 등은 「차단 확인」으로 보지 않는다.
      formMsg('pay-msg', `오류: 차단 여부를 확인하지 못했습니다(응답 ${status}${json?.error ? ` · ${json.error}` : ''}). 서버 상태를 확인하고 판매를 열지 마세요.`, 'error');
    } else {
      formMsg('pay-msg', `경고: 서버가 실결제 전환을 막지 않았습니다(응답 ${status}). 판매를 열지 마세요.`, 'error');
    }
  } catch {
    formMsg('pay-msg', '로컬 서버에 연결하지 못했습니다.', 'error');
  }
}

function eventIdOrWarn(msgId) {
  const id = eventId();
  if (EVENT_ID_RE.test(id)) return id;
  formMsg(msgId, EVENT_ID_RULE, 'error');
  $('tk-event').focus();
  return null;
}

$('ticket-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideIssuedCode(); // 두 번째 발급을 시도하는 순간(검증 실패 · 서버 오류 포함) 앞 코드를 닫는다
  const id = eventIdOrWarn('tk-issue-msg');
  if (!id) return;
  const paidAmount = readInt('tk-paid');
  if (!Number.isSafeInteger(paidAmount) || paidAmount < 1 || paidAmount > 100_000_000) {
    formMsg('tk-issue-msg', '결제 금액(원)은 1원 이상 100,000,000원 이하의 정수로 입력해 주세요.', 'error');
    $('tk-paid').focus();
    return;
  }
  // 발급 클릭마다 새 멱등성 키를 만들어, 같은 요청이 네트워크 재전송돼도 서버가 두 장을 만들지 않게 한다.
  const idempotencyKey = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const payload = { eventId: id, teamSize: Number(state.plTeam), paidAmount, revisitChoice: state.plRevisit, idempotencyKey };
  if (state.plRevisit === 'present_prior_code') {
    const prior = $('tk-prior').value.trim();
    if (!prior) { formMsg('tk-issue-msg', '이전 행사 1회용 코드를 입력해 주세요.', 'error'); $('tk-prior').focus(); return; }
    payload.priorCode = prior;
  }
  $('tk-issue').disabled = true;
  formMsg('tk-issue-msg', '발급하는 중');
  try {
    const res = await operatorApi('POST', '/api/tickets/issue', payload);
    const { status, json } = res;
    if (status === 200 && json?.ok && json.code) {
      $('tk-code').textContent = json.code;
      $('tk-code-box').hidden = false;
      $('tk-code-input').value = json.code;
      $('tk-prior').value = '';
      formMsg('tk-issue-msg', `${json.codeRotated ? '새 코드로 바꿔 발급했습니다' : '발급했습니다'} · ${VALUE_NAMES.plRevisit[state.plRevisit]}. ${json.notice ?? ''}`.trim());
      toast('1회용 코드를 발급했습니다. 지금 한 번만 표시됩니다');
      refreshTicketSummary();
    } else if (status === 200 && json?.ok) {
      formMsg('tk-issue-msg', json.notice ?? '같은 요청이 이미 처리됐습니다.');
      refreshTicketSummary();
    } else {
      formMsg('tk-issue-msg', operatorErrorText(res, '발급하지 못했습니다.'), 'error');
      if (status === 401) $('op-token').focus();
    }
  } catch {
    formMsg('tk-issue-msg', '로컬 서버에 연결하지 못했습니다.', 'error');
  } finally {
    $('tk-issue').disabled = false;
  }
});

// 체크인 · 환불 중복 실행 가드: 진행 중에는 두 버튼을 모두 막고, Enter 연속 제출 · 동시 클릭은 무시한다.
let ticketUseBusy = false;
function setTicketUseBusy(busy) {
  ticketUseBusy = busy;
  $('tk-checkin').disabled = busy;
  $('tk-refund').disabled = busy;
}

async function useTicket(kind) {
  if (ticketUseBusy) return;
  const id = eventIdOrWarn('tk-use-msg');
  if (!id) return;
  const code = $('tk-code-input').value.trim();
  if (!code) { formMsg('tk-use-msg', '대조할 1회용 코드를 입력해 주세요.', 'error'); $('tk-code-input').focus(); return; }
  const checkin = kind === 'checkin';
  const body = checkin ? { code, eventId: id } : { code, eventId: id, forceIncident: $('tk-incident').checked };
  setTicketUseBusy(true);
  formMsg('tk-use-msg', checkin ? '체크인하는 중' : '환불 처리하는 중');
  try {
    const res = await operatorApi('POST', checkin ? '/api/tickets/checkin' : '/api/tickets/refund', body);
    const { status, json } = res;
    if (status === 200 && json?.ok) {
      hideIssuedCode(); // 코드를 체크인 · 환불로 소진했으면 발급 코드 칸을 닫는다
      const text = checkin
        ? `체크인했습니다 · ${REVISIT_STATUS_NAMES[json.revisitStatus] ?? '재방문 분류 확인'}`
        : `환불 처리했습니다${json.incident ? ' · 주최 측 안전 중단 환불' : ''}${json.revisitsDemotedToUnknown > 0 ? ` · 이 티켓을 근거로 한 재방문 ${json.revisitsDemotedToUnknown}건은 확인 불가로 바꿨습니다` : ''}`;
      formMsg('tk-use-msg', text);
      toast(checkin ? '현장 체크인을 마쳤습니다' : '환불 처리를 마쳤습니다');
      $('tk-incident').checked = false;
      refreshTicketSummary();
    } else {
      formMsg('tk-use-msg', operatorErrorText(res, checkin ? '체크인하지 못했습니다.' : '환불 처리하지 못했습니다.'), 'error');
      if (status === 401) $('op-token').focus();
    }
  } catch {
    formMsg('tk-use-msg', '로컬 서버에 연결하지 못했습니다.', 'error');
  } finally {
    setTicketUseBusy(false);
  }
}

$('ticket-use-form').addEventListener('submit', (event) => { event.preventDefault(); useTicket('checkin'); });
$('tk-checkin').addEventListener('click', () => useTicket('checkin'));
$('tk-refund').addEventListener('click', () => useTicket('refund'));
$('tk-code-copy').addEventListener('click', () => copyText($('tk-code').textContent, '1회용 코드를 복사했습니다'));
$('pay-switch').addEventListener('click', tryPaymentSwitch);

let ticketTimer = 0;
$('tk-event').addEventListener('input', () => {
  // 행사 ID가 바뀌면 옛 행사 집계를 바로 내린다(새 집계가 올 때까지 새 이름으로 옛 숫자를 보이지 않는다).
  if (ticketSummary && ticketSummary.eventId !== eventId()) { ticketSummary = null; ticketSummaryNote = ''; renderTicketSummary(); }
  clearTimeout(ticketTimer);
  ticketTimer = setTimeout(refreshTicketSummary, 300);
});

$('op-token').addEventListener('input', () => {
  operatorToken = $('op-token').value.trim();
  operatorTokenFromLink = false;
  operatorAuthState = operatorToken ? 'set' : 'none';
  renderOperatorAuth();
  clearTimeout(ticketTimer);
  ticketTimer = setTimeout(refreshTicketSummary, 300);
  clearTimeout(secStatusTimer);
  secStatusTimer = setTimeout(refreshSecurityLockStatus, 300);
});
let secStatusTimer = 0;
renderOperatorAuth();

// 금액 · 시간 입력은 치는 대로 판정을 다시 그리고, 칸을 벗어나면 금액에 쉼표를 붙인다.
const redrawPrelaunch = () => { renderPrelaunch(); renderChrome(); scheduleServerCheck(); };
for (const id of ['rf-paid', 'rf-hours', 'lc-net', 'lc-labor', 'lc-incident']) $(id).addEventListener('input', redrawPrelaunch);
for (const id of ['rf-paid', 'lc-net', 'lc-labor', 'lc-incident', 'tk-paid']) {
  $(id).addEventListener('blur', () => {
    const n = readInt(id);
    if (Number.isSafeInteger(n)) $(id).value = n.toLocaleString('ko-KR');
  });
}
for (const btn of document.querySelectorAll('[data-hours]')) {
  btn.addEventListener('click', () => {
    $('rf-hours').value = btn.dataset.hours;
    if (state.plReason !== 'customer_cancel') update({ plReason: 'customer_cancel' }, { label: `고객 취소, ${btn.dataset.hours}시간 전으로 바꿨습니다` });
    redrawPrelaunch();
  });
}

// ───────────── 행동 ─────────────

async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'offscreen';
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try { document.execCommand('copy'); } catch { toast('복사하지 못했습니다. 초안을 직접 선택해 복사해 주세요.'); area.remove(); return; }
    area.remove();
  }
  toast(done);
}

function copyDraft() {
  if (state.view === 'rest') {
    copyText(restDraftText(), '기관 문의 초안을 복사했습니다. 메일이나 메신저에 붙여 넣으세요.');
    return;
  }
  if (state.view !== 'team') update({ view: 'team' }, { undoable: false });
  copyText(draftText(), '문의 초안을 복사했습니다. 메일이나 메신저에 붙여 넣으세요.');
}

function toggleBasis() {
  // 기억의 소풍 화면에서는 그 화면을 지킨 채 소풍 원가 기준만 바꾼다.
  if (state.view === 'rest') {
    update({ restBasis: state.restBasis === 'actual' ? 'conservative' : 'actual' });
    return;
  }
  // 바뀐 원가 표가 바로 보이도록 가견적 화면과(휴대폰이면) 요약 칸을 함께 연다.
  if (state.view !== 'team') setView('team');
  update({ pricingBasis: state.pricingBasis === 'actual' ? 'conservative' : 'actual' });
  $('ops').open = true;
  if (isNarrow()) setSummary(true);
  $('ops').scrollIntoView?.({ block: 'nearest' });
}

function openKit(kit) {
  window.open(KIT_URLS[kit], '_blank', 'noopener');
}

function printNow() {
  if (state.view === 'kit') {
    const frame = $('kit-frame');
    try { frame.contentWindow.focus(); frame.contentWindow.print(); return; } catch { openKit(state.kit); return; }
  }
  // 가견적 · 사전 알림 · 궤도 04 화면은 보고 있는 화면 그대로 인쇄한다.
  window.print();
}

function setView(view) {
  if (!VIEWS[view]) return;
  setSummary(false);
  update({ view }, { undoable: false });
  if (view === 'waitlist') refreshWaitSummary();
  if (view === 'prelaunch') { refreshGates(); refreshTicketSummary(); refreshSecurityLockStatus(); }
}

const COMMANDS = [
  { id: 'view-team', title: '기업 반나절 가견적 계산기로 가기', hint: '1', run: () => setView('team') },
  { id: 'view-waitlist', title: '궤도 04 팝업 사전 알림으로 가기', hint: '2', run: () => setView('waitlist') },
  { id: 'view-orbit', title: '팝업 손익 시뮬레이터 열기', hint: '3', run: () => setView('orbit') },
  { id: 'view-kit', title: '소개서 · 현장 인쇄 키트 보기', hint: '4', run: () => setView('kit') },
  { id: 'view-prelaunch', title: '선행 관문 · 티켓 · 환불', hint: '5', run: () => setView('prelaunch') },
  { id: 'view-rest', title: '기억의 소풍 기관 가견적', hint: '6', run: () => setView('rest') },
  { id: 'rest-12', title: '기억의 소풍 12명 기본', hint: '기관 가견적', run: () => { setView('rest'); update({ restMode: 'single', restHeadcount: 12, restCostInc: 0 }, { label: '기억의 소풍 단회 12명 기본으로 바꿨습니다' }); } },
  { id: 'rest-double', title: '기억의 소풍 당일 2회 연속(24명)', hint: '기관 가견적', run: () => { setView('rest'); update({ restMode: 'double' }); } },
  { id: 'rest-cost-10', title: '기억의 소풍 원가 +10% 민감도', hint: '운영자', run: () => { setView('rest'); update({ restCostInc: 10 }); $('r-ops').open = true; if (isNarrow()) setSummary(true); } },
  { id: 'payment-switch', title: '실결제 차단 확인', hint: '운영자', run: () => { setView('prelaunch'); tryPaymentSwitch(); } },
  { id: 'security-rehearsal', title: '모의 보안 점검 실행', hint: '운영자', run: () => { setView('prelaunch'); runSecurityRehearsal(); } },
  { id: 'copy-draft', title: '문의 초안 복사', hint: 'C', run: copyDraft },
  { id: 'print', title: '인쇄 미리보기', hint: 'P', run: printNow },
  { id: 'toggle-basis', title: '원가 기준 보수 · 실측 전환', hint: '운영자', run: toggleBasis },
  { id: 'open-proposal', title: '소개서 새 창에서 열기', hint: 'A4 1쪽', run: () => openKit('proposal') },
  { id: 'open-print-pack', title: '현장 인쇄 키트 새 창에서 열기', hint: 'A4 4쪽', run: () => openKit('print-pack') },
  { id: 'open-ops-manual', title: '실견적 질문지 · 현장 매뉴얼 새 창에서 열기', hint: 'A4 2쪽', run: () => openKit('ops-manual') },
  { id: 'open-rest-trip', title: '기억의 소풍 기관·현장 키트 새 창에서 열기', hint: 'A4 4쪽', run: () => openKit('rest-trip') },
  { id: 'open-orbit04-venue', title: '궤도 04 공간 제휴 제안서 새 창에서 열기', hint: 'A4 1쪽', run: () => openKit('orbit04-venue') },
  { id: 'open-brochure', title: '3상품 통합 브로슈어 새 창에서 열기', hint: 'A4 4쪽', run: () => openKit('brochure') },
  ...[12, 14, 15, 20, 30].map((n) => ({ id: `hc-${n}`, title: `참가 인원 ${n}명으로`, hint: '가견적', run: () => { setView('team'); update({ headcount: n }); } })),
  { id: 'orbit-60', title: '팝업 판매율 60%(96명)로', hint: '손익', run: () => { setView('orbit'); update({ expectedGuests: 96 }); } },
  { id: 'orbit-80', title: '팝업 판매율 80%(128명)로', hint: '손익', run: () => { setView('orbit'); update({ expectedGuests: 128 }); } },
  { id: 'undo', title: '직전 변경 되돌리기', hint: 'Ctrl Z', run: undo },
];

function runCommand(id) {
  COMMANDS.find((c) => c.id === id)?.run();
}

// ── 명령창 ──
let paletteItems = [];
let paletteIndex = 0;
let paletteReturn = null;

function renderPalette() {
  const q = $('palette-input').value.trim().replace(/\s+/g, '');
  paletteItems = COMMANDS.filter((c) => !q || `${c.title}${c.hint}`.replace(/\s+/g, '').includes(q));
  paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));
  const list = $('palette-list');
  list.replaceChildren();
  paletteItems.forEach((cmd, i) => {
    const li = document.createElement('li');
    li.role = 'option';
    li.id = `pal-${cmd.id}`;
    li.setAttribute('aria-selected', String(i === paletteIndex));
    li.append(cmd.title);
    const hint = document.createElement('span');
    hint.textContent = cmd.hint;
    li.append(hint);
    li.addEventListener('click', () => { closePalette(); cmd.run(); });
    list.append(li);
  });
  if (paletteItems[paletteIndex]) {
    $('palette-input').setAttribute('aria-activedescendant', `pal-${paletteItems[paletteIndex].id}`);
    list.children[paletteIndex].scrollIntoView({ block: 'nearest' });
  }
}

function openPalette() {
  closeContext();
  paletteReturn = document.activeElement;
  $('palette').hidden = false;
  $('palette-input').value = '';
  paletteIndex = 0;
  renderPalette();
  $('palette-input').focus();
}

function closePalette() {
  if ($('palette').hidden) return;
  $('palette').hidden = true;
  paletteReturn?.focus?.();
}

$('open-palette').addEventListener('click', openPalette);
$('palette').addEventListener('mousedown', (e) => { if (e.target === $('palette')) closePalette(); });
$('palette-input').addEventListener('input', () => { paletteIndex = 0; renderPalette(); });
$('palette-input').addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); paletteIndex = (paletteIndex + 1) % Math.max(1, paletteItems.length); renderPalette(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); paletteIndex = (paletteIndex - 1 + paletteItems.length) % Math.max(1, paletteItems.length); renderPalette(); }
  else if (e.key === 'Enter') { e.preventDefault(); const cmd = paletteItems[paletteIndex]; closePalette(); cmd?.run(); }
  else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
  // 명령창은 입력칸 하나뿐이라 Tab · Shift+Tab도 입력칸에 머문다(배경으로 초점이 빠지지 않게).
  else if (e.key === 'Tab') { e.preventDefault(); $('palette-input').focus(); }
});
// 마우스나 보조 기술로 초점이 배경에 가도 명령창이 열려 있으면 입력칸으로 되돌린다.
document.addEventListener('focusin', (e) => {
  if (!$('palette').hidden && !$('palette').contains(e.target)) $('palette-input').focus();
});

// ── 오른쪽 클릭 메뉴 (휴대폰은 길게 누르기) ──
function openContext(x, y) {
  const menu = $('ctx');
  menu.hidden = false;
  const { innerWidth: w, innerHeight: h } = window;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(x, w - rect.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, h - rect.height - 4))}px`;
  menu.querySelector('button').focus();
}
function closeContext() { $('ctx').hidden = true; }

for (const area of [$('main'), $('summary')]) {
  area.addEventListener('contextmenu', (e) => {
    if (e.target.closest('input, textarea, iframe')) return;
    e.preventDefault();
    openContext(e.clientX, e.clientY);
  });
  let pressTimer = 0;
  area.addEventListener('touchstart', (e) => {
    if (e.target.closest('input, button, textarea, iframe')) return;
    const t = e.touches[0];
    pressTimer = setTimeout(() => openContext(t.clientX, t.clientY), 550);
  }, { passive: true });
  for (const type of ['touchend', 'touchmove', 'touchcancel']) area.addEventListener(type, () => clearTimeout(pressTimer), { passive: true });
}
$('ctx').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-cmd]');
  if (!btn) return;
  closeContext();
  runCommand(btn.dataset.cmd);
});
$('ctx').addEventListener('keydown', (e) => {
  const items = [...$('ctx').querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  if (e.key === 'Escape') { e.preventDefault(); closeContext(); }
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx')) closeContext(); });
window.addEventListener('blur', closeContext);

// ── 토스트 ──
let toastTimer = 0;
function toast(text, { undo: canUndo = false } = {}) {
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !canUndo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, canUndo ? 5000 : 2600);
}
$('toast-undo').addEventListener('click', () => { $('toast').hidden = true; undo(); });

// ───────────── 입력 연결 ─────────────

for (const group of document.querySelectorAll('.seg')) {
  const name = group.dataset.name;
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-value]');
    if (!btn) return;
    if (btn.disabled) return;
    if (name === 'teamSize') { state = { ...state, teamSize: btn.dataset.value }; setSeg('teamSize', btn.dataset.value); return; }
    // 서울 대관을 고르면 지역을 수도권으로 함께 맞춘다(서버도 대관 + 수도권 외 조합은 400으로 막는다).
    if (name === 'venue' && btn.dataset.value !== 'onsite' && state.region === 'outside') {
      update({ venue: btn.dataset.value, region: 'metro' });
      return;
    }
    update({ [name]: btn.dataset.value });
  });
  group.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const buttons = [...group.querySelectorAll('button')].filter((b) => !b.disabled);
    const i = Math.max(0, buttons.indexOf(document.activeElement));
    const next = buttons[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length];
    next.focus();
    next.click();
  });
}

for (const btn of document.querySelectorAll('.step[data-step]')) {
  btn.addEventListener('click', () => {
    const next = state.headcount + Number(btn.dataset.step);
    if (next >= TEAM_TALK_LIMITS.min && next <= TEAM_TALK_LIMITS.max) update({ headcount: next });
  });
}

// 막대를 끄는 동안은 화면만 바꾸고, 놓을 때 한 번만 되돌리기 기록을 남긴다.
function bindRange(id, key) {
  const input = $(id);
  let start = null;
  input.addEventListener('input', () => {
    if (start === null) start = state[key];
    state = { ...state, [key]: Number(input.value) };
    render();
  });
  input.addEventListener('change', () => {
    const value = Number(input.value);
    if (start !== null && start !== value) {
      state = { ...state, [key]: start };
      update({ [key]: value });
    }
    start = null;
  });
}
bindRange('headcount-range', 'headcount');
bindRange('guests-range', 'expectedGuests');
bindRange('rest-headcount-range', 'restHeadcount');
bindRange('rest-cost-inc', 'restCostInc');

for (const btn of document.querySelectorAll('[data-rest-step]')) {
  btn.addEventListener('click', () => {
    const next = state.restHeadcount + Number(btn.dataset.restStep);
    if (state.restMode === 'single' && next >= REST_TRIP_LIMITS.min && next <= REST_TRIP_LIMITS.max) update({ restHeadcount: next });
  });
}
for (const btn of document.querySelectorAll('[data-cost-inc]')) {
  btn.addEventListener('click', () => update({ restCostInc: Number(btn.dataset.costInc) }));
}
// 제시 예산은 치는 대로 수락 · 거절을 다시 판정하고, 칸을 벗어나면 쉼표를 붙인다.
$('rest-budget').addEventListener('input', () => { renderRest(); renderChrome(); scheduleServerCheck(); });
$('rest-budget').addEventListener('blur', () => {
  const b = readRestBudget();
  // 잘못된 값은 합친 숫자로 덮어쓰지 않고 그대로 두어 고칠 수 있게 한다.
  if (!b.invalid && b.value !== null) $('rest-budget').value = b.value.toLocaleString('ko-KR');
});
for (const id of ['rest-institution', 'rest-date']) $(id).addEventListener('input', () => { $('r-draft').textContent = restDraftText(); });
$('r-copy-draft').addEventListener('click', copyDraft);

for (const btn of document.querySelectorAll('[data-guests]')) {
  btn.addEventListener('click', () => update({ expectedGuests: Number(btn.dataset.guests) }));
}
for (const id of ['meta-company', 'meta-date']) $(id).addEventListener('input', () => { $('t-draft').textContent = draftText(); });

for (const btn of document.querySelectorAll('.nav-item')) btn.addEventListener('click', () => setView(btn.dataset.view));
$('nav').addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const i = VIEW_ORDER.indexOf(state.view);
  const dir = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
  const next = VIEW_ORDER[(i + dir + VIEW_ORDER.length) % VIEW_ORDER.length];
  setView(next);
  document.querySelector(`.nav-item[data-view="${next}"]`).focus();
});

for (const item of document.querySelectorAll('.kit-item')) item.addEventListener('click', () => update({ kit: item.dataset.kit }, { undoable: false }));
$('kit-list').addEventListener('keydown', (e) => {
  // 넓은 화면은 2열 3행 격자라 좌우는 옆 칸, 위아래는 한 행(2칸) 이동이고(6칸이라 끝에서 같은 열 첫 행으로 돈다), 좁은 화면(1열)은 위아래 한 칸씩이다.
  if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  e.preventDefault();
  const i = KIT_ORDER.indexOf(state.kit);
  const step = kitStep(e.key, isNarrow());
  update({ kit: KIT_ORDER[(i + step + KIT_ORDER.length) % KIT_ORDER.length] }, { undoable: false });
  document.querySelector(`.kit-item[data-kit="${state.kit}"]`).focus();
});

$('copy-draft').addEventListener('click', copyDraft);
$('print-quote').addEventListener('click', printNow);
$('kit-print').addEventListener('click', printNow);
// 하단 줄의 큰 버튼은 어느 화면에서나 요약 열기 · 닫기이고, 초안 복사는 두 가견적 화면(기업 · 기억의 소풍)에서만 옆에 둔다.
const toggleSummary = () => setSummary(!$('app').classList.contains('show-summary'));
$('dock-btn').addEventListener('click', toggleSummary);
$('dock-text').addEventListener('click', toggleSummary);
$('dock-copy').addEventListener('click', copyDraft);

// ── 단축키 (입력 중이거나 한글 조합 중에는 막는다) ──
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); $('palette').hidden ? openPalette() : closePalette(); return; }
  // Ctrl+P · Cmd+P도 가로챈다. 키트 화면에서 바깥 빈 페이지 대신 미리 보기 속 인쇄물을 인쇄한다.
  if (mod && (e.key === 'p' || e.key === 'P')) { e.preventDefault(); closeContext(); closePalette(); printNow(); return; }
  if (e.key === 'Escape') { closeContext(); closePalette(); setSummary(false); return; }
  const typing = e.target.closest?.('input[type="text"], input[type="email"], input[type="password"], input:not([type]), textarea, [contenteditable="true"]');
  if (typing || !$('palette').hidden) return;
  if (mod && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod || e.altKey) return;
  if (e.key === 'c' || e.key === 'C') { e.preventDefault(); copyDraft(); }
  else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); printNow(); }
  else if (/^[1-6]$/.test(e.key)) { e.preventDefault(); setView(VIEW_ORDER[Number(e.key) - 1]); }
  else if (state.view === 'team' && (e.key === '+' || e.key === '=')) { e.preventDefault(); if (state.headcount < TEAM_TALK_LIMITS.max) update({ headcount: state.headcount + 1 }); }
  else if (state.view === 'team' && (e.key === '-' || e.key === '_')) { e.preventDefault(); if (state.headcount > TEAM_TALK_LIMITS.min) update({ headcount: state.headcount - 1 }); }
  else if (state.view === 'rest' && state.restMode === 'single' && (e.key === '+' || e.key === '=')) { e.preventDefault(); if (state.restHeadcount < REST_TRIP_LIMITS.max) update({ restHeadcount: state.restHeadcount + 1 }); }
  else if (state.view === 'rest' && state.restMode === 'single' && (e.key === '-' || e.key === '_')) { e.preventDefault(); if (state.restHeadcount > REST_TRIP_LIMITS.min) update({ restHeadcount: state.restHeadcount - 1 }); }
});

// ───────────── 시작 ─────────────

render();
refreshWaitSummary();
if (state.view === 'prelaunch') { refreshGates(); refreshTicketSummary(); refreshSecurityLockStatus(); }
setInterval(serverCheck, 30_000);
