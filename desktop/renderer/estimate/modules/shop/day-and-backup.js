function createDayDesk() {
  const KIND = { add: '처음 기록', edit: '수정', done: '완료', undo: '미완료로', cancel: '주문 취소', resume: '취소 되돌리기' };
  const MSG = {
    expired: '백업 미리보기를 확인한 지 5분이 지났거나 내용이 변경되어 백업을 다시 불러와야 합니다.',
    notEmpty: '빈 장부가 아니어서 복원할 수 없습니다. 기록이 없는 상태에서 다시 시도합니다.',
    open: '백업 파일(.soliobook)을 열지 못했습니다. 파일, 비밀번호, 같은 SYNK 회원 여부를 확인합니다.',
    rule: '비밀번호는 공백 없이 10~128자로 입력해야 하며 저장할 때는 같은 값을 두 번 입력해 주세요.',
    oldFile: '백업 시점 이후 삭제한 주문과 보낸 견적, 수금, 원가 기록도 돌아오므로 오래된 파일 복원 시 주의합니다.',
    delWarn: '주문을 삭제하면 해당 이력과 연결된 보낸 견적, 수금, 원가 기록까지 모두 함께 삭제됩니다.'
  };
  const LABEL = { start: '시작일 미완료', pickup: '픽업 미완료', late: '이미 픽업 지남', mat: '재료 합계' };
  const LIVE = 5 * 60 * 1000 - 10000;
  let bDay = '', pane = '', bPage = 0, mPage = 0, missPage = 0, hNum = 0, hPage = 0, cPage = 0;
  let rec = null, recTimer = 0, pendRestore = false, focusRec = false;

  const arr = (v) => (Array.isArray(v) ? v : []);
  const fit = (p, n) => Math.min(p, Math.max(0, Math.ceil(n / PAGE) - 1));
  const when = (o) => `${o.day} ${o.time}`;
  const specLine = (s) => `${s.day} ${s.time} ${s.flavor} ${s.size} ${show('count', s.count)}${s.lettering ? ' 레터링 있음' : ''}`;
  const pwOk = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 128 && !/\s/.test(p);
  const pageTo = (set, scope) => (p) => { set(p); renderAll(); const b = scope.querySelector('[aria-current="page"]'); if (b && !b.disabled) b.focus(); };
  const enter = (n, fn) => on(n, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } });
  function pwField() {
    const n = field('input', 'password');
    // 긴 비밀번호가 잘린 채 저장되지 않도록 길이는 pwOk에서만 검사한다.
    n.minLength = 10; n.spellcheck = false;
    n.setAttribute('autocomplete', 'new-password'); n.setAttribute('autocapitalize', 'off'); n.setAttribute('autocorrect', 'off');
    return n;
  }
  function seeOnOpen(d) { on(d, 'toggle', () => { if (d.open && d.scrollIntoView) d.scrollIntoView({ block: 'nearest' }); }); }

  const [secBrief, pBrief] = section('brief', '오늘의 공방');
  secBrief.open = true;
  const bToday = mkBtn('오늘'), bRefresh = mkBtn('현황 새로 고치기');
  const bDayIn = field('input', 'date'); bDayIn.min = '2000-01-01'; bDayIn.max = '2099-12-31';
  const bBar = row(bToday, lab('날짜 선택', bDayIn), bRefresh); bBar.classList.add('sbo-bar');
  const bHead = mk('h4', 'sbo-h', '선택일 요약'); bHead.id = `${gid}-sday-bh`;
  const bClock = note('');
  const bStats = mk('div', 'sday-stats'); bStats.setAttribute('role', 'group'); bStats.setAttribute('aria-labelledby', bHead.id);
  const bPane = mk('div', 'sday-pane'); bPane.id = `${gid}-sday-pane`; bPane.hidden = true;
  const missPager = mk('div', 'sbo-pager'), matPager = mk('div', 'sbo-pager');
  missPager.setAttribute('role', 'group'); missPager.setAttribute('aria-label', '배합 누락');
  matPager.setAttribute('role', 'group'); matPager.setAttribute('aria-label', LABEL.mat);
  const SB = {};
  Object.keys(LABEL).forEach((k) => {
    const b = mkBtn(LABEL[k], 'sday-stat');
    b.setAttribute('aria-controls', bPane.id);
    on(b, 'click', () => {
      pane = pane === k ? '' : k; bPage = 0; mPage = 0; missPage = 0; renderAll();
      if (pane && bPane.scrollIntoView) bPane.scrollIntoView({ block: 'nearest' });
    });
    SB[k] = b; bStats.append(b);
  });
  pBrief.append(bBar, bHead, bClock, bStats, bPane);
  root.insertBefore(secBrief, secBook);

  const [secHist, pHist] = section('history', '변경 이력');
  const hIn = num(1, 999999), hGo = mkBtn('주문별 기록'), hAll = mkBtn('전체 이력');
  const hBar = row(lab('제작 번호', hIn), hGo, hAll); hBar.classList.add('sbo-coderow');
  const hHead = mk('h4', 'sbo-h sday-focus'); hHead.tabIndex = -1; hHead.id = `${gid}-sday-hh`;
  const hActs = acts(); hActs.hidden = true;
  const hAsk = mk('div', 'sbo-look');
  const hList = mk('ul', 'sday-hlist'); hList.setAttribute('aria-labelledby', hHead.id);
  const hPager = mk('div', 'sbo-pager');
  pHist.append(note('이력은 1,000회 한도로 최신 1,000건만 보관합니다.'), note(MSG.delWarn), hBar, hHead, hActs, hAsk, hList, hPager);

  const [secCancel, pCancel] = section('cancelled', '취소한 주문');
  const cHead = mk('p', 'sbo-sumline'); cHead.id = `${gid}-sday-ch`;
  const cList = mk('ul', 'sbo-list'); cList.setAttribute('aria-labelledby', cHead.id);
  const cPager = mk('div', 'sbo-pager');
  pCancel.append(note('주문을 취소하면 연결이 제거되며, 재개해도 기존 연결은 복구되지 않습니다.'), note('주문을 취소해도 손님에게 통지되지 않습니다.'), note(MSG.delWarn), cHead, cList, cPager);

  const [secBackup, pBackup] = section('backup', '제작표 백업과 복구');
  const pw1 = pwField(), pw2 = pwField(), pw3 = pwField();
  const dSave = mkBtn('백업 파일 저장하기', 'sbo-primary'), dOpen = mkBtn('백업 파일 열기', 'sbo-primary');
  const saveGrid = mk('div', 'sbo-grid'); saveGrid.append(lab('비밀번호', pw1), lab('비밀번호 확인', pw2));
  const saveFs = mk('fieldset', 'sbo-fs sday-fs');
  saveFs.append(mk('legend', 'sbo-legend', '솔리오 제작표 백업'), note('현재 제작표를 새 .soliobook 파일로 저장합니다.'), saveGrid, acts(dSave));
  const dEmpty = note('기록이 없는 빈 장부에서만 복원할 수 있습니다.');
  const recBox = mk('div', 'sday-rec'); recBox.hidden = true;
  const openFs = mk('fieldset', 'sbo-fs sday-fs');
  openFs.append(mk('legend', 'sbo-legend', '백업 파일 열기'), dEmpty, lab('비밀번호', pw3), acts(dOpen), recBox);
  pBackup.append(
    note('다른 PC에서도 같은 SYNK 회원 계정으로 복원할 수 있습니다.'), note(MSG.rule), note('비밀번호는 재발급할 수 없으므로 안전하게 보관합니다.'),
    note('포함: 주문, 취소, 이력, 시간 비교, 가격표, 배합, 내 메뉴, 추가 옵션, 보낸 견적, 수금, 원가'), note('제외: 이전 사양 코드, 동의일, 이 PC의 별도 최소 주문시간과 공방 문구 규칙'),
    saveFs, openFs);
  root.append(secHist, secCancel, secBackup);
  [secHist, secCancel, secBackup].forEach(seeOnOpen);
  on(secBackup, 'toggle', () => { if (!secBackup.open) clearPw(); });

  function dropRec() { if (recTimer) clearTimeout(recTimer); recTimer = 0; rec = null; pendRestore = false; focusRec = false; }
  function clearPw() { pw1.value = ''; pw2.value = ''; pw3.value = ''; }
  function setRec(r) {
    const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
    dropRec();
    rec = {
      token: r.token, at: typeof r.at === 'string' ? r.at : '', rev: view.revision, exp: Date.now() + LIVE,
      orders: n(r.orders), cancelled: n(r.cancelled), samples: n(r.samples), rates: n(r.rates), changes: n(r.changes),
      quotes: n(r.quotes), cash: n(r.cash), costs: n(r.costs), labels: n(r.labels)
    };
    recTimer = setTimeout(() => { recTimer = 0; if (!rec || disposed) return; dropRec(); say(MSG.expired, true); renderAll(); }, LIVE);
    focusRec = true;
  }
  function histBtn(o) { const b = mkBtn('변경 이력'); on(b, 'click', () => showHistory(o)); return b; }
  function cancelBtns(o) {
    const r = mkBtn('취소 되돌리기'), d = mkBtn('삭제');
    on(r, 'click', () => { if (busy) { say(T.busy); return; } resumeOrder(o); });
    on(d, 'click', () => { if (busy) { say(T.busy); return; } deleteCancelled(o); });
    return [r, d];
  }
  function itemRow(o, tags, btns) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
    head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', when(o)), mk('span', '', `${o.flavor} ${o.size} ${show('count', o.count)}`));
    const tag = (t, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), t));
    tags.forEach(([t, c]) => tag(t, c));
    if (o.startDay) tag(`제작 시작 ${o.startDay} ${o.startTime}`);
    if (o.lettering) tag(T.letterOn, 'is-strong');
    li.append(head, meta, acts(...btns));
    return li;
  }

  function renderBrief() {
    bPane.replaceChildren();
    const v = view;
    bToday.disabled = bDayIn.disabled = !v;
    bRefresh.disabled = false;
    if (!v) {
      bHead.textContent = '선택일 요약'; bClock.textContent = ''; bClock.hidden = true; bPane.hidden = true;
      Object.keys(SB).forEach((k) => { const b = SB[k]; b.textContent = LABEL[k]; b.disabled = true; b.setAttribute('aria-pressed', 'false'); b.classList.remove('is-alert'); });
      return;
    }
    const day = bDay || v.today;
    if (bDayIn.value !== day) bDayIn.value = day;
    bToday.setAttribute('aria-pressed', String(day === v.today));
    bHead.textContent = `선택일 요약 ${day}`;
    bClock.textContent = `기준 ${v.today} ${v.now || ''}`.trim(); bClock.hidden = false;
    const nowKey = `${v.today} ${v.now || ''}`;
    const todo = arr(v.orders).filter((o) => o && !o.done);
    const byStart = (a, b) => `${a.startDay} ${a.startTime}`.localeCompare(`${b.startDay} ${b.startTime}`) || a.number - b.number;
    const byPick = (a, b) => when(a).localeCompare(when(b)) || a.number - b.number;
    const lists = {
      start: todo.filter((o) => o.startDay === day).sort(byStart),
      pickup: todo.filter((o) => o.day === day).sort(byPick),
      late: todo.filter((o) => when(o) < nowKey).sort(byPick)
    };
    const mat = arr(v.materials).find((m) => m && m.day === day) || null;
    const miss = mat ? arr(mat.missing).filter(Number.isInteger) : [];
    Object.keys(SB).forEach((k) => {
      const b = SB[k];
      b.disabled = false;
      b.textContent = k === 'mat' ? (miss.length ? `${LABEL.mat} 배합 누락 ${miss.length}건` : LABEL.mat) : `${LABEL[k]} ${lists[k].length}건`;
      b.setAttribute('aria-pressed', String(pane === k));
    });
    SB.late.classList.toggle('is-alert', lists.late.length > 0);
    SB.mat.classList.toggle('is-alert', miss.length > 0);
    bPane.hidden = !pane;
    if (!pane) return;
    if (pane === 'mat') {
      const totals = mat ? arr(mat.totals).filter((t) => t && typeof t.name === 'string' && typeof t.unit === 'string' && Number.isFinite(t.amount)) : [];
      bPane.append(mk('h4', 'sbo-h', `작업 시작일 기준 ${day}`), note('현재 배합 기준으로 제작 시작일의 미완료 건만 합산합니다.'));
      if (miss.length) {
        missPage = fit(missPage, miss.length);
        missPager.replaceChildren(...pagerBtns(miss.length, missPage, pageTo((p) => { missPage = p; }, missPager)));
        bPane.append(note(T.missing, 'sbo-warn'),
          note(`배합 누락 ${miss.length}건 제작 번호 ${miss.slice(missPage * PAGE, missPage * PAGE + PAGE).join(', ')}`, 'sbo-warn'), missPager);
      }
      if (!totals.length) return;
      mPage = fit(mPage, totals.length);
      const ul = mk('ul', 'sday-mlist'); ul.setAttribute('aria-label', LABEL.mat);
      totals.slice(mPage * PAGE, mPage * PAGE + PAGE).forEach((t) => {
        const li = mk('li');
        li.append(mk('span', '', t.name), mk('span', 'sday-amt', `${t.amount.toLocaleString('ko-KR')}${t.unit}`));
        ul.append(li);
      });
      matPager.replaceChildren(...pagerBtns(totals.length, mPage, pageTo((p) => { mPage = p; }, matPager)));
      bPane.append(ul, matPager);
      return;
    }
    const list = lists[pane];
    if (!list.length) { bPane.append(note(T.empty)); return; }
    bPage = fit(bPage, list.length);
    const ul = mk('ul', 'sbo-list'); ul.setAttribute('aria-label', SB[pane].textContent);
    list.slice(bPage * PAGE, bPage * PAGE + PAGE).forEach((o) => ul.append(itemRow(o, when(o) < nowKey ? [[LABEL.late, 'is-strong']] : [], [histBtn(o)])));
    const pg = mk('div', 'sbo-pager');
    pg.append(...pagerBtns(list.length, bPage, pageTo((p) => { bPage = p; }, bPane)));
    bPane.append(ul, pg);
  }

  function histRow(c) {
    const li = mk('li', 'sday-hrow'), head = mk('div', 'sbo-head');
    const [d = '', t = ''] = String(c.at || '').split(' ');
    if (hNum) head.append(mk('span', 'sbo-num', `제작 번호 ${c.number}`));
    else { const nb = mkBtn(`제작 번호 ${c.number}`, 'sday-numbtn'); on(nb, 'click', () => showHistory({ number: c.number })); head.append(nb); }
    head.append(mk('span', 'sday-kind', KIND[c.kind]), mk('span', '', `${d} ${t}`.trim()));
    li.append(head);
    const b = c.before && typeof c.before === 'object' ? c.before : null, a = c.after;
    const ch = b ? KEYS.filter((k) => b[k] !== a[k]) : [];
    if (ch.length) {
      const ul = mk('ul', 'sbo-diff');
      ch.forEach((k) => ul.append(mk('li', '', `${F[k]} ${show(k, b[k])} → ${show(k, a[k])}`)));
      li.append(ul);
    } else li.append(mk('p', 'sday-spec', specLine(a)));
    return li;
  }
  function renderHist() {
    hList.replaceChildren(); hPager.replaceChildren(); hActs.replaceChildren(); hActs.hidden = true; hAsk.replaceChildren();
    hIn.disabled = hGo.disabled = !view;
    hAll.disabled = !view || !hNum;
    if (!view) { hHead.textContent = ''; hHead.hidden = true; return; }
    hHead.hidden = false;
    const all = arr(view.changes).filter((c) => c && Number.isInteger(c.number) && Object.hasOwn(KIND, c.kind) && c.after && typeof c.after === 'object');
    const rows = hNum ? all.filter((c) => c.number === hNum) : all;
    hHead.textContent = hNum ? `제작 번호 ${hNum} 주문별 기록 ${rows.length}건` : `전체 이력 ${rows.length}건`;
    const co = hNum ? arr(view.cancelled).find((o) => o && o.number === hNum) : null;
    if (co) {
      hActs.append(...cancelBtns(co)); hActs.hidden = false;
      const box = askAt(co.id, secHist);
      if (box) hAsk.append(box);
    }
    hPage = fit(hPage, rows.length);
    rows.slice(hPage * PAGE, hPage * PAGE + PAGE).forEach((c) => hList.append(histRow(c)));
    hPager.append(...pagerBtns(rows.length, hPage, pageTo((p) => { hPage = p; }, hPager)));
  }

  function renderCancel() {
    cList.replaceChildren(); cPager.replaceChildren();
    cHead.hidden = !view;
    if (!view) { cHead.textContent = ''; return; }
    const list = arr(view.cancelled).filter((o) => o && Number.isInteger(o.number));
    cHead.textContent = `취소한 주문 ${list.length}건`;
    cPage = fit(cPage, list.length);
    list.slice(cPage * PAGE, cPage * PAGE + PAGE).forEach((o) => {
      const li = itemRow(o, [['주문 취소', 'is-strong']], [...cancelBtns(o), moneyBtn(o), histBtn(o)]), box = askAt(o.id, secCancel);
      if (box) li.append(box);
      cList.append(li);
    });
    cPager.append(...pagerBtns(list.length, cPage, pageTo((p) => { cPage = p; }, cPager)));
  }

  function renderRec() {
    recBox.replaceChildren(); recBox.hidden = !rec;
    if (!rec) return;
    const dl = mk('dl', 'sbo-dl');
    [['주문', rec.orders], ['취소', rec.cancelled], ['이력', rec.changes], ['시간 비교', rec.samples], ['가격표', rec.rates],
      ['보낸 견적', rec.quotes], ['수금', rec.cash], ['원가', rec.costs], ['내 메뉴와 추가 옵션', rec.labels]]
      .forEach(([k, v]) => dl.append(mk('dt', '', k), mk('dd', '', `${v}건`)));
    recBox.append(mk('p', 'sbo-h', `복원 전 개수(${rec.orders + rec.cancelled}건)와 저장 시각(${rec.at})을 확인합니다.`), dl);
    if (pendRestore) {
      recBox.append(confirmBox(MSG.oldFile, '제작표 복원하기', doRestore, () => {
        pendRestore = false; renderAll();
        const g = recBox.querySelector('.sday-go'); if (g && !g.disabled) g.focus();
      }));
      return;
    }
    const go = mkBtn('제작표 복원하기', 'sbo-primary sday-go'), stop = mkBtn('취소');
    on(go, 'click', () => { if (busy) { say(T.busy); return; } pendRestore = true; renderAll(); focusConfirm(recBox); });
    on(stop, 'click', () => { dropRec(); renderAll(); if (!pw3.disabled) pw3.focus(); });
    recBox.append(note(MSG.oldFile, 'sbo-warn'), acts(go, stop));
  }
  function renderBackup() {
    if (rec && (!view || rec.rev !== view.revision || view.empty !== true || Date.now() >= rec.exp)) dropRec();
    const ready = !!view, canOpen = ready && view.empty === true;
    pw1.disabled = pw2.disabled = dSave.disabled = !ready;
    pw3.disabled = dOpen.disabled = !canOpen;
    dEmpty.hidden = !ready; dEmpty.className = canOpen ? 'sbo-note' : 'sbo-warn';
    renderRec();
    if (focusRec && rec && !busy) {
      focusRec = false;
      const g = recBox.querySelector('.sday-go');
      if (g) { g.focus({ preventScroll: true }); if (recBox.scrollIntoView) recBox.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function doRestore() {
    if (!view || !rec) return;
    if (busy) { say(T.busy); return; }
    const tk = rec.token, live = rec.rev === view.revision && Date.now() < rec.exp, empty = view.empty === true;
    dropRec();
    if (!live || !empty) { say(empty ? MSG.expired : MSG.notEmpty, true); renderAll(); focusStatus(); return; }
    run({ op: 'restore', revision: view.revision, token: tk }, () => {
      // 복구 전에 쓰던 주문·연결·실측·가격·견적 입력이 복구된 장부에 섞이지 않게 모두 비운다.
      clearForm(); clearLink(); sBefore.value = ''; sAfter.value = '';
      priceDesk.wipe(); wipeDay(); moneyDesk.wipe(); closeDesk.wipe();
      say('백업에서 제작표를 복구했습니다.'); focusStatus();
    });
  }

  function renderDay() { renderBrief(); renderHist(); renderCancel(); renderBackup(); }
  function wipeDay() {
    dropRec();
    bDay = ''; pane = ''; bPage = 0; mPage = 0; missPage = 0; hNum = 0; hPage = 0; cPage = 0;
    [pw1, pw2, pw3, hIn, bDayIn].forEach((n) => { n.value = ''; });
    [bPane, hList, hPager, hActs, cList, cPager, recBox].forEach((n) => n.replaceChildren());
    bPane.hidden = true; hActs.hidden = true; recBox.hidden = true;
  }
  function openDay() { return [secBrief, secHist, secCancel, secBackup].some((d) => d.open); }
  // 백업 미리보기, 복구 확인, 비밀번호 입력이 남아 있으면 자동으로 다시 읽지 않는다.
  function keepDay() { return !!rec || pendRestore || [pw1, pw2, pw3].some((n) => n.value); }
  function showHistory(o) {
    const n = o && Number.isInteger(o.number) ? o.number : 0;
    if (!n) return;
    hNum = n; hIn.value = String(n); hPage = 0;
    secHist.open = true;
    renderAll();
    hHead.focus({ preventScroll: true });
    if (secHist.scrollIntoView) secHist.scrollIntoView({ block: 'start' });
  }
  function pickNum() {
    if (!view) return;
    const n = intIn(hIn.value, 1, 999999);
    if (n === null) { say(ERR.VALUE, true); hIn.focus(); return; }
    hNum = n; hPage = 0; renderAll(); hHead.focus();
  }

  on(bToday, 'click', () => { bDay = ''; bPage = 0; mPage = 0; missPage = 0; renderAll(); });
  on(bDayIn, 'change', () => {
    if (!view || !realDate(bDayIn.value)) return;
    bDay = bDayIn.value === view.today ? '' : bDayIn.value; bPage = 0; mPage = 0; missPage = 0; renderAll();
  });
  on(bRefresh, 'click', refresh);
  on(hGo, 'click', pickNum);
  enter(hIn, pickNum);
  on(hAll, 'click', () => { hNum = 0; hIn.value = ''; hPage = 0; renderAll(); hHead.focus(); });
  on(dSave, 'click', () => {
    const a = pw1.value, b = pw2.value;
    clearPw();
    if (!view) return;
    if (busy) { say(T.busy); return; }
    if (!pwOk(a) || a !== b) { say(MSG.rule, true); pw1.focus(); return; }
    run({ op: 'backup', password: a, revision: view.revision }, () => { say('백업을 저장했습니다.'); focusStatus(); });
  });
  on(dOpen, 'click', () => {
    const p = pw3.value;
    // 이전에 연 백업 토큰과 다른 칸의 비밀번호는 결과와 상관없이 바로 버린다.
    clearPw();
    if (rec) { dropRec(); renderAll(); }
    if (!view) return;
    if (busy) { say(T.busy); return; }
    if (view.empty !== true) { say(MSG.notEmpty, true); focusStatus(); return; }
    if (!pwOk(p)) { say(MSG.rule, true); pw3.focus(); return; }
    dropRec();
    run({ op: 'inspect', password: p, revision: view.revision }, () => {
      const r = view && view.recovery;
      if (!r || typeof r.token !== 'string' || !r.token) { say(MSG.open, true); focusStatus(); return; }
      // 토큰은 rec에만 두어, 취소·만료·변경으로 rec을 지우면 화면 어디에도 남지 않게 한다.
      setRec(r); view.recovery = null; say('');
    });
  });
  on(pw3, 'input', () => { if (rec) { dropRec(); renderAll(); } });
  enter(pw1, () => pw2.focus());
  enter(pw2, () => dSave.click());
  enter(pw3, () => dOpen.click());

  return { render: renderDay, wipe: wipeDay, open: openDay, keep: keepDay, history: showHistory, pw: clearPw };
}
