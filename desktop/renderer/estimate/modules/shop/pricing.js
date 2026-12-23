function createPriceDesk() {
  const S = {
    base: '상품 또는 맛, 크기 또는 구분 단위 개당 기본가(원)', free: '레터링 무료 글자 수', per: '초과 글자당 요금(원)',
    opts: '선택한 고정 옵션 요금', ings: '재료명 단위 개당 양(정수)',
    save: '설정 저장하기', confirm: '수정 전 변경 내용을 확인합니다. 저장하면 현재 기준에 반영됩니다.', drop: '설정 삭제하기',
    rule: '한 개당 같은 조건 금액 × 수량으로 계산합니다.', letHelp: '실제 문구 입력 없이 전체 글자 수만 숫자로 입력합니다.',
    none: '가격이 등록되지 않은 상품 또는 맛, 크기 또는 구분입니다.', optOff: '선택한 옵션은 사용할 수 없습니다.',
    err: '설정 또는 입력 오류로 견적을 계산하지 못했습니다.',
    draft: '손님에게 보여 줄 초안입니다. 검토 후 복사합니다. 주문, 예약, 결제, 발송이 아닙니다.',
    copy: '견적 초안 복사하기', recalc: '현재 기준으로 다시 계산하기',
    recalcNote: '기존 주문 행을 현재 기준으로 다시 계산한 참고값이며 실제 견적이 아닙니다.',
    internal: '공방 내부 기록용이며 실제 결제, 확정, 보내기 기능이 아닙니다.',
    saved: '가격과 재료를 저장했습니다.', dropped: '가격과 재료를 삭제했습니다.',
    calc: '견적 계산', fromTitle: '제작표에서 사양 가져오기', check: '계산 전 입력값을 확인해 주세요.',
    menu: '메뉴를 선택해 주세요.', letters: '글자 수를 직접 확인해 주세요.',
    sent: '보낸 견적 기록', sentGuide: '견적은 손님에게 직접 보낸 뒤에만 기록하세요.',
    sentAsk: '손님에게 직접 보낸 견적과 같은지 확인하고 기록할까요?',
    sentFrom: '제작표의 주문에서 견적 계산을 눌러 사양을 가져온 견적만 기록할 수 있습니다.',
    sentOff: '견적 금액이나 사양이 현재 주문과 맞지 않아 저장할 수 없습니다.',
    sentDup: '직전 유효 견적과 사양, 금액이 같아 중복 저장할 수 없습니다.',
    sentCheck: '저장 전 한 번 더 확인해요',
    pdfTitle: 'PDF 견적서 저장하기',
    pdfGuide: '확정된 최신 견적이나 금액을 다시 확인한 미리보기만 저장해요. 상호는 필수이고 계좌, 안내 문구, 로고는 선택이에요. 계좌는 확인 후 넣으며 파일 위치는 직접 고르고 경로와 내용은 남기지 않아요.',
    pdfEmpty: '저장할 최신 견적이 없어요. 확정하거나 금액을 다시 확인해 주세요.',
    pdfWarn: '실제 결제나 발송, 메일 전송은 되지 않아요. 상호가 비었거나 로고 형식과 크기가 맞지 않으면 저장할 수 없어요.',
    pdfSaved: 'PDF 견적서를 저장했습니다.'
  };
  const [secPrice, pPrice, priceId] = section('price', '가격과 재료 설정');
  const [secQuote, pQuote] = section('quote', '견적 미리보기');
  const won = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const intOf = (v, a, b) => {
    // 쉼표는 세 자리마다 바르게 찍힌 경우만 받는다. '1,2'나 쉼표만 있는 값, 중간 공백은 모두 거절한다.
    const raw = String(v == null ? '' : v).trim();
    if (!/^(?:\d{1,9}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(raw)) return null;
    const s = raw.replace(/,/g, '');
    const n = Number(s);
    return n >= a && n <= b ? n : null;
  };
  const txt = (v) => (Number.isSafeInteger(v) ? String(v) : '');
  const listOf = (k) => (view && Array.isArray(view[k]) ? view[k].filter((x) => typeof x === 'string') : []);
  const cat = () => (view && Array.isArray(view.catalog) ? view.catalog.filter((r) => r && typeof r.flavor === 'string' && typeof r.size === 'string') : []);
  const rateOf = (f, s) => cat().find((r) => r.flavor === f && r.size === s) || null;
  const keyOf = (f, s) => (f && s ? `${f}\n${s}` : '');
  const arr = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  const norm = (r) => JSON.stringify([r.base, r.free, r.per, arr(r.extras).map((x) => [x.name, x.price]).sort(), arr(r.recipe).map((x) => [x.name, x.amount, x.unit]).sort()]);
  // 길이를 제한하면 붙여넣은 긴 숫자가 잘린 채 다른 금액이 되므로, 자르지 않고 범위 검사에서 거절한다.
  function numBox() { const n = secure(field('input', 'text')); n.inputMode = 'numeric'; return n; }
  function sub(text, name, control, role) { control.dataset.role = role; control.setAttribute('aria-label', `${name} ${text}`); return lab(text, control); }
  function paint() { render(); if (busy) lockAll(); }

  const drafts = new Map(), qExtras = new Set();
  let pend = null, ver = 0, shown = null, built = '', catBuilt = '', pendBuilt = '', lastRev = '', had = false, pPage = 0, iPage = 0;
  let quote = null, from = null, qWant = null, qBuilt = '', resBuilt = null, optDropped = false, jumpTo = null;
  // sentPend는 기록 확인창을 연 견적 객체다. 견적이 바뀌거나 사라지면 확인창도 함께 닫힌다.
  let sentPend = null, sentBuilt = null;
  // cmpQ와 cmpRev는 보낸 견적 비교를 마지막으로 그린 견적과 판이다. 비교는 화면에만 두고 저장하지 않는다.
  let cmpQ = null, cmpRev = '';

  const pFlavor = field('select'), pSize = field('select'), pBase = numBox(), pFree = numBox(), pPer = numBox();
  const pMenuNote = note(S.none);
  const optBox = mk('div', 'sprice-rows'), ingBox = mk('div', 'sprice-rows'), ingPager = mk('div', 'sbo-pager');
  const optFs = mk('fieldset', 'sbo-fs sprice-fs'), ingFs = mk('fieldset', 'sbo-fs sprice-fs');
  optFs.append(mk('legend', 'sbo-legend', S.opts), optBox);
  ingFs.append(mk('legend', 'sbo-legend', S.ings), ingBox, ingPager);
  const saveBtn = mkBtn(S.save, 'sbo-primary'), revertBtn = mkBtn('취소'), dropBtn = mkBtn(S.drop);
  const pendBox = mk('div', 'sprice-pend');
  const catList = mk('ul', 'sbo-list sprice-cat'), catPager = mk('div', 'sbo-pager');
  catList.setAttribute('aria-labelledby', priceId);
  const menuGrid = mk('div', 'sbo-grid'), numGrid = mk('div', 'sbo-grid');
  menuGrid.append(lab(F.flavor, pFlavor), lab(F.size, pSize));
  numGrid.append(lab(S.base, pBase), lab(S.free, pFree), lab(S.per, pPer));
  const editor = mk('div', 'sbo-form');
  editor.append(menuGrid, pMenuNote, numGrid, optFs, ingFs, acts(saveBtn, revertBtn, dropBtn), pendBox);
  pPrice.append(catList, catPager, editor);

  const qFlavor = field('select'), qSize = field('select'), qCount = numBox(), qLetters = numBox();
  const fromBox = mk('div', 'sbo-preview'), fromNum = mk('p', 'sbo-num');
  fromBox.append(mk('h4', 'sbo-h', S.fromTitle), fromNum);
  const qGrid = mk('div', 'sbo-grid');
  qGrid.append(lab(F.flavor, qFlavor), lab(F.size, qSize), lab('수량 1~999개', qCount), lab('레터링 글자 수 0~500', qLetters));
  const qMenuNote = note('', 'sbo-warn'), letWarn = note(S.letters, 'sbo-warn');
  const qOptBox = mk('div', 'sprice-opts'), qOptFs = mk('fieldset', 'sbo-fs');
  qOptFs.append(mk('legend', 'sbo-legend', S.opts), qOptBox);
  const calcBtn = mkBtn(S.calc, 'sbo-primary');
  const resBox = mk('div', 'sbo-preview sprice-res'); resBox.tabIndex = -1; resBox.hidden = true;
  const cmpBox = mk('div', 'sprice-cmp'); cmpBox.hidden = true;
  const resDl = mk('dl', 'sbo-dl'), resTotal = mk('p', 'sprice-total'), recalcNote = note(S.recalcNote, 'sbo-warn');
  const draftOut = secure(field('textarea')); draftOut.classList.add('sprice-draft'); draftOut.readOnly = true; draftOut.rows = 6;
  const copyBtn = mkBtn(S.copy, 'sbo-primary');
  const sentBtn = mkBtn(S.sent), sentNote = note(''), sentBox = mk('div', 'sprice-pend');
  sentNote.id = `${gid}-sent`; sentBtn.setAttribute('aria-describedby', sentNote.id); sentBtn.disabled = true;
  const toPdfBtn = mkBtn(S.pdfTitle); toPdfBtn.disabled = true;
  resBox.append(resDl, resTotal, note(S.rule), recalcNote, note(S.draft), lab('견적 초안', draftOut), acts(copyBtn, sentBtn, toPdfBtn), sentNote, sentBox);
  pQuote.append(note(S.internal), fromBox, qGrid, note(S.letHelp), letWarn, qMenuNote, qOptFs, acts(calcBtn), resBox);
  const pdfErr = {
    PDF_CANCEL: 'PDF 저장을 취소했습니다.',
    PDF_LOGO: '로고는 2MB 이하, 가로세로 각 4096픽셀 이하 PNG/JPG 파일만 사용할 수 있습니다.',
    PDF_INPUT: '입력 내용과 확인 여부를 다시 확인해 주세요.',
    PDF_SAVE: 'PDF 저장에 실패했습니다. 기존 파일을 덮어쓰지 않으니 새 이름으로 다시 시도해 주세요.'
  };
  pdfErr.VALUE = pdfErr.PDF_INPUT;
  const [secPdf, pPdf] = section('pdf', S.pdfTitle);
  pPdf.classList.add('spdf');
  const pdfSrc = field('select'), pdfShop = secure(field('input', 'text')), pdfAccount = secure(field('input', 'text')), pdfMemo = secure(field('textarea'));
  pdfMemo.classList.add('spdf-memo'); pdfMemo.rows = 2;
  const pdfSum = mk('div', 'sbo-preview spdf-sum'), pdfNone = note(S.pdfEmpty), pdfForm = mk('div', 'spdf-form'), pdfGrid = mk('div', 'sbo-grid');
  const [pdfLogoLab, pdfLogo] = check('로고 선택'), [pdfOkLab, pdfOk] = check('품목과 금액을 확인했습니다'), [pdfAccLab, pdfAcc] = check('계좌 포함 확인');
  const pdfBtn = mkBtn('PDF 저장', 'sbo-primary');
  pdfSum.id = `${gid}-pdfsum`; pdfOk.setAttribute('aria-describedby', pdfSum.id);
  pdfSum.hidden = true; pdfForm.hidden = true; pdfAccLab.hidden = true; pdfBtn.disabled = true;
  pdfGrid.append(lab('가게명 1~40자', pdfShop), lab('입금 계좌 선택 0~80자', pdfAccount));
  const pdfView = mk('div', 'spdf-view'), pdfIn = mk('div', 'spdf-in'), pdfMore = mk('details', 'slrn-more spdf-more');
  pdfView.append(lab('저장할 견적', pdfSrc), pdfSum);
  pdfIn.append(pdfGrid, lab('안내 메모 선택 0~160자, 두 줄 이내', pdfMemo), pdfLogoLab, note(pdfErr.PDF_LOGO), pdfOkLab, pdfAccLab, acts(pdfBtn));
  pdfForm.append(pdfView, pdfIn);
  pdfMore.append(mk('summary', '', '저장 안내'), note(S.pdfGuide));
  pPdf.append(pdfMore, note(S.pdfWarn), pdfNone, pdfForm);
  // pdfShown은 화면에 보여 준 견적이다. 견적이 바뀌면 품목, 금액, 계좌 확인을 모두 다시 받는다.
  let pdfKey = '', pdfRev = null, pdfSent = [], pdfShown = null;
  root.append(secPrice, secQuote, secPdf);

  function cur() {
    if (!view) return '';
    return keyOf(view.flavors.includes(pFlavor.value) ? pFlavor.value : '', view.sizes.includes(pSize.value) ? pSize.value : '');
  }
  function fresh(r) {
    const d = { base: '', free: '', per: '', ex: new Map(), rc: new Map(), dirty: false };
    if (!r) return d;
    d.base = txt(r.base); d.free = txt(r.free); d.per = txt(r.per);
    arr(r.extras).forEach((x) => d.ex.set(x.name, { on: true, v: txt(x.price) }));
    arr(r.recipe).forEach((x) => d.rc.set(x.name, { on: true, amount: txt(x.amount), unit: String(x.unit || '') }));
    return d;
  }
  function draftOf(k) {
    if (!drafts.has(k)) { const [f, s] = k.split('\n'); drafts.set(k, fresh(rateOf(f, s))); }
    return drafts.get(k);
  }
  function loadMenu() {
    shown = cur(); ver += 1;
    const d = shown ? draftOf(shown) : null;
    pBase.value = d ? d.base : ''; pFree.value = d ? d.free : ''; pPer.value = d ? d.per : '';
  }
  const exNames = (d) => { const o = listOf('options'); return d ? [...o, ...[...d.ex].filter(([n, x]) => x.on && !o.includes(n)).map(([n]) => n)] : []; };
  const ingNames = (d) => { const g = listOf('ingredients'); return d ? [...g, ...[...d.rc].filter(([n, x]) => x.on && !g.includes(n)).map(([n]) => n)] : []; };
  function build(k, d) {
    const [flavor, size] = k.split('\n'), opts = listOf('options'), ings = listOf('ingredients'), units = listOf('units');
    const base = intOf(d.base, 0, 100000000); if (base === null) return { bad: pBase };
    const free = intOf(d.free, 0, 500); if (free === null) return { bad: pFree };
    const per = intOf(d.per, 0, 1000000); if (per === null) return { bad: pPer };
    const extras = [], recipe = [];
    for (const name of exNames(d)) {
      const x = d.ex.get(name);
      if (!x || !x.on) continue;
      if (!opts.includes(name)) return { bad: ['ex', name, 'on'] };
      const price = intOf(x.v, 0, 10000000); if (price === null) return { bad: ['ex', name, 'v'] };
      extras.push({ name, price });
    }
    for (const name of ingNames(d)) {
      const x = d.rc.get(name);
      if (!x || !x.on) continue;
      if (!ings.includes(name)) return { bad: ['rc', name, 'on'] };
      const amount = intOf(x.amount, 1, 1000000); if (amount === null) return { bad: ['rc', name, 'amount'] };
      if (!units.includes(x.unit)) return { bad: ['rc', name, 'unit'] };
      recipe.push({ name, amount, unit: x.unit });
    }
    return { rate: { flavor, size, base, free, per, extras, recipe } };
  }
  function focusBad(bad) {
    if (!bad) return;
    if (bad.focus) { bad.focus(); return; }
    const [box, name, role] = bad;
    if (box === 'rc' && shown) {
      const i = ingNames(drafts.get(shown)).indexOf(name);
      if (i >= 0 && Math.floor(i / PAGE) !== iPage) { iPage = Math.floor(i / PAGE); paint(); }
    }
    const r = [...(box === 'ex' ? optBox : ingBox).children].find((x) => x.dataset.name === name);
    const t = r && r.querySelector(`[data-role="${role}"]`);
    if (t) t.focus();
  }
  function buildRows(d) {
    optBox.replaceChildren(); ingBox.replaceChildren(); ingPager.replaceChildren();
    if (!d) return;
    exNames(d).forEach((name) => {
      const x = d.ex.get(name) || { on: false, v: '' }, r = mk('div', 'sprice-row'), [l, box] = check(name), p = numBox();
      r.dataset.name = name; box.dataset.role = 'on'; box.checked = x.on; p.value = x.v;
      r.append(l, sub('요금(원)', name, p, 'v')); optBox.append(r);
    });
    const names = ingNames(d), units = listOf('units');
    names.slice(iPage * PAGE, iPage * PAGE + PAGE).forEach((name) => {
      const x = d.rc.get(name) || { on: false, amount: '', unit: '' }, r = mk('div', 'sprice-row is-ing'), [l, box] = check(name);
      const a = numBox(), u = field('select');
      r.dataset.name = name; box.dataset.role = 'on'; box.checked = x.on; a.value = x.amount;
      u.append(new Option('', ''));
      [...units, ...(x.unit && !units.includes(x.unit) ? [x.unit] : [])].forEach((v) => u.append(new Option(v, v)));
      u.value = x.unit;
      r.append(l, sub('개당 양(정수)', name, a, 'amount'), sub('단위', name, u, 'unit')); ingBox.append(r);
    });
    ingPager.append(...pagerBtns(names.length, iPage, (p) => { iPage = p; paint(); const f = ingBox.querySelector('input'); if (f && !f.disabled) f.focus(); }));
  }
  function buildCat() {
    catList.replaceChildren(); catPager.replaceChildren();
    const rows = cat().sort((a, b) => a.flavor.localeCompare(b.flavor) || a.size.localeCompare(b.size));
    pPage = Math.min(pPage, Math.max(0, Math.ceil(rows.length / PAGE) - 1));
    rows.slice(pPage * PAGE, pPage * PAGE + PAGE).forEach((r) => {
      const li = mk('li', 'sbo-item sprice-item'), b = mkBtn('수정');
      b.dataset.k = keyOf(r.flavor, r.size);
      li.append(mk('span', 'sbo-num', `${r.flavor} ${r.size}`), mk('span', '', `기본가 ${won(r.base)}원${arr(r.recipe).length ? '' : ', 배합 누락'}`), b);
      catList.append(li);
    });
    catPager.append(...pagerBtns(rows.length, pPage, (p) => { pPage = p; paint(); }));
  }
  function diffLines(old, rate) {
    const out = [];
    const pair = (k, a, b) => { if (!old) { if (b) out.push(`${k} ${b}`); } else if (a !== b) out.push(`${k} 전 ${a}, 후 ${b}`); };
    pair('기본가', old && `${won(old.base)}원`, `${won(rate.base)}원`);
    pair(S.free, old && String(old.free), String(rate.free));
    pair(S.per, old && won(old.per), won(rate.per));
    const ex = (r) => new Map(arr(r && r.extras).map((x) => [x.name, `${won(x.price)}원`]));
    const rc = (r) => new Map(arr(r && r.recipe).map((x) => [x.name, `${won(x.amount)} ${x.unit}`]));
    [[ex(old), ex(rate)], [rc(old), rc(rate)]].forEach(([a, b]) => new Set([...a.keys(), ...b.keys()]).forEach((n) => pair(n, a.get(n) || '없음', b.get(n) || '없음')));
    return out;
  }
  function stale() { paint(); say(ERR.STALE, true, true); focusStatus(); }
  function buildPend() {
    const p = pend, [f, s] = p.k.split('\n');
    const back = () => { pend = null; paint(); const b = p.kind === 'save' ? saveBtn : dropBtn; if (!b.disabled) b.focus(); };
    if (p.kind === 'drop') {
      pendBox.append(confirmBox(`${f} ${s} ${S.drop}`, '삭제', () => {
        pend = null;
        if (!view || view.revision !== p.rev || !rateOf(f, s)) { stale(); return; }
        run({ op: 'dropRate', revision: view.revision, flavor: f, size: s }, () => {
          drafts.delete(p.k); jumpTo = pFlavor;
          say(`${f} ${s}. ${S.dropped} ${S.none} ${T.missing}`);
        });
      }, back));
      return;
    }
    const ul = mk('ul', 'sbo-diff');
    diffLines(p.old, p.rate).forEach((t) => ul.append(mk('li', '', t)));
    pendBox.append(ul, confirmBox(S.confirm, '저장', () => {
      pend = null;
      const d = drafts.get(p.k), b = d && build(p.k, d);
      if (!view || view.revision !== p.rev || !b || !b.rate || norm(b.rate) !== p.sig) { stale(); return; }
      run({ op: 'rate', revision: view.revision, rate: b.rate }, () => {
        drafts.delete(p.k); jumpTo = pBase;
        // 저장 뒤 새로 받은 가격표를 기준으로 금액과 배합 등록 여부를 알린다.
        const r = rateOf(f, s) || b.rate;
        say(`${f} ${s} 기본가 ${won(r.base)}원. ${S.saved}${arr(r.recipe).length ? '' : ' ' + T.missing}`);
      });
    }, back));
  }
  function askSave() {
    if (busy) { say(T.busy); return; }
    if (!view) return;
    const k = cur();
    if (!k) { say(S.menu, true); (view.flavors.includes(pFlavor.value) ? pSize : pFlavor).focus(); return; }
    const b = build(k, draftOf(k));
    if (!b.rate) { say(ERR.RATE, true); focusBad(b.bad); return; }
    const [f, s] = k.split('\n'), old = rateOf(f, s);
    if (old && norm(old) === norm(b.rate)) return;
    pend = { kind: 'save', k, rev: view.revision, sig: norm(b.rate), rate: b.rate, old };
    paint(); focusConfirm(pendBox);
  }
  function askDrop() {
    if (busy) { say(T.busy); return; }
    const k = cur();
    if (!view || !k) return;
    const [f, s] = k.split('\n');
    if (!rateOf(f, s)) return;
    pend = { kind: 'drop', k, rev: view.revision };
    paint(); focusConfirm(pendBox);
  }
  function renderPrice(ready) {
    const k = ready && shown ? shown : '', d = k ? drafts.get(k) : null;
    const [f, s] = k ? k.split('\n') : ['', ''], old = k ? rateOf(f, s) : null, b = d ? build(k, d) : null;
    if (d) iPage = Math.min(iPage, Math.max(0, Math.ceil(ingNames(d).length / PAGE) - 1));
    const bk = JSON.stringify([k, ver, listOf('options'), listOf('ingredients'), listOf('units'), iPage]);
    if (bk !== built) { built = bk; buildRows(d); }
    const ck = ready ? JSON.stringify([view.revision, pPage]) : '';
    if (ck !== catBuilt) { catBuilt = ck; if (ready) buildCat(); else { catList.replaceChildren(); catPager.replaceChildren(); } }
    catList.hidden = !catList.children.length;
    if (pend && (!ready || pend.k !== k || pend.rev !== view.revision)) pend = null;
    const pk = pend ? `${pend.kind}\n${pend.k}\n${pend.sig || ''}` : '';
    if (pk !== pendBuilt) { pendBuilt = pk; pendBox.replaceChildren(); if (pend) buildPend(); }
    pMenuNote.hidden = !(k && !old);
    pFlavor.disabled = !ready; pSize.disabled = !ready;
    [pBase, pFree, pPer].forEach((x) => { x.disabled = !d; });
    [optBox, ingBox].forEach((box) => [...box.children].forEach((r) => {
      const on = r.querySelector('[data-role="on"]');
      on.disabled = !d;
      r.querySelectorAll('[data-role="v"],[data-role="amount"],[data-role="unit"]').forEach((n) => { n.disabled = !d || !on.checked; });
    }));
    saveBtn.disabled = !d || !!(old && b && b.rate && norm(old) === norm(b.rate));
    revertBtn.disabled = !d || !d.dirty;
    dropBtn.disabled = !old;
    catList.querySelectorAll('button').forEach((x) => { x.disabled = !ready; x.setAttribute('aria-pressed', String(x.dataset.k === k)); });
    [catPager, ingPager, pendBox].forEach((n) => n.querySelectorAll('button').forEach((x) => { x.disabled = false; }));
  }

  const qSig = () => JSON.stringify([qFlavor.value, qSize.value, qCount.value.trim(), qLetters.value.trim(), [...qExtras].sort()]);
  // 저장하지 않은 가격·재료 편집이 있으면 같은 메뉴의 견적은 확인되지 않은 금액이므로 보여 주지 않는다.
  function unsaved(k) {
    const d = k ? drafts.get(k) : null;
    if (!d || !d.dirty) return false;
    const [f, s] = k.split('\n'), old = rateOf(f, s), b = build(k, d);
    return !(old && b.rate && norm(old) === norm(b.rate));
  }
  const quoteOk = () => !!(quote && view && quote.rev === view.revision && quote.sig === qSig() && !unsaved(keyOf(quote.est.flavor, quote.est.size)));
  function okEst(e, q) {
    const n = (v) => Number.isSafeInteger(v) && v >= 0;
    if (!e || e.flavor !== q.flavor || e.size !== q.size || e.count !== q.count || e.letters !== q.letters || !Array.isArray(e.extras)) return false;
    if (!['base', 'free', 'per', 'optionWon', 'letterWon', 'unitWon', 'totalWon'].every((k) => n(e[k]))) return false;
    if (e.extras.some((x) => !x || typeof x.name !== 'string' || !n(x.price))) return false;
    if (JSON.stringify(e.extras.map((x) => x.name).sort()) !== JSON.stringify(q.extras.slice().sort())) return false;
    const opt = e.extras.reduce((a, x) => a + x.price, 0);
    return opt === e.optionWon && e.letterWon === Math.max(0, e.letters - e.free) * e.per
      && e.unitWon === e.base + opt + e.letterWon && e.totalWon === e.unitWon * e.count;
  }
  function draftText(e) {
    const ex = e.extras.length ? e.extras.map((x) => `${x.name} ${won(x.price)}원`) : ['옵션 0원'];
    return [`${e.flavor} ${e.size} ${show('count', e.count)}`,
      [`기본가 ${won(e.base)}원`, ...ex, `초과 요금 ${won(e.letterWon)}원`].join(' / '),
      `${won(e.unitWon)}원 × ${show('count', e.count)}`, `합계 ${won(e.totalWon)}원`].join('\n');
  }
  function showResult(q) {
    const e = q.est, row = (k, v) => resDl.append(mk('dt', '', k), mk('dd', '', v));
    resDl.replaceChildren();
    row(F.flavor, e.flavor); row(F.size, e.size); row(F.count, show('count', e.count)); row('레터링 글자 수', String(e.letters));
    row('기본가', `${won(e.base)}원`);
    if (e.extras.length) e.extras.forEach((x) => row(x.name, `${won(x.price)}원`));
    else row('옵션', '0원');
    row('초과 요금', `${won(e.letterWon)}원`);
    resTotal.replaceChildren(mk('span', 'sprice-unit', `${won(e.unitWon)}원 × ${show('count', e.count)}`), mk('strong', '', `합계 ${won(e.totalWon)}원`));
    recalcNote.hidden = !q.from;
    draftOut.value = draftText(e);
  }
  function buildQOpts(r) {
    qOptBox.replaceChildren();
    const price = new Map(arr(r && r.extras).map((x) => [x.name, x.price]));
    listOf('options').forEach((name) => {
      const has = price.has(name), [l, box] = check(has ? `${name} ${won(price.get(name))}원` : name);
      box.dataset.name = name; if (has) box.dataset.ok = '1';
      qOptBox.append(l);
    });
  }
  function renderQuote(ready) {
    const f = ready && view.flavors.includes(qFlavor.value) ? qFlavor.value : '';
    const s = ready && view.sizes.includes(qSize.value) ? qSize.value : '';
    const r = f && s ? rateOf(f, s) : null, okNames = new Set(arr(r && r.extras).map((x) => x.name));
    for (const n of [...qExtras]) if (!okNames.has(n)) { qExtras.delete(n); optDropped = true; quote = null; }
    const qk = JSON.stringify([f, s, listOf('options'), r ? r.extras : null]);
    if (qk !== qBuilt) { qBuilt = qk; buildQOpts(r); }
    qOptBox.querySelectorAll('input').forEach((b) => { b.disabled = !b.dataset.ok; b.checked = !!b.dataset.ok && qExtras.has(b.dataset.name); });
    [qFlavor, qSize, qCount, qLetters].forEach((x) => { x.disabled = !ready; });
    const miss = !!(f && s && !r);
    calcBtn.disabled = !ready || miss;
    calcBtn.textContent = from ? S.recalc : S.calc;
    qMenuNote.textContent = miss ? S.none : optDropped ? S.optOff : '';
    qMenuNote.hidden = !qMenuNote.textContent;
    fromBox.hidden = !from; fromNum.textContent = from ? `제작 번호 ${from.number}` : '';
    letWarn.hidden = !(from && from.lettering && !qLetters.value.trim());
    const ok = ready && quoteOk();
    if (quote && !ok) quote = null;
    resBox.hidden = !ok; copyBtn.disabled = !ok;
    if (!ok) { resBuilt = null; draftOut.value = ''; resDl.replaceChildren(); resTotal.replaceChildren(); }
    else if (resBuilt !== quote) { resBuilt = quote; showResult(quote); }
    renderSent(ok); renderCmp(ok);
  }
  function calc() {
    if (busy) { say(T.busy); return; }
    if (!view) return;
    const f = qFlavor.value, s = qSize.value;
    if (!view.flavors.includes(f) || !view.sizes.includes(s)) { say(S.menu, true); (view.flavors.includes(f) ? qSize : qFlavor).focus(); return; }
    if (!rateOf(f, s)) { say(S.none, true); qFlavor.focus(); return; }
    // 저장하지 않은 편집이 남은 메뉴는 금액이 확인되지 않았으므로 계산하지 않는다.
    if (unsaved(keyOf(f, s))) { quote = null; paint(); say(`${f} ${s} ${S.confirm}`, true); focusStatus(); return; }
    const count = intIn(qCount.value, 1, 999), letters = intIn(qLetters.value, 0, 500);
    if (count === null) { say(S.check, true); qCount.focus(); return; }
    if (letters === null) { say(from && from.lettering && !qLetters.value.trim() ? S.letters : S.check, true); qLetters.focus(); return; }
    const extras = listOf('options').filter((n) => qExtras.has(n));
    const req = { flavor: f, size: s, count, letters, extras }, sig = qSig(), rev = view.revision, src = from;
    quote = null;
    run({ op: 'calc', revision: rev, flavor: f, size: s, count, letters, extras }, () => {
      const e = view.estimate;
      if (view.revision !== rev || sig !== qSig() || !okEst(e, req)) { say(S.err, true); focusStatus(); return; }
      quote = { rev, sig, from: src, est: { ...e, extras: e.extras.map((x) => ({ name: x.name, price: x.price })) } };
      say(''); jumpTo = resBox;
    });
  }
  const estSig = (e) => JSON.stringify([e.flavor, e.size, e.count, e.letters, e.base, e.free, e.per, arr(e.extras).map((x) => [x.name, x.price]).sort(), e.optionWon, e.letterWon, e.unitWon, e.totalWon]);
  // 제작표에서 가져온 주문이 그대로 있고, 계산한 맛, 크기, 수량, 레터링 유무가 모두 맞을 때만 그 주문을 돌려준다.
  function sentOrder() {
    if (!quoteOk() || !from || !quote.from || quote.from.id !== from.id) return null;
    const o = byId(from.id), e = quote.est;
    return o && sameSpec(pick(o), quote.from.base) && o.flavor === e.flavor && o.size === e.size && o.count === e.count
      && !!o.lettering === (e.letters > 0) ? o : null;
  }
  function sentSame(o) {
    const a = accountOf(o.number), l = a && a.last;
    return !!(l && l.spec && l.estimate && sameSpec(l.spec, pick(o)) && estSig(l.estimate) === estSig(quote.est));
  }
  // 제작표에서 가져와 계산한 견적만 그 주문의 최근 보낸 유효 견적과 항목별로 비교한다. 견적이 무효가 되면 바로 지운다.
  function renderCmp(ok) {
    const o = ok && quote.from ? byId(quote.from.id) : null, a = o ? accountOf(o.number) : null, l = a && a.last;
    const has = !!(o && l && l.spec && typeof l.spec === 'object' && l.estimate && typeof l.estimate === 'object' && Number.isSafeInteger(l.estimate.totalWon));
    const q = has ? quote : null, rev = has ? view.revision : '';
    if (cmpBox.parentNode !== resBox) resBox.append(cmpBox);
    if (q === cmpQ && rev === cmpRev) return;
    cmpQ = q; cmpRev = rev; cmpBox.replaceChildren(); cmpBox.hidden = !has;
    if (has) buildCmp(o, l);
  }
  function buildCmp(o, l) {
    const p = l.estimate, e = quote.est, cur = pick(o);
    const n = (v) => (Number.isSafeInteger(v) ? v : null);
    const wonOf = (v) => (n(v) === null ? '기록 없음' : `${won(v)}원`);
    const charOf = (v) => (n(v) === null ? '기록 없음' : `${v}자`);
    const txtOf = (v) => (typeof v === 'string' && v ? v : '기록 없음');
    const diff = (a, b) => (a === null || b === null ? '비교 불가' : a === b ? '변동 없음' : `${won(Math.abs(b - a))}원 ${b > a ? '늘어남' : '줄어듦'}`);
    const items = mk('ul', 'sbo-diff'), line = (t) => items.append(mk('li', '', t));
    const same = (k, a, b) => { if (a !== b) line(`${k} 전 ${a}, 후 ${b}`); };
    same(F.flavor, txtOf(p.flavor), e.flavor);
    same(F.size, txtOf(p.size), e.size);
    same(F.count, n(p.count) === null ? '기록 없음' : show('count', p.count), show('count', e.count));
    same('레터링 글자 수', charOf(p.letters), charOf(e.letters));
    same('기본가', wonOf(p.base), wonOf(e.base));
    same(S.free, charOf(p.free), charOf(e.free));
    same('초과 글자당 요금', wonOf(p.per), wonOf(e.per));
    const before = new Map(arr(p.extras).filter((x) => typeof x.name === 'string').map((x) => [x.name, n(x.price)]));
    const after = new Map(e.extras.map((x) => [x.name, x.price]));
    let plus = 0, minus = 0;
    after.forEach((v, k) => {
      if (!before.has(k)) { plus += 1; line(`추가 옵션 ${k} ${won(v)}원`); }
      else if (before.get(k) !== v) line(`${k} 옵션 전 ${wonOf(before.get(k))}, 후 ${won(v)}원`);
    });
    before.forEach((v, k) => { if (!after.has(k)) { minus += 1; line(`제거 옵션 ${k} ${wonOf(v)}`); } });
    const changed = items.children.length;
    same('옵션 요금', wonOf(p.optionWon), wonOf(e.optionWon));
    same('초과 요금', wonOf(p.letterWon), wonOf(e.letterWon));
    same('개당 금액', wonOf(p.unitWon), wonOf(e.unitWon));
    same('합계', wonOf(p.totalWon), wonOf(e.totalWon));
    // 이전 사양의 현재 가격은 서버가 검산한 work.repriced 값만 쓰고, 메뉴나 옵션이 가격표에서 사라졌으면 비교하지 않는다.
    const w = view.work && Array.isArray(view.work.repriced) ? view.work.repriced.find((r) => r && r.number === o.number) : null;
    const r = typeof p.flavor === 'string' && typeof p.size === 'string' ? rateOf(p.flavor, p.size) : null;
    const names = new Set(arr(r && r.extras).map((x) => x.name));
    const gone = !r || [...before.keys()].some((k) => !names.has(k));
    const re = !gone && w && n(w.totalWon) !== null && w.totalWon >= 0 ? w.totalWon : null;
    const letters = n(p.letters) === null ? '비교 불가' : p.letters === e.letters ? '변동 없음' : `${Math.abs(e.letters - p.letters)}자 ${e.letters > p.letters ? '늘어남' : '줄어듦'}`;
    const dl = mk('dl', 'sbo-dl'), row = (k, v) => dl.append(mk('dt', '', k), mk('dd', '', v));
    row('보낸 견적', wonOf(p.totalWon));
    row('이전 사양 현재 가격', re === null ? '비교 불가' : `${won(re)}원`);
    row('이번 견적', `${won(e.totalWon)}원`);
    row('가격 변동액', diff(n(p.totalWon), e.totalWon));
    row('현재 가격 기준 변동액', diff(re, e.totalWon));
    row('변경 항목 수', `${changed}개`);
    row('글자수 변동', letters);
    row('추가 옵션', `${plus}개`);
    row('제거 옵션', `${minus}개`);
    cmpBox.append(mk('h4', 'sbo-h', '보낸 견적 비교'), mk('p', 'sbo-num', nameOf(o)), dl);
    if (!sameSpec(l.spec, cur)) {
      const spec = mk('ul', 'sbo-diff');
      KEYS.forEach((k) => {
        const v = l.spec[k];
        if (v !== cur[k]) spec.append(mk('li', '', `${F[k]} 전 ${v == null ? '기록 없음' : show(k, v)}, 후 ${show(k, cur[k])}`));
      });
      cmpBox.append(note(T.staleQuote, 'sbo-warn'), note('보낸 견적 이후 바뀐 주문 사양'), spec);
    }
    if (re === null) cmpBox.append(note('보낸 견적의 메뉴나 옵션이 지금 가격표에 없어 이전 사양의 현재 가격은 비교할 수 없습니다.', 'sbo-warn'));
    if (items.children.length) cmpBox.append(note('견적 항목 변경'), items);
    else cmpBox.append(note('보낸 견적과 이번 견적의 항목이 같습니다.'));
    cmpBox.append(
      note('보낸 견적은 손님에게 보낸 금액이고 이전 사양 현재 가격은 같은 사양을 지금 가격표로 다시 계산한 참고값입니다. 비교는 저장되지 않으며 수금 누계에도 반영되지 않습니다.'),
      note('외부 메시지 감시 없이 선택한 제작번호와 확인 사양만 비교합니다')
    );
  }
  // 주문 사양이 그대로인 최신 유효 견적만 PDF로 저장할 수 있다.
  function pdfLast(o) {
    const a = accountOf(o.number), l = a && a.last;
    return l && Number.isSafeInteger(l.seq) && l.spec && l.estimate && Number.isSafeInteger(l.estimate.totalWon) && sameSpec(l.spec, pick(o)) ? l : null;
  }
  function pdfTarget() {
    const v = pdfSrc.value;
    if (!view || !v) return null;
    if (v === 'preview') return quoteOk() ? { key: quote, title: '견적 미리보기', est: quote.est, src: { source: 'preview', estimate: quote.est } } : null;
    const o = byId(v), l = o ? pdfLast(o) : null;
    return l ? { key: `${view.revision}\n${o.id}\n${l.seq}`, title: nameOf(o), est: l.estimate, src: { source: 'sent', id: o.id, seq: l.seq } } : null;
  }
  function clearPdf() {
    [pdfShop, pdfAccount, pdfMemo].forEach((n) => { n.value = ''; });
    [pdfLogo, pdfOk, pdfAcc].forEach((n) => { n.checked = false; });
  }
  function buildPdf(t) {
    const e = t.est, dl = mk('dl', 'sbo-dl spdf-dl'), row = (k, v, c) => dl.append(mk('dt', c || '', k), mk('dd', c || '', v));
    const wonOf = (v) => (Number.isSafeInteger(v) ? `${won(v)}원` : '기록 없음');
    row('메뉴', e.flavor); row('크기', e.size); row('수량', show('count', e.count));
    row('기본가(개당)', wonOf(e.base));
    arr(e.extras).forEach((x) => row(x.name, wonOf(x.price)));
    row('레터링 추가(개당)', wonOf(e.letterWon));
    row('1개 가격', wonOf(e.unitWon));
    row('견적 합계', wonOf(e.totalWon), 'spdf-key');
    pdfSum.append(mk('p', 'sbo-num', t.title), dl);
  }
  function renderPdf(ready) {
    const ok = ready && quoteOk();
    toPdfBtn.disabled = !ok;
    if (ready && pdfRev !== view.revision) {
      pdfRev = view.revision;
      pdfSent = view.orders.map((o) => [o, pdfLast(o)]).filter(([, l]) => l).sort((a, b) => b[0].number - a[0].number)
        .map(([o, l]) => [o.id, `제작 번호 ${o.number} ${won(l.estimate.totalWon)}원`]);
    }
    const items = !ready ? [] : ok ? [['preview', `견적 미리보기 ${won(quote.est.totalWon)}원`], ...pdfSent] : pdfSent;
    const key = ready ? `${pdfRev}\n${ok ? quote.est.totalWon : ''}` : '';
    if (key !== pdfKey) {
      const keep = pdfSrc.value;
      pdfKey = key;
      pdfSrc.replaceChildren(new Option('', ''), ...items.map(([v, t]) => new Option(t, v)));
      pdfSrc.value = items.some(([v]) => v === keep) ? keep : '';
    }
    const t = ready ? pdfTarget() : null, now = t ? t.key : null;
    if (now !== pdfShown) {
      pdfShown = now; pdfOk.checked = false; pdfAcc.checked = false;
      pdfSum.replaceChildren();
      if (t) buildPdf(t);
    }
    pdfSum.hidden = !t;
    pdfNone.hidden = !ready || items.length > 0;
    pdfForm.hidden = !items.length;
    [pdfSrc, pdfShop, pdfAccount, pdfLogo].forEach((n) => { n.disabled = !ready; });
    pdfMemo.disabled = !ready || busy === 'quotePdf';
    const account = !!pdfAccount.value.trim();
    if (!account) pdfAcc.checked = false;
    pdfAccLab.hidden = !account;
    [pdfOk, pdfAcc, pdfBtn].forEach((n) => { n.disabled = !t; });
  }
  function onPdf(e) {
    // 계좌를 한 글자라도 고치면 계좌 포함 확인을 다시 받는다.
    if (e.target === pdfAccount && e.type === 'input') pdfAcc.checked = false;
    renderPdf(!!view); if (busy) lockAll();
  }
  function openPdf() {
    if (busy) { say(T.busy); return; }
    if (!quoteOk()) { quote = null; paint(); return; }
    secPdf.open = true; pdfSrc.value = 'preview'; jumpTo = pdfSrc; paint();
  }
  function savePdf() {
    if (busy) { say(T.busy); return; }
    const t = pdfTarget();
    if (!t || t.key !== pdfShown) { paint(); say(S.pdfEmpty, true); focusStatus(); return; }
    const shop = pdfShop.value.trim(), account = pdfAccount.value.trim(), memo = pdfMemo.value.replace(/\r\n?/g, '\n').trim();
    const bad = !shop || shop.length > 40 ? pdfShop
      : account.length > 80 ? pdfAccount
        : memo.length > 160 || memo.split('\n').length > 2 ? pdfMemo
          : !pdfOk.checked ? pdfOk
            : account && !pdfAcc.checked ? pdfAcc : null;
    if (bad) { say(pdfErr.PDF_INPUT, true); bad.focus(); return; }
    run({ op: 'quotePdf', revision: view.revision, ...t.src, shop, account, memo, logo: pdfLogo.checked, confirmed: true }, () => {
      clearPdf(); jumpTo = pdfSrc;
      say(S.pdfSaved);
    });
    // 공통 잠금은 여러 줄 입력칸을 막지 않으므로 저장하는 동안 메모 칸을 따로 막는다.
    pdfMemo.disabled = busy === 'quotePdf';
  }
  // 옵션을 하나도 고르지 않았거나 직전 유효 견적의 유료 옵션이 빠졌으면 무엇이 빠졌는지 알린다.
  function missingOptions(e, last) {
    const r = rateOf(e.flavor, e.size), names = arr(r && r.extras).map((x) => x.name), now = new Set(e.extras.map((x) => x.name)), out = [];
    if (names.length && !now.size) out.push(`선택한 옵션이 없습니다. 선택할 수 있는 옵션: ${names.join(', ')}`);
    const lost = arr(last && last.extras).filter((x) => x.price > 0 && !now.has(x.name));
    if (lost.length) out.push(`이전 견적의 유료 옵션이 빠졌습니다: ${lost.map((x) => `${x.name} ${won(x.price)}원`).join(', ')}`);
    return out;
  }
  function closeSent() { sentPend = null; paint(); if (!sentBtn.disabled) sentBtn.focus(); }
  function buildSent(o) {
    const a = accountOf(o.number), l = a && a.last && a.last.estimate, now = quote.est.totalWon;
    const last = l && Number.isSafeInteger(l.totalWon) ? l.totalWon : null;
    const got = a && Number.isSafeInteger(a.received) ? a.received : null;
    const dl = mk('dl', 'sbo-dl'), row = (k, v) => dl.append(mk('dt', '', k), mk('dd', '', v));
    row('최근 유효 견적', last === null ? '없음' : `${won(last)}원`);
    row('이번 견적', `${won(now)}원`);
    if (last !== null) row('금액 차이', `${won(Math.abs(now - last))}원${now > last ? ' 늘어남' : now < last ? ' 줄어듦' : ''}`);
    // 미입력은 0원이 아니므로 수금 기록이 있을 때만 미수금이나 초과 입금을 계산한다.
    row('수금 누계', got === null ? '수금 미확인' : `${won(got)}원`);
    if (got !== null) row(got > now ? '초과 입금' : '미수금', `${won(Math.abs(now - got))}원`);
    const miss = missingOptions(quote.est, l);
    const box = miss.length ? confirmBox(S.sentAsk, '확인하고 저장', saveSent, closeSent, '다시 보기') : confirmBox(S.sentAsk, '확인', saveSent, closeSent);
    if (miss.length) {
      const warn = mk('div', 'sbo-look sprice-miss');
      warn.id = `${gid}-sentmiss`;
      warn.append(mk('h4', 'sbo-h', S.sentCheck), ...miss.map((t) => note(t, 'sbo-warn')));
      box.prepend(warn); box.setAttribute('aria-describedby', warn.id);
    }
    sentBox.append(mk('p', 'sbo-num', nameOf(o)), dl, box);
  }
  function renderSent(ok) {
    const o = ok ? sentOrder() : null, dup = !!o && sentSame(o);
    if (sentPend && (sentPend !== quote || !o || dup)) sentPend = null;
    sentBtn.disabled = !o || dup;
    sentNote.textContent = !ok ? '' : !quote.from ? S.sentFrom : !o ? S.sentOff : dup ? S.sentDup : S.sentGuide;
    sentNote.className = ok && quote.from && (!o || dup) ? 'sbo-warn' : 'sbo-note';
    if (sentBuilt !== sentPend) {
      sentBuilt = sentPend; sentBox.replaceChildren();
      if (sentPend) buildSent(o);
    } else sentBox.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  }
  function askSent() {
    if (busy) { say(T.busy); return; }
    const o = sentOrder();
    if (!o || sentSame(o)) { paint(); say(o ? S.sentDup : S.sentOff, true); focusStatus(); return; }
    sentPend = quote; paint(); focusConfirm(sentBox);
    if (sentBox.scrollIntoView) sentBox.scrollIntoView({ block: 'nearest' });
  }
  function saveSent() {
    if (busy) { say(T.busy); return; }
    const q = sentPend, o = sentOrder();
    sentPend = null;
    if (!q || q !== quote || !o || q.rev !== view.revision || sentSame(o)) { stale(); return; }
    run({ op: 'sent', revision: view.revision, id: o.id, estimate: q.est }, () => {
      const n = byId(o.id);
      if (n) moneyDesk.offer(n);
      say(`제작 번호 ${o.number} 보낸 견적 기록을 저장했습니다.`);
    });
  }
  async function copy() {
    if (!quoteOk()) { quote = null; paint(); return; }
    const q = quote;
    let copied = true;
    try { await navigator.clipboard.writeText(draftOut.value); } catch (e) { copied = false; }
    if (disposed || quote !== q || !quoteOk()) return;
    if (copied) { say('초안을 복사했습니다. 보내기 전에 한 번 더 확인해 주세요.', false); return; }
    say('자동 복사가 막혔습니다. 선택된 초안을 Ctrl+C(Mac은 Cmd+C)로 복사해 주세요.', true);
    draftOut.focus(); draftOut.select();
  }

  function render() {
    const ready = !!view;
    if (!ready && had) wipe();
    if (ready) {
      had = true;
      fill(pFlavor, view.flavors, true); fill(pSize, view.sizes, true);
      fill(qFlavor, view.flavors, true); fill(qSize, view.sizes, true);
      if (qWant) {
        qFlavor.value = view.flavors.includes(qWant.flavor) ? qWant.flavor : '';
        qSize.value = view.sizes.includes(qWant.size) ? qWant.size : '';
        qWant = null;
      }
      if (from) {
        // 가져온 주문이 수정·취소·삭제됐으면 예전 사양으로 다시 계산하지 않도록 견적 입력을 비운다.
        const o = byId(from.id);
        if (!o || !sameSpec(pick(o), from.base)) {
          from = null; quote = null; qExtras.clear();
          [qFlavor, qSize, qCount, qLetters].forEach((n) => { n.value = ''; });
        }
      }
      if (view.revision !== lastRev) {
        lastRev = view.revision; pend = null;
        // 저장하지 않은 편집은 메뉴와 옵션 목록이 바뀌어도 지키고, 삭제된 메뉴의 편집만 버린다.
        for (const [k, d] of drafts) if (!d.dirty || !view.flavors.includes(k.split('\n')[0])) drafts.delete(k);
        loadMenu();
      } else if (cur() !== shown) { pend = null; loadMenu(); }
    }
    renderPrice(ready); renderQuote(ready); renderPdf(ready);
    if (jumpTo && ready) {
      const n = jumpTo; jumpTo = null;
      if (!n.disabled && !n.hidden) { n.focus(); if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function wipe() {
    drafts.clear(); qExtras.clear();
    pend = quote = from = qWant = jumpTo = resBuilt = shown = sentPend = sentBuilt = cmpQ = null;
    cmpRev = ''; cmpBox.replaceChildren(); cmpBox.hidden = true;
    sentBtn.disabled = true; sentNote.textContent = '';
    clearPdf(); pdfSrc.replaceChildren(); pdfSum.replaceChildren();
    pdfKey = ''; pdfRev = null; pdfSent = []; pdfShown = null;
    ver += 1; built = catBuilt = pendBuilt = qBuilt = lastRev = ''; had = false; pPage = iPage = 0; optDropped = false;
    [pBase, pFree, pPer, qCount, qLetters, draftOut].forEach((n) => { n.value = ''; });
    [pFlavor, pSize, qFlavor, qSize].forEach((x) => { x.replaceChildren(); delete x.dataset.key; });
    [optBox, ingBox, ingPager, pendBox, catList, catPager, qOptBox, resDl, resTotal, sentBox].forEach((n) => n.replaceChildren());
    resBox.hidden = true;
  }
  function offer(o) {
    if (!o || typeof o !== 'object') return false;
    if (busy) { say(T.busy); focusStatus(); return false; }
    const str = (v) => (typeof v === 'string' ? v : '');
    quote = null; resBuilt = null; qExtras.clear(); optDropped = false;
    from = { id: o.id, number: o.number, lettering: o.lettering === true, base: pick(o) };
    qWant = { flavor: str(o.flavor), size: str(o.size) };
    const c = intIn(o.count, 1, 999);
    qCount.value = c === null ? '' : String(c);
    qLetters.value = from.lettering ? '' : '0';
    if (!view) { qFlavor.value = ''; qSize.value = ''; }
    secQuote.open = true;
    const want = from.lettering ? qLetters : calcBtn;
    jumpTo = want;
    ensureLoad(); paint();
    // 계산 버튼이 막혀 있거나 아직 불러오는 중이면 견적 구역 제목으로 포커스를 옮겨서 반응이 보이게 한다.
    if (document.activeElement !== want) { const sm = secQuote.querySelector('summary'); if (sm) sm.focus(); if (secQuote.scrollIntoView) secQuote.scrollIntoView({ block: 'nearest' }); }
    return true;
  }
  const open = () => secPrice.open || secQuote.open || secPdf.open;

  function onPrice(e) {
    const t = e.target;
    if (t === pFlavor || t === pSize) { pend = null; iPage = 0; paint(); return; }
    const d = shown ? drafts.get(shown) : null;
    if (!d || !t || !t.dataset) return;
    if (t === pBase) d.base = t.value;
    else if (t === pFree) d.free = t.value;
    else if (t === pPer) d.per = t.value;
    else {
      const r = t.closest ? t.closest('.sprice-row') : null, role = t.dataset.role;
      if (!r || !role) return;
      const ing = r.parentNode === ingBox, m = ing ? d.rc : d.ex;
      const x = m.get(r.dataset.name) || (ing ? { on: false, amount: '', unit: '' } : { on: false, v: '' });
      x[role] = role === 'on' ? t.checked : t.value;
      m.set(r.dataset.name, x);
    }
    d.dirty = true; pend = null; paint();
  }
  function onQuote(e) {
    const t = e.target;
    if (!t || t === draftOut) return;
    if (t === qFlavor || t === qSize || t === qCount) from = null;
    else if (t.type === 'checkbox' && t.dataset.name != null) { if (t.checked) qExtras.add(t.dataset.name); else qExtras.delete(t.dataset.name); }
    // 계산 뒤 초점이 옮겨지며 늦게 오는 change는 값이 그대로이므로 방금 나온 견적을 지우지 않는다.
    if (e.type === 'change' && quoteOk()) return;
    optDropped = false; quote = null; paint();
  }
  on(pPrice, 'input', onPrice); on(pPrice, 'change', onPrice);
  on(pPrice, 'keydown', (e) => {
    if (e.key !== 'Escape' || !pend) return;
    e.preventDefault();
    const b = pend.kind === 'save' ? saveBtn : dropBtn;
    pend = null; paint(); if (!b.disabled) b.focus();
  });
  on(catList, 'click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('button[data-k]') : null;
    if (!b || !view) return;
    if (busy) { say(T.busy); return; }
    const [f, s] = b.dataset.k.split('\n');
    pFlavor.value = f; pSize.value = s; pend = null; iPage = 0; paint();
    if (!pBase.disabled) pBase.focus();
  });
  on(saveBtn, 'click', askSave);
  on(dropBtn, 'click', askDrop);
  on(revertBtn, 'click', () => { if (!shown) return; drafts.delete(shown); pend = null; loadMenu(); paint(); if (!pBase.disabled) pBase.focus(); });
  on(pQuote, 'input', onQuote); on(pQuote, 'change', onQuote);
  on(pQuote, 'keydown', (e) => {
    if (e.key === 'Escape' && sentPend) { e.preventDefault(); closeSent(); return; }
    if (e.key === 'Enter' && (e.target === qCount || e.target === qLetters)) { e.preventDefault(); if (!busy && view) calc(); }
  });
  on(calcBtn, 'click', calc);
  on(copyBtn, 'click', copy);
  on(sentBtn, 'click', askSent);
  on(toPdfBtn, 'click', openPdf);
  on(pPdf, 'input', onPdf); on(pPdf, 'change', onPdf);
  on(pdfBtn, 'click', savePdf);

  function forget() { quote = null; from = null; }
  return { render, wipe, offer, open, forget, pdfErr };
}
