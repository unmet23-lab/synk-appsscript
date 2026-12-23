function createWorkDesk() {
  const PLAN_PAGE = 5, DUE_PAGE = 8, MAT_PAGE = 8;
  const brief = root.querySelector('summary[id$="-brief"]');
  const pane = brief.nextElementSibling;
  const idOf = (k) => `${gid}-swrk-${k}`;
  // 보유량은 이 화면에만 잠시 두고 저장하거나 보내지 않는다.
  const stock = new Map();
  let scope = 'today', date = '', planOpen = false, dueOpen = false, stockOpen = false;
  let planPage = 0, duePage = 0, matPage = 0;
  let stockKey = '', matSig = '', items = [], rows = [], cleared = false, again = false;

  const won = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;
  const qty = (n, unit) => `${Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 3 })}${unit}`;
  const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  const keyOf = (t) => `${t.name}\n${t.unit}`;
  function span(total) {
    const m = Math.max(0, Math.round(total)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
    return [d ? `${d}일` : '', h ? `${h}시간` : '', r || !m ? `${r}분` : ''].filter(Boolean).join(' ');
  }
  function dayText(day) {
    const [y, m, d] = String(day).split('-').map(Number);
    const short = `${m}월 ${d}일`;
    return view && String(day).slice(0, 4) === view.today.slice(0, 4) ? short : `${y}년 ${short}`;
  }
  const at = (day, time) => `${dayText(day)} ${time}`;
  function nums(list, max) {
    const more = list.length > max ? ` 외 ${list.length - max}건` : '';
    return list.slice(0, max).map((n) => `${n}번`).join(', ') + more;
  }
  function workOf() {
    const w = view && view.work;
    return w && Array.isArray(w.plan) && w.morning && typeof w.morning === 'object' && Array.isArray(w.materials) ? w : null;
  }
  // 공용 페이저는 20건 단위이므로 이 화면의 쪽수에 맞춰 건수를 환산해 넘긴다.
  function pages(box, total, size, page, pickPage) {
    box.replaceChildren(...pagerBtns(Math.ceil(total / size) * PAGE, page, pickPage));
  }
  const clamp = (page, total, size) => Math.min(page, Math.max(0, Math.ceil(total / size) - 1));

  const box = mk('div', 'swrk');
  const title = mk('h4', 'sbo-h', '오늘 작업 요약');
  title.id = idOf('title');
  const clock = mk('span', 'swrk-clock'), nowBtn = mkBtn('지금 시각으로 갱신');
  const top = mk('div', 'swrk-top');
  top.append(title, clock, nowBtn);
  const msg = note('');
  const stats = mk('dl', 'swrk-stats');
  stats.setAttribute('aria-labelledby', title.id);
  const STAT = {};
  [['pickup', '오늘 남은 픽업'], ['start', '오늘 제작'], ['carry', '밀린 주문'], ['delayed', '추천 순서대로면 늦음'], ['due', '수금 확인 미수금'], ['unknown', '수금 미확인'], ['unpriced', '견적 미정']].forEach(([k, text]) => {
    const cell = mk('div', 'swrk-stat'), value = mk('dd', '');
    cell.append(mk('dt', '', text), value);
    stats.append(cell);
    STAT[k] = { cell, value };
  });
  const warn = note('', 'sbo-warn');
  const basis = note('금액은 오늘까지 픽업하는 주문 기준입니다');

  const planBtn = mkBtn('추천 순서 보기', 'sbo-primary'), dueBtn = mkBtn('미수 내역 보기');
  const tools = acts(planBtn, dueBtn);

  const dueBox = mk('div', 'swrk-panel');
  dueBox.id = idOf('due');
  dueBox.setAttribute('role', 'group'); dueBox.setAttribute('aria-label', '미수 내역');
  const dueList = mk('ul', 'swrk-due'), duePager = mk('div', 'sbo-pager');
  dueBox.append(dueList, duePager);
  dueBtn.setAttribute('aria-controls', dueBox.id);

  const planBox = mk('div', 'swrk-panel');
  planBox.id = idOf('plan');
  planBtn.setAttribute('aria-controls', planBox.id);
  const planHead = mk('h4', 'sbo-h', '추천 작업 순서');
  planHead.id = idOf('plan-title');
  planBox.setAttribute('role', 'group'); planBox.setAttribute('aria-labelledby', planHead.id);
  const todayPick = mkBtn('오늘'), nextPick = mkBtn('내일'), allPick = mkBtn('미완료 전체');
  const dayPick = field('input', 'date');
  dayPick.min = '2000-01-01'; dayPick.max = '2099-12-31';
  const scopeBar = row(todayPick, nextPick, lab('날짜 선택', dayPick), allPick);
  scopeBar.classList.add('sbo-bar');
  const planLine = note('', 'swrk-line'), carryNote = note('');
  const finNote = note('밀린 주문 중 이미 끝낸 주문은 가게 제작표에서 완료 처리해 주세요', 'sbo-warn');
  finNote.classList.add('swrk-fin');
  const planList = mk('ul', 'sbo-list'), planPager = mk('div', 'sbo-pager');
  planList.setAttribute('aria-labelledby', planHead.id);

  const matBox = mk('div', 'swrk-mats');
  const matHead = mk('h4', 'sbo-h'), missNote = note('', 'sbo-warn'), matEmpty = note('합계로 보여 줄 재료가 없습니다');
  matHead.id = idOf('mat-title');
  const matList = mk('ul', 'swrk-matlist'), matPager = mk('div', 'sbo-pager');
  matList.setAttribute('aria-labelledby', matHead.id);
  const stockBtn = mkBtn('보유량 입력'), clearBtn = mkBtn('보유량 지우기');
  stockBtn.setAttribute('aria-controls', idOf('mats'));
  matList.id = idOf('mats');
  const stockActs = acts(stockBtn, clearBtn);
  const stockSum = mk('p', 'swrk-line');
  stockSum.setAttribute('role', 'status'); stockSum.setAttribute('aria-live', 'polite');
  const stockNote = note('보유량은 저장하거나 발주하지 않습니다. 날짜, 회원, 주문 버전 변경이나 창 종료 시 보유량이 지워집니다');
  matBox.append(matHead, missNote, matEmpty, matList, matPager, stockActs, stockSum, stockNote);

  const allNote = note('날짜를 고르면 그날 시작하는 작업의 재료를 확인할 수 있습니다');
  const ruleNote = note('1인 작업 역배치 참고 순서이며 원래 주문 시간은 바뀌지 않습니다. 픽업 시각에서 거꾸로 잡고, 시작할 때가 지난 작업은 현재 시각부터 차례로 밀어 오늘에 포함합니다. 매장 PC 달력 기준이며 휴무와 야간 제외는 지원하지 않습니다');
  planBox.append(planHead, scopeBar, finNote, planLine, carryNote, planList, planPager, matBox, allNote, ruleNote);

  const differ = note('아래 선택일 요약은 주문마다 픽업 시각에서 준비 시간을 뺀 값이라 추천 순서의 건수나 합계와 다를 수 있습니다');
  const more = mk('details', 'swrk-more');
  more.append(mk('summary', '', '집계 기준'), note('유효하고 사양이 맞는 견적과 수기 확인 금액만 집계합니다. 실제 결제와 자동 발송은 지원하지 않습니다'), differ);
  box.append(top, msg, stats, warn, tools, dueBox, planBox, basis, more);
  pane.prepend(box);

  function parse(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { kind: 'none' };
    const t = /^\d{1,3}(,\d{3})+(\.\d{1,3})?$/.test(s) ? s.replace(/,/g, '') : s;
    return /^\d{1,9}(\.\d{1,3})?$/.test(t) ? { kind: 'ok', value: Number(t) } : { kind: 'bad' };
  }
  // 미입력은 모름, 0은 전부 부족, 잘못된 글자는 다시 입력으로 각각 나눠 보여 준다.
  function judge(item) {
    const p = parse(stock.get(keyOf(item)));
    if (p.kind === 'none') return { kind: 'none', text: '모름' };
    if (p.kind === 'bad') return { kind: 'bad', text: '0 이상의 숫자로 입력해 주세요' };
    const short = Math.round((item.amount - p.value) * 1000) / 1000;
    return short > 0 ? { kind: 'short', text: `부족 ${qty(short, item.unit)}`, short } : { kind: 'enough', text: '충분' };
  }
  // 입력칸은 그대로 두고 상태 글만 바꿔 타이핑 중 포커스와 커서를 지킨다.
  function paint() {
    rows.forEach((r) => {
      const j = judge(r.item);
      put(r.state, j.text);
      r.state.hidden = !stockOpen && !stock.size;
      r.state.classList.toggle('is-hot', j.kind === 'short' || j.kind === 'bad');
      if (r.input) r.input.setAttribute('aria-invalid', String(j.kind === 'bad'));
    });
    const tally = { none: 0, bad: 0, short: 0, enough: 0 }, lacks = [];
    items.forEach((item) => {
      const j = judge(item);
      tally[j.kind] += 1;
      if (j.kind === 'short') lacks.push(`${item.name} ${qty(j.short, item.unit)}`);
    });
    let text = '';
    if (stock.size) {
      const parts = [`부족 ${tally.short}가지`, `충분 ${tally.enough}가지`, `모름 ${tally.none}가지`];
      if (tally.bad) parts.push(`다시 입력 ${tally.bad}가지`);
      text = parts.join(', ');
      if (lacks.length) text += `. 단위별 부족량은 ${lacks.slice(0, 6).join(', ')}${lacks.length > 6 ? ` 외 ${lacks.length - 6}가지` : ''}`;
    } else if (cleared) text = '기준이 바뀌어 입력한 보유량을 지웠습니다';
    else if (stockOpen) text = '보유량 미입력 항목은 모름으로 표시됩니다';
    put(stockSum, text);
    stockSum.hidden = !text || !items.length;
    clearBtn.hidden = !stockOpen && !stock.size;
    clearBtn.disabled = !stock.size;
  }
  function syncStock(key) {
    if (key === stockKey) return;
    cleared = stock.size > 0;
    stock.clear(); stockKey = key; matSig = ''; matPage = 0;
  }
  function focusStock() {
    const first = matList.querySelector('input');
    if (first && !first.disabled) first.focus();
  }
  function buildMats() {
    rows = [];
    matList.replaceChildren(...items.slice(matPage * MAT_PAGE, (matPage + 1) * MAT_PAGE).map((item, i) => {
      const li = mk('li', 'swrk-mat'), info = mk('div', 'swrk-info'), state = mk('span', 'swrk-state');
      state.id = idOf(`state${i}`);
      info.append(mk('span', 'swrk-name', item.name), mk('span', 'swrk-need', `필요 ${qty(item.amount, item.unit)}`));
      li.append(info);
      let input = null;
      if (stockOpen) {
        const wrap = mk('div', 'swrk-have');
        input = field('input', 'text');
        input.inputMode = 'decimal'; input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 15;
        input.placeholder = '보유량';
        input.setAttribute('aria-label', `${item.name} 보유량 ${item.unit}`);
        input.setAttribute('aria-describedby', state.id);
        input.value = stock.get(keyOf(item)) || '';
        input.addEventListener('input', () => {
          if (disposed) return;
          if (input.value.trim()) stock.set(keyOf(item), input.value); else stock.delete(keyOf(item));
          cleared = false;
          paint();
        });
        input.addEventListener('keydown', (e) => {
          if (disposed || e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          const next = rows[i + 1];
          if (next && next.input) { next.input.focus(); next.input.select(); }
        });
        wrap.append(input, mk('span', 'swrk-unit', item.unit));
        li.append(wrap);
      }
      li.append(state);
      rows.push({ item, input, state });
      return li;
    }));
  }
  function renderMats(entry, day) {
    put(matHead, scope === 'today' ? '오늘 재료 준비' : `${dayText(day)} 시작일 재료 합계`);
    items = (entry && Array.isArray(entry.totals) ? entry.totals : []).filter((t) => t && Number.isFinite(t.amount));
    const missing = entry && Array.isArray(entry.missing) ? entry.missing : [];
    missNote.hidden = !missing.length;
    put(missNote, missing.length ? `배합 미등록 ${nums(missing, PAGE)}. 이 주문의 재료는 아래 합계에서 빠져 있습니다` : '');
    matEmpty.hidden = items.length > 0;
    matList.hidden = stockActs.hidden = stockNote.hidden = !items.length;
    matPage = clamp(matPage, items.length, MAT_PAGE);
    const sig = JSON.stringify([stockKey, stockOpen, matPage, items.map((t) => [t.name, t.unit, t.amount])]);
    if (sig !== matSig) { matSig = sig; buildMats(); }
    rows.forEach((r) => { if (r.input) r.input.disabled = false; });
    pages(matPager, items.length, MAT_PAGE, matPage, (p) => { matPage = p; render(); });
    stockBtn.disabled = false;
    put(stockBtn, stockOpen ? '보유량 입력 접기' : '보유량 입력');
    stockBtn.setAttribute('aria-expanded', String(stockOpen));
    paint();
  }

  function planItem(p) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), when = mk('div', 'swrk-when'), tags = mk('div', 'sbo-meta');
    const start = mk('p', 'swrk-start', `권장 시작 ${at(p.startDay, p.startTime)}`);
    head.append(mk('span', 'sbo-num', `제작 ${p.number}`), mk('span', '', `${p.flavor} ${p.size} ${p.count}개`), mk('span', '', `제작 시간 ${span(p.minutes)}`));
    when.append(
      mk('span', '', `권장 종료 ${p.endDay === p.startDay ? p.endTime : at(p.endDay, p.endTime)}`),
      mk('span', '', `픽업 ${at(p.day, p.time)}`)
    );
    const gap = minuteOf(p.endDay, p.endTime) - minuteOf(p.day, p.time);
    const tag = (text, strong) => tags.append(mk('span', 'sbo-tag' + (strong ? ' is-strong' : ''), text));
    if (p.overdue) tag('픽업 시각 지남', true);
    if (p.delayed && gap > 0) tag(`${span(gap)} 늦음`, true);
    else if (p.moved && gap < 0) tag(`${span(-gap)} 앞당김`);
    if (p.late) when.append(mk('span', 'swrk-ideal', `필요한 시작 ${at(p.idealDay, p.idealTime)} 지남`));
    if (p.startDay < p.day) tag(p.startDay === shiftDay(p.day, -1) ? T.prevStart : '미리 시작');
    li.append(start);
    if (tags.childNodes.length) li.append(tags);
    li.append(head, when);
    return li;
  }
  function renderPlan(w, day) {
    [todayPick, nextPick, allPick, dayPick].forEach((n) => { n.disabled = false; });
    todayPick.setAttribute('aria-pressed', String(scope !== 'all' && day === view.today));
    nextPick.setAttribute('aria-pressed', String(scope !== 'all' && day === shiftDay(view.today, 1)));
    allPick.setAttribute('aria-pressed', String(scope === 'all'));
    if (scope === 'all') dayPick.value = '';
    else if (day && dayPick.value !== day) dayPick.value = day;
    const list = scope === 'all' ? w.plan : w.plan.filter((p) => p.startDay === day);
    const total = list.reduce((n, p) => n + (Number(p.minutes) || 0), 0);
    const name = scope === 'all' ? '미완료 전체' : `${dayText(day)} 시작`;
    finNote.hidden = !(w.morning.carry > 0 || w.plan.some((p) => p.overdue));
    put(planLine, list.length ? `${name} ${list.length}건, 제작 시간 합계 ${span(total)}` : `${dayText(day)}에 시작할 추천 작업이 없습니다`);
    const carried = scope === 'all' ? [] : w.plan.filter((p) => p.startDay < day && p.endDay === day && p.endTime !== '00:00');
    carryNote.hidden = !carried.length;
    put(carryNote, carried.length ? `전날 시작해 이날 이어지는 작업 ${carried.slice(0, 3).map((p) => `${p.number}번 ${p.endTime} 종료`).join(', ')}` : '');
    planPage = clamp(planPage, list.length, PLAN_PAGE);
    planList.hidden = !list.length;
    planList.replaceChildren(...list.slice(planPage * PLAN_PAGE, (planPage + 1) * PLAN_PAGE).map(planItem));
    pages(planPager, list.length, PLAN_PAGE, planPage, (p) => { planPage = p; render(); });
    allNote.hidden = scope !== 'all';
    matBox.hidden = scope === 'all' || !list.length;
    if (matBox.hidden) { items = []; rows = []; matSig = ''; matList.replaceChildren(); matPager.replaceChildren(); }
    else renderMats(w.materials.find((m) => m && m.day === day), day);
  }
  function renderDue(unpaid) {
    duePage = clamp(duePage, unpaid.length, DUE_PAGE);
    dueList.replaceChildren(...unpaid.slice(duePage * DUE_PAGE, (duePage + 1) * DUE_PAGE).map((u) => {
      const li = mk('li', '');
      li.append(mk('span', '', `제작 ${u.number}`), mk('span', 'sbo-num', won(u.balance)));
      return li;
    }));
    pages(duePager, unpaid.length, DUE_PAGE, duePage, (p) => { duePage = p; render(); });
  }
  function keepFocus() {
    // 갱신 중 잠겨 잃은 포커스를 누른 버튼으로 돌려놓는다.
    if (!again || busy) return;
    again = false;
    const a = document.activeElement;
    if (!a || a === document.body) nowBtn.focus();
  }

  function render() {
    if (disposed) return;
    const w = workOf(), empty = !!view && !view.orders.length, live = !!w && !empty;
    nowBtn.disabled = false;
    clock.hidden = !view;
    put(clock, view ? `${dayText(view.today)}${view.now ? ` ${view.now}` : ''} 매장 PC 기준` : '');
    stats.hidden = basis.hidden = more.hidden = !live;
    if (!live) {
      warn.hidden = tools.hidden = dueBox.hidden = planBox.hidden = true;
      syncStock('');
      msg.hidden = false;
      if (empty) put(msg, '아직 기록한 주문이 없습니다. 가게 제작표에서 첫 주문을 기록하면 추천 순서가 나타납니다');
      else if (view) put(msg, '추천 순서와 요약을 계산하지 못했습니다. 저장된 주문은 그대로이며 아래 현황과 제작표는 계속 쓸 수 있습니다');
      else put(msg, busy || !autoTried ? '작업 현황을 불러오는 중입니다' : '작업 현황을 불러오지 못했습니다. 갱신을 눌러 주세요');
      keepFocus();
      return;
    }
    const m = w.morning, unpaid = Array.isArray(m.unpaid) ? m.unpaid : [];
    const delayed = w.plan.filter((p) => p.delayed).map((p) => p.number);
    const count = (k, n, hot) => {
      put(STAT[k].value, Number.isFinite(n) ? `${n.toLocaleString('ko-KR')}건` : '모름');
      STAT[k].cell.classList.toggle('is-hot', !!hot && n > 0);
    };
    count('pickup', m.pickup); count('start', m.start); count('carry', m.carry, true); count('delayed', delayed.length, true);
    count('unknown', m.unknown); count('unpriced', m.unpriced);
    put(STAT.due.value, m.dueCount > 0 ? `${won(m.due)} ${m.dueCount}건` : (m.unknown > 0 || m.unpriced > 0 ? '확인된 금액 없음' : '0원'));

    msg.hidden = w.plan.length > 0;
    put(msg, w.plan.length ? '' : '남은 제작이 없습니다. 미완료 주문이 생기면 추천 순서가 나타납니다');
    const alerts = [];
    if (delayed.length) alerts.push(`먼저 확인할 주문이 있습니다. 추천 순서대로 하면 픽업보다 늦게 끝나는 주문은 ${nums(delayed, 5)}입니다`);
    else if (m.late > 0) alerts.push(`예정 시각이 현재보다 지났습니다. 필요한 시작이 지난 ${m.late}건을 현재 시각부터 차례로 다시 잡았습니다`);
    warn.hidden = !alerts.length;
    put(warn, alerts.join(' '));

    planBtn.disabled = dueBtn.disabled = false;
    planBtn.hidden = !w.plan.length;
    dueBtn.hidden = !unpaid.length;
    tools.hidden = planBtn.hidden && dueBtn.hidden;
    const showPlan = planOpen && !planBtn.hidden, showDue = dueOpen && !dueBtn.hidden;
    put(planBtn, showPlan ? '추천 순서 접기' : '추천 순서 보기');
    put(dueBtn, showDue ? '미수 내역 접기' : '미수 내역 보기');
    planBtn.setAttribute('aria-expanded', String(showPlan));
    dueBtn.setAttribute('aria-expanded', String(showDue));
    planBox.hidden = !showPlan;
    dueBox.hidden = !showDue;

    const day = scope === 'all' ? '' : scope === 'next' ? shiftDay(view.today, 1) : scope === 'date' ? date : view.today;
    syncStock(`${view.revision}|${view.today}|${day || 'all'}`);
    if (showDue) renderDue(unpaid);
    if (showPlan) renderPlan(w, day);
    keepFocus();
  }
  function choose(next, value) {
    if (!view) return;
    scope = next; date = value || ''; planPage = 0; matPage = 0;
    render();
  }
  function wipe() {
    scope = 'today'; date = ''; planOpen = dueOpen = stockOpen = false;
    planPage = duePage = matPage = 0;
    stock.clear(); stockKey = ''; matSig = ''; items = []; rows = []; cleared = false; again = false;
    dayPick.value = '';
    [planList, planPager, dueList, duePager, matList, matPager].forEach((n) => n.replaceChildren());
    [clock, msg, warn, planLine, carryNote, matHead, missNote, stockSum].forEach((n) => { n.textContent = ''; });
    Object.keys(STAT).forEach((k) => { STAT[k].value.textContent = ''; STAT[k].cell.classList.remove('is-hot'); });
    [stats, warn, tools, dueBox, planBox, basis, more].forEach((n) => { n.hidden = true; });
  }

  on(nowBtn, 'click', () => { if (!busy) again = true; refresh(); });
  on(planBtn, 'click', () => { planOpen = !planOpen; planPage = 0; render(); });
  on(dueBtn, 'click', () => { dueOpen = !dueOpen; duePage = 0; render(); });
  on(todayPick, 'click', () => choose('today'));
  on(nextPick, 'click', () => choose('next'));
  on(allPick, 'click', () => choose('all'));
  on(dayPick, 'change', () => { if (realDate(dayPick.value)) choose('date', dayPick.value); });
  on(stockBtn, 'click', () => { stockOpen = !stockOpen; cleared = false; render(); if (stockOpen) focusStock(); });
  on(clearBtn, 'click', () => {
    stock.clear(); cleared = false;
    rows.forEach((r) => { if (r.input) r.input.value = ''; });
    if (stockOpen) focusStock(); else stockBtn.focus();
    paint();
  });

  return { render, wipe, open: () => !!pane.parentNode && pane.parentNode.open === true };
}
