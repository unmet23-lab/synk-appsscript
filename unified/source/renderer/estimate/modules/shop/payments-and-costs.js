function createMoneyDesk() {
  const M = {
    privacy: '손님 이름, 연락처, 레터링 문구는 저장하지 않습니다.',
    scope: '자동 전송, 수금, 환불, 카드, 세무 처리는 지원하지 않습니다.',
    sentGuide: '견적은 손님에게 직접 보낸 뒤에만 기록하세요.',
    cashZero: '미입력은 확인 전이고 0원은 받은 돈이 없다는 뜻입니다.',
    cashLimit: '수금 누계는 직접 적은 참고 기록이며 실제 입금을 보장하지 않습니다.',
    profitLimit: '예상 이익률은 보낸 견적 금액 대비 남는 금액 비율이며 비용이 크면 음수로 표시됩니다. 입력한 비용만 반영해 미입력 고정비와 세금은 제외됩니다.',
    rateLabel: '예상 이익률',
    rateZero: '계산 안 함(견적 0원)',
    limitLabel: '기록 저장 한도',
    limitHelp: '보낸 견적, 수금, 원가는 각각 5,000건까지 저장됩니다.',
    limitNear: "추가 기록 한도 직전입니다. 더 기록하기 전에 '제작표 백업과 복구'에서 백업해 주세요.",
    voidBtn: '최근 견적 무효',
    saveCash: '수금 누계 저장',
    saveCost: '원가 저장',
    confirmVoid: '가장 최근 유효 견적을 무효 처리할까요? 기록은 이력에 남습니다.',
    confirmCash: '환불을 뺀 현재 총 수금액을 원 단위로 저장할까요?',
    confirmCost: '입력한 원가와 직접 작업 분으로 저장할까요?',
    confirmCostReplace: '이 견적의 기존 원가를 새 입력값으로 바꿀까요?',
    saved: '기록을 저장했습니다.',
    voided: '최근 견적을 무효 처리했습니다.',
    stale: '주문 사양이 바뀌어 최근 보낸 견적과 다릅니다. 다시 확인해 주세요.',
    histTitle: '보낸 견적 이력',
    deltaGuide: '직전 유효 견적과 비교한 금액 차이를 원으로 보여줍니다.',
    voidLabel: '무효 처리됨',
    snapGuide: '저장된 견적은 가격표가 바뀌어도 당시 금액을 유지합니다.',
    doneGuide: '완료된 주문도 보낸 견적을 기록할 수 있습니다.',
    cashInput: '환불을 반영한 현재 총 수금액을 0원부터 1조원까지 적으세요.',
    cashStatus: '수금 누계는 견적과 별도로 완료나 취소 주문에도 적을 수 있습니다.',
    cashUnknown: '수금 미확인',
    refundGuide: '취소 주문에 적힌 수금 누계는 환불 확인 대상 합계입니다.',
    costInput: '재료, 포장, 기타 원가와 직접 작업 분, 시급을 모두 입력하세요.',
    costWhole: '재료, 포장, 기타 원가와 직접 작업 분은 주문 수량 전체 기준입니다.',
    costLabor: '인건비는 직접 작업 분과 시급으로 반올림해 원 단위로 계산합니다.',
    costLeft: '예상 남는 금액은 견적에서 원가 합계를 뺀 값이며 음수도 허용합니다.',
    costRule: '최근 유효 견적과 현재 사양이 모두 맞고 미취소일 때만 적습니다.',
    costLimit: '원가 항목은 1억원, 작업은 10080분, 시급은 100만원까지입니다.',
    errValue: '입력 형식이나 범위를 확인하고 필수 항목을 모두 채워주세요.',
    errDupCash: '직전 수금 누계와 같은 금액은 다시 저장할 수 없습니다.',
    errVoidLatest: '가장 최근 유효 견적만 무효 처리할 수 있습니다.',
    errCancelled: '취소된 주문에는 보낸 견적이나 원가를 기록할 수 없습니다.',
    errNotFound: '해당 주문이나 견적 기록을 찾을 수 없습니다.',
    intro: '가게 제작표 주문에서 열거나 제작 번호를 직접 입력해 주세요.',
    sentEmpty: '보여 줄 보낸 견적 기록이 없습니다.',
    cashEmpty: '보여 줄 수금 누계 기록이 없습니다.'
  };
  const COST = ['materials', 'packaging', 'other', 'minutes', 'hourly'];
  const CMAX = { materials: 100000000, packaging: 100000000, other: 100000000, minutes: 10080, hourly: 1000000 };
  const CLAB = { materials: '재료 0~1억원', packaging: '포장 0~1억원', other: '기타 원가 0~1억원', minutes: '직접 작업 0~10080분', hourly: '시급 0~100만원' };
  const CASH_MAX = 1000000000000;
  let sel = null, mode = 'sent', pend = null, gen = 0, sentPage = 0, cashPage = 0;
  let dirtyCash = false, dirtyCost = false, seedCash = null, seedCost = null;

  const won = (n) => (Number.isSafeInteger(n) ? `${n.toLocaleString('ko-KR')}원` : '금액 미정');
  const signed = (n) => (Number.isSafeInteger(n) ? `${n > 0 ? '+' : ''}${won(n)}` : '');
  const estTotal = (q) => (q && q.estimate && Number.isSafeInteger(q.estimate.totalWon) ? q.estimate.totalWon : null);
  function readInt(n, max) {
    const s = String(n.value == null ? '' : n.value).trim();
    if (!/^\d{1,13}$/.test(s)) return null;
    const v = Number(s);
    return Number.isSafeInteger(v) && v <= max ? v : null;
  }
  function target() {
    if (!view || sel == null) return null;
    let o = view.orders.find((x) => x.number === sel);
    if (o) return { o, gone: false };
    o = view.cancelled.find((x) => x.number === sel);
    return o ? { o, gone: true } : null;
  }
  function account(n) {
    if (!view || !Array.isArray(view.accounts)) return null;
    return view.accounts.find((x) => x && x.number === n) || null;
  }
  function fit(t, a) {
    return !!(t && !t.gone && a && a.last && !a.stale && a.last.spec && sameSpec(pick(t.o), a.last.spec) && estTotal(a.last) !== null);
  }
  function readCost() {
    const c = {};
    for (const k of COST) {
      const v = readInt(costIn[k], CMAX[k]);
      if (v === null) return { bad: k };
      c[k] = v;
    }
    return { cost: c };
  }
  function calcOf(c, total) {
    const labor = Math.round((c.minutes * c.hourly) / 60);
    const sum = c.materials + c.packaging + c.other + labor;
    return { labor, sum, left: total - sum };
  }
  function mnyRate(left, total) {
    if (!Number.isSafeInteger(left) || !Number.isSafeInteger(total) || total < 0) return '금액 미정';
    if (total === 0) return M.rateZero;
    const base = BigInt(total);
    const tenths = (BigInt(Math.abs(left)) * 2000n + base) / (base * 2n);
    return `${left < 0 && tenths > 0n ? '-' : ''}${(tenths / 10n).toLocaleString('ko-KR')}.${tenths % 10n}%`;
  }
  function mnyLimitPaint() {
    const list = view && Array.isArray(view.accounts) ? view.accounts : [];
    let quotes = 0, cash = 0;
    list.forEach((x) => {
      if (x && Array.isArray(x.quotes)) quotes += x.quotes.length;
      if (x && Array.isArray(x.cash)) cash += x.cash.length;
    });
    const near = [['보낸 견적', quotes], ['수금 누계', cash]].filter((x) => x[1] >= 4800);
    limitWarn.hidden = !near.length;
    limitWarn.textContent = near.length
      ? `${near.map(([k, n]) => `${k} ${n.toLocaleString('ko-KR')}건`).join(', ')}. ${M.limitNear}`
      : '';
  }
  function sigOf(kind) {
    if (kind === 'cash') return String(cashIn.value).trim();
    if (kind === 'cost') return COST.map((k) => String(costIn[k].value).trim()).join('|');
    const a = account(sel);
    return a && a.last ? String(a.last.seq) : '';
  }
  const paneOf = (k) => (k === 'void' ? 'sent' : k);

  function mnyFold(title, ...kids) {
    const d = mk('details', 'smny-fold');
    d.append(mk('summary', '', title), ...kids);
    return d;
  }
  function mnyDl(rows) {
    const d = mk('dl', 'sbo-dl smny-dl');
    rows.forEach(([k, v, c]) => {
      const p = mk('div', 'smny-pair' + (c ? ' ' + c : ''));
      p.append(mk('dt', '', k), mk('dd', '', v));
      d.append(p);
    });
    return d;
  }
  const [sec, pane] = section('money', '보낸 견적과 원가');
  root.insertBefore(sec, secLink);

  const noIn = num(1, 999999999); noIn.autocomplete = 'off';
  const noBtn = mkBtn('확인');
  const pickRow = row(lab('제작 번호', noIn), noBtn); pickRow.classList.add('sbo-coderow', 'smny-pick');
  const msg = mk('p', 'sbo-note'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.hidden = true;
  const intro = note(M.intro);

  const stateId = `${gid}-mny-state`;
  const state = mk('div', 'smny-state'); state.tabIndex = -1; state.setAttribute('role', 'group'); state.setAttribute('aria-labelledby', stateId);
  const calcBtn = mkBtn('견적 계산');
  const stateActs = acts(calcBtn); stateActs.classList.add('smny-acts');

  const MODES = [['sent', M.histTitle], ['cash', '수금 누계'], ['cost', '원가']];
  const modeBtns = MODES.map(([k, text]) => { const b = mkBtn(text); b.dataset.mode = k; return b; });
  const modeBar = row(...modeBtns); modeBar.classList.add('sbo-bar', 'smny-modes');
  modeBar.setAttribute('role', 'group'); modeBar.setAttribute('aria-label', '보낸 견적과 원가');

  const voidBtn = mkBtn(M.voidBtn);
  const sentHead = mk('h4', 'sbo-h', M.histTitle); sentHead.id = `${gid}-mny-sent`;
  const sentList = mk('ul', 'sbo-list'); sentList.setAttribute('aria-labelledby', sentHead.id);
  const sentEmpty = note(M.sentEmpty), sentPager = mk('div', 'sbo-pager'), sentAsk = mk('div', 'sbo-look');
  const sentPane = mk('div', 'smny-pane');
  sentPane.append(sentHead, mnyFold(M.sentGuide, note(M.snapGuide), note(M.deltaGuide), note(M.doneGuide)), acts(voidBtn), sentAsk, sentEmpty, sentList, sentPager);

  const cashIn = num(0, CASH_MAX); cashIn.autocomplete = 'off';
  const saveCashBtn = mkBtn(M.saveCash, 'sbo-primary');
  const cashRow = row(lab('수금 누계 0~1조원', cashIn), saveCashBtn); cashRow.classList.add('sbo-coderow', 'smny-pick');
  const cashAsk = mk('div', 'sbo-look'), refundNote = note(M.refundGuide, 'sbo-warn');
  const cashHead = mk('h4', 'sbo-h', '수금 누계 이력'); cashHead.id = `${gid}-mny-cash`;
  const cashList = mk('ul', 'sbo-list'); cashList.setAttribute('aria-labelledby', cashHead.id);
  const cashEmpty = note(M.cashEmpty), cashPager = mk('div', 'sbo-pager');
  const cashPane = mk('div', 'smny-pane');
  cashPane.append(mnyFold(M.cashInput, note(M.cashZero), note(M.cashStatus), note(M.cashLimit)), refundNote, cashRow, cashAsk, cashHead, cashEmpty, cashList, cashPager);

  const costIn = {};
  const costGrid = mk('div', 'sbo-grid smny-cgrid');
  COST.forEach((k) => { costIn[k] = num(0, CMAX[k]); costIn[k].autocomplete = 'off'; costGrid.append(lab(CLAB[k], costIn[k])); });
  const costCalc = mk('div', 'sbo-sumline smny-calc');
  const saveCostBtn = mkBtn(M.saveCost, 'sbo-primary');
  const costAsk = mk('div', 'sbo-look'), costWhy = mk('div', 'sbo-look');
  const costForm = mk('div', 'smny-pane');
  costForm.append(costGrid, costCalc, acts(saveCostBtn), costAsk);
  const costPane = mk('div', 'smny-pane');
  costPane.append(costWhy, costForm, mnyFold('계산 기준', note(M.costRule), note(M.costInput), note(M.costWhole), note(M.costLimit), note(M.costLabor), note(M.costLeft), note(M.profitLimit)));

  const body = mk('div', 'smny-body'); body.hidden = true;
  body.append(state, stateActs, modeBar, sentPane, cashPane, costPane);
  const limitWarn = note('', 'sbo-warn'); limitWarn.hidden = true;
  pane.append(mnyFold(M.privacy, note(M.scope), note(`${M.limitLabel}: ${M.limitHelp}`)), limitWarn, intro, pickRow, msg, body);

  function hint(text, err) {
    msg.textContent = text || '';
    msg.hidden = !text;
    msg.className = err ? 'sbo-warn' : 'sbo-note';
    msg.setAttribute('aria-live', err ? 'assertive' : 'polite');
  }
  function bad(input, text) {
    input.setAttribute('aria-invalid', 'true');
    hint(text, true);
    if (!input.disabled) input.focus();
  }
  function landState() { if (!disposed && !body.hidden) state.focus(); }
  function choose(n) {
    if (n !== sel) {
      sel = n; pend = null; sentPage = 0; cashPage = 0;
      dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
      [cashIn, ...COST.map((k) => costIn[k])].forEach((x) => x.removeAttribute('aria-invalid'));
      const t = target();
      mode = t && t.gone ? 'cash' : 'sent';
    }
    hint('');
    noIn.value = String(n);
    noIn.removeAttribute('aria-invalid');
  }
  function pickNo() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    if (!view) return;
    const s = String(noIn.value).trim();
    const n = /^\d{1,9}$/.test(s) ? Number(s) : 0;
    const found = n > 0 && (view.orders.some((o) => o.number === n) || view.cancelled.some((o) => o.number === n));
    if (!found) { bad(noIn, n > 0 ? M.errNotFound : M.errValue); return; }
    choose(n); render(); landState();
  }
  function setMode(k) {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    if (mode === k) return;
    mode = k; pend = null; hint(''); render();
  }
  function touched(kind) {
    if (msg.classList.contains('sbo-warn')) hint('');
    if (pend && pend.kind === kind) { pend = null; render(); } else paintCalc();
  }
  function alive(p) {
    if (!p || p.gen !== gen || !view || view.revision !== p.rev || sel !== p.number || mode !== paneOf(p.kind)) return false;
    const t = target();
    if (!t || t.o.id !== p.id || sigOf(p.kind) !== p.sig) return false;
    const a = account(sel);
    if (p.kind === 'void') return !!(a && a.last && a.last.seq === p.seq);
    if (p.kind === 'cost') return fit(t, a) && a.last.seq === p.seq;
    return true;
  }
  function closePend() {
    const k = pend && pend.kind;
    pend = null; render();
    const b = k === 'void' ? voidBtn : k === 'cash' ? saveCashBtn : saveCostBtn;
    if (b && !b.disabled && !b.hidden) b.focus();
  }

  function askVoid() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    if (!a || !a.last) { hint(M.errVoidLatest, true); return; }
    const q = a.last;
    pend = {
      kind: 'void', gen, rev: view.revision, id: t.o.id, number: t.o.number, seq: q.seq, sig: String(q.seq),
      text: `제작 번호 ${t.o.number}의 보낸 견적 ${q.seq}, ${q.at}, ${won(estTotal(q))}. ${M.confirmVoid}`
    };
    hint(''); render(); focusConfirm(sentAsk);
  }
  function askCash() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    const v = readInt(cashIn, CASH_MAX);
    if (v === null) { bad(cashIn, M.errValue); return; }
    const prev = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (prev !== null && prev === v) { bad(cashIn, M.errDupCash); return; }
    cashIn.removeAttribute('aria-invalid');
    const parts = [`제작 번호 ${t.o.number} 수금 누계 ${won(v)}.`];
    if (prev !== null) parts.push(v < prev ? `직전 수금 누계 ${won(prev)}보다 ${won(prev - v)} 줄어듭니다.` : `직전 수금 누계는 ${won(prev)}입니다.`);
    if (v === 0) parts.push(M.cashZero);
    const total = fit(t, a) ? estTotal(a.last) : null;
    if (total !== null && v > total) parts.push(`최근 유효 견적 ${won(total)}보다 ${won(v - total)} 많은 초과 입금입니다.`);
    if (t.gone) parts.push(M.refundGuide);
    parts.push(M.confirmCash);
    pend = { kind: 'cash', gen, rev: view.revision, id: t.o.id, number: t.o.number, val: v, sig: sigOf('cash'), text: parts.join(' ') };
    hint(''); render(); focusConfirm(cashAsk);
  }
  function askCost() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    if (t.gone) { hint(M.errCancelled, true); return; }
    if (!fit(t, a)) { hint(a && a.last ? M.stale : M.costRule, true); return; }
    const r = readCost();
    if (!r.cost) { bad(costIn[r.bad], M.errValue); return; }
    COST.forEach((k) => costIn[k].removeAttribute('aria-invalid'));
    const c = r.cost, total = estTotal(a.last), x = calcOf(c, total);
    const replace = !!(a.cost && a.cost.seq === a.last.seq);
    const text = `제작 번호 ${t.o.number}의 보낸 견적 ${a.last.seq} ${won(total)} 기준입니다. `
      + `재료 ${won(c.materials)}, 포장 ${won(c.packaging)}, 기타 원가 ${won(c.other)}, 직접 작업 ${c.minutes}분, 시급 ${won(c.hourly)}. `
      + `인건비 ${won(x.labor)}, 원가 합계 ${won(x.sum)}, 예상 남는 금액 ${won(x.left)}, ${M.rateLabel} ${mnyRate(x.left, total)}. `
      + (replace ? M.confirmCostReplace : M.confirmCost);
    pend = { kind: 'cost', gen, rev: view.revision, id: t.o.id, number: t.o.number, seq: a.last.seq, cost: c, sig: sigOf('cost'), text };
    hint(''); render(); focusConfirm(costAsk);
  }
  async function commit() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const p = pend;
    if (!p) return;
    if (!alive(p)) { pend = null; render(); return; }
    pend = null;
    const g = gen;
    let ok = false;
    const input = p.kind === 'void'
      ? { op: 'voidSent', revision: p.rev, id: p.id, seq: p.seq }
      : p.kind === 'cash'
        ? { op: 'cash', revision: p.rev, id: p.id, received: p.val }
        : { op: 'cost', revision: p.rev, id: p.id, seq: p.seq, cost: { ...p.cost } };
    await run(input, () => {
      ok = true;
      if (p.kind === 'cash') { dirtyCash = false; cashPage = 0; }
      if (p.kind === 'cost') dirtyCost = false;
      if (p.kind === 'void') sentPage = 0;
      hint('');
      say(p.kind === 'void' ? M.voided : M.saved);
    });
    if (ok && !disposed && g === gen && sel === p.number) landState();
  }

  function seed(a) {
    const rec = a && Number.isSafeInteger(a.received) ? a.received : null;
    const ck = `${sel}|${rec === null ? '' : rec}`;
    // 저장된 값이 실제로 바뀐 때에만 입력을 새 저장본으로 바꾸고, 그 밖의 렌더에서는 편집값을 지킨다.
    if (seedCash !== ck) {
      if (cashIn.hasAttribute('aria-invalid')) hint('');
      seedCash = ck; dirtyCash = false; cashIn.value = rec === null ? '' : String(rec); cashIn.removeAttribute('aria-invalid');
    }
    const c = a && a.cost && a.last && a.cost.seq === a.last.seq ? a.cost : null;
    const kk = `${sel}|${a && a.last ? a.last.seq : ''}|${a && a.stale ? 'stale' : ''}|${c ? COST.map((k) => c[k]).join(',') : ''}`;
    if (seedCost !== kk) {
      if (COST.some((k) => costIn[k].hasAttribute('aria-invalid'))) hint('');
      seedCost = kk; dirtyCost = false;
      COST.forEach((k) => { costIn[k].value = c && Number.isSafeInteger(c[k]) ? String(c[k]) : ''; costIn[k].removeAttribute('aria-invalid'); });
    }
  }
  function paintCalc() {
    const t = target(), a = t ? account(sel) : null;
    if (!fit(t, a)) { costCalc.textContent = ''; costCalc.hidden = true; return; }
    const total = estTotal(a.last), r = readCost();
    costCalc.hidden = false;
    const sent = [`보낸 견적 ${a.last.seq}`, won(total)];
    if (!r.cost) { costCalc.replaceChildren(mnyDl([sent])); return; }
    const x = calcOf(r.cost, total);
    costCalc.replaceChildren(mnyDl([
      ['예상 남는 금액', won(x.left), 'is-key'],
      [M.rateLabel, mnyRate(x.left, total), 'is-key'],
      sent,
      ['인건비', won(x.labor)],
      ['원가 합계', won(x.sum)]
    ]));
  }
  function paintState(t, a) {
    const o = t.o;
    const h = mk('h4', 'sbo-h', `제작 번호 ${o.number}`); h.id = stateId;
    const line = mk('div', 'sbo-head');
    line.append(mk('span', '', `${o.day} ${o.time}`), mk('span', '', `${o.flavor} ${o.size} ${o.count}개`));
    const meta = mk('div', 'sbo-meta');
    const tag = (text, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), text));
    if (t.gone) tag('취소된 주문', 'is-strong'); else if (o.done) tag('완료');
    if (a && a.stale) tag('사양 다름', 'is-strong');
    if (!a || !a.last) tag('금액 미정');
    const rec = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (rec === null) tag(M.cashUnknown, 'is-strong');
    const key = [], info = [['수금 누계', rec === null ? M.cashUnknown : won(rec)]];
    if (t.gone) key.push(['환불 확인 대상', rec === null ? M.cashUnknown : won(rec), 'is-key']);
    else if (a && Number.isSafeInteger(a.balance)) key.push([a.balance < 0 ? '초과 입금' : '미수금', won(Math.abs(a.balance)), 'is-key']);
    else key.push(['미수금', rec === null ? M.cashUnknown : a && a.last && a.stale ? '사양 다름' : '금액 미정', 'is-key']);
    info.push(['최근 유효 견적', a && a.last ? `${won(estTotal(a.last))}, 보낸 견적 ${a.last.seq}` : '금액 미정', 'is-wide']);
    if (!t.gone && a && a.cost && a.last && a.cost.seq === a.last.seq) {
      key.push(['예상 남는 금액', won(a.cost.left), 'is-key'], [M.rateLabel, mnyRate(a.cost.left, estTotal(a.last)), 'is-key']);
      info.push(['원가 합계', `${won(a.cost.total)}, 인건비 ${won(a.cost.labor)}`, 'is-wide']);
    }
    state.replaceChildren(h, line, meta, mnyDl([...key, ...info]));
    if (a && a.stale) state.append(note(M.stale, 'sbo-warn'));
    if (t.gone) state.append(note(M.errCancelled), note(M.refundGuide));
  }
  function quoteRow(q, a) {
    const e = q.estimate || {}, s = q.spec || {};
    const li = mk('li', 'sbo-item' + (q.voidAt ? ' is-done' : ''));
    const head = mk('div', 'sbo-head');
    head.append(mk('span', 'sbo-num', `보낸 견적 ${q.seq}`), mk('span', '', q.at), mk('strong', '', won(e.totalWon)));
    const meta = mk('div', 'sbo-meta');
    const tag = (text, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), text));
    if (q.voidAt) tag(`${M.voidLabel} ${q.voidAt}`, 'is-strong');
    else if (a && a.last && a.last.seq === q.seq) tag(a.stale ? '최근 유효 견적, 사양 다름' : '최근 유효 견적', a.stale ? 'is-strong' : '');
    if (Number.isSafeInteger(q.delta)) tag(`금액 차이 ${signed(q.delta)}`);
    const ex = Array.isArray(e.extras) ? e.extras : [];
    const opt = ex.length ? '옵션 ' + ex.map((x) => `${x && x.name} ${won(x && x.price)}`).join(', ') : '옵션 없음';
    const basis = [['개당 기본가', e.base, won], ['레터링 글자 수', e.letters, String], ['레터링 무료 글자 수', e.free, String],
      ['초과 글자당 요금', e.per, won], ['개당 초과 요금', e.letterWon, won]]
      .filter((x) => Number.isSafeInteger(x[1])).map(([k, v, f]) => `${k} ${f(v)}`).join(', ');
    li.append(head, meta,
      mk('p', 'smny-line', KEYS.map((k) => `${F[k]} ${show(k, s[k])}`).join(', ')),
      ...(basis ? [mk('p', 'smny-line', basis)] : []),
      mk('p', 'smny-line', `${opt}, 개당 ${won(e.unitWon)}`));
    return li;
  }
  function cashRowOf(c, older, first) {
    const li = mk('li', 'sbo-item');
    const head = mk('div', 'sbo-head');
    head.append(mk('span', '', c.at), mk('strong', '', won(c.received)));
    const meta = mk('div', 'sbo-meta');
    if (first) meta.append(mk('span', 'sbo-tag is-strong', '현재 수금 누계'));
    if (older && Number.isSafeInteger(older.received) && Number.isSafeInteger(c.received)) meta.append(mk('span', 'sbo-tag', `금액 차이 ${signed(c.received - older.received)}`));
    li.append(head);
    if (meta.childNodes.length) li.append(meta);
    return li;
  }
  function renderSent(a) {
    const qs = a && Array.isArray(a.quotes) ? a.quotes : [];
    const pages = Math.max(1, Math.ceil(qs.length / PAGE));
    if (sentPage >= pages) sentPage = pages - 1;
    sentEmpty.hidden = qs.length > 0; sentList.hidden = !qs.length;
    sentList.replaceChildren(...qs.slice(sentPage * PAGE, sentPage * PAGE + PAGE).map((q) => quoteRow(q, a)));
    sentPager.replaceChildren(...pagerBtns(qs.length, sentPage, (p) => { sentPage = p; render(); }));
    sentAsk.replaceChildren();
    if (pend && pend.kind === 'void') sentAsk.append(confirmBox(pend.text, M.voidBtn, commit, closePend));
  }
  function renderCash(t, a) {
    const cs = a && Array.isArray(a.cash) ? a.cash : [];
    const pages = Math.max(1, Math.ceil(cs.length / PAGE));
    if (cashPage >= pages) cashPage = pages - 1;
    const from = cashPage * PAGE;
    refundNote.hidden = !t.gone;
    cashEmpty.hidden = cs.length > 0; cashList.hidden = !cs.length;
    cashList.replaceChildren(...cs.slice(from, from + PAGE).map((c, i) => cashRowOf(c, cs[from + i + 1], from + i === 0)));
    cashPager.replaceChildren(...pagerBtns(cs.length, cashPage, (p) => { cashPage = p; render(); }));
    cashAsk.replaceChildren();
    if (pend && pend.kind === 'cash') cashAsk.append(confirmBox(pend.text, M.saveCash, commit, closePend));
  }
  function renderCost(t, a, can) {
    costWhy.replaceChildren();
    if (t.gone) costWhy.append(note(M.errCancelled, 'sbo-warn'));
    else if (!a || !a.last) costWhy.append(note(M.sentGuide, 'sbo-warn'));
    else if (!can) costWhy.append(note(M.stale, 'sbo-warn'));
    costForm.hidden = !can;
    costAsk.replaceChildren();
    if (pend && pend.kind === 'cost') costAsk.append(confirmBox(pend.text, M.saveCost, commit, closePend));
    paintCalc();
  }
  function clearDyn() {
    [state, sentList, sentPager, sentAsk, cashList, cashPager, cashAsk, costAsk, costWhy].forEach((n) => n.replaceChildren());
    costCalc.textContent = ''; costCalc.hidden = true;
  }

  function render() {
    if (disposed) return;
    const ready = !!view;
    let t = ready && sel != null ? target() : null;
    if (ready && sel != null && !t) {
      sel = null; pend = null; noIn.value = ''; dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
      hint('');
    }
    noIn.disabled = !ready; noBtn.disabled = !ready;
    intro.hidden = !!t; body.hidden = !t;
    mnyLimitPaint();
    const own = [calcBtn, voidBtn, cashIn, saveCashBtn, saveCostBtn, ...modeBtns, ...COST.map((k) => costIn[k])];
    if (!t) { pend = null; clearDyn(); own.forEach((x) => { x.disabled = true; }); return; }
    const a = account(sel);
    seed(a);
    if (pend && !alive(pend)) pend = null;
    const can = fit(t, a);
    paintState(t, a);
    calcBtn.hidden = t.gone; calcBtn.disabled = false;
    modeBtns.forEach((b) => { b.disabled = false; b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
    sentPane.hidden = mode !== 'sent'; cashPane.hidden = mode !== 'cash'; costPane.hidden = mode !== 'cost';
    voidBtn.hidden = !(a && a.last); voidBtn.disabled = false;
    cashIn.disabled = false; saveCashBtn.disabled = false;
    COST.forEach((k) => { costIn[k].disabled = !can; });
    saveCostBtn.disabled = !can;
    renderSent(a); renderCash(t, a); renderCost(t, a, can);
  }
  function wipe() {
    gen += 1; sel = null; pend = null; mode = 'sent'; sentPage = 0; cashPage = 0;
    dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
    noIn.value = ''; cashIn.value = ''; COST.forEach((k) => { costIn[k].value = ''; });
    limitWarn.textContent = ''; limitWarn.hidden = true;
    [noIn, cashIn, ...COST.map((k) => costIn[k])].forEach((n) => n.removeAttribute('aria-invalid'));
    clearDyn(); hint(''); body.hidden = true; intro.hidden = false;
  }
  function open() { return !!sec.open; }
  function offer(o) {
    if (disposed || !o || !Number.isSafeInteger(o.number) || o.number < 1) return;
    if (busy) { say(T.busy); return; }
    choose(o.number);
    const t = target();
    mode = t && t.gone ? 'cash' : 'sent'; sentPage = 0;
    if (!sec.open) sec.open = true;
    render();
    landState();
  }

  on(noBtn, 'click', pickNo);
  on(noIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pickNo(); } });
  modeBtns.forEach((b) => on(b, 'click', () => setMode(b.dataset.mode)));
  on(calcBtn, 'click', () => {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target();
    if (t && !t.gone) priceDesk.offer(t.o);
  });
  on(voidBtn, 'click', askVoid);
  on(saveCashBtn, 'click', askCash);
  on(saveCostBtn, 'click', askCost);
  on(cashIn, 'input', () => { dirtyCash = true; cashIn.removeAttribute('aria-invalid'); touched('cash'); });
  on(cashIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); askCash(); } });
  COST.forEach((k) => {
    on(costIn[k], 'input', () => { dirtyCost = true; costIn[k].removeAttribute('aria-invalid'); touched('cost'); });
    on(costIn[k], 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); askCost(); } });
  });

  return { render, wipe, open, offer };
}
