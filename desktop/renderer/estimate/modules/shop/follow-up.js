function createFollowDesk() {
  const M = {
    lead: '오늘 PC 날짜로 픽업일 유효 견적 합계와 주문, 수금을 보여요.',
    basis: '합계, 미수금, 수금 미확인, 견적 수정과 누락은 오늘 픽업 주문 기준이며 실제 매출이 아니에요. 제작 지연은 픽업 시각이 지난 미완료 주문이에요.',
    first: '수정, 미확인은 따로 표시되니 먼저 확인할 일부터 보세요.',
    calm: '지금 먼저 확인할 일이 없어요.',
    loaded: '오늘 요약을 불러왔어요.',
    bill: '최신 견적, 등록 수금액으로 기한을 정해 초안을 만들어요. 자동 발송, 결제 없이 남은 금액과 수금 미확인을 나눠요.',
    billNone: '정해 둔 기한이 없어요.',
    billBad: '예약금은 0원부터 견적 금액까지 정수로 적고, 기한은 예약금, 잔금 순서로 정해 주세요. 예약금이 0원이면 예약금 기한은 비워요.',
    billCheck: '최신 견적과 등록 수금액을 다시 확인했어요.',
    back: '동의 단골의 완료 주문별 재주문일을 정하면 예정 일정도 관리할 수 있어요. 오늘과 지난 일정만 안내 초안을 만들어요. 재주문, 철회, 취소, 삭제 시 멈춰요.',
    backNone: '정해 둔 재주문 일정이 없어요.',
    backBad: '재주문일은 완료한 주문의 픽업일보다 뒤여야 해요.',
    backAsk: '같은 단골인지와 별도 수신 동의를 확인하고 모두 체크해 주세요.',
    backCheck: '별도 수신 동의가 지금도 유지되는지 확인했어요.',
    need: '확인란을 체크한 뒤 초안을 만들어 주세요.',
    keep: '기한과 재주문일은 이 PC에만 저장하고 백업에는 들어가지 않아요.',
    copyFail: '복사하지 못했어요. 다시 복사해 주세요.'
  };
  const HELLO = '안녕하세요, 찾아 주셔서 고맙습니다.';
  const [sec, pane] = section('follow', '오늘 영업 브리핑');
  pane.classList.add('sgfollow');
  root.insertBefore(sec, secBook);

  // seen은 마지막으로 그린 장부 응답이다. 새로 읽은 응답이면 이전 확인과 초안을 모두 거둔다.
  let seen = null, accView = null, accs = new Map();
  let billSeq = null, billPage = 0, backPage = 0, talk = null, draft = '', focusTo = null, draftRev = '', talkGen = 0;
  // copying은 다시 확인을 마친 복사 명령이 도는 동안에만 켜진다.
  let copying = false;

  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const longDay = (s) => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
  const whenOf = (day) => (day < view.today ? '지난' : day === view.today ? '오늘' : '예정');
  function head(text) { const h = mk('h4', 'sbo-h', text); h.tabIndex = -1; return h; }
  function part(...kids) { const d = mk('div', 'sgfollow-part'); d.append(...kids); return d; }
  function numbers(list) {
    const all = list.slice().sort((a, b) => a - b);
    return `제작 번호 ${all.slice(0, PAGE).join(', ')}${all.length > PAGE ? ` 외 ${all.length - PAGE}건` : ''}`;
  }
  function stepItem(title, rows, ...buttons) {
    const li = mk('li', 'sgfollow-item'), t = mk('p', 'sgfollow-text', title);
    t.classList.add('sgfollow-num');
    li.append(t, ...rows.map(([key, rest]) => {
      const p = mk('p', 'sgfollow-text');
      p.classList.add('sgfollow-step');
      p.append(mk('span', 'sgfollow-amt', key));
      if (rest) p.append(mk('span', '', rest));
      return p;
    }));
    if (buttons.length) li.append(acts(...buttons));
    return li;
  }
  function item(text, ...buttons) {
    const li = mk('li', 'sgfollow-item');
    li.append(mk('p', 'sgfollow-text', text));
    if (buttons.length) li.append(acts(...buttons));
    return li;
  }
  function small(text, fn) { const b = mkBtn(text); tap(b, fn); return b; }

  // 오늘 요약
  const stats = mk('dl', 'sgfollow-stats'), STAT = {};
  [['total', '오늘 픽업 유효 견적 합계'], ['due', '수금 확인 미수금'], ['late', '제작 지연'], ['unknown', '수금 미확인'], ['check', '견적 수정, 누락'], ['over', '초과 수금']].forEach(([k, text]) => {
    const cell = mk('div', 'sgfollow-stat');
    if (k === 'total' || k === 'due') cell.classList.add('sgfollow-key');
    STAT[k] = mk('dd', '');
    cell.append(mk('dt', '', text), STAT[k]);
    stats.append(cell);
  });
  const freshBtn = mkBtn('새로 고침'), todoList = mk('ul', 'sgfollow-list');
  const todoPart = part(head('먼저 확인할 일'), todoList);
  pane.append(part(head('오늘 챙길 일 요약'), note(M.lead), stats, note(M.basis), acts(freshBtn)), todoPart);

  // 예약금과 잔금 기한
  const billHead = head('예약금, 잔금 안내'), billList = mk('ul', 'sgfollow-list'), billPager = mk('div', 'sbo-pager');
  const billSel = field('select'), goalIn = field('input', 'text'), firstIn = field('input', 'date'), finalIn = field('input', 'date');
  goalIn.inputMode = 'numeric'; goalIn.maxLength = 12; goalIn.autocomplete = 'off';
  const billInfo = note(''), billSave = mkBtn('기한 정하기', 'sbo-primary'), billDrop = mkBtn('기한 삭제');
  const billGrid = mk('div', 'sgfollow-form');
  billGrid.append(lab('주문', billSel), billInfo, lab('예약금 목표(원)', goalIn), lab('예약금 기한', firstIn), lab('잔금 기한', finalIn));
  pane.append(part(billHead, note(M.bill), billList, billPager, billGrid, acts(billSave, billDrop)));

  // 단골 재주문 일정
  const backHead = head('단골 재주문 일정'), backList = mk('ul', 'sgfollow-list'), backPager = mk('div', 'sbo-pager');
  const backSel = field('select'), backDay = field('input', 'date');
  const [sameLab, sameBox] = check('같은 단골의 마지막 완료 주문이 맞아요.');
  const [okLab, okBox] = check('재주문 안내를 받겠다는 별도 수신 동의를 확인했어요.');
  const backSave = mkBtn('동의, 저장', 'sbo-primary'), backInfo = note('');
  const backGrid = mk('div', 'sgfollow-form');
  backGrid.append(lab('완료 주문', backSel), backInfo, lab('재주문일', backDay));
  pane.append(part(backHead, note(M.back), backList, backPager, backGrid, sameLab, okLab, acts(backSave)));

  // 안내 초안
  const talkHead = head(''), kindSel = field('select'), kindLab = lab('보낼 문구', kindSel);
  const [talkLab, talkCheck] = check(''), talkText = talkLab.querySelector('span');
  const makeBtn = mkBtn('초안 만들기', 'sbo-primary'), closeBtn = mkBtn('닫기');
  const out = field('textarea'), outLab = lab('안내 초안', out), copyBtn = mkBtn('초안 복사', 'sbo-primary');
  out.readOnly = true; out.rows = 7; out.classList.add('sgfollow-out');
  const copyRow = acts(copyBtn);
  const talkPart = part(talkHead, kindLab, talkLab, acts(makeBtn, closeBtn), outLab, copyRow);
  pane.append(talkPart, note(M.keep));

  function growth() {
    const g = (view && view.growth) || {};
    return { bills: Array.isArray(g.bills) ? g.bills : [], returns: Array.isArray(g.returns) ? g.returns : [] };
  }
  function accountOf(number) {
    if (accView !== view) { accView = view; accs = new Map(view.accounts.map((a) => [a.number, a])); }
    return accs.get(number);
  }
  // 최신 유효 견적만 믿는다. 수금을 읽지 못하면 0원이 아니라 미확인(null)으로 둔다.
  function quoteOf(o) {
    const a = accountOf(o.number), last = a && a.last;
    const total = last && last.estimate ? last.estimate.totalWon : null;
    if (!last || a.stale || !Number.isInteger(last.seq) || !Number.isSafeInteger(total) || total < 0) return { ok: false };
    const got = Number.isSafeInteger(a.received) && a.received >= 0 ? a.received : null;
    return { ok: true, seq: last.seq, total, got, over: !!a.overpaid || (got !== null && got > total) };
  }
  const canPlan = (q) => q.ok && !q.over && (q.got === null || q.got < q.total);
  // 확인된 수금은 예약금부터 채우고, 예약금을 넘는 금액만 잔금에서 뺀다.
  function stepsOf(p, q) {
    if (q.over) return [];
    const steps = [], rest = q.total - Math.max(q.got || 0, p.deposit);
    if (p.deposit > 0 && (q.got === null || q.got < p.deposit)) steps.push({ name: '예약금', day: p.first, left: q.got === null ? null : p.deposit - q.got });
    if (rest > 0) steps.push({ name: '잔금', day: p.final, left: q.got === null ? null : rest });
    return steps;
  }
  function billsNow() {
    return growth().bills.map((p) => {
      const o = byId(p.id), q = o && quoteOf(o);
      return q && q.ok && q.seq === p.seq ? { p, o, q, steps: stepsOf(p, q) } : null;
    }).filter(Boolean).sort((a, b) => {
      const x = a.steps.length ? a.steps[0].day : '9999', y = b.steps.length ? b.steps[0].day : '9999';
      return x < y ? -1 : x > y ? 1 : a.o.number - b.o.number;
    });
  }
  // 같은 코드의 주문이 모두 완료일 때 번호가 가장 큰 것만 대상이다. 앞뒤 어느 주문이든 미완료가 하나라도 있으면 빠진다.
  function lastDone() {
    const last = new Map(), undone = new Set();
    view.orders.forEach((o) => {
      if (!o.code) return;
      if (!o.done) undone.add(o.code);
      if (!last.has(o.code) || last.get(o.code).number < o.number) last.set(o.code, o);
    });
    return [...last.values()].filter((o) => !undone.has(o.code)).sort((a, b) => b.number - a.number);
  }
  function returnsNow() {
    const able = new Map(lastDone().map((o) => [o.id, o]));
    return growth().returns.filter((r) => able.has(r.id)).map((r) => ({ o: able.get(r.id), day: r.day })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.o.number - b.o.number));
  }
  const askable = (b) => b.q.got !== null && !b.q.over && b.steps.length > 0;
  function textOf(t, name) {
    if (!view || !t) return '';
    if (t.kind === 'return') {
      const r = returnsNow().find((x) => x.o.id === t.id);
      return r && r.day <= view.today ? `${HELLO}\n수신 동의해 주신 재주문 시기가 되어 인사드리며, 필요하실 때 답장해 주시고 중단을 원하시면 알려 주세요.` : '';
    }
    const b = billsNow().find((x) => x.o.id === t.id), step = b && askable(b) && b.steps.find((s) => s.name === name);
    if (!step) return '';
    const other = b.steps.find((s) => s !== step);
    const lines = [HELLO, `장부상 ${won(b.q.total)} 중 ${won(b.q.got)} 입금,`, `이번에 남은 ${step.name} ${won(step.left)},`, `기한 ${longDay(step.day)}입니다.`];
    if (other) lines.push(`남은 ${other.name} ${won(other.left)},`, `기한 ${longDay(other.day)}입니다.`);
    return [...lines, '입금하셨다면 확인하겠습니다.'].join('\n');
  }

  function options(sel, list, text) {
    const keep = sel.value, none = mk('option', '', '주문 선택');
    none.value = '';
    sel.replaceChildren(none, ...list.map((o) => { const n = mk('option', '', text(o)); n.value = o.id; return n; }));
    sel.value = list.some((o) => o.id === keep) ? keep : '';
  }
  function loadBill(id) {
    const o = view && id ? byId(id) : null, q = o ? quoteOf(o) : null;
    const p = q && q.ok ? growth().bills.find((x) => x.id === id && x.seq === q.seq) : null;
    billSel.value = q && q.ok ? id : '';
    billSeq = q && q.ok ? q.seq : null;
    goalIn.value = p ? String(p.deposit) : '';
    firstIn.value = p ? p.first : '';
    finalIn.value = p ? p.final : '';
    paintBill();
  }
  function loadBack(id) {
    const r = view && id ? returnsNow().find((x) => x.o.id === id) : null;
    backSel.value = id || '';
    backDay.value = r ? r.day : '';
    sameBox.checked = false; okBox.checked = false;
    paintBack();
  }
  function paintBill() {
    const o = view && billSel.value ? byId(billSel.value) : null, q = o ? quoteOf(o) : null, ready = !!(q && q.ok);
    billInfo.textContent = ready ? `픽업 ${o.day}, 견적 금액 ${won(q.total)}, ${q.got === null ? '수금 미확인' : `장부 등록 수금액 ${won(q.got)}`}` : '';
    billInfo.hidden = !ready;
    [goalIn, finalIn, billSave].forEach((n) => { n.disabled = !ready; });
    firstIn.disabled = !ready || /^0+$/.test(goalIn.value.trim());
    billDrop.disabled = !ready;
    billDrop.hidden = !ready || !growth().bills.some((p) => p.id === o.id && p.seq !== q.seq);
  }
  function paintBack() {
    const id = view ? backSel.value : '', o = id ? byId(id) : null, r = o ? returnsNow().find((x) => x.o.id === id) : null;
    [backDay, sameBox, okBox, backSave].forEach((n) => { n.disabled = !id; });
    backInfo.textContent = o ? `픽업 ${o.day}${r ? `, 재주문일 ${r.day}` : ''}` : '';
    backInfo.hidden = !o;
  }
  function paintTalk() {
    talkPart.hidden = !talk;
    out.value = draft;
    outLab.hidden = !draft; copyRow.hidden = !draft;
    if (!talk) { talkHead.textContent = ''; kindSel.replaceChildren(); return; }
    const bill = talk.kind === 'bill', o = byId(talk.id);
    talkHead.textContent = `제작 번호 ${o ? o.number : ''} ${bill ? '예약금, 잔금 안내' : '재주문 문구'}`;
    talkText.textContent = bill ? M.billCheck : M.backCheck;
    copyBtn.textContent = bill ? '초안 복사' : '문구 복사';
    kindLab.hidden = !bill;
    const keep = kindSel.value, b = bill ? billsNow().find((x) => x.o.id === talk.id) : null, names = b ? b.steps.map((s) => s.name) : [];
    kindSel.replaceChildren(...names.map((n) => { const x = mk('option', '', `${n} 안내`); x.value = n; return x; }));
    if (names.includes(keep)) kindSel.value = keep;
  }
  function openTalk(kind, id) {
    talk = { kind, id }; draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1;
    kindSel.replaceChildren();
    paintTalk(); talkHead.focus();
  }
  function dropDraft() { draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1; paintTalk(); }

  function paintBrief(bills, dues) {
    const today = view.today, no = { late: [], unknown: [], check: [], over: [] };
    let total = 0, due = 0;
    view.orders.forEach((o) => {
      if (!o.done && (o.day < today || (o.day === today && view.now && o.time < view.now))) no.late.push(o.number);
      if (o.day !== today) return;
      const q = quoteOf(o);
      if (!q.ok) { no.check.push(o.number); return; }
      total += q.total;
      if (q.over) no.over.push(o.number);
      else if (q.got === null) no.unknown.push(o.number);
      else due += q.total - q.got;
    });
    STAT.total.textContent = won(total); STAT.due.textContent = won(due);
    for (const k of ['late', 'unknown', 'check', 'over']) {
      STAT[k].textContent = `${no[k].length}건`;
      STAT[k].parentNode.classList.toggle('sgfollow-hot', no[k].length > 0);
      STAT[k].parentNode.classList.toggle('sgfollow-zero', !no[k].length);
    }
    const rows = [['제작 지연', no.late], ['견적 수정, 누락', no.check], ['수금 미확인', no.unknown], ['초과 수금', no.over]];
    for (const when of ['지난', '오늘']) {
      for (const name of ['예약금', '잔금']) {
        const hit = bills.map((b) => [b.o.number, b.steps.find((s) => s.name === name && whenOf(s.day) === when)]).filter((x) => x[1]);
        const known = hit.filter((x) => x[1].left !== null);
        const unknown = hit.filter((x) => x[1].left === null);
        rows.push([`${when} ${name} 기한`, known.map((x) => x[0]), known.reduce((n, x) => n + x[1].left, 0)]);
        rows.push([`${when} ${name} 기한, 수금 미확인`, unknown.map((x) => x[0])]);
      }
    }
    rows.push(['재주문 일정', dues.map((r) => r.o.number)]);
    const some = rows.filter((r) => r[1].length);
    todoList.replaceChildren(...(some.length ? some.map(([k, list, left]) => item(`${k}: ${numbers(list)}${left ? `, 남은 금액 ${won(left)}` : ''}`)) : [item(M.calm)]));
  }
  function paintLists(bills, backs) {
    billPage = clampPage(billPage, bills.length); backPage = clampPage(backPage, backs.length);
    billList.replaceChildren(...(bills.length ? bills.slice(billPage * PAGE, (billPage + 1) * PAGE).map((b) => {
      const rows = b.q.over ? [['초과 수금이라 확인이 필요해요', '']] : b.steps.length ? b.steps.map((s) => [`${whenOf(s.day)} ${s.name} ${s.left === null ? '수금 미확인' : won(s.left)}`, `기한 ${longDay(s.day)}`]) : [['남은 금액이 없어요', '']];
      const keys = [];
      if (askable(b)) keys.push(small('안내 초안', () => openTalk('bill', b.o.id)));
      if (canPlan(b.q)) keys.push(small('기한 고치기', () => { loadBill(b.o.id); goalIn.focus(); }));
      keys.push(small('기한 삭제', () => clearBill(b.o.id)));
      return stepItem(`제작 번호 ${b.o.number}`, rows, ...keys);
    }) : [item(M.billNone)]));
    billPager.replaceChildren(...pagerBtns(bills.length, billPage, (p) => { billPage = p; render(); }));
    backList.replaceChildren(...(backs.length ? backs.slice(backPage * PAGE, (backPage + 1) * PAGE).map((r) => {
      const keys = [];
      if (r.day <= view.today) keys.push(small('재주문 문구', () => openTalk('return', r.o.id)));
      keys.push(small('일정 고치기', () => { loadBack(r.o.id); backDay.focus(); }), small('동의 철회, 삭제', () => clearBack(r.o.id)));
      return stepItem(`제작 번호 ${r.o.number}`, [[`${whenOf(r.day)} 재주문일`, longDay(r.day)]], ...keys);
    }) : [item(M.backNone)]));
    backPager.replaceChildren(...pagerBtns(backs.length, backPage, (p) => { backPage = p; render(); }));
  }
  function clampPage(page, total) { return Math.min(page, Math.max(0, Math.ceil(total / PAGE) - 1)); }

  function saveBill() {
    const o = view && byId(billSel.value), q = o && quoteOf(o);
    if (!q || !canPlan(q) || q.seq !== billSeq) { say(ERR.STALE, true, true); return; }
    // 쉼표는 세 자리 구분으로 맞게 쓴 것만 받는다.
    const raw = goalIn.value.trim(), deposit = /^(?:\d{1,12}|[1-9]\d{0,2}(?:,\d{3})+)$/.test(raw) ? Number(raw.replace(/,/g, '')) : -1;
    const first = deposit === 0 ? '' : firstIn.value, final = finalIn.value;
    if (deposit < 0 || deposit > q.total || (deposit > 0 && !realDate(first)) || !realDate(final) || (first && first > final)) { say(M.billBad, true); return; }
    run({ op: 'billPlan', revision: view.revision, id: o.id, seq: q.seq, deposit, first, final }, () => { focusTo = billHead; say('기한을 저장했어요.'); });
  }
  function clearBill(id) {
    if (!view || !id) return;
    run({ op: 'billClear', revision: view.revision, id }, () => {
      if (billSel.value === id) loadBill('');
      focusTo = billHead; say('기한을 삭제했어요.');
    });
  }
  function saveBack() {
    const o = view && lastDone().find((x) => x.id === backSel.value), day = backDay.value;
    if (!o) { say(ERR.STALE, true, true); return; }
    if (!realDate(day) || day <= o.day) { say(M.backBad, true); return; }
    if (!sameBox.checked || !okBox.checked) { say(M.backAsk, true); return; }
    run({ op: 'returnPlan', revision: view.revision, id: o.id, day, same: true, consent: true }, () => { focusTo = backHead; say('저장했어요. 오늘과 지난 일정만 안내 초안을 만들어요.'); });
  }
  function clearBack(id) {
    if (!view || !id) return;
    run({ op: 'returnClear', revision: view.revision, id }, () => {
      if (backSel.value === id) loadBack('');
      focusTo = backHead; say('동의를 철회하고 일정을 삭제했어요.');
    });
  }
  // 초안은 장부를 다시 읽어 판본이 그대로이고, 브리핑이 열려 있으며 작업 세대가 같을 때만 화면에 보여 준다.
  async function makeDraft() {
    if (!view || !talk || busy || !sec.open) return;
    if (!talkCheck.checked) { say(M.need, true); return; }
    const at = talk, name = kindSel.value, rev = view.revision, gen = talkGen;
    await run({ op: 'read' }, () => {
      if (gen !== talkGen || !sec.open || talk !== at) return;
      const text = view.revision === rev ? textOf(at, name) : '';
      if (!text) { talk = null; say(ERR.STALE, true); return; }
      seen = view; draft = text; draftRev = view.revision; talkGen += 1; focusTo = copyBtn; say('');
    });
    // 새 초안을 만들지 못했으면 먼저 보이던 초안과 확인을 지운다.
    if (gen === talkGen) dropDraft();
  }
  // 복사 직전에 장부를 다시 읽어 판본, 대상, 금액, 동의가 초안과 같을 때만 초안을 그대로 두고 복사한다. 바뀌었으면 바로 숨긴다.
  async function copyDraft() {
    if (!draft || !view || !talk || busy || disposed || !sec.open || seen !== view) return;
    const at = talk, name = kindSel.value, text = draft, rev = draftRev, gen = talkGen, ep = epoch, bill = at.kind === 'bill';
    // 다시 확인하지 못한 초안만 지우고, 그사이 새로 만든 초안은 건드리지 않는다.
    const shut = () => { if (gen === talkGen && draft === text) dropDraft(); };
    let state = '';
    await run({ op: 'read' }, () => {
      if (gen !== talkGen || !sec.open || talk !== at || draft !== text) return;
      if (view.revision === rev && textOf(at, name) === text) { state = 'same'; seen = view; focusTo = copyBtn; return; }
      state = 'gone'; talk = null; draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1;
      focusTo = bill ? billHead : backHead;
    });
    if (state === 'gone') { say(ERR.STALE, true); return; }
    if (state !== 'same' || disposed || ep !== epoch || gen !== talkGen || draft !== text || !sec.open) { shut(); return; }
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
    if (disposed || ep !== epoch || gen !== talkGen || draft !== text || !sec.open) { shut(); return; }
    if (!ok) {
      out.focus(); out.select();
      copying = true;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; } finally { copying = false; }
    }
    say(ok ? (bill ? '안내 초안을 복사했어요.' : '재주문 문구를 복사했어요.') : M.copyFail, !ok);
  }

  on(freshBtn, 'click', () => run({ op: 'read' }, () => { focusTo = freshBtn; say(M.loaded); }));
  on(billSel, 'change', () => loadBill(billSel.value));
  on(goalIn, 'input', paintBill);
  on(billSave, 'click', saveBill);
  on(billDrop, 'click', () => clearBill(billSel.value));
  on(backSel, 'change', () => loadBack(backSel.value));
  on(backSave, 'click', saveBack);
  on(kindSel, 'change', dropDraft);
  on(talkCheck, 'change', () => { if (!talkCheck.checked) dropDraft(); });
  on(makeBtn, 'click', makeDraft);
  on(copyBtn, 'click', copyDraft);
  // 키보드와 우클릭 복사도 장부를 다시 확인한 뒤에만 복사하고, 끌어서 옮기기는 막는다.
  on(out, 'copy', (e) => {
    if (copying) return;
    e.preventDefault();
    copyDraft();
  });
  on(out, 'dragstart', (e) => e.preventDefault());
  // 토글 이벤트는 접고 편 뒤 늦게 오거나 하나로 합쳐질 수 있어, 올 때마다 초안과 확인을 지우고 작업 세대를 올린다.
  // 접은 상태면 저장하지 않은 기한, 재주문일, 동의 확인도 비운다.
  on(sec, 'toggle', () => {
    if (!sec.open) { talk = null; loadBill(''); loadBack(''); }
    dropDraft();
  });
  on(closeBtn, 'click', () => {
    const to = talk && talk.kind === 'return' ? backHead : billHead;
    talk = null; dropDraft(); to.focus();
  });

  function render() {
    // 판본이 바뀌면 고르던 주문의 기한과 재주문일을 최신 장부 값으로 다시 맞춘다.
    const ready = !!view, moved = ready && (!seen || seen.revision !== view.revision);
    if (!ready || view !== seen) {
      draft = ''; talkCheck.checked = false; sameBox.checked = false; okBox.checked = false;
      seen = view;
    }
    freshBtn.disabled = false;
    [billSel, backSel, kindSel, talkCheck, makeBtn, closeBtn, copyBtn].forEach((n) => { n.disabled = !ready; });
    stats.hidden = !ready; todoPart.hidden = !ready;
    if (!ready) {
      talk = null; focusTo = null;
      [todoList, billList, billPager, backList, backPager].forEach((n) => n.replaceChildren());
      Object.values(STAT).forEach((n) => { n.textContent = ''; });
      paintBill(); paintBack(); paintTalk();
      return;
    }
    const bills = billsNow(), backs = returnsNow(), dues = backs.filter((r) => r.day <= view.today);
    paintBrief(bills, dues); paintLists(bills, backs);
    const hadBill = billSel.value, hadBack = backSel.value;
    options(billSel, view.orders.filter((o) => canPlan(quoteOf(o))).sort((a, b) => b.number - a.number), (o) => `제작 번호 ${o.number}`);
    options(backSel, lastDone(), (o) => `제작 번호 ${o.number}`);
    // 고르던 주문이 빠지거나 보낸 견적이 바뀌면 적던 값을 다른 기준으로 저장하지 않게 비운다. 다른 창에서 기한이나 재주문일을 고치거나 지웠으면 최신 값으로 다시 불러온다.
    if (hadBill && (!billSel.value || quoteOf(byId(billSel.value)).seq !== billSeq)) loadBill(''); else if (moved && billSel.value) loadBill(billSel.value); else paintBill();
    if (hadBack && !backSel.value) loadBack(''); else if (moved && backSel.value) loadBack(backSel.value); else paintBack();
    if (talk && !(talk.kind === 'bill' ? bills.some((b) => b.o.id === talk.id && askable(b)) : dues.some((r) => r.o.id === talk.id))) { talk = null; draft = ''; }
    paintTalk();
    if (focusTo) {
      const n = focusTo;
      focusTo = null;
      if (sec.open && !n.disabled && !n.closest('[hidden]')) n.focus();
    }
  }
  function wipeAll() {
    seen = null; accView = null; accs = new Map();
    billSeq = null; billPage = 0; backPage = 0; talk = null; draft = ''; focusTo = null; draftRev = ''; talkGen += 1;
    [goalIn, firstIn, finalIn, backDay, out].forEach((n) => { n.value = ''; });
    [sameBox, okBox, talkCheck].forEach((n) => { n.checked = false; });
    [billSel, backSel, kindSel, todoList, billList, billPager, backList, backPager].forEach((n) => n.replaceChildren());
    Object.values(STAT).forEach((n) => { n.textContent = ''; });
    billInfo.textContent = ''; backInfo.textContent = ''; talkHead.textContent = '';
    stats.hidden = true; todoPart.hidden = true; billInfo.hidden = true; backInfo.hidden = true; billDrop.hidden = true;
    talkPart.hidden = true; outLab.hidden = true; copyRow.hidden = true;
  }
  return { render, wipe: wipeAll, open: () => sec.open };
}
