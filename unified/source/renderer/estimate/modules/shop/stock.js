function createStockDesk() {
  const [sec, pane] = section('splots', '보유 재고 관리');
  sec.classList.add('splots');
  root.insertBefore(sec, secBook);
  const MAXLOT = 300;
  let editId = '', editSig = '', okRev = '', pendGone = '', goneRev = '', sheet = null, wantFocus = '';
  const localDay = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const fmt = (n) => n.toLocaleString('ko-KR');
  const nums = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => Number.isSafeInteger(x) && x > 0))].sort((a, b) => a - b) : []);
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
  const sigOfLot = (l) => [l.name, l.unit, l.amount, l.expiry].join('\n');
  function dayText(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return `${view && y !== Number(view.today.slice(0, 4)) ? `${y}년 ` : ''}${m}월 ${d}일`;
  }
  function planning() {
    const p = view && view.planning && typeof view.planning === 'object' && !Array.isArray(view.planning) ? view.planning : null;
    if (!p) return null;
    const raw = Array.isArray(p.lots) ? p.lots : [];
    const lots = raw.filter((l) => l && typeof l.id === 'string' && l.id && typeof l.name === 'string' && typeof l.unit === 'string' && Number.isSafeInteger(l.amount) && l.amount > 0 && l.amount <= 99999999 && (l.expiry === '' || realDate(l.expiry)));
    return { bad: p.bad === true || !Array.isArray(p.lots) || lots.length !== raw.length, lots };
  }
  const usable = () => { const p = planning(); return view && p && !p.bad ? p : null; };
  function clashOf(lots, rows) {
    const m = new Map();
    [...lots, ...rows].forEach((x) => { if (!m.has(x.name)) m.set(x.name, new Set()); m.get(x.name).add(x.unit); });
    return new Map([...m].filter(([, u]) => u.size > 1).map(([n, u]) => [n, [...u].sort()]));
  }
  const clashText = (c) => [...c].map(([n, u]) => `${n} 단위 ${u.join(', ')} 불일치 확인 필요`);
  function warnsOf(s, clash) {
    const w = [];
    if (s.missing.length) w.push(`배합 누락 주문 ${s.missing.join(', ')}`);
    if (s.overdue.length) w.push(`오늘 전 미완료 주문 ${s.overdue.join(', ')} 계산 제외`);
    if (s.expired) w.push(`만료 재고 ${s.expired}건`);
    if (s.unknown) w.push(`기한 미입력 제외 ${s.unknown}건`);
    return w.concat(clashText(clash));
  }
  const live = (s) => !!s && !!view && s.turn === readTurn && s.rev === view.revision && s.today === view.today && s.local === localDay() && s.day === needDay.value;
  function cell(tag, label, text, cls) { const c = mk(tag, cls || '', text); if (label) c.dataset.label = label; if (tag === 'th') c.scope = 'row'; return c; }
  function table(cols, body, right) {
    const t = mk('table', 'splots-tbl'), h = mk('thead'), r = mk('tr');
    cols.forEach((c, i) => { const th = mk('th', right.includes(i) ? 'splots-n' : '', c); th.scope = 'col'; r.append(th); });
    h.append(r); t.append(h, body);
    return t;
  }
  function opts(sel, list) {
    const key = JSON.stringify(list);
    if (sel.dataset.key === key) return;
    const keep = sel.value;
    sel.replaceChildren(mk('option', '', ''), ...list.map((x) => { const o = mk('option', '', x); o.value = x; return o; }));
    sel.dataset.key = key;
    sel.value = list.includes(keep) ? keep : '';
  }

  const msg = mk('p', 'splots-msg');
  msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.tabIndex = -1;
  function tell(text, err) { msg.textContent = text || ''; msg.classList.toggle('splots-err', !!err && !!text); }
  const badNote = note('데이터 오류로 저장과 계산을 멈췄습니다 기존 장부는 유지됩니다', 'sbo-note splots-bad');
  badNote.setAttribute('role', 'alert'); badNote.hidden = true;
  const lead = mk('div', 'splots-lead');
  lead.append(note('이 PC 전용이며 백업과 타 계정에는 빠집니다'), note('자동 발송과 발주는 없으며 복사해 전달합니다'));

  const hLots = mk('h3', 'splots-h', '보유 재고 목록'); hLots.tabIndex = -1;
  const lotWarn = mk('ul', 'splots-warn'), lotBox = mk('div', 'splots-table');
  const nameIn = field('select'), unitIn = field('select'), amtIn = field('input', 'text'), expIn = field('input', 'date');
  amtIn.inputMode = 'numeric'; amtIn.autocomplete = 'off'; amtIn.spellcheck = false;
  expIn.min = '2000-01-01'; expIn.max = '2099-12-31';
  const [okLab, okBox] = check('현재 재고를 확인했습니다');
  const saveBtn = mkBtn('재고 추가', 'sbo-primary'), stopBtn = mkBtn('취소');
  const fullNote = note('최대 300개 초과', 'sbo-note splots-warnline'); fullNote.hidden = true;
  const fields = mk('div', 'splots-fields');
  fields.append(lab('재료', nameIn), lab('수량', amtIn), lab('단위', unitIn), lab('소비기한', expIn));
  const lotHelp = mk('details', 'splots-more');
  lotHelp.append(mk('summary', '', '더보기'), note('항목별 수동 관리 최대 300개입니다'), note('기한을 비우면 보관량에 남고 부족 계산에서 빠집니다'));
  const form = mk('div', 'splots-form');
  form.append(fields, okLab, fullNote, acts(saveBtn, stopBtn), lotHelp);
  const [goneLab, goneChk] = check('선택한 재고 삭제를 확인했습니다 복구 불가합니다');
  const goneYes = mkBtn('재고 삭제', 'sbo-danger'), goneNo = mkBtn('취소');
  const gonePanel = mk('div', 'sbo-confirm splots-gone');
  gonePanel.setAttribute('role', 'group'); gonePanel.setAttribute('aria-label', '재고 삭제');
  gonePanel.append(goneLab, acts(goneNo, goneYes));

  const needBox = mk('details', 'splots-need'), needSum = mk('summary', 'splots-h', '재료 필요량과 발주'), needBody = mk('div', 'splots-body');
  needBox.open = true;
  const needDay = field('input', 'date'), calcBtn = mkBtn('재료 계산', 'sbo-primary');
  let dayInit = false;
  const pick = mk('div', 'splots-pick'); pick.append(lab('기준 제작일', needDay), calcBtn);
  const needHelp = mk('details', 'splots-more');
  needHelp.append(mk('summary', '', '더보기'), note('오늘부터 기준일 누적 필요량입니다'), note('단위 변환 없고 기한 당일까지 사용합니다'), note('등록 재고는 만료와 미입력 포함입니다'), note('자동 발주 없이 복사해 주문합니다'));
  const planWrap = mk('div', 'splots-plan'), planHead = mk('h4', 'splots-sub', '기간별 재료 필요량');
  planHead.tabIndex = -1; planWrap.hidden = true;
  const planWarn = mk('ul', 'splots-warn'), planBox = mk('div', 'splots-table'), planEnd = mk('p', 'splots-empty');
  const copyBtn = mkBtn('부족분 발주 문구 복사'), copyOut = field('textarea');
  copyOut.classList.add('splots-out'); copyOut.readOnly = true; copyOut.rows = 7; copyOut.hidden = true; copyOut.setAttribute('aria-label', '발주 문구');
  planWrap.append(planHead, planWarn, planBox, planEnd, acts(copyBtn), copyOut);
  needBody.append(pick, needHelp, planWrap);
  needBox.append(needSum, needBody);

  const colA = mk('div', 'splots-col'), colB = mk('div', 'splots-col'), grid = mk('div', 'splots-grid');
  colA.append(hLots, lotWarn, lotBox, form); colB.append(needBox); grid.append(colA, colB);
  pane.append(lead, badNote, msg, grid);

  function clearForm() { editId = ''; editSig = ''; okRev = ''; nameIn.value = ''; unitIn.value = ''; amtIn.value = ''; expIn.value = ''; okBox.checked = false; }
  function rowBtn(id, i) {
    const tr = [...lotBox.querySelectorAll('tr[data-lot]')].find((t) => t.dataset.lot === id);
    return tr ? tr.querySelectorAll('button')[i] : null;
  }
  function focusRow(id, i) { const b = rowBtn(id, i); (b && !b.disabled ? b : hLots).focus(); }
  function startEdit(id) {
    const p = usable(), l = p && p.lots.find((x) => x.id === id);
    if (!l || busy) return;
    editId = id; editSig = sigOfLot(l); pendGone = ''; goneChk.checked = false; tell('');
    nameIn.value = view.ingredients.includes(l.name) ? l.name : '';
    unitIn.value = view.units.includes(l.unit) ? l.unit : '';
    amtIn.value = String(l.amount); expIn.value = l.expiry; okBox.checked = false;
    render(); nameIn.focus();
  }
  function stopEdit() { const id = editId; clearForm(); tell(''); render(); focusRow(id, 0); }
  function askGone(id) { if (busy) return; pendGone = id; goneChk.checked = false; tell(''); render(); goneNo.focus(); }
  function closeGone() { const id = pendGone; pendGone = ''; goneChk.checked = false; render(); focusRow(id, 1); }
  function readLot() {
    const name = nameIn.value, unit = unitIn.value, a = amtIn.value.trim(), ex = expIn.value;
    if (!view.ingredients.includes(name) || !view.units.includes(unit)) return [null, '허용된 재료와 단위를 선택해 주세요', view.ingredients.includes(name) ? unitIn : nameIn];
    if (!/^\d{1,8}$/.test(a) || Number(a) < 1) return [null, '수량은 1부터 99999999 정수입니다', amtIn];
    if ((expIn.validity && expIn.validity.badInput) || (ex && !realDate(ex))) return [null, '올바른 날짜를 입력해 주세요', expIn];
    return [{ id: editId, name, unit, amount: Number(a), expiry: ex }];
  }
  function saveLot() {
    const p = usable();
    if (!p || busy) return;
    if (!editId && p.lots.length >= MAXLOT) { tell('최대 300개 초과', true); return; }
    const [lot, err, at] = readLot();
    if (!lot) { tell(err, true); at.focus(); return; }
    if (!okBox.checked || okRev !== view.revision) { okBox.checked = false; syncSave(); okBox.focus(); return; }
    tell('');
    run({ op: 'saveLot', revision: view.revision, lot }, () => { clearForm(); tell('재고를 저장했습니다'); wantFocus = 'msg'; });
  }
  function removeLot() {
    const id = pendGone;
    if (!usable() || busy || !id || !goneChk.checked || goneRev !== view.revision) return;
    run({ op: 'removeLot', revision: view.revision, id, confirmed: true }, () => {
      if (editId === id) clearForm();
      pendGone = ''; goneChk.checked = false; tell('재고를 삭제했습니다'); wantFocus = 'msg';
    });
  }
  function takePlan(d) {
    const s = view && view.stockPlan && typeof view.stockPlan === 'object' ? view.stockPlan : null;
    if (!s || !Array.isArray(s.rows)) return null;
    const n0 = (x) => Number.isSafeInteger(x) && x >= 0;
    const rows = s.rows.filter((r) => r && typeof r.name === 'string' && typeof r.unit === 'string' && ['need', 'stock', 'used', 'short', 'expired'].every((k) => n0(r[k])) && (r.firstShort === '' || realDate(r.firstShort)));
    if (rows.length !== s.rows.length) return null;
    return { turn: readTurn, rev: view.revision, today: view.today, local: localDay(), day: d, rows, missing: nums(s.missing), overdue: nums(s.overdue), expired: strs(s.expiredIds).length, unknown: strs(s.unknownIds).length };
  }
  function calc() {
    if (!usable() || busy) return;
    const d = needDay.value;
    if (!realDate(d) || d < view.today || d > shiftDay(view.today, 365)) { tell('기준일은 오늘부터 365일 이내로 선택해 주세요', true); needDay.focus(); return; }
    sheet = null; tell('');
    run({ op: 'stockNeeds', revision: view.revision, day: d }, () => { sheet = takePlan(d); if (sheet) wantFocus = 'plan'; else tell(ERR.STORE, true); });
  }
  // 거래처에 보내는 글이라 부족한 재료의 수량과 단위만 담고, 내부 경고는 화면에만 둔다.
  function draft(s) {
    const lines = ['재료 발주 요청'];
    s.rows.filter((r) => r.short > 0).forEach((r) => lines.push(`- ${r.name} ${r.short}${r.unit}`));
    lines.push('', '위 부족 수량 확인 부탁드립니다');
    return lines.join('\n');
  }
  async function copyDraft() {
    const p = usable(), s = live(sheet) ? sheet : null;
    if (!p || !s || busy || !s.rows.some((r) => r.short > 0)) return;
    const text = draft(s);
    copyOut.value = text;
    let done = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) { await navigator.clipboard.writeText(text); done = true; } } catch (e) { done = false; }
    if (disposed || sheet !== s || !live(s)) return;
    if (done) { copyOut.hidden = true; tell('부족한 재료만 담아 발주 문구를 복사했습니다'); msg.focus(); return; }
    copyOut.hidden = false; copyOut.focus(); copyOut.select();
  }
  function syncSave() {
    const p = usable(), full = !!p && !editId && p.lots.length >= MAXLOT;
    if (okBox.checked && (!view || okRev !== view.revision)) okBox.checked = false;
    fullNote.hidden = !full;
    saveBtn.disabled = !p || full || !okBox.checked;
  }
  function drawLots(lots, ok) {
    if (!view) { lotWarn.replaceChildren(); lotBox.replaceChildren(); return; }
    const old = lots.filter((l) => l.expiry && l.expiry < view.today).length, blank = lots.filter((l) => !l.expiry).length;
    const w = clashText(clashOf(lots, []));
    if (old) w.push(`만료 재고 ${old}건`);
    if (blank) w.push(`기한 미입력 제외 ${blank}건`);
    lotWarn.replaceChildren(...w.map((t) => mk('li', '', t)));
    if (!lots.length) { lotBox.replaceChildren(mk('p', 'splots-empty', '등록된 재고가 없습니다')); return; }
    const body = mk('tbody');
    lots.slice().sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.unit.localeCompare(b.unit) || (a.expiry || '9999').localeCompare(b.expiry || '9999')).forEach((l) => {
      const tr = mk('tr', 'splots-row'), gone = !!l.expiry && l.expiry < view.today;
      tr.dataset.lot = l.id;
      tr.classList.toggle('splots-old', gone); tr.classList.toggle('splots-on', l.id === editId);
      const ex = cell('td', '소비기한', l.expiry ? dayText(l.expiry) : '');
      if (gone || !l.expiry) ex.append(mk('span', 'splots-tag', gone ? '기한 경과' : '기한 미입력'));
      const ed = mkBtn('수정'), rm = mkBtn('삭제', 'sbo-danger'), tag = `${l.name} ${fmt(l.amount)}${l.unit}`;
      ed.setAttribute('aria-label', `${tag} 수정`); rm.setAttribute('aria-label', `${tag} 삭제`);
      ed.disabled = !ok; rm.disabled = !ok;
      tap(ed, () => startEdit(l.id)); tap(rm, () => askGone(l.id));
      const act = cell('td', '', null, 'splots-do'); act.append(acts(ed, rm));
      tr.append(cell('th', '', l.name), cell('td', '수량', fmt(l.amount), 'splots-n'), cell('td', '단위', l.unit), ex, act);
      body.append(tr);
      if (pendGone === l.id) { const askRow = mk('tr', 'splots-ask'), td = mk('td'); td.colSpan = 5; td.append(gonePanel); askRow.append(td); body.append(askRow); }
    });
    lotBox.replaceChildren(table(['재료', '수량', '단위', '소비기한', '관리'], body, [1]));
  }
  function drawPlan(lots) {
    planWrap.hidden = !sheet; planWarn.replaceChildren(); planBox.replaceChildren(); planEnd.textContent = '';
    if (!sheet) return;
    const s = sheet, clash = clashOf(lots, s.rows), sure = !s.missing.length && !s.overdue.length && !clash.size;
    planWarn.replaceChildren(...warnsOf(s, clash).map((t) => mk('li', '', t)));
    if (!s.rows.length) { if (sure) planEnd.textContent = '필요한 재료가 없습니다'; return; }
    const body = mk('tbody');
    s.rows.slice().sort((a, b) => (b.short > 0) - (a.short > 0) || (a.firstShort || '9').localeCompare(b.firstShort || '9') || a.name.localeCompare(b.name, 'ko')).forEach((r) => {
      const unsure = !sure && r.short === 0 && (s.missing.length > 0 || clash.has(r.name));
      const tr = mk('tr', r.short > 0 ? 'splots-short' : '');
      tr.append(cell('th', '', r.name), cell('td', '단위', r.unit), cell('td', '필요량', fmt(r.need), 'splots-n'), cell('td', '등록 재고', fmt(r.stock), 'splots-n'), cell('td', '사용 예정', fmt(r.used), 'splots-n'), cell('td', '구매 필요', unsure ? '확인 필요' : `${fmt(r.short)} ${r.unit}`, 'splots-n splots-buy'), cell('td', '기한 경과', fmt(r.expired), 'splots-n'), cell('td', '첫 부족일', r.firstShort ? dayText(r.firstShort) : ''));
      const need = Number(r.need), used = Number(r.used);
      if (!unsure && need > 0) {
        const bar = mk('meter', 'splots-meter');
        bar.min = 0;
        bar.max = need;
        bar.value = Math.min(used, need);
        bar.setAttribute('aria-label', `${r.name} 사용 예정 ${fmt(r.used)}${r.unit} 부족 ${fmt(r.short)}${r.unit}`);
        tr.querySelector('.splots-buy').append(bar);
      }
      body.append(tr);
    });
    planBox.replaceChildren(table(['재료', '단위', '필요량', '등록 재고', '사용 예정', '구매 필요', '기한 경과', '첫 부족일'], body, [2, 3, 4, 5, 6]));
    if (sure && !s.rows.some((r) => r.short > 0)) planEnd.textContent = '부족한 재료가 없습니다';
  }
  function render() {
    const p = planning(), ready = !!view, ok = ready && !!p && !p.bad;
    badNote.hidden = !ready || ok;
    opts(nameIn, ready ? view.ingredients : []); opts(unitIn, ready ? view.units : []);
    const lots = p ? p.lots : [];
    if (editId) { const cur = lots.find((l) => l.id === editId); if (!cur || sigOfLot(cur) !== editSig) clearForm(); }
    if (pendGone && (!ok || !lots.some((l) => l.id === pendGone))) { pendGone = ''; goneChk.checked = false; }
    // 장부 판이 바뀌면 삭제 확인을 다시 받는다.
    if (goneChk.checked && (!ready || goneRev !== view.revision)) goneChk.checked = false;
    drawLots(lots, ok);
    [nameIn, amtIn, unitIn, expIn, okBox, needDay, calcBtn, goneChk].forEach((n) => { n.disabled = !ok; });
    goneNo.disabled = false; goneYes.disabled = !ok || !goneChk.checked;
    form.classList.toggle('splots-edit', !!editId);
    saveBtn.textContent = editId ? '재고 저장' : '재고 추가';
    stopBtn.hidden = !editId; stopBtn.disabled = false;
    syncSave();
    if (ready) { needDay.min = view.today; needDay.max = shiftDay(view.today, 365); if (!dayInit) { dayInit = true; if (!needDay.value) needDay.value = view.today; } }
    if (sheet && (!ok || !live(sheet))) sheet = null;
    drawPlan(lots);
    if (!sheet) { copyOut.value = ''; copyOut.hidden = true; }
    copyOut.disabled = false;
    copyBtn.disabled = !ok || !sheet || !sheet.rows.some((r) => r.short > 0);
    if (wantFocus && !busy) { const w = wantFocus; wantFocus = ''; (w === 'plan' && sheet ? planHead : msg).focus(); }
  }
  function wipe() {
    clearForm(); pendGone = ''; goneChk.checked = false; sheet = null; wantFocus = '';
    needDay.value = ''; dayInit = false; copyOut.value = ''; copyOut.hidden = true; tell('');
    [nameIn, unitIn].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
    [lotWarn, lotBox, planWarn, planBox].forEach((n) => n.replaceChildren());
    planEnd.textContent = ''; planWrap.hidden = true; badNote.hidden = true;
  }

  const touch = (e) => {
    if (e.target === okBox) okRev = okBox.checked && view ? view.revision : '';
    else okBox.checked = false;
    syncSave();
  };
  on(form, 'input', touch); on(form, 'change', touch);
  on(form, 'keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    e.preventDefault();
    if (!saveBtn.disabled) saveLot(); else if (!okBox.disabled) okBox.focus();
  });
  on(goneChk, 'change', () => { goneRev = goneChk.checked && view ? view.revision : ''; goneYes.disabled = !goneChk.checked || !usable(); });
  const dropSheet = () => { if (sheet || !copyOut.hidden) { sheet = null; render(); } };
  on(needDay, 'input', dropSheet); on(needDay, 'change', dropSheet);
  on(needDay, 'keydown', (e) => { if (e.key === 'Enter' && !calcBtn.disabled) { e.preventDefault(); calc(); } });
  on(lotBox, 'keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const b = e.target.closest ? e.target.closest('tr[data-lot] button') : null;
    if (!b) return;
    const rows = [...lotBox.querySelectorAll('tr[data-lot]')], tr = b.closest('tr'), i = [...tr.querySelectorAll('button')].indexOf(b);
    const next = rows[rows.indexOf(tr) + (e.key === 'ArrowDown' ? 1 : -1)], t = next ? next.querySelectorAll('button')[i] : null;
    if (t && !t.disabled) { e.preventDefault(); t.focus(); }
  });
  on(pane, 'keydown', (e) => {
    if (e.key !== 'Escape' || busy) return;
    if (pendGone) { e.preventDefault(); e.stopPropagation(); closeGone(); }
    else if (editId && form.contains(e.target)) { e.preventDefault(); e.stopPropagation(); stopEdit(); }
  });
  tap(saveBtn, saveLot); tap(stopBtn, stopEdit);
  tap(goneYes, removeLot); tap(goneNo, closeGone);
  tap(calcBtn, calc); tap(copyBtn, copyDraft);
  return { render, wipe, open: () => sec.open };
}
