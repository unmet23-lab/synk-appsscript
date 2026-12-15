// EXPERIENCE 가견적 · 사전 알림 클라이언트.
// 계산은 서버와 같은 순수 모듈로 그 자리에서 하고, 서버 계산과의 일치 여부는 뒤에서 확인해 상태줄에 알린다.
// 외부 주소로는 아무 요청도 보내지 않는다(같은 출처 /api만).

import {
  calculateTeamTalkQuote, calculateOrbitPopupQuote, buildInquiryDraft, TEAM_TALK_LIMITS, ORBIT_CAPACITY, WAITLIST_MESSAGES,
} from '/src/quote-engine.mjs';

const $ = (id) => document.getElementById(id);
const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('ko-KR')}원`;

const VIEWS = {
  team: '기업 반나절 가견적 계산기',
  waitlist: '궤도 04 팝업 사전 알림',
  orbit: '팝업 손익 시뮬레이터(운영자)',
  kit: '소개서 · 현장 인쇄 키트',
};
const VIEW_ORDER = Object.keys(VIEWS);
const KIT_URLS = { proposal: '/kit/proposal', 'print-pack': '/kit/print-pack' };
const STORE_KEY = 'synk-exp-booking:v1';

// ───────────── 상태 ─────────────

const DEFAULT_STATE = {
  view: 'team',
  headcount: 14, venue: 'onsite', region: 'metro', pricingBasis: 'conservative',
  orbitVenue: 'gongchae', orbitRental: 'actual', orbitTicket: '35000', expectedGuests: 96,
  teamSize: '', kit: 'proposal',
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    const merged = { ...DEFAULT_STATE };
    // 이메일 같은 개인 입력은 저장하지 않는다. 계산 조건과 보던 화면만 이어 간다.
    for (const key of ['view', 'headcount', 'venue', 'region', 'pricingBasis', 'orbitVenue', 'orbitRental', 'orbitTicket', 'expectedGuests', 'kit']) {
      if (key in saved) merged[key] = saved[key];
    }
    calculateTeamTalkQuote(teamInput(merged));
    calculateOrbitPopupQuote(orbitInput(merged));
    if (!VIEWS[merged.view] || !KIT_URLS[merged.kit]) throw new Error('bad view');
    return merged;
  } catch {
    return { ...DEFAULT_STATE };
  }
}

let state = loadState();
const history = [];

function persist() {
  const { teamSize, ...rest } = state;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(rest)); } catch { /* 저장 공간이 없어도 화면은 돈다 */ }
}

const teamInput = (s) => ({ headcount: s.headcount, venue: s.venue, region: s.region, pricingBasis: s.pricingBasis });
const orbitInput = (s) => ({ venue: s.orbitVenue, rental: s.orbitRental, ticketPrice: Number(s.orbitTicket), expectedGuests: s.expectedGuests });

// 토스트에 쓰는 「고른 값」 이름. 분류명이 아니라 실제로 고른 값을 말한다.
const VALUE_NAMES = {
  venue: { onsite: '귀사 방문', alligreen: '홍대·연희 올리그린 대관', gongchae: '홍대·상수 공채 대관', yourspace: '성수 유어스페이스성수 대관' },
  region: { metro: '수도권', outside: '수도권 외 출장' },
  pricingBasis: { actual: '포인트렌탈 실측 원가', conservative: '보수 상한 원가' },
  orbitVenue: { gongchae: '공채 27평 대관', yourspace: '유어스페이스성수 대관', conservative: '보수 가정치 대관' },
  orbitRental: { actual: '포인트렌탈 헤드셋', actual_discount: '포인트렌탈 20% 할인 헤드셋', conservative: '보수 가정치 헤드셋' },
};
const LABELS = {
  headcount: (v) => `인원 ${v}명`,
  orbitTicket: (v) => `티켓 ${Number(v).toLocaleString('ko-KR')}원`,
  expectedGuests: (v) => `예상 ${v}명`,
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
  if (undoable) history.push(before);
  if (history.length > 50) history.shift();
  state = { ...state, ...patch };
  persist();
  render();
  if (undoable) {
    const key = Object.keys(patch)[0];
    toast(label ?? changeToast(key, patch[key]), { undo: true });
  }
}

function undo() {
  const before = history.pop();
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
  for (const btn of document.querySelectorAll('.step')) {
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

function renderWaitSummary() {
  if (!waitSummary) return;
  $('w-total').textContent = `${waitSummary.totalCount}팀`;
  receipt($('w-by'), [
    ['2명 팀', `${waitSummary.byTeamSize['2']}팀`],
    ['3명 팀', `${waitSummary.byTeamSize['3']}팀`],
    ['4명 팀', `${waitSummary.byTeamSize['4']}팀`],
  ]);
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
}

function renderChrome() {
  for (const btn of document.querySelectorAll('.nav-item')) {
    const on = btn.dataset.view === state.view;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  }
  for (const view of document.querySelectorAll('.view')) view.hidden = view.dataset.view !== state.view;
  for (const sum of document.querySelectorAll('.sum-view')) sum.hidden = sum.dataset.for !== state.view;
  $('crumb').textContent = VIEWS[state.view];
  document.title = `${VIEWS[state.view]} · SYNK EXPERIENCE`;

  const p = teamQuote.pricing;
  const teamLine = `가견적 ${state.headcount}명 · ${won(p.programSupply)} (부가세 별도)`;
  const lines = {
    team: teamLine,
    waitlist: waitSummary ? `사전 알림 ${waitSummary.totalCount}팀` : '사전 알림 집계 확인 중',
    orbit: `팝업 ${state.expectedGuests}명 · ${signed(orbitQuote.profit)} · 손익분기 ${orbitQuote.breakEvenGuests}명`,
    kit: state.kit === 'proposal' ? '소개서 A4 1쪽' : '현장 인쇄 키트 A4 4쪽',
  };
  $('status-quote').textContent = state.view === 'team' ? teamLine : `${lines[state.view]} · ${teamLine}`;

  // 모바일 하단 줄: 금액 옆에 별도 항목(대관 · 출장 실비)을 같이 적어 총액으로 오해하지 않게 한다.
  // 390px 폭에서도 잘리지 않게 첫 줄은 인원과 금액만, 둘째 줄에 별도 항목을 적는다.
  const extras = ['부가세 별도'];
  if (p.venueFee > 0) extras.push('대관 별도');
  if (p.travelMax > 0) extras.push('출장 실비 별도');
  const onTeam = state.view === 'team';
  $('dock-main').textContent = onTeam ? `${state.headcount}명 · ${won(p.programSupply)}` : lines[state.view];
  $('dock-extra').textContent = onTeam ? extras.join(' · ') : '';
  $('dock-extra').hidden = !onTeam;
  $('dock-copy').hidden = state.view !== 'team';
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
  renderChrome();
  scheduleServerCheck();
}

// ───────────── 서버 ─────────────

function setConn(stateName, text) {
  $('conn').dataset.state = stateName;
  $('conn-text').textContent = text;
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    credentials: 'same-origin',
  });
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  return { status: res.status, json };
}

let checkTimer = 0;
function scheduleServerCheck() {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(serverCheck, 250);
}

async function serverCheck() {
  try {
    const [team, orbit] = await Promise.all([
      api('POST', '/api/quote/team-talk', teamInput(state)),
      api('POST', '/api/quote/orbit04', orbitInput(state)),
    ]);
    const same = team.json?.ok && orbit.json?.ok
      && team.json.pricing.programSupply === teamQuote.pricing.programSupply
      && team.json.internalEconomics.profit === teamQuote.internalEconomics.profit
      && orbit.json.profit === orbitQuote.profit;
    setConn(same ? 'open' : 'error', same ? '로컬 서버 연결 · 서버 계산 일치' : '로컬 서버 계산이 화면과 다릅니다');
  } catch {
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
  if (state.view !== 'team') update({ view: 'team' }, { undoable: false });
  copyText(draftText(), '문의 초안을 복사했습니다. 메일이나 메신저에 붙여 넣으세요.');
}

function toggleBasis() {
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
}

const COMMANDS = [
  { id: 'view-team', title: '기업 반나절 가견적 계산기로 가기', hint: '1', run: () => setView('team') },
  { id: 'view-waitlist', title: '궤도 04 팝업 사전 알림으로 가기', hint: '2', run: () => setView('waitlist') },
  { id: 'view-orbit', title: '팝업 손익 시뮬레이터 열기', hint: '3', run: () => setView('orbit') },
  { id: 'view-kit', title: '소개서 · 현장 인쇄 키트 보기', hint: '4', run: () => setView('kit') },
  { id: 'copy-draft', title: '문의 초안 복사', hint: 'C', run: copyDraft },
  { id: 'print', title: '인쇄 미리보기', hint: 'P', run: printNow },
  { id: 'toggle-basis', title: '원가 기준 보수 · 실측 전환', hint: '운영자', run: toggleBasis },
  { id: 'open-proposal', title: '소개서 새 창에서 열기', hint: 'A4 1쪽', run: () => openKit('proposal') },
  { id: 'open-print-pack', title: '현장 인쇄 키트 새 창에서 열기', hint: 'A4 4쪽', run: () => openKit('print-pack') },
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

for (const btn of document.querySelectorAll('.step')) {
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
  if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  update({ kit: state.kit === 'proposal' ? 'print-pack' : 'proposal' }, { undoable: false });
  document.querySelector(`.kit-item[data-kit="${state.kit}"]`).focus();
});

$('copy-draft').addEventListener('click', copyDraft);
$('print-quote').addEventListener('click', printNow);
$('kit-print').addEventListener('click', printNow);
// 하단 줄의 큰 버튼은 어느 화면에서나 요약 열기 · 닫기이고, 초안 복사는 가견적 화면에서만 옆에 둔다.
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
  const typing = e.target.closest?.('input[type="text"], input[type="email"], input:not([type]), textarea, [contenteditable="true"]');
  if (typing || !$('palette').hidden) return;
  if (mod && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod || e.altKey) return;
  if (e.key === 'c' || e.key === 'C') { e.preventDefault(); copyDraft(); }
  else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); printNow(); }
  else if (/^[1-4]$/.test(e.key)) { e.preventDefault(); setView(VIEW_ORDER[Number(e.key) - 1]); }
  else if (state.view === 'team' && (e.key === '+' || e.key === '=')) { e.preventDefault(); if (state.headcount < TEAM_TALK_LIMITS.max) update({ headcount: state.headcount + 1 }); }
  else if (state.view === 'team' && (e.key === '-' || e.key === '_')) { e.preventDefault(); if (state.headcount > TEAM_TALK_LIMITS.min) update({ headcount: state.headcount - 1 }); }
});

// ───────────── 시작 ─────────────

render();
refreshWaitSummary();
setInterval(serverCheck, 30_000);
