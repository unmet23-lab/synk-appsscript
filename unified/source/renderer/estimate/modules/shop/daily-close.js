function createCloseDesk() {
  const W = {
    cmpSlower: '더 오래 걸린 건수',
    cmpAdded: '추가 시간 합계(초)',
    cmpFaster: '줄어든 건수',
    cmpSaved: '절약된 시간 합계(초)',
    cmpSame: '같은 시간 건수',
    cmpHelp: '사장님이 같은 업무의 전과 후 시간을 초 단위로 직접 비교한 표본 집계입니다. 더 오래 걸린 건의 추가 시간 합계, 줄어든 건의 절약된 초, 같은 시간 건수를 나누어 보여주며 어떤 수정이 원인인지는 알 수 없습니다.',
    cmpEmpty: "비교 기록이 없습니다. 기존 '월별 작업 시간 비교'를 열어 전과 후 시간을 측정해 보세요.",
    basis: '선택한 픽업일의 현재 완료 상태로 계산한 참고 마감이며 회계, 카드, 실제 매출 기록이 아닙니다.',
    scope: '자동 전송, 수금, 환불, 카드, 세무 처리는 지원하지 않습니다.',
    sales: '픽업일별 마감 매출은 완료되고 사양이 맞는 유효 견적의 합계입니다.',
    unpriced: '견적이 없거나 사양이 다른 완료 주문은 금액 미정으로 봅니다.',
    due: '미수금과 초과 입금은 수금을 확인한 완료 주문만 계산합니다.',
    refund: '취소 주문에 적힌 수금 누계는 환불 확인 대상 합계입니다.',
    zero: '미입력은 확인 전이고 0원은 받은 돈이 없다는 뜻입니다.',
    limit: '수금 누계는 직접 적은 참고 기록이며 실제 입금을 보장하지 않습니다.',
    unknown: '수금 미확인',
    noDay: '이 픽업일에는 기록된 주문이 없습니다.',
    checkGuide: '합계에서 빠졌거나 수금을 확인할 완료나 취소 주문입니다. 상태 확인을 눌러 주문별 견적과 수금 기록을 확인해 주세요.',
    checkNone: '이 픽업일에는 따로 확인할 주문이 없습니다.',
    prep: '내일 준비는 픽업일과 별개로 다음 날짜가 제작 시작일인 미완료 주문과 재료 합계를 보여 줍니다.',
    prepNone: '다음 날짜에 제작을 시작할 미완료 주문이 없습니다.',
    prepEnd: '2099년 12월 31일 다음 날짜는 기록할 수 없어 내일 준비를 보여 드릴 수 없습니다.',
    matNone: '다음 날짜에 합산할 재료가 없습니다.',
    missing: '배합이 누락된 주문은 표시된 합계에서 제외됩니다.',
    insight: '변경 이력의 수정 건수와 많이 바뀐 사양, 직접 작업 총 분을 보여줍니다.',
    whole: '선택한 날짜와 관계없이 현재 장부에 보관된 최근 변경 이력 전체를 기준으로 합니다.',
    noEdits: '보관된 변경 이력에 수정 기록이 없습니다.',
    work: '직접 작업 합계는 사양이 맞는 원가 입력 주문의 작업 분만 더합니다.',
    notWaste: '직접 작업 분은 원가에 적은 실제 작업 시간이며 수정에 쓴 시간이 아닙니다.',
    wait: '저장된 기록을 불러오면 보여 드립니다. 불러오지 못했다면 최신 내용 새로고침을 눌러 주세요.',
    labelGuide: '추가한 메뉴와 옵션은 가격과 재료 설정에서 단가를 넣은 뒤 견적에 쓸 수 있습니다.',
    privacy: '손님 이름, 연락처, 레터링 문구는 저장하지 않습니다.',
    menuGuide: '메뉴명은 직접 입력 대신 준비된 재료와 형태 두 낱말로 조합합니다.',
    addonGuide: '추가 옵션도 준비된 품목 이름 조합으로만 등록할 수 있습니다.',
    inUse: '기존 주문이나 이력에 쓰인 메뉴와 옵션은 삭제할 수 없습니다.',
    exists: '이미 등록된 이름입니다. 다른 조합을 골라 주세요.',
    noWords: '준비된 조합 낱말이 없어 지금은 추가할 수 없습니다.',
    saved: '기록을 저장했습니다.'
  };
  const TIP = {
    day: '픽업 날짜 수정이 잦다면 확정 때 날짜와 요일을 함께 확인하세요.',
    time: '픽업 시간 수정이 잦다면 마감 시각과 준비 여유 분을 먼저 알리세요.',
    count: '수량 수정이 잦다면 상자 크기와 개당 가격 기준을 먼저 확인하세요.',
    flavor: '맛 수정이 잦다면 주재료와 알레르기 안내를 상담 초기에 전하세요.',
    size: '크기 수정이 잦다면 인원수 기준 지름과 높이 예시를 먼저 보여주세요.',
    minutes: '준비 시간 수정이 잦다면 장식 단계별 표준 분을 미리 적어두세요.',
    lettering: '레터링 여부 수정이 잦다면 무료 글자 수와 추가 비용을 먼저 알리세요.'
  };
  const MAX = { menu: 100, addon: 12 };
  const KIND = {
    menu: {
      title: '내 메뉴', list: 'menus', all: 'flavors', first: 'menuFirst', last: 'menuLast',
      a: '재료 낱말', b: '형태 낱말', add: '조합 메뉴 추가', guide: W.menuGuide,
      pickText: '재료 낱말과 형태 낱말을 골라 조합해 주세요.', none: '등록한 내 메뉴가 없습니다.',
      full: '내 메뉴는 100개까지 등록할 수 있습니다. 쓰지 않는 메뉴를 삭제한 뒤 추가해 주세요.',
      after: (n) => `${n} 조합 메뉴를 추가했습니다. 가격과 재료 설정에서 이 메뉴의 크기별 기본가를 넣어야 견적에 쓸 수 있습니다.`
    },
    addon: {
      title: '추가 옵션', list: 'addons', all: 'options', first: 'addonFirst', last: 'addonLast',
      a: '품목 앞 낱말', b: '품목 뒤 낱말', add: '조합 옵션 추가', guide: W.addonGuide,
      pickText: '품목 앞 낱말과 뒤 낱말을 골라 조합해 주세요.', none: '등록한 추가 옵션이 없습니다.',
      full: '추가 옵션은 12개까지 등록할 수 있습니다. 쓰지 않는 옵션을 삭제한 뒤 추가해 주세요.',
      after: (n) => `${n} 조합 옵션을 추가했습니다. 가격과 재료 설정에서 이 옵션의 요금을 넣어야 견적에 쓸 수 있습니다.`
    }
  };

  const arrOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
  const cnt = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const hm = (m) => (m < 60 ? `${m}분` : `${m}분 (${Math.floor(m / 60)}시간 ${m % 60}분)`);
  const clamp = (p, total) => Math.max(0, Math.min(p, Math.ceil(total / PAGE) - 1));
  const slice = (list, p) => list.slice(p * PAGE, p * PAGE + PAGE);
  const pages = (box, total, page, set) => box.replaceChildren(...pagerBtns(total, page, (p) => { set(p); render(); }));
  const block = (...kids) => { const d = mk('div', 'sclo-block'); d.append(...kids); return d; };
  function heading(text, key) { const h = mk('h4', 'sbo-h', text); h.id = `${gid}-sclo-${key}`; return h; }
  function dl(rows, cls) {
    const d = mk('dl', 'sbo-dl ' + (cls || 'sclo-dl'));
    rows.forEach(([k, val, hot, mark]) => {
      const p = mk('div', 'sclo-pair' + (mark ? ' ' + mark : ''));
      p.append(mk('dt', '', k), mk('dd', hot ? 'sclo-hot' : '', val));
      d.append(p);
    });
    return d;
  }
  function cloFold(title, ...kids) {
    const d = mk('details', 'sclo-fold');
    d.append(mk('summary', '', title), ...kids);
    return d;
  }

  let pickDay = '', checkPage = 0, prepPage = 0, matPage = 0, missPage = 0;
  let pend = null, labNote = null, focusTo = null, placed = false;

  const [secClose, pClose] = section('close', '하루 마감');
  const cToday = mkBtn('오늘'), cRefresh = mkBtn('현황 새로고침');
  const cDay = field('input', 'date'); cDay.min = '2000-01-01'; cDay.max = '2099-12-31';
  const cBar = row(cToday, lab('마감 날짜 선택', cDay), cRefresh); cBar.classList.add('sbo-bar', 'sclo-bar');
  const cEmpty = note(W.wait), cBody = mk('div', 'sclo-wrap sclo-body');
  const sumHead = heading('', 'sum'), sumBox = mk('div', 'sclo-wrap');
  const checkHead = heading('', 'check'), checkEmpty = note(W.checkNone), checkList = mk('ul', 'sbo-list sclo-items'), checkPager = mk('div', 'sbo-pager');
  checkList.setAttribute('aria-labelledby', checkHead.id);
  const prepHead = heading('', 'prep'), prepEnd = note(W.prepEnd, 'sbo-warn'), prepEmpty = note(W.prepNone), prepList = mk('ul', 'sbo-list sclo-items'), prepPager = mk('div', 'sbo-pager');
  prepList.setAttribute('aria-labelledby', prepHead.id);
  const matHead = heading('', 'mat'), missBox = mk('div', 'sbo-look'), missPager = mk('div', 'sbo-pager');
  const matEmpty = note(W.matNone), matList = mk('ul', 'sclo-mlist'), matPager = mk('div', 'sbo-pager');
  matList.setAttribute('aria-labelledby', matHead.id);
  const insHead = heading('반복 수정과 작업 시간 돌아보기', 'ins'), insBox = mk('div', 'sclo-wrap');
  const prepBlock = block(prepHead, note(W.prep), prepEnd, prepEmpty, prepList, prepPager, matHead, missBox, missPager, matEmpty, matList, matPager);
  const sumBasis = mk('details', 'sclo-fold');
  sumBasis.append(mk('summary', '', '계산 기준'), note(W.basis), note(W.sales), note(W.unpriced), note(W.due), note(W.refund), note(W.zero), note(W.limit), note(W.scope));
  const cmpNote = note(W.cmpHelp); cmpNote.hidden = true;
  cBody.append(
    block(sumHead, sumBox, sumBasis),
    block(checkHead, note(W.checkGuide), checkEmpty, checkList, checkPager),
    prepBlock,
    block(insHead, note(W.insight), insBox, cloFold('계산 기준', note(W.whole), note(W.work), note(W.notWaste), cmpNote))
  );
  pClose.append(cBar, cEmpty, cBody);

  const [secLabels, pLabels] = section('labels', '내 메뉴와 옵션');
  const lEmpty = note(W.wait), lBody = mk('div', 'sclo-parts');
  const parts = { menu: part('menu'), addon: part('addon') };
  lBody.append(parts.menu.box, parts.addon.box);
  pLabels.append(cloFold(W.labelGuide, note(W.privacy), note(W.menuGuide), note(W.addonGuide)), lEmpty, lBody);

  root.insertBefore(secClose, secBook);
  place();

  on(cToday, 'click', async () => {
    if (!view || busy) return;
    let ok = false;
    // 자정을 넘긴 화면에서도 맞는 날짜로 가도록 새로 읽은 오늘을 쓴다.
    await run({ op: 'read' }, () => { ok = true; say(''); setDay(view.today); });
    if (ok && !disposed && !cToday.disabled && document.activeElement === document.body) cToday.focus({ preventScroll: true });
  });
  on(cDay, 'change', () => {
    if (!view || busy || !realDate(cDay.value)) return;
    setDay(cDay.value);
  });
  on(cRefresh, 'click', refresh);
  on(secClose, 'toggle', () => { if (secClose.open) reveal(view ? sumHead : cBar); });
  on(secLabels, 'toggle', () => { if (secLabels.open) reveal(parts.menu.box); });

  function part(kind) {
    const K = KIND[kind];
    const box = mk('div', 'sclo-part'), head = heading(K.title, `lab-${kind}`), count = mk('p', 'sbo-note');
    const selA = field('select'), selB = field('select');
    const pickRow = row(lab(K.a, selA), lab(K.b, selB)); pickRow.classList.add('sbo-coderow', 'sclo-pick');
    const pre = mk('p', 'sbo-sumline sclo-pre'), why = note('', 'sbo-warn'), add = mkBtn(K.add, 'sbo-primary');
    const msg = mk('div', 'sbo-look'), empty = note(K.none), list = mk('ul', 'sclo-list'), pager = mk('div', 'sbo-pager');
    pre.setAttribute('aria-live', 'polite');
    list.setAttribute('aria-labelledby', head.id);
    box.append(head, count, pickRow, pre, why, acts(add), msg, empty, list, pager);
    const P = { kind, K, box, count, selA, selB, pre, why, add, msg, empty, list, pager, page: 0 };
    const changed = () => { if (labNote && labNote.kind === kind && labNote.warn) labNote = null; render(); };
    on(selA, 'change', changed); on(selB, 'change', changed);
    on(add, 'click', () => { addLabel(P); });
    return P;
  }
  function custom() {
    const c = view && view.custom && typeof view.custom === 'object' ? view.custom : {};
    return {
      menus: strs(c.menus), addons: strs(c.addons), menuFirst: strs(c.menuFirst), menuLast: strs(c.menuLast),
      addonFirst: strs(c.addonFirst), addonLast: strs(c.addonLast)
    };
  }
  function nameOf(P, c) {
    const a = P.selA.value, b = P.selB.value;
    return a && b && c[P.K.first].includes(a) && c[P.K.last].includes(b) ? a + b : '';
  }
  function blockOf(P, c, name) {
    if (!c[P.K.first].length || !c[P.K.last].length) return W.noWords;
    if (c[P.K.list].length >= MAX[P.kind]) return P.K.full;
    if (!name) return 'pick';
    const all = view && Array.isArray(view[P.K.all]) ? view[P.K.all] : [];
    if (c[P.K.list].includes(name) || all.includes(name)) return W.exists;
    return '';
  }
  function inUse(kind, name) {
    if (!view) return false;
    const orders = [...arrOf(view.orders), ...arrOf(view.cancelled)];
    if (kind === 'menu') {
      if (orders.some((o) => o.flavor === name)) return true;
      if (arrOf(view.changes).some((c) => (c.after && c.after.flavor === name) || (c.before && c.before.flavor === name))) return true;
    } else if (orders.some((o) => Array.isArray(o.options) && o.options.includes(name))) return true;
    return arrOf(view.accounts).some((a) => arrOf(a.quotes).some((q) => {
      const e = q.estimate && typeof q.estimate === 'object' ? q.estimate : null;
      if (kind === 'menu') return (q.spec && q.spec.flavor === name) || (e && e.flavor === name);
      return !!e && arrOf(e.extras).some((x) => x.name === name);
    }));
  }
  function inRate(kind, name) {
    if (!view) return false;
    return arrOf(view.catalog).some((r) => (kind === 'menu' ? r.flavor === name : arrOf(r.extras).some((x) => x.name === name)));
  }
  async function addLabel(P) {
    if (!view || busy) return;
    const c = custom(), name = nameOf(P, c), why = blockOf(P, c, name);
    if (why) {
      labNote = { kind: P.kind, text: why === 'pick' ? P.K.pickText : why, warn: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    labNote = null; pend = null;
    await run({ op: 'label', revision: view.revision, kind: P.kind, name }, () => {
      labNote = { kind: P.kind, text: P.K.after(name), price: true, ep: epoch };
      P.selA.value = ''; P.selB.value = '';
      say(W.saved); focusTo = `msg\n${P.kind}`;
    });
  }
  function askDrop(P, nm) {
    if (!view || busy) return;
    labNote = null;
    if (!custom()[P.K.list].includes(nm)) { pend = null; render(); return; }
    if (inUse(P.kind, nm)) {
      pend = null;
      labNote = { kind: P.kind, text: `${W.inUse} ${nm} 항목이 주문이나 이력에 남아 있습니다.`, warn: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    if (inRate(P.kind, nm)) {
      pend = null;
      labNote = { kind: P.kind, text: `${nm} 항목은 가격과 재료 설정에서 사용 중입니다. 설정을 먼저 확인해 주세요.`, warn: true, price: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    pend = { kind: P.kind, name: nm, rev: view.revision, ep: epoch };
    focusTo = 'confirm'; render();
  }
  async function dropLabel(P, nm) {
    const p = pend;
    pend = null;
    if (busy) { say(T.busy); render(); return; }
    if (!p || !view || p.ep !== epoch || p.rev !== view.revision || p.kind !== P.kind || p.name !== nm || !custom()[P.K.list].includes(nm)) {
      say(ERR.STALE, true, true); render(); focusStatus(); return;
    }
    const ep = epoch;
    let ok = false;
    await run({ op: 'dropLabel', revision: p.rev, kind: p.kind, name: p.name }, () => {
      ok = true;
      labNote = { kind: p.kind, text: `${P.K.title} 목록에서 ${nm} 항목을 삭제했습니다.`, ep: epoch };
      say(W.saved); focusTo = `msg\n${p.kind}`;
    });
    const said = statusText.textContent;
    if (!ok && !disposed && ep === epoch && view && (said === USED_ERR || said === ERR.RATE)) {
      labNote = { kind: p.kind, text: said === USED_ERR ? W.inUse : ERR.RATE, warn: true, price: said === ERR.RATE, ep: epoch };
      render();
    }
  }
  function cloTimeTally(list) {
    const r = { total: 0, slower: 0, added: 0, faster: 0, saved: 0, same: 0 };
    const valid = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 86400;
    (Array.isArray(list) ? list : []).forEach((x) => {
      if (!x || !valid(x.before) || !valid(x.after)) return;
      const gap = x.after - x.before;
      r.total += 1;
      if (gap > 0) { r.slower += 1; r.added += gap; }
      else if (gap < 0) { r.faster += 1; r.saved -= gap; }
      else r.same += 1;
    });
    return r;
  }
  function priceSec() {
    const s = root.querySelector(`#${gid}-price`);
    return s && s.parentNode && s.parentNode.tagName === 'DETAILS' ? s.parentNode : null;
  }
  function openPrice() {
    const sec = priceSec();
    if (!sec) return;
    if (!sec.open) sec.open = true;
    const s = sec.querySelector('summary');
    if (s) { s.focus(); s.scrollIntoView({ block: 'nearest' }); }
  }
  function place() {
    if (placed) return;
    const sec = priceSec();
    if (sec && sec.parentNode) { sec.parentNode.insertBefore(secLabels, sec); placed = true; }
    else if (!secLabels.parentNode) root.append(secLabels);
  }
  function reveal(n) {
    requestAnimationFrame(() => {
      if (disposed || !n.isConnected) return;
      const d = n.closest('details');
      if (d && d.open) n.scrollIntoView({ block: 'nearest' });
    });
  }
  function setDay(d) {
    pickDay = view && d === view.today ? '' : d; checkPage = prepPage = matPage = missPage = 0;
    render();
  }

  function stateOf(o, cancelled, a) {
    const got = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (cancelled) {
      if (got === null) return { issue: true, tags: [['취소', false], ['취소 수금 미확인', true]] };
      if (got > 0) return { issue: true, tags: [['취소', false], [`환불 확인 대상 ${won(got)}`, true]] };
      return { issue: false, tags: [] };
    }
    if (!o.done) return { issue: false, tags: [] };
    const last = a && a.last && typeof a.last === 'object' ? a.last : null;
    if (!last || a.stale) {
      return { issue: true, tags: [['완료', false], [last ? '최근 견적과 사양 다름' : '유효 견적 없음', true], ['금액 미정', false]] };
    }
    const total = last.estimate && Number.isSafeInteger(last.estimate.totalWon) ? last.estimate.totalWon : null;
    const head = [['완료', false]];
    if (total !== null) head.push([`견적 ${won(total)}`, false]);
    if (got === null) return { issue: true, tags: [...head, [W.unknown, true]] };
    const bal = Number.isSafeInteger(a.balance) ? a.balance : 0;
    if (bal > 0) return { issue: true, tags: [...head, [`미수금 ${won(bal)}`, true]] };
    if (bal < 0) return { issue: true, tags: [...head, [`초과 입금 ${won(-bal)}`, true]] };
    return { issue: false, tags: [] };
  }
  function checkItem({ o, cancelled, st }) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
    head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', `${o.day} ${o.time} 픽업`),
      mk('span', '', `${o.flavor} ${o.size} ${show('count', o.count)}`));
    st.tags.forEach(([t, strong]) => meta.append(mk('span', 'sbo-tag' + (strong ? ' is-strong' : ''), t)));
    const b = mkBtn('상태 확인');
    b.setAttribute('aria-label', `제작 번호 ${o.number} 상태 확인`);
    tap(b, () => {
      if (!view || busy) return;
      const cur = cancelled ? cancelledOf(o.id) : byId(o.id);
      if (!cur) { render(); return; }
      moneyDesk.offer(cur);
    });
    li.append(head, meta, acts(b));
    return li;
  }
  function prepItem(o, miss) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
    head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', `${o.startTime} 제작 시작`), mk('span', '', `${o.day} ${o.time} 픽업`));
    [[o.flavor, false], [o.size, false], [show('count', o.count), false], [`준비 ${show('minutes', o.minutes)}`, false],
      [o.lettering ? T.letterOn : '레터링 없음', !!o.lettering]].forEach(([t, s]) => meta.append(mk('span', 'sbo-tag' + (s ? ' is-strong' : ''), t)));
    if (miss.includes(o.number)) meta.append(mk('span', 'sbo-tag is-strong', '배합 누락'));
    li.append(head, meta);
    return li;
  }

  function renderClose() {
    const v = view;
    cToday.disabled = cDay.disabled = !v;
    cRefresh.disabled = false;
    cEmpty.hidden = !!v; cBody.hidden = !v;
    if (!v) {
      cToday.setAttribute('aria-pressed', 'false');
      [sumBox, checkList, checkPager, prepList, prepPager, missBox, missPager, matList, matPager, insBox].forEach((n) => n.replaceChildren());
      return;
    }
    const day = realDate(pickDay) ? pickDay : realDate(v.today) ? v.today : '2000-01-01';
    if (cDay.value !== day) cDay.value = day;
    cToday.setAttribute('aria-pressed', String(day === v.today));

    const accs = new Map(arrOf(v.accounts).filter((a) => Number.isInteger(a.number)).map((a) => [a.number, a]));
    const mine = [
      ...arrOf(v.orders).filter((o) => o.day === day).map((o) => ({ o, cancelled: false })),
      ...arrOf(v.cancelled).filter((o) => o.day === day).map((o) => ({ o, cancelled: true }))
    ].map((x) => ({ ...x, st: stateOf(x.o, x.cancelled, accs.get(x.o.number)) }));
    const cl = arrOf(v.closing).find((c) => c.day === day) || null;
    sumHead.textContent = `픽업일 마감 ${day}`;
    if (!cl && !mine.length) sumBox.replaceChildren(note(W.noDay));
    else {
      const z = cl || {};
      const sales = cnt(z.sales), priced = cnt(z.priced), unpriced = cnt(z.unpriced), pending = cnt(z.pending), cancelled = cnt(z.cancelled);
      const unknown = cnt(z.unknown), due = cnt(z.due), over = cnt(z.over), refund = cnt(z.refund);
      const cUnknown = mine.filter((x) => x.cancelled && !Number.isSafeInteger((accs.get(x.o.number) || {}).received)).length;
      const ex = unpriced + pending + cancelled, z0 = (n) => (n > 0 ? '' : 'is-zero');
      sumBox.replaceChildren(dl([
        ['마감 매출', `${won(sales)}, ${priced}건`, false, 'is-key'],
        ['미수금', won(due), due > 0, 'is-key'],
        ['초과 입금', won(over), over > 0, z0(over)],
        ['환불 확인 대상', won(refund), refund > 0, z0(refund)]
      ]), dl([
        ['합산 제외', `${ex}건`, false, z0(ex)],
        ['금액 미정 완료', `${unpriced}건`, unpriced > 0, z0(unpriced)],
        ['미완료', `${pending}건`, false, z0(pending)],
        ['취소', `${cancelled}건`, false, z0(cancelled)],
        [W.unknown, `${unknown}건`, unknown > 0, z0(unknown)],
        ['취소 수금 미확인', `${cUnknown}건`, cUnknown > 0, z0(cUnknown)]
      ], 'sclo-dl sclo-counts'));
    }

    const issues = mine.filter((x) => x.st.issue)
      .sort((a, b) => String(a.o.time).localeCompare(String(b.o.time)) || a.o.number - b.o.number);
    checkHead.textContent = `주문별 확인 ${issues.length}건`;
    checkEmpty.hidden = issues.length > 0;
    checkPage = clamp(checkPage, issues.length);
    checkList.replaceChildren(...slice(issues, checkPage).map(checkItem));
    pages(checkPager, issues.length, checkPage, (p) => { checkPage = p; });

    const next = shiftDay(day, 1), can = realDate(next);
    prepEnd.hidden = can;
    prepHead.textContent = can ? `내일 준비 ${next} 제작 시작` : '내일 준비';
    if (!can) {
      prepEmpty.hidden = true; matHead.hidden = true; matEmpty.hidden = true;
      [prepList, prepPager, missBox, missPager, matList, matPager].forEach((n) => n.replaceChildren());
    } else {
      const mat = arrOf(v.materials).find((m) => m.day === next) || null;
      const miss = mat && Array.isArray(mat.missing) ? mat.missing.filter(Number.isInteger) : [];
      const todo = arrOf(v.orders).filter((o) => !o.done && o.startDay === next)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)) || a.number - b.number);
      prepEmpty.hidden = todo.length > 0;
      prepPage = clamp(prepPage, todo.length);
      prepList.replaceChildren(...slice(todo, prepPage).map((o) => prepItem(o, miss)));
      pages(prepPager, todo.length, prepPage, (p) => { prepPage = p; });
      matHead.hidden = false;
      matHead.textContent = `내일 재료 합계 ${next}`;
      if (miss.length) {
        missPage = clamp(missPage, miss.length);
        missBox.replaceChildren(note(W.missing, 'sbo-warn'),
          note(`배합 누락 ${miss.length}건 제작 번호 ${slice(miss, missPage).join(', ')}`, 'sbo-warn'));
        pages(missPager, miss.length, missPage, (p) => { missPage = p; });
      } else { missBox.replaceChildren(); missPager.replaceChildren(); }
      const totals = mat && Array.isArray(mat.totals)
        ? mat.totals.filter((t) => t && typeof t.name === 'string' && typeof t.unit === 'string' && Number.isFinite(t.amount)) : [];
      matEmpty.hidden = totals.length > 0;
      matPage = clamp(matPage, totals.length);
      matList.replaceChildren(...slice(totals, matPage).map((t) => {
        const li = mk('li');
        li.append(mk('span', '', t.name), mk('span', 'sclo-amt', `${t.amount.toLocaleString('ko-KR')}${t.unit}`));
        return li;
      }));
      pages(matPager, totals.length, matPage, (p) => { matPage = p; });
    }

    const ins = v.insight && typeof v.insight === 'object' ? v.insight : {};
    const edits = cnt(ins.edits), timed = cnt(ins.timed), mins = cnt(ins.minutes);
    const fields = arrOf(ins.fields).filter((f) => KEYS.includes(f.key) && Number.isSafeInteger(f.count) && f.count > 0)
      .sort((a, b) => b.count - a.count || KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
    insBox.replaceChildren(dl([
      ['수정 저장 건수', `${edits}건`, false],
      ['원가 입력 건수', `${timed}건`, false],
      ['직접 작업 합계', hm(mins), false]
    ]));
    if (!fields.length) insBox.append(note(W.noEdits));
    else {
      const ul = mk('ul', 'sbo-diff');
      ul.setAttribute('aria-label', '많이 바뀐 사양');
      fields.forEach((f) => ul.append(mk('li', '', `${F[f.key]} ${f.count}회`)));
      const top = fields.filter((f) => f.count === fields[0].count);
      insBox.append(mk('p', 'sbo-h', '많이 바뀐 사양'), ul, ...top.map((f) => note(TIP[f.key], 'sbo-warn')));
    }
    const cmp = cloTimeTally(v.samples);
    cmpNote.hidden = !cmp.total;
    if (!cmp.total) insBox.append(note(W.cmpEmpty));
    else {
      insBox.append(dl([
        [W.cmpSlower, `${cmp.slower.toLocaleString('ko-KR')}건`, false],
        [W.cmpAdded, cmp.added.toLocaleString('ko-KR'), false],
        [W.cmpFaster, `${cmp.faster.toLocaleString('ko-KR')}건`, false],
        [W.cmpSaved, cmp.saved.toLocaleString('ko-KR'), false],
        [W.cmpSame, `${cmp.same.toLocaleString('ko-KR')}건`, false]
      ]));
    }
  }

  function renderLabels() {
    const v = view, c = custom();
    lEmpty.hidden = !!v; lBody.hidden = !v;
    Object.values(parts).forEach((P) => {
      const K = P.K, list = c[K.list];
      fill(P.selA, c[K.first], true); fill(P.selB, c[K.last], true);
      const name = v ? nameOf(P, c) : '', why = v ? blockOf(P, c, name) : '';
      P.selA.disabled = P.selB.disabled = !v || !c[K.first].length || !c[K.last].length;
      P.add.disabled = !v || !!why;
      P.count.textContent = `${K.title} ${list.length}개 등록, 최대 ${MAX[P.kind]}개`;
      P.pre.textContent = name ? `미리보기 ${name}` : K.pickText;
      P.pre.classList.toggle('is-on', !!name);
      P.why.textContent = why && why !== 'pick' ? why : '';
      P.why.hidden = !P.why.textContent;
      P.msg.replaceChildren();
      if (labNote && labNote.kind === P.kind) {
        const m = mk('p', labNote.warn ? 'sbo-warn sclo-msg' : 'sclo-msg', labNote.text);
        m.tabIndex = -1;
        P.msg.append(m);
        if (labNote.price) {
          const go = mkBtn('가격과 재료 설정 열기');
          go.disabled = !v || !priceSec();
          tap(go, openPrice);
          P.msg.append(acts(go));
        }
      }
      P.empty.hidden = !v || list.length > 0;
      P.page = clamp(P.page, list.length);
      P.list.replaceChildren(...slice(list, P.page).map((nm) => {
        const li = mk('li', 'sclo-row'), del = mkBtn('삭제');
        del.dataset.name = nm; del.setAttribute('aria-label', `${nm} 삭제`); del.disabled = !v;
        tap(del, () => askDrop(P, nm));
        li.append(mk('span', 'sclo-name', nm), del);
        if (pend && pend.kind === P.kind && pend.name === nm) {
          li.append(confirmBox(`${K.title} 목록에서 ${nm} 항목을 삭제할까요?`, '삭제',
            () => { dropLabel(P, nm); },
            () => { pend = null; focusTo = `del\n${P.kind}\n${nm}`; render(); }));
        }
        return li;
      }));
      pages(P.pager, list.length, P.page, (p) => { P.page = p; pend = null; });
    });
  }

  function landFocus() {
    if (!focusTo || busy || disposed) return;
    const t = focusTo;
    focusTo = null;
    if (t === 'confirm') { focusConfirm(lBody); return; }
    const [k, kind, nm] = t.split('\n'), P = parts[kind];
    if (!P) return;
    let n = null;
    if (k === 'msg') n = P.msg.querySelector('.sclo-msg');
    else if (k === 'del') n = [...P.list.querySelectorAll('button[data-name]')].find((b) => b.dataset.name === nm) || (P.add.disabled ? P.selA : P.add);
    if (n && n.isConnected && !n.disabled) n.focus();
  }
  function render() {
    if (disposed) return;
    place();
    if (!view || (pend && (pend.ep !== epoch || pend.rev !== view.revision))) pend = null;
    if (labNote && (!view || labNote.ep !== epoch)) labNote = null;
    renderClose();
    renderLabels();
    landFocus();
  }
  function wipe() {
    pickDay = ''; checkPage = prepPage = matPage = missPage = 0;
    pend = null; labNote = null; focusTo = null;
    cDay.value = '';
    [sumBox, checkList, checkPager, prepList, prepPager, missBox, missPager, matList, matPager, insBox].forEach((n) => n.replaceChildren());
    Object.values(parts).forEach((P) => {
      P.page = 0;
      [P.selA, P.selB].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
      [P.list, P.pager, P.msg].forEach((n) => n.replaceChildren());
      P.pre.textContent = ''; P.why.textContent = ''; P.why.hidden = true;
    });
  }
  function open() { return secClose.open || secLabels.open; }

  return { render, wipe, open };
}
