function createLearnDesk() {
  const LIMIT = '예상 잔액과 이익률은 원가 입력 완료 건 기준이며 세무 순익이 아닙니다.';
  const RULE = '취소 건을 제외하고 사양이 맞는 최신 유효 견적만 집계합니다. 분모가 0이면 비율을 표시하지 않습니다. 주문 2000건, 견적과 원가와 수금 각 5000건 한도로 집계합니다.';
  const GUIDE = ['1단계 수량과 토퍼 변경으로 43,000원 견적을 확인합니다', '2단계 수금 20,000원 입력 후 미수금을 확인합니다', '3단계 제작과 마감 결과 선택으로 비용 33,000원 흐름을 익힙니다'];
  const P = { base: 42000, topper: 1000, cost: 33000 };
  const X = '확인 불가';
  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const nz = (x) => (Number.isSafeInteger(x) ? x : null);
  const pct = (a, b) => `${a < 0 ? '-' : ''}${(Math.round(Math.abs(a / b) * 1000) / 10).toLocaleString('ko-KR')}%`;
  const pair = (dl, k, v, neg, key) => dl.append(mk('dt', key ? 'slrn-key' : '', k), mk('dd', [neg && 'slrn-neg', key && 'slrn-key'].filter(Boolean).join(' '), v));

  // 첫 실행 가상 연습: 화면 메모리에만 있고 장부, IPC, section()을 쓰지 않는다.
  const wrap = mk('div', 'slrn');
  const startBtn = mkBtn('가상 연습 시작');
  const opener = row(startBtn, note('빈 제작표에서 바로 시작하거나 언제든 다시 열 수 있습니다'));
  opener.classList.add('slrn-open');
  const panel = mk('div', 'slrn-panel'), pHead = mk('h4', 'sbo-h', '첫 실행 가상 주문 연습');
  pHead.id = `${gid}-learn`; pHead.tabIndex = -1;
  panel.setAttribute('role', 'region'); panel.setAttribute('aria-labelledby', pHead.id); panel.hidden = true;
  const stepLine = mk('p', 'slrn-step'); stepLine.tabIndex = -1; stepLine.setAttribute('aria-live', 'polite');
  const cIn = num(1, 9), [topLab, topChk] = check('토퍼 추가 개당 1,000원');
  const s1 = mk('div', 'slrn-ctl'); s1.append(lab('연습 수량 1~9개', cIn), topLab);
  const cntErr = mk('p', 'sbo-warn', '수량을 1~9개 사이 정수로 입력해 주세요'); cntErr.setAttribute('role', 'status'); cntErr.hidden = true;
  const payIn = num(0, 999999), payBtn = mkBtn('연습 수금 입력');
  const payErr = mk('p', 'sbo-warn', '수금액을 0~999999원 사이 정수로 입력해 주세요'); payErr.setAttribute('role', 'status'); payErr.hidden = true;
  const s2 = mk('div', 'slrn-ctl'); s2.append(lab('연습 수금액 원', payIn), payBtn);
  const makeBtn = mkBtn('연습 제작 완료'), closeBtn = mkBtn('연습 마감 완료');
  const s3 = acts(makeBtn, closeBtn);
  const outDl = mk('dl', 'sbo-dl slrn-out');
  const doneNote = note('연습을 마쳤습니다. 실제 장부에는 아무것도 남지 않습니다', 'slrn-done'); doneNote.tabIndex = -1;
  const backBtn = mkBtn('연습 이전 단계'), nextBtn = mkBtn('연습 다음 단계', 'sbo-primary'), resetBtn = mkBtn('연습 초기화'), endBtn = mkBtn('연습 종료');
  panel.append(pHead, note('무저장 연습이며 실제 장부 저장, 발송, 클립보드 복사 없이 종료나 초기화 시 폐기됩니다'), stepLine, s1, cntErr, s2, payErr, s3, doneNote, outDl, acts(backBtn, nextBtn, resetBtn, endBtn));
  wrap.append(opener, panel);
  // 내 공방 시작 연습: 업종 예시는 화면 메모리에서만 바꾸고, 확인 후 누른 메뉴 추가만 장부에 starter로 저장한다.
  const KIT = [
    { key: 'cake', name: '케이크', flavor: '딸기', size: '1호', option: '토퍼', free: 8, base: 42000, price: 1000, qty: 3, unit: '개', menu: '딸기 케이크 1호', out: '' },
    { key: 'flower', name: '꽃', flavor: '장미다발', size: '중형', option: '포장', free: 0, base: 35000, price: 3000, qty: 3, unit: '개', menu: '장미 다발 중형', out: '배송비' },
    { key: 'nail', name: '네일', flavor: '단색젤', size: '기본', option: '아트', free: 0, base: 45000, price: 6000, qty: 1, unit: '회', menu: '단색 젤', out: '젤 제거' },
    { key: 'photo', name: '사진', flavor: '증명사진', size: '기본', option: '인화1장추가', free: 0, base: 60000, price: 4000, qty: 1, unit: '세트', menu: '증명사진 기본 4장', out: '' },
    { key: 'cup', name: '각인컵', flavor: '각인컵', size: '기본', option: '선물포장', free: 5, base: 12000, price: 1500, qty: 2, unit: '개', menu: '각인 컵', out: '' }
  ];
  const kitOf = (k) => KIT.find((x) => x.key === k) || null;
  const kInt = (v, b) => { const s = String(v == null ? '' : v).trim(); return /^\d{1,9}$/.test(s) && +s <= b ? +s : null; };
  const kDupOf = (k) => !!view && !!k && view.catalog.some((r) => r.flavor === k.flavor && r.size === k.size);
  const kit = { pick: '', on: '', rev: '' };
  const kBox = mk('div', 'slrn-kit'), kHead = mk('h4', 'sbo-h', '내 공방 시작 연습');
  kHead.id = `${gid}-kit`; kBox.setAttribute('role', 'region'); kBox.setAttribute('aria-labelledby', kHead.id);
  const kPickBtn = mkBtn('업종 고르기'), kRunBtn = mkBtn('연습하기', 'sbo-primary');
  const kFs = mk('fieldset', 'sbo-fs'); kFs.id = `${gid}-kitpick`; kFs.append(mk('legend', 'sbo-legend', '업종')); kFs.hidden = true;
  kPickBtn.setAttribute('aria-controls', kFs.id);
  const kRadios = KIT.map((x) => {
    const r = mk('input', 'sbo-box'); r.type = 'radio'; r.name = `${gid}-kitind`; r.value = x.key;
    const l = mk('label', 'sbo-check'); l.append(r, mk('span', '', x.name)); kFs.append(l);
    on(r, 'change', () => { if (!r.checked) return; kit.pick = x.key; if (kit.on !== x.key) { kit.on = ''; kit.rev = ''; kPriceOk.checked = false; kTextOk.checked = false; kUse.checked = false; [kBase, kPrice, kQty].forEach((n) => { n.value = ''; n.removeAttribute('aria-invalid'); }); } renderKit(); if (busy) lockAll(); });
    return r;
  });
  const kEmpty = note('고른 업종이 없어요. 편하게 선택해 연습해 보세요.');
  const kRun = mk('div', 'slrn-kit-run'); kRun.hidden = true;
  const kBase = num(0, 100000000), kPrice = num(0, 10000000), kQty = num(1, 999);
  const [kUseLab, kUse] = check('옵션 추가');
  const kCtl = mk('div', 'slrn-ctl'); kCtl.append(lab('기본 단가 원', kBase), lab('옵션 개당 원', kPrice), lab('연습 수량 1~999개', kQty), kUseLab);
  const kErr = mk('p', 'sbo-warn', '단가 0~100000000원, 옵션 0~10000000원, 수량 1~999개 사이 정수로 입력해 주세요'); kErr.setAttribute('role', 'status'); kErr.hidden = true;
  const kDl = mk('dl', 'sbo-dl slrn-out'); kDl.setAttribute('aria-label', '가상 주문 예시');
  const kDup = mk('p', 'sbo-warn'); kDup.hidden = true;
  const [kPriceLab, kPriceOk] = check('단가와 옵션 가격을 직접 확인했습니다');
  const [kTextLab, kTextOk] = check('초과 문구 비용은 자동으로 더해지지 않음을 확인했습니다');
  const kAddBtn = mkBtn('동의하고 메뉴 추가', 'sbo-primary'), kLoad = mkBtn('최신 내용 새로고침');
  const kIn = mk('div', 'slrn-kit-in'), kRes = mk('div', 'slrn-kit-res');
  kIn.append(kCtl, kErr);
  kRes.append(kDl, note('기존 메뉴는 덮지 않아요. 동의 없이는 추가되지 않으며, 실패하면 잠시 뒤 다시 눌러 주세요.'), kDup, kPriceLab, kTextLab, acts(kAddBtn, kLoad));
  kRun.append(kIn, kRes);
  kBox.append(kHead, note('케이크, 꽃, 네일, 사진, 각인컵 중 골라 단가와 옵션을 바꿔 보세요. 연습 주문은 실제 손님이나 매출에 남지 않아요. 동의하실 때만 메뉴에 더해지며 기존 공방 자료는 그대로 지켜드려요.'), acts(kPickBtn, kRunBtn), kFs, kEmpty, kRun);
  opener.append(kBox);

  function kitVals() { return { b: kInt(kBase.value, 100000000), o: kInt(kPrice.value, 10000000), q: intIn(kQty.value, 1, 999) }; }
  function renderKit() {
    // 확인 체크는 체크한 순간의 장부 기준에만 묶고, 기준이 바뀌면 다시 확인받는다.
    if ((kPriceOk.checked || kTextOk.checked) && (!view || view.revision !== kit.rev)) { kPriceOk.checked = false; kTextOk.checked = false; kit.rev = ''; }
    const k = kitOf(kit.on), v = kitVals();
    kPickBtn.setAttribute('aria-expanded', String(!kFs.hidden));
    kRadios.forEach((r) => { r.checked = r.value === kit.pick; r.disabled = false; });
    [kPickBtn, kBase, kPrice, kQty, kUse, kAddBtn, kLoad].forEach((n) => { n.disabled = false; });
    kRunBtn.disabled = !kit.pick;
    kEmpty.hidden = !!kit.pick;
    kRun.hidden = !k;
    kDl.replaceChildren();
    if (!k) { kErr.hidden = true; kDup.hidden = true; return; }
    kUseLab.lastChild.textContent = `${k.option} 추가`;
    const bad = v.b === null || v.o === null || v.q === null, dup = kDupOf(k);
    [[kBase, v.b], [kPrice, v.o], [kQty, v.q]].forEach(([n, x]) => { if (x === null) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); });
    kErr.hidden = !bad;
    kDup.textContent = dup ? `이미 있는 ${k.flavor} ${k.size} 메뉴는 덮지 않아요.` : '';
    kDup.hidden = !dup;
    kPriceOk.disabled = kTextOk.disabled = !view || dup;
    kAddBtn.hidden = !view; kLoad.hidden = !!view;
    if (bad) return;
    const add = (a, b, neg, key) => pair(kDl, a, b, neg, key), unit = `${v.q}${k.unit}`;
    add('메뉴', `가상 ${k.menu}`);
    add('기본', `${won(v.b)}, ${unit} ${won(v.b * v.q)}`);
    add(k.option, kUse.checked ? `개당 ${won(v.o)}, ${unit} ${won(v.o * v.q)}` : '없음');
    add('무료 글자 수', k.free ? `${k.free}자` : '없음');
    if (k.out) add('견적 제외', k.out);
    add('예상 견적', won((v.b + (kUse.checked ? v.o : 0)) * v.q), false, true);
  }
  function kitWipe() {
    kit.pick = ''; kit.on = ''; kit.rev = ''; kFs.hidden = true;
    [kBase, kPrice, kQty].forEach((n) => { n.value = ''; n.removeAttribute('aria-invalid'); });
    kUse.checked = false; kPriceOk.checked = false; kTextOk.checked = false;
    renderKit();
  }
  function kitStart() {
    const k = kitOf(kit.pick);
    if (!k) return;
    kit.on = k.key; kit.rev = '';
    kBase.value = String(k.base); kPrice.value = String(k.price); kQty.value = String(k.qty); kUse.checked = true;
    kPriceOk.checked = false; kTextOk.checked = false;
    renderKit(); if (busy) lockAll();
    if (!kBase.disabled) kBase.focus();
  }
  async function kitAdd() {
    const k = kitOf(kit.on), v = kitVals();
    if (!k || kit.on !== kit.pick) return;
    if (busy) { say(T.busy); focusStatus(); return; }
    if (!view) { say('최신 내용 새로고침으로 다시 불러와 주세요.', true, true); focusStatus(); return; }
    if (v.b === null || v.o === null) { say(ERR.RATE, true); (v.b === null ? kBase : kPrice).focus(); return; }
    if (kDupOf(k)) { renderKit(); say(kDup.textContent, true); focusStatus(); return; }
    renderKit();
    if (!kPriceOk.checked || !kTextOk.checked || kit.rev !== view.revision) {
      say('동의 없이는 추가되지 않아요.', true); (kPriceOk.checked ? kTextOk : kPriceOk).focus(); return;
    }
    let ok = false;
    await run({ op: 'starter', revision: kit.rev, industry: k.key, base: v.b, price: v.o }, () => {
      ok = true; kit.rev = ''; kPriceOk.checked = false; kTextOk.checked = false;
      say(`${k.flavor} ${k.size} 메뉴와 ${k.option} 옵션을 더했어요. 기존 메뉴처럼 제작표와 견적에서 바로 고를 수 있어요.`);
    });
    if (ok && !disposed) focusStatus();
  }
  tap(kPickBtn, () => {
    kFs.hidden = !kFs.hidden; renderKit(); if (busy) lockAll();
    if (kFs.hidden) return;
    const r = kRadios.find((x) => x.checked) || kRadios[0];
    if (!r.disabled) r.focus();
  });
  tap(kRunBtn, kitStart);
  tap(kAddBtn, kitAdd);
  tap(kLoad, refresh);
  const kEdit = () => { kPriceOk.checked = false; kTextOk.checked = false; kit.rev = ''; renderKit(); if (busy) lockAll(); };
  on(kBase, 'input', kEdit); on(kPrice, 'input', kEdit);
  on(kQty, 'input', () => { renderKit(); if (busy) lockAll(); });
  on(kUse, 'change', kEdit);
  const kCheck = () => { kit.rev = view && (kPriceOk.checked || kTextOk.checked) ? view.revision : ''; renderKit(); if (busy) lockAll(); };
  on(kPriceOk, 'change', kCheck); on(kTextOk, 'change', kCheck);
  // 연습 칸의 키 입력이 바깥 저장, 새로고침, 단축키로 번지지 않게 여기서 멈춘다.
  kBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); e.stopPropagation(); });
  ['keyup', 'keypress', 'submit'].forEach((t) => kBox.addEventListener(t, (e) => e.stopPropagation()));
  root.insertBefore(wrap, root.querySelector(':scope > details'));

  // 월간 운영 보고: 기존 월별 작업 시간 비교 바로 앞에 둔다.
  const [sec, pane] = section('monthly', '월간 운영 보고');
  root.insertBefore(sec, secCmp);
  pane.classList.add('slrn-pane');
  const monSel = field('select'), baseLine = note(''), monMsg = note(''), body = mk('div', 'slrn-body');
  const sumDl = mk('dl', 'sbo-dl slrn-dl');
  const qtyBtn = mkBtn('완료 수량순'), rateBtn = mkBtn('이익률 낮은 순');
  const menuList = mk('ul', 'sbo-list slrn-menus'), menuEmpty = note(''), menuPager = mk('div', 'sbo-pager');
  menuList.setAttribute('aria-label', '메뉴별 완료 집계');
  const editLine = mk('p', 'sbo-sumline'), fieldList = mk('ul', 'slrn-fields');
  fieldList.setAttribute('aria-label', '필드별 변경 건수');
  const monBar = row(lab('보고 월', monSel), baseLine); monBar.classList.add('sbo-bar', 'slrn-bar');
  const rule = mk('details', 'slrn-more');
  rule.append(mk('summary', '', '집계 기준'), note(RULE), note('지난 달 주문을 고치거나 기록을 더하면 그 달 보고도 바뀝니다'));
  // 수익이 적은 메뉴 비교: 선택한 달 보고의 메뉴만 읽어 화면에서만 계산하고, 장부와 가격은 바꾸지 않는다.
  const lowBox = mk('div', 'slrn-body slrn-low'), lowEmpty = note('판매 수량과 재료비가 함께 적힌 메뉴가 아직 없어요.');
  const lowAvg = note(''), lowList = mk('ul', 'sbo-list slrn-menus'), lowSel = field('select'), raiseIn = num(1, 999999);
  lowList.setAttribute('aria-label', '수익이 적은 메뉴 후보');
  const lowBtn = mkBtn('가격 비교하기', 'sbo-primary'), lowBack = mkBtn('원래 값으로');
  const lowCtl = mk('div', 'slrn-ctl'); lowCtl.append(lab('비교할 메뉴', lowSel), lab('개당 인상 금액 원', raiseIn));
  const lowErr = mk('p', 'sbo-warn', '바른 숫자를 넣어야 비교할 수 있어요.'); lowErr.setAttribute('role', 'status'); lowErr.hidden = true;
  const lowDl = mk('dl', 'sbo-dl slrn-dl slrn-two'), missNote = note('재료비가 빠진 메뉴는 수익이 낮은 메뉴와 섞이지 않게 따로 나누었어요.'), missList = mk('ul', 'slrn-fields');
  missList.setAttribute('aria-label', '재료비가 빠진 메뉴');
  const lowRun = mk('div', 'slrn-body slrn-low-run'), lowIn = mk('div', 'slrn-body'), lowMore = mk('details', 'slrn-more');
  lowMore.append(mk('summary', '', '후보 기준'), lowAvg);
  lowIn.append(lowCtl, lowErr, acts(lowBtn, lowBack));
  lowRun.append(lowMore, lowList, lowIn, lowDl);
  lowBox.append(mk('h4', 'sbo-h', '수익이 적은 메뉴 미리 비교'), note('선택한 달 판매 수량과 재료비가 모두 적힌 메뉴의 예상 가격 전후를 비교해 보세요. 실제 매출이 아니며 가격은 자동으로 바뀌지 않아요.'), lowEmpty, lowRun, missNote, missList);
  // 이번 달 아낀 시간: 매장 PC 기준 이번 달 실측 쌍만 쓰고, 시급 가늠은 화면에만 두며 매출에 넣지 않는다.
  const saveBox = mk('div', 'slrn-body slrn-save'), saveDl = mk('dl', 'sbo-dl slrn-dl slrn-two');
  const saveEmpty = note('전후 시간을 모두 적은 이번 달 기록이 아직 없어요.'), wIn = num(1, 999999), wBtn = mkBtn('시급 가늠하기'), seeBtn = mkBtn('기록 보기');
  const wRow = mk('div', 'slrn-ctl'); wRow.append(lab('시급 원', wIn), wBtn);
  const wErr = mk('p', 'sbo-warn', '시급은 0보다 큰 숫자로 입력해 주세요.'); wErr.setAttribute('role', 'status'); wErr.hidden = true;
  const saveRes = mk('div', 'slrn-body'), saveIn = mk('div', 'slrn-body');
  saveRes.append(saveEmpty, saveDl, note('전후 짝이 맞지 않은 기록은 계산에서 빠져요.'));
  saveIn.append(wRow, wErr, acts(seeBtn));
  saveBox.append(mk('h4', 'sbo-h', '이번 달 아낀 시간 보고서'), note('전후 시간을 모두 적은 기록만 모아 아낀 시간을 알려드려요. 0과 음수도 그대로 보여드려요. 원할 때 시급으로 가늠할 수 있지만 실제 매출에는 들어가지 않아요.'),
    saveRes, saveIn);
  body.append(sumDl, note(LIMIT), rule,
    mk('h4', 'sbo-h', '메뉴별 완료 집계'), acts(qtyBtn, rateBtn), menuList, menuEmpty, menuPager,
    lowBox,
    mk('h4', 'sbo-h', '월간 변경 기록'), note('변경 기록은 편집 시각 월 기준 최신 1000건 한도로 집계합니다'), editLine, fieldList);
  pane.append(monBar, monMsg, body, saveBox);
  body.hidden = true; monMsg.hidden = true; saveBox.hidden = true;

  let prac = null, tried = false, mon = '', mSort = 'qty', mPage = 0;
  // low는 화면에서만 쓰는 비교값, wage는 그날 화면에서만 쓰는 시급이다. 장부 판이나 날짜가 바뀌면 버린다.
  let low = null, lowNow = [], wage = null, wageDay = '';
  const saved = new Map();
  const fresh = () => ({ step: 1, count: 2, topper: false, bad: false, paid: null, made: false, closed: false });

  function reportsOf() {
    const w = view && view.work;
    if (!w || !Array.isArray(w.reports)) return null;
    return w.reports.filter((r) => r && typeof r.month === 'string' && /^\d{4}-\d{2}$/.test(r.month));
  }
  function clearRep() {
    monSel.replaceChildren(); delete monSel.dataset.key;
    lowSel.replaceChildren(); delete lowSel.dataset.key;
    [sumDl, menuList, menuPager, fieldList, lowList, lowDl, missList].forEach((n) => n.replaceChildren());
    editLine.textContent = ''; menuEmpty.textContent = ''; lowAvg.textContent = '';
    low = null; lowNow = []; raiseIn.value = ''; lowErr.hidden = true;
  }
  function clearMon() {
    clearRep();
    saveDl.replaceChildren(); saveBox.hidden = true;
    wage = null; wageDay = ''; wIn.value = ''; wErr.hidden = true;
  }
  function renderMon() {
    renderSave();
    const list = view ? reportsOf() : null, ok = !!(list && list.length);
    baseLine.textContent = view ? `집계 기준 ${view.today}${view.now ? ' ' + view.now : ''} 매장 PC 시간` : '';
    monMsg.textContent = !view ? '최신 내용 새로고침으로 다시 불러와 주세요.' : !list ? '월간 보고를 계산하지 못했습니다. 최신 내용 새로고침으로 다시 불러와 주세요.'
      : !list.length ? '보고할 달이 없습니다. 주문이나 변경 기록이 생기면 월별로 보입니다.' : '';
    monMsg.hidden = !monMsg.textContent; body.hidden = !ok; monSel.disabled = !ok;
    if (!ok) { mon = ''; clearRep(); return; }
    fill(monSel, list.map((r) => r.month), false);
    if (!list.some((r) => r.month === mon)) { const now = view.today.slice(0, 7); mon = list.some((r) => r.month === now) ? now : list[0].month; mPage = 0; }
    monSel.value = mon;
    if (!sec.open) return;
    const r = list.find((x) => x.month === mon);
    renderSum(r); renderMenus(r); renderLow(r); renderEdits(r);
  }
  function renderSum(r) {
    const g = (k) => nz(r[k]);
    const done = g('done'), pending = g('pending'), cancelled = g('cancelled'), priced = g('priced'), unpriced = g('unpriced');
    const sales = g('sales'), due = g('due'), unknown = g('unknown'), over = g('over'), refund = g('refund');
    const cc = g('costCount'), cs = g('costSales'), cost = g('cost'), left = g('left');
    const add = (k, v, neg, key) => pair(sumDl, k, v, neg, key);
    sumDl.replaceChildren();
    const live = done !== null && pending !== null ? done + pending : null;
    add('픽업월 주문 수', live === null ? X : live === 0 ? '이 달 픽업 주문 없음' : `${live}건, 완료 ${done}건, 미완료 ${pending}건`);
    add('취소', cancelled === null ? X : cancelled ? `${cancelled}건 집계 제외` : '없음');
    add('완료 매출', priced === null || sales === null ? X : priced ? won(sales) : done ? '견적 있는 완료 없음' : '완료 없음', false, true);
    if (unpriced !== 0) add('견적 미정', unpriced === null ? X : `완료 ${unpriced}건 매출 제외`, true);
    add('완료 미수금', priced && due !== null ? (due === 0 && unknown !== 0 ? '확인된 금액 없음' : won(due)) : '계산 불가');
    add('수금 미확인', unknown === null ? X : unknown ? `${unknown}건 미수금에서 제외` : '없음', !!unknown);
    if (over !== 0) add('초과 수금', over === null ? X : won(over));
    if (refund !== 0) add('환불', refund === null ? X : won(refund));
    add('원가 입력 비율', priced && cc !== null ? `${pct(cc, priced)}, 견적 있는 완료 ${priced}건 중 ${cc}건` : '계산 불가');
    const costed = cc > 0 && cs !== null && cost !== null && left !== null, neg = costed && left < 0;
    add('예상 잔액', costed ? `${won(left)}, 견적액 ${won(cs)}에서 원가 ${won(cost)}${neg ? ', 원가가 견적액보다 큽니다' : ''}` : cc === 0 ? '원가 입력 건 없음' : X, neg);
    add('예상 이익률', costed && cs > 0 ? pct(left, cs) : '계산 불가', neg, true);
  }
  function renderMenus(r) {
    const ms = (Array.isArray(r.menus) ? r.menus : []).filter((m) => m && typeof m.flavor === 'string' && Number.isSafeInteger(m.quantity));
    const rateOf = (m) => (m.costCount > 0 && Number.isSafeInteger(m.costSales) && m.costSales > 0 && Number.isSafeInteger(m.left) ? m.left / m.costSales : null);
    const rows = ms.map((m, i) => ({ m, i, rt: rateOf(m) }));
    rows.sort(mSort === 'rate'
      ? (a, b) => (a.rt === null) - (b.rt === null) || (a.rt !== null && a.rt - b.rt) || b.m.quantity - a.m.quantity || a.i - b.i
      : (a, b) => b.m.quantity - a.m.quantity || a.i - b.i);
    qtyBtn.setAttribute('aria-pressed', String(mSort === 'qty'));
    rateBtn.setAttribute('aria-pressed', String(mSort === 'rate'));
    qtyBtn.disabled = rateBtn.disabled = !ms.length;
    menuEmpty.textContent = ms.length ? '' : '이 달 완료된 메뉴가 없습니다';
    menuEmpty.hidden = !!ms.length;
    const pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (mPage >= pages) mPage = pages - 1;
    menuList.replaceChildren(...rows.slice(mPage * PAGE, mPage * PAGE + PAGE).map(({ m, rt }) => {
      const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
      const tag = (t, strong) => meta.append(mk('span', strong ? 'sbo-tag is-strong' : 'sbo-tag', t));
      head.append(mk('span', 'sbo-num', m.flavor), mk('span', '', `완료 ${nz(m.done) === null ? X : m.done + '건'}`), mk('span', '', `수량 ${m.quantity}개`));
      tag(m.priced > 0 && Number.isSafeInteger(m.sales) ? `견적액 ${won(m.sales)}` : '견적 없음');
      if (m.costCount > 0 && Number.isSafeInteger(m.left)) {
        tag(`원가 입력 ${m.costCount}건`);
        tag(`예상 잔액 ${won(m.left)}`, m.left < 0);
        tag(rt === null ? '이익률 계산 불가' : `예상 이익률 ${pct(m.left, m.costSales)}`, m.left < 0);
        if (m.left < 0) tag('원가 초과', true);
      } else tag(m.costCount > 0 ? `원가 ${X}` : '원가 미입력');
      li.append(head, meta);
      return li;
    }));
    menuPager.replaceChildren(...pagerBtns(rows.length, mPage, (p) => { mPage = p; renderMon(); if (busy) lockAll(); }));
  }
  const secs = (n) => {
    const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
    return [h && `${h.toLocaleString('ko-KR')}시간`, m && `${m}분`, (s || !(h || m)) && `${s}초`].filter(Boolean).join(' ');
  };
  // 이번 달 실측 쌍만 본다. 빠진 달은 0쌍이고, 처리 완료 수는 측정 쌍과 따로 보인다.
  function renderSave() {
    saveBox.hidden = !view;
    saveDl.replaceChildren();
    if (!view) { wage = null; wageDay = ''; return; }
    if (wageDay !== view.today) { wage = null; wageDay = view.today; wIn.value = ''; wErr.hidden = true; }
    const cur = view.today.slice(0, 7), m = view.months.find((x) => x.month === cur);
    const pairs = m && Number.isSafeInteger(m.pairs) && m.pairs > 0 ? m.pairs : 0, done = m ? nz(m.done) : 0;
    const before = m ? nz(m.before) : null, after = m ? nz(m.after) : null, gain = m ? nz(m.saved) : null, has = pairs > 0;
    const add = (k, v, neg, key) => pair(saveDl, k, v, neg, key);
    saveEmpty.hidden = has; wRow.hidden = !has; seeBtn.disabled = false; wIn.disabled = wBtn.disabled = !has;
    if (!has) wErr.hidden = true;
    add('측정 쌍', `${pairs}쌍`);
    add('처리 완료', done === null ? X : `${done}건`);
    if (!has) return;
    add('수작업 합계', before === null || before < 0 ? X : secs(before));
    add('솔리오 합계', after === null || after < 0 ? X : secs(after));
    if (gain === null) { add('아낀 시간', X); return; }
    add(gain < 0 ? '더 걸린 시간' : '아낀 시간', secs(Math.abs(gain)), gain < 0, true);
    if (wage === null) return;
    const v = Math.round(Math.abs(gain) * wage / 3600), est = gain < 0 && v ? -v : v;
    add('시급 가늠', `${won(est)}, 시급 ${won(wage)} 기준`, est < 0);
  }
  // 완료 전부에 견적과 원가가 있는 메뉴만 비교하고, 나머지는 따로 보인다. 수량과 원가는 그대로 둔다고 보고 계산한다.
  function renderLow(r) {
    const int = Number.isSafeInteger;
    const ms = (Array.isArray(r.menus) ? r.menus : []).filter((m) => m && typeof m.flavor === 'string' && int(m.quantity) && int(m.done) && m.done > 0);
    const fit = (m) => m.quantity > 0 && m.priced === m.done && m.costCount === m.done && int(m.costSales) && m.costSales > 0 && int(m.cost) && int(m.left);
    const ok = ms.filter(fit), miss = ms.filter((m) => !fit(m));
    const sumS = ok.reduce((a, m) => a + m.costSales, 0), sumL = ok.reduce((a, m) => a + m.left, 0);
    const sumQ = ok.reduce((a, m) => a + m.quantity, 0);
    // 나눗셈과 반올림 없이 곱으로 비교해, 평균과 같은 메뉴는 후보에서 정확히 뺀다.
    const hotOf = (m) => ok.length > 1 && m.quantity * ok.length > sumQ && BigInt(m.left) * BigInt(sumS) < BigInt(sumL) * BigInt(m.costSales);
    const rows = ok.map((m, i) => ({ m, i, rt: m.left / m.costSales, hot: hotOf(m) }));
    rows.sort((a, b) => b.hot - a.hot || a.rt - b.rt || b.m.quantity - a.m.quantity || a.i - b.i);
    lowNow = rows.map((x) => x.m);
    lowEmpty.hidden = !!ok.length; lowRun.hidden = !ok.length;
    lowSel.disabled = raiseIn.disabled = lowBtn.disabled = lowBack.disabled = !ok.length;
    lowAvg.textContent = ok.length > 1 ? '인기 저마진 후보는 2개 이상 메뉴 중 판매 수량이 메뉴별 평균 초과, 이익률이 전체 매출총합 기준 평균 미만일 때 표시합니다. 판매 수량 평균이나 전체 이익률과 같으면 제외합니다.'
      : ok.length ? '판매 수량과 재료비가 모두 적힌 메뉴가 1개면 메뉴끼리 비교할 수 없어 인기 저마진 후보를 표시하지 않습니다.' : '';
    lowList.replaceChildren(...rows.map(({ m, hot }) => {
      const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
      const tag = (t, strong) => meta.append(mk('span', strong ? 'sbo-tag is-strong' : 'sbo-tag', t));
      head.append(mk('span', 'sbo-num', m.flavor), mk('span', '', `완료 ${m.done}건`), mk('span', '', `수량 ${m.quantity}개`));
      if (hot) tag('인기 저마진 후보', true);
      tag(`예상 이익률 ${pct(m.left, m.costSales)}`, m.left < 0);
      tag(`예상 잔액 ${won(m.left)}`, m.left < 0);
      if (m.left < 0) tag('원가 초과', true);
      li.append(head, meta);
      return li;
    }));
    fill(lowSel, lowNow.map((m) => m.flavor), false);
    if (low && (low.rev !== view.revision || low.mon !== mon || !lowNow.some((m) => m.flavor === low.flavor))) low = null;
    lowDl.replaceChildren(); lowDl.hidden = !low;
    if (low) {
      const m = lowNow.find((x) => x.flavor === low.flavor), up = low.raise * m.quantity;
      const s2 = m.costSales + up, l2 = m.left + up, add = (k, v, neg, key) => pair(lowDl, k, v, neg, key);
      add('가정', `${m.flavor} 개당 ${won(low.raise)} 인상, 수량 ${m.quantity}개와 원가 ${won(m.cost)} 그대로`);
      const ft = (k, a, b, tail, neg, key) => { add(k, '', neg, key); const d = lowDl.lastChild; d.classList.add('slrn-ft'); d.replaceChildren(mk('span', 'slrn-was', a), '에서 ', mk('span', 'slrn-now', b), ...(tail ? [mk('span', 'slrn-tail', tail)] : [])); };
      ft('예상 매출', won(m.costSales), won(s2), '');
      ft('예상 잔액', won(m.left), won(l2), l2 < 0 ? ', 원가가 견적액보다 큽니다' : '', l2 < 0);
      ft('예상 이익률', pct(m.left, m.costSales), pct(l2, s2), '', l2 < 0, true);
    }
    missNote.hidden = !miss.length;
    missList.replaceChildren(...miss.map((m) => mk('li', 'sbo-tag', `${m.flavor} 완료 ${m.done}건 중 견적 ${int(m.priced) ? m.priced + '건' : X}, 재료비 ${int(m.costCount) ? m.costCount + '건' : X}`)));
  }
  function compare() {
    if (!view || busy) return;
    const m = lowNow.find((x) => x.flavor === lowSel.value), n = intIn(raiseIn.value, 1, 999999);
    lowErr.hidden = !!m && n !== null;
    if (!m || n === null) { raiseIn.focus(); return; }
    low = { rev: view.revision, mon, flavor: m.flavor, raise: n }; raiseIn.value = '';
    renderMon(); if (busy) lockAll();
  }
  function guess() {
    if (!view || busy) return;
    const n = intIn(wIn.value, 1, 999999);
    wErr.hidden = n !== null;
    if (n === null) { wIn.focus(); return; }
    wage = n; wageDay = view.today; wIn.value = '';
    renderSave(); if (busy) lockAll();
  }
  // 기록 보기는 기존 월별 작업 시간 비교를 이번 달로 열기만 하고 기록은 바꾸지 않는다.
  function seeRecords() {
    if (disposed || !view || busy) return;
    month = view.today.slice(0, 7); samplePage = 0; pendSample = null; secCmp.open = true;
    renderAll();
    const s = secCmp.querySelector('summary');
    if (s && !disposed) s.focus();
  }
  function renderEdits(r) {
    const e = nz(r.edits);
    editLine.textContent = `저장된 최근 변경 1,000건 중 이 달 수정 ${e === null ? X : e ? e + '건' : '없음'}`;
    const fs = (Array.isArray(r.fields) ? r.fields : []).filter((f) => f && typeof f.key === 'string' && Number.isSafeInteger(f.count) && f.count > 0);
    fs.sort((a, b) => b.count - a.count);
    fieldList.replaceChildren(...fs.map((f) => mk('li', 'sbo-tag', `${F[f.key] || f.key} 변경 ${f.count}건`)));
  }

  function inertAll() {
    for (const n of root.children) { if (n === wrap || saved.has(n)) continue; saved.set(n, n.inert); n.inert = true; }
  }
  function release() { saved.forEach((v, n) => { n.inert = v; }); saved.clear(); }
  function syncInputs() {
    cIn.value = String(prac.count); topChk.checked = prac.topper;
    payIn.value = prac.paid === null ? '' : String(prac.paid); payErr.hidden = true;
  }
  function renderPrac() {
    startBtn.textContent = tried ? '연습 다시 열기' : '가상 연습 시작';
    opener.hidden = !!prac; panel.hidden = !prac; startBtn.disabled = false;
    if (!prac) return;
    inertAll();
    const p = prac, q = (P.base + (p.topper ? P.topper : 0)) * p.count, cost = P.cost * p.count;
    const fin = p.closed && p.step === 3;
    stepLine.textContent = GUIDE[p.step - 1];
    stepLine.hidden = fin; panel.classList.toggle('is-done', fin);
    s1.hidden = p.step !== 1; s2.hidden = p.step !== 2; s3.hidden = p.step !== 3 || fin;
    if (p.step !== 2) payErr.hidden = true;
    cntErr.hidden = p.step !== 1 || !p.bad;
    [cIn, topChk, payIn, payBtn, resetBtn, endBtn].forEach((n) => { n.disabled = false; });
    makeBtn.disabled = p.made; closeBtn.disabled = !p.made || p.closed;
    backBtn.disabled = p.step === 1; nextBtn.hidden = p.step === 3; nextBtn.disabled = p.bad || (p.step === 2 && p.paid === null);
    doneNote.hidden = !p.closed || p.step !== 3;
    outDl.replaceChildren();
    if (p.bad) return;
    const add = (k, v, neg, key) => pair(outDl, k, v, neg, key);
    if (p.step === 1) {
      add('메뉴', '가상 딸기 1호');
      add('기본', `${won(P.base)}, ${p.count}개 ${won(P.base * p.count)}`);
      add('토퍼', p.topper ? `${won(P.topper)}, ${p.count}개 ${won(P.topper * p.count)}` : '없음');
    }
    add('견적', won(q) + (p.step === 1 && q === 43000 ? ', 목표 견적과 같습니다' : ''));
    if (p.step >= 2) {
      add('수금', p.paid === null ? '미입력' : won(p.paid));
      if (p.paid !== null) add(p.paid > q ? '초과 수금' : '미수금', won(Math.abs(q - p.paid)), p.paid > q);
    }
    if (p.step === 3) {
      add('제작', p.made ? '완료' : '제작 전');
      add('비용', p.closed ? `${won(cost)}, 개당 ${won(P.cost)}` : '마감 후 표시');
      if (p.closed) { const left = q - cost; add('예상 잔액', won(left), left < 0, true); add('예상 이익률', pct(left, q), left < 0, true); }
    }
  }
  function begin() {
    if (prac) return;
    if (busy || pendDel || pendForget || pendSample || ask || root.querySelector('.sbo-confirm')) {
      say('진행 중인 작업이나 확인창을 마친 뒤 연습을 시작해 주세요.', true); focusStatus(); return;
    }
    prac = fresh(); tried = true; syncInputs(); renderPrac(); pHead.focus();
  }
  function stop(focus) {
    const back = focus || (!!prac && wrap.contains(document.activeElement));
    prac = null; release();
    cIn.value = ''; payIn.value = ''; topChk.checked = false; payErr.hidden = true; cntErr.hidden = true;
    outDl.replaceChildren(); stepLine.textContent = '';
    renderPrac();
    if (back && !disposed && !startBtn.disabled) startBtn.focus();
  }
  function go(d) {
    if (!prac) return;
    if (d > 0 && (prac.bad || (prac.step === 2 && prac.paid === null))) return;
    prac.step = Math.min(3, Math.max(1, prac.step + d));
    renderPrac(); (stepLine.hidden ? doneNote : stepLine).focus();
  }
  function pay() {
    if (!prac || prac.step !== 2) return;
    const n = intIn(payIn.value, 0, 999999);
    payErr.hidden = n !== null;
    if (n === null) { payIn.focus(); return; }
    prac.paid = n; renderPrac();
  }
  function clearRun() {
    prac.paid = null; prac.made = false; prac.closed = false;
    payIn.value = ''; payErr.hidden = true;
  }

  tap(startBtn, begin);
  tap(payBtn, pay);
  tap(makeBtn, () => { if (!prac) return; prac.made = true; renderPrac(); closeBtn.focus(); });
  tap(closeBtn, () => { if (!prac || !prac.made) return; prac.closed = true; renderPrac(); doneNote.focus(); });
  tap(backBtn, () => go(-1));
  tap(nextBtn, () => go(1));
  tap(resetBtn, () => { if (!prac) return; prac = fresh(); syncInputs(); renderPrac(); pHead.focus(); });
  tap(endBtn, () => stop(true));
  on(cIn, 'input', () => {
    if (!prac) return;
    const n = intIn(cIn.value, 1, 9);
    prac.bad = n === null;
    if (n !== null && n !== prac.count) { prac.count = n; clearRun(); }
    renderPrac();
  });
  on(cIn, 'change', () => { if (prac && !prac.bad) cIn.value = String(prac.count); });
  on(topChk, 'change', () => { if (!prac) return; if (topChk.checked !== prac.topper) { prac.topper = topChk.checked; clearRun(); } renderPrac(); });
  on(payIn, 'input', () => { if (!prac || prac.paid === null) return; prac.paid = null; prac.made = false; prac.closed = false; renderPrac(); });
  on(payIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pay(); } });
  // 연습 안의 키와 입력이 바깥 저장, 새로고침, 단축키로 번지지 않게 여기서 멈춘다.
  wrap.addEventListener('keydown', (e) => {
    if (!panel.contains(e.target)) return;
    if (prac && e.key === 'Escape') { e.preventDefault(); stop(true); }
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault();
    e.stopPropagation();
  });
  ['keyup', 'keypress', 'input', 'change', 'click', 'submit'].forEach((t) => wrap.addEventListener(t, (e) => { if (panel.contains(e.target)) e.stopPropagation(); }));

  on(monSel, 'change', () => { mon = monSel.value; mPage = 0; renderMon(); if (busy) lockAll(); });
  on(qtyBtn, 'click', () => { mSort = 'qty'; mPage = 0; renderMon(); });
  on(rateBtn, 'click', () => { mSort = 'rate'; mPage = 0; renderMon(); });
  on(sec, 'toggle', () => { if (sec.open) { renderMon(); if (busy) lockAll(); } });
  on(lowBtn, 'click', compare);
  on(lowBack, 'click', () => { low = null; raiseIn.value = ''; lowErr.hidden = true; renderMon(); if (busy) lockAll(); });
  on(lowSel, 'change', () => { low = null; lowErr.hidden = true; renderMon(); if (busy) lockAll(); });
  on(raiseIn, 'input', () => { lowErr.hidden = true; });
  on(raiseIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); compare(); } });
  on(wBtn, 'click', guess);
  on(wIn, 'input', () => { wErr.hidden = true; });
  on(wIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guess(); } });
  on(seeBtn, 'click', seeRecords);

  function render() { if (disposed) return; renderPrac(); renderMon(); renderKit(); }
  function wipe() {
    tried = false; stop(false);
    kitWipe();
    mon = ''; mSort = 'qty'; mPage = 0; clearMon();
    baseLine.textContent = ''; monMsg.textContent = ''; monMsg.hidden = true; body.hidden = true;
  }
  return { render, wipe, open: () => sec.open, practicing: () => !!prac };
}
