function renderLookup() {
  lookBox.replaceChildren(); forgetBox.replaceChildren();
  const c = looked();
  if (!c || !view) return;
  const past = pastOf(c);
  if (!past.length) {
    // 완료된 이전 사양이 없는 코드는 조회·기존 연결이 안 된다. 미완료 연결만 남은 코드는 강조하고 해제 버튼은 살려 둔다.
    lookBox.append(note(`코드 ${c}와 정확히 일치하는 연결 사양이 없습니다.`, linkedOf(c).length ? 'sbo-warn' : 'sbo-note'));
  } else {
    const head = note(`코드 ${c}와 정확히 일치하는 이전 사양 ${past.length}건입니다. 참고용이며 자동 복사하지 않습니다.`);
    head.id = `${gid}-past`;
    const ul = mk('ul', 'sbo-past'); ul.setAttribute('aria-labelledby', head.id);
    lookPage = Math.min(lookPage, Math.max(0, Math.ceil(past.length / PAGE) - 1));
    const ready = loadReady(c);
    if (pendLoad && (pendLoad.code !== c || pendLoad.ep !== epoch || pendLoad.rev !== view.revision || pendLoad.sig !== sameSig || !ready)) pendLoad = null;
    past.slice(lookPage * PAGE, lookPage * PAGE + PAGE).forEach((o) => {
      const li = mk('li', ''), go = mkBtn('초안에 불러오기');
      go.disabled = !ready;
      tap(go, () => askLoad(o, c));
      li.append(mk('span', '', `제작 번호 ${o.number} ${o.day} ${o.flavor} ${o.size} ${o.count}개 ${o.minutes}분, 레터링 ${o.lettering ? '있음' : '없음'} `), go);
      if (pendLoad && pendLoad.id === o.id) {
        const p = pendLoad;
        li.append(confirmBox(`기존 초안이 바뀝니다 덮어쓸까요? 제작 번호 ${p.number}의 상품 또는 맛, 크기 또는 구분, 수량, 제작분, 레터링 여부만 불러오고 지금 입력란의 내용과 날짜, 시각은 비웁니다. 자동 저장되지 않습니다.`, '기존 초안 덮어쓰기',
          () => doLoad(p), () => { pendLoad = null; renderAll(); }));
      }
      ul.append(li);
    });
    const pg = mk('div', 'sbo-pager');
    pg.append(...pagerBtns(past.length, lookPage, (p) => { lookPage = p; renderAll(); }));
    const tip = editing ? note('수정 중인 주문을 저장하거나 취소한 뒤 불러올 수 있습니다.')
      : ready ? note('조회, 동의 해제나 코드, 회원, 원본 변경 시 내용이 지워집니다', 'sbo-warn') : note('동의한 동일 손님 확인 시에만 기존 연결이 가능합니다');
    lookBox.append(head, note('상품 또는 맛, 크기 또는 구분, 수량, 제작분, 레터링 여부만 불러오며 날짜, 시간, 결제, 옵션, 원문, 실명, 문구는 제외합니다'), note('불러온 초안은 자동 저장되지 않으며 별도 검토 후 저장합니다'), tip, ul, pg);
  }
  if (pendForget === c) {
    forgetBox.append(confirmBox(`코드 ${c}의 연결 ${linkedOf(c).length}건과 동의일을 모두 해제할까요? 제작 기록은 유지되며 되돌릴 수 없습니다.`, '코드 연결 전체 해제',
      () => run({ op: 'forget', revision: view.revision, code: c }, () => {
        clearLink(); dropAdd();
        say('전체 연결을 해제했습니다. 제작 기록은 그대로 남습니다.');
      }),
      () => { pendForget = null; renderAll(); }));
  }
}
// 불러오기는 동의, 본인 확인, 정확한 코드 조회, 기존 연결 방식이 모두 맞고 수정 중이 아닐 때만 된다.
function loadReady(c) {
  return !!view && !editing && linkMode === 'existing' && consentChk.checked && sameChk.checked && codeOk(c)
    && looked() === c && pastOf(c).length > 0 && sigOf(c) === sameSig;
}
// 수정으로 넘어간 폼은 그대로 두고, 불러온 초안만 있으면 입력란과 미리보기를 모두 비운다.
function dropLoaded() {
  if (!loaded) return;
  if (editing) { loaded = null; return; }
  clearForm();
}
// 원본, 회원, 동의, 본인 확인, 코드 가운데 하나라도 바뀌면 불러온 초안을 지우고 이유를 알린다. 다른 주문 저장으로 판만 바뀌면 초안을 지키고 판 번호만 맞춘다.
function checkLoaded() {
  if (!loaded) return;
  if (editing) { loaded = null; return; }
  const src = view ? byId(loaded.id) : null;
  if (!src || loaded.ep !== epoch || !src.done || src.code !== loaded.code
    || !sameSpec(pick(src), loaded.spec) || loaded.sig !== sameSig || !loadReady(loaded.code)) {
    const same = loaded.ep === epoch;
    dropLoaded(); loaded = null;
    if (same) say('선택한 이전 사양이나 동의 상태가 바뀌어 불러온 초안을 비웠습니다. 다시 조회해 주세요.', true);
    return;
  }
  loaded.rev = view.revision;
}
function askLoad(o, c) {
  if (busy) { say(T.busy); return; }
  if (!view || !o.done || !loadReady(c)) return;
  pendLoad = { id: o.id, number: o.number, code: c, rev: view.revision, ep: epoch, sig: sameSig, spec: pick(o) };
  renderAll(); focusConfirm(lookBox);
}
// 확인 뒤 최신 기록을 다시 읽고, 고른 원본이 그대로일 때만 사양 일부를 채운다.
function doLoad(p) {
  pendLoad = null;
  if (busy) { say(T.busy); renderAll(); return; }
  if (!view || p.ep !== epoch || p.rev !== view.revision || p.sig !== sameSig || !loadReady(p.code)) { renderAll(); return; }
  run({ op: 'read' }, () => {
    const o = byId(p.id);
    const ok = p.ep === epoch && view.revision === p.rev && !!o && o.done === true && o.code === p.code && sameSpec(pick(o), p.spec)
      && sameSig === p.sig && loadReady(p.code);
    if (!ok) {
      say('선택한 이전 사양이나 동의 상태가 바뀌어 불러오지 않았습니다. 다시 조회해 주세요.', true, true);
      Promise.resolve().then(focusStatus);
      return;
    }
    clearForm(); priceDesk.forget();
    fill(fFlavor, view.flavors, true); fill(fSize, view.sizes, true);
    fFlavor.value = view.flavors.includes(o.flavor) ? o.flavor : '';
    fSize.value = view.sizes.includes(o.size) ? o.size : '';
    fCount.value = String(o.count); fMin.value = String(o.minutes); fLet.checked = !!o.lettering;
    fDay.value = ''; fTime.value = '';
    loaded = { id: o.id, code: p.code, rev: view.revision, ep: epoch, sig: p.sig, spec: pick(o) };
    secBook.open = true;
    say(`제작 번호 ${o.number}의 상품 또는 맛, 크기 또는 구분, 수량, 제작분, 레터링 여부를 초안에 불러왔습니다. 날짜와 시각은 비웠으니 직접 입력하고 검토 후 저장해 주세요.`);
    Promise.resolve().then(() => { if (!disposed && loaded && !fDay.disabled) fDay.focus(); });
  });
}
function sampleRow(s) {
  const li = mk('li', 'sbo-srow');
  const del = mkBtn('삭제');
  on(del, 'click', () => { if (busy) { say(T.busy); return; } pendSample = s.id; renderAll(); focusConfirm(sampleList); });
  li.append(mk('span', 'sbo-sday', s.day), mk('span', '', `수작업 ${s.before}초`), mk('span', '', `솔리오 ${s.after}초`), del);
  if (pendSample === s.id) {
    li.append(confirmBox(`${s.day} 수작업 ${s.before}초와 솔리오 ${s.after}초 기록을 삭제할까요? 되돌릴 수 없습니다.`, '삭제',
      () => run({ op: 'removeSample', revision: view.revision, id: s.id }, () => say(T.sampleDel)),
      () => { pendSample = null; renderAll(); }));
  }
  return li;
}
function renderCompare() {
  sampleList.replaceChildren(); samplePager.replaceChildren();
  summary.textContent = ''; summary.hidden = !view; sampleEmpty.hidden = true;
  if (!view) return;
  const cur = view.today.slice(0, 7);
  const list = [...new Set([cur, ...view.months.map((m) => m.month)])].sort().reverse();
  if (!list.includes(month)) month = cur;
  fill(monthSel, list, false); monthSel.value = month;
  const m = view.months.find((x) => x.month === month) || {};
  const n = (v) => (Number.isFinite(v) ? v : 0);
  summary.textContent = n(m.pairs) > 0
    ? `제작 ${n(m.orders)}건, 완료 ${n(m.done)}건, 비교 ${n(m.pairs)}건, 수작업 ${n(m.before)}초, 솔리오 ${n(m.after)}초, 절감 ${n(m.saved)}초`
    : `제작 ${n(m.orders)}건, 완료 ${n(m.done)}건, 비교 0건, 절감 미측정`;
  const rows = view.samples.filter((s) => s.day.slice(0, 7) === month).sort((a, b) => b.day.localeCompare(a.day));
  if (!rows.length) { sampleEmpty.textContent = `${month}에 입력한 시간 비교 기록이 없습니다.`; sampleEmpty.hidden = false; return; }
  samplePage = Math.min(samplePage, Math.max(0, Math.ceil(rows.length / PAGE) - 1));
  rows.slice(samplePage * PAGE, samplePage * PAGE + PAGE).forEach((s) => sampleList.append(sampleRow(s)));
  samplePager.append(...pagerBtns(rows.length, samplePage, (p) => { samplePage = p; pendSample = null; renderAll(); }));
}

// 연결 방식, 동의, 코드 조회 영역만 다시 그린다. 코드 입력처럼 자주 바뀌는 곳은 이것만 부른다.
function renderLink() {
  const ready = !!view;
  radios.forEach((r) => { r.checked = r.value === linkMode; r.disabled = !ready || !!editing; });
  consentChk.disabled = !ready || !!editing || linkMode === 'none';
  if (consentChk.disabled) consentChk.checked = false;
  const lk = looked();
  if (sameChk.checked && sigOf(lk) !== sameSig) { sameChk.checked = false; dropAdd(); }
  sameChk.disabled = consentChk.disabled || linkMode !== 'existing' || !pastOf(lk).length;
  if (sameChk.disabled) sameChk.checked = false;
  checkLoaded();
  lookupBtn.disabled = !ready || !codeOk(normCode(codeIn.value));
  forgetBtn.disabled = !ready || !lk || !linkedOf(lk).length;
  renderLookup();
  renderMemo();
}

function renderAll() {
  if (disposed) { dispose(); return; }
  const ready = !!view;
  if (ready) {
    if (!filter.day) filter.day = view.today;
    fill(fFlavor, view.flavors, true); fill(fSize, view.sizes, true);
    if (wantFlavor) {
      // 내 메뉴 이름이 '케이크'로 끝날 수 있으므로 전체 이름을 먼저 찾고, 없을 때만 끝의 '케이크'를 뗀다.
      const full = wantFlavor.replace(/\s+/g, ''), bare = wantFlavor.replace(/\s*케이크$/, '');
      fFlavor.value = view.flavors.find((f) => f.replace(/\s+/g, '') === full) || (view.flavors.includes(bare) ? bare : '');
    }
    if (wantSize) fSize.value = view.sizes.includes(wantSize) ? wantSize : '';
    wantFlavor = ''; wantSize = '';
    dropStaleEdit();
    if (preview && preview.rev !== view.revision) preview = null;
  }
  [todayBtn, dayIn, openBtn, startBtn, pickBtn, fDay, fTime, fFlavor, fSize, fCount, fMin, fLet, prevBtn, codeIn, monthSel, sBefore, sAfter, addSampleBtn].forEach((x) => { x.disabled = !ready; });
  [refreshBtn, statusBtn, newBtn, cancelEditBtn].forEach((x) => { x.disabled = false; });
  cancelEditBtn.hidden = !editing;
  formHead.hidden = !editing;
  formHead.textContent = editing ? `제작 번호 ${editing.number}` : '';
  todayBtn.setAttribute('aria-pressed', String(ready && filter.kind === 'day' && filter.day === view.today));
  openBtn.setAttribute('aria-pressed', String(filter.kind === 'open'));
  startBtn.setAttribute('aria-pressed', String(sort === 'start'));
  pickBtn.setAttribute('aria-pressed', String(sort === 'pickup'));
  if (filter.kind === 'day' && filter.day && dayIn.value !== filter.day) dayIn.value = filter.day;
  renderLink();
  renderList(); renderPreview(); renderCompare(); updateDup();
  priceDesk.render(); dayDesk.render(); renderAsk();
  moneyDesk.render(); closeDesk.render(); workDesk.render(); learnDesk.render();
  growDesks.forEach((d) => d.render()); renderClock();
  if (busy) lockAll();
  else if (backTo) {
    // 완료 상태를 바꾼 행으로 포커스를 돌려놓고, 그 행이 목록에서 빠졌으면 상태 안내로 옮긴다.
    const b = listBox.querySelector(`[data-no="${backTo}"] button`);
    backTo = 0;
    if (b && !b.disabled) b.focus(); else focusStatus();
  }
}

function offerDate(v) {
  const s = String(v || '').trim();
  const m = /^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일$/.exec(s) || /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!m) return '';
  const d = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  return realDate(d) ? d : '';
}
function offerTime(v) {
  const s = String(v || '').replace(/\s+/g, '');
  let m = /^(오전|오후)(\d{1,2})시(?:(\d{1,2})분|(반))?$/.exec(s);
  if (m) {
    let h = +m[2];
    const mi = m[4] ? 30 : +(m[3] || 0);
    if (h < 1 || h > 12 || mi > 59 || (m[1] === '오전' && h === 12)) return '';
    if (m[1] === '오후' && h < 12) h += 12;
    return `${pad(h)}:${pad(mi)}`;
  }
  m = /^(\d{1,2})(?:시(?:(\d{1,2})분)?|:(\d{2}))$/.exec(s);
  if (!m) return '';
  const h = +m[1], mi = +(m[2] || m[3] || 0);
  return (h === 0 || (h >= 13 && h <= 23)) && mi <= 59 ? `${pad(h)}:${pad(mi)}` : '';
}
function offer(fields) {
  if (disposed) { dispose(); return false; }
  if (learnDesk.practicing()) return false;
  if (!fields || typeof fields !== 'object') return false;
  if (busy && busy !== 'read') { say(T.busy); focusStatus(); return false; }
  if (editing) {
    // 다른 주문을 수정하는 중에는 정리 결과로 덮어쓰지 않고, 채우지 못했음을 상태 안내로 보여 준다.
    secBook.open = true; renderAll();
    say('제작표의 다른 주문을 수정하는 중이라 이번 사양을 채우지 않았으니, 수정 중인 주문을 먼저 저장하거나 취소해 주세요.', true); focusStatus();
    return false;
  }
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  clearForm(); clearLink(); priceDesk.forget();
  fDay.value = offerDate(str(fields.date));
  fTime.value = offerTime(str(fields.time));
  wantFlavor = str(fields.flavor).replace(/초코릿/g, '초콜릿');
  wantSize = str(fields.size);
  const c = /^(\d{1,3})\s*개?$/.exec(str(fields.count));
  fCount.value = c && +c[1] >= 1 ? String(+c[1]) : '';
  fLet.checked = fields.lettering === true;
  offered = true;
  secBook.open = true;
  say(T.filled);
  ensureLoad();
  renderAll();
  if (!fDay.disabled) fDay.focus();
  return true;
}
function invalidate() {
  if (disposed) { dispose(); return false; }
  if (!offered) return false;
  dropCode();
  if (!busy || busy === 'read') epoch += 1;
  clearForm(); clearLink();
  say(T.invalid); renderAll();
  return true;
}
function reset() {
  if (disposed) { dispose(); return; }
  epoch += 1;
  wipe(); autoTried = false;
  say(T.fresh); renderAll(); reload();
}

// 미리보기 안의 겹침 확인 체크는 사양 변경이 아니므로 미리보기를 지우지 않는다.
const onForm = (e) => { if (previewBox.contains(e.target)) return; dropCode(); if (preview) { preview = null; renderPreview(); } updateDup(); };
on(form, 'input', onForm); on(form, 'change', onForm);
on(todayBtn, 'click', () => { if (!view) return; filter = { kind: 'day', day: view.today }; listPage = 0; pendDel = null; renderAll(); });
on(dayIn, 'change', () => { if (!realDate(dayIn.value)) return; filter = { kind: 'day', day: dayIn.value }; listPage = 0; pendDel = null; renderAll(); });
on(openBtn, 'click', () => { filter = { kind: 'open', day: filter.day }; listPage = 0; pendDel = null; renderAll(); });
on(startBtn, 'click', () => { sort = 'start'; listPage = 0; renderAll(); });
on(pickBtn, 'click', () => { sort = 'pickup'; listPage = 0; renderAll(); });
on(refreshBtn, 'click', refresh); on(statusBtn, 'click', refresh);
on(prevBtn, 'click', makePreview);
on(cancelEditBtn, 'click', () => { clearForm(); renderAll(); });
on(newBtn, 'click', resetAll);
on(consentChk, 'change', () => { dropAdd(); renderAll(); });
on(sameChk, 'change', () => { sameSig = sameChk.checked ? sigOf(looked()) : ''; dropAdd(); renderAll(); });
function doLookup() {
  const c = normCode(codeIn.value);
  if (!codeOk(c)) { say(ERR.VALUE, true); return; }
  lookup = c; lookPage = 0; pendForget = null; sameChk.checked = false; dropAdd(); resetMemo(); renderAll();
}
on(lookupBtn, 'click', doLookup);
on(codeIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy && view) doLookup(); } });
// 코드 입력은 글자마다 일어나므로 2000건 전체를 다시 그리지 않고 연결 영역과 미리보기만 갱신한다.
on(codeIn, 'input', () => { lookup = ''; pendForget = null; sameChk.checked = false; dropAdd(); renderLink(); renderPreview(); if (busy) lockAll(); });
on(forgetBtn, 'click', () => {
  const c = looked();
  if (!c) return;
  if (busy) { say(T.busy); return; }
  pendForget = c; renderAll(); focusConfirm(forgetBox);
});
// 메모 보기, 저장, 지우기는 지금 조회한 기존 코드에 완료 이력이 있고 동의와 본인 확인이 모두 체크됐을 때만 보낸다.
function memoCode() {
  const c = looked();
  return view && c && pastOf(c).length ? c : '';
}
function resetMemo() { memo = null; memoOk.checked = false; memoSame.checked = false; }
function memoNode(m) {
  const box = mk('div', 'sbo-look');
  if (!m.prefs.length && !m.cauts.length) box.append(note('저장된 메모가 없어요. 손님 동의를 받은 뒤 골라 보세요.'));
  [['선호', MEMO.prefs, m.pick.prefs], ['주의', MEMO.cauts, m.pick.cauts]].forEach(([t, list, set]) => {
    const fs = mk('fieldset', 'sbo-fs');
    fs.append(mk('legend', 'sbo-legend', t));
    list.forEach((v) => {
      const [l, b] = check(v);
      b.checked = set.has(v);
      b.addEventListener('change', () => { if (b.checked) set.add(v); else set.delete(v); });
      fs.append(l);
    });
    box.append(fs);
  });
  box.append(acts(memoSaveBtn));
  return box;
}
// 코드가 바뀌거나 완료 이력이 없거나 동의와 본인 확인 중 하나라도 풀리면 열람한 메모를 바로 지운다.
function renderMemo() {
  const c = memoCode();
  if (!c) { memoOk.checked = false; memoSame.checked = false; }
  if (memo && (memo.code !== c || memo.ep !== epoch || !memoOk.checked || !memoSame.checked)) memo = null;
  const go = !!c && memoOk.checked && memoSame.checked;
  memoOk.disabled = !c; memoSame.disabled = !c;
  memoSeeBtn.disabled = !go; memoDelBtn.disabled = !go; memoSaveBtn.disabled = !go || !memo;
  if (!memo) { memoView.replaceChildren(); return; }
  if (memoView.firstChild !== memo.node) memoView.replaceChildren(memo.node);
  memo.node.querySelectorAll('input').forEach((n) => { n.disabled = false; });
}
function seeMemo() {
  if (busy) { say(T.busy); return; }
  const c = memoCode();
  if (!c || !memoOk.checked || !memoSame.checked) { say('확인과 동의 없이는 저장하거나 볼 수 없어요.', true); return; }
  memo = null;
  run({ op: 'recall', revision: view.revision, code: c, consent: true, same: true }, () => {
    const n = view.serviceNote;
    view.serviceNote = null;
    if (!n) { say(ERR.STORE, true); focusStatus(); return; }
    if (memoCode() !== c || !memoOk.checked || !memoSame.checked) return;
    memo = { code: c, ep: epoch, prefs: n.preferences, cauts: n.cautions, pick: { prefs: new Set(n.preferences), cauts: new Set(n.cautions) } };
    memo.node = memoNode(memo);
    say('');
    Promise.resolve().then(() => { if (!disposed && memo) memoHead.focus(); });
  });
}
// 저장과 지우기 뒤에는 열람 내용과 동의, 본인 확인을 모두 비워 다음에 다시 확인받는다.
function keepMemo(clear) {
  if (busy) { say(T.busy); return; }
  const c = memoCode(), m = memo && memo.code === c ? memo : null;
  if (!c || !memoOk.checked || !memoSame.checked) { say('확인과 동의 없이는 저장하거나 볼 수 없어요.', true); return; }
  if (!clear && !m) return;
  const prefs = clear ? [] : MEMO.prefs.filter((v) => m.pick.prefs.has(v));
  const cauts = clear ? [] : MEMO.cauts.filter((v) => m.pick.cauts.has(v));
  run({ op: 'remember', revision: view.revision, code: c, consent: true, same: true, preferences: prefs, cautions: cauts }, () => {
    resetMemo();
    say(prefs.length || cauts.length ? '메모를 저장했어요.' : '메모를 지웠어요.');
    focusStatus();
  });
}
on(memoOk, 'change', () => renderAll());
on(memoSame, 'change', () => renderAll());
on(memoSeeBtn, 'click', seeMemo);
on(memoSaveBtn, 'click', () => keepMemo(false));
on(memoDelBtn, 'click', () => keepMemo(true));
on(monthSel, 'change', () => { month = monthSel.value; samplePage = 0; pendSample = null; renderAll(); });
on(addSampleBtn, 'click', () => {
  if (!view) return;
  const b = intIn(sBefore.value, 1, 86400), a = intIn(sAfter.value, 1, 86400);
  if (b === null || a === null) { say(ERR.VALUE, true); (b === null ? sBefore : sAfter).focus(); return; }
  run({ op: 'sample', revision: view.revision, before: b, after: a }, () => {
    say(`수작업 ${b}초, 솔리오 ${a}초 기록을 추가했습니다.`);
    sBefore.value = ''; sAfter.value = '';
    month = view.today.slice(0, 7); samplePage = 0;
  });
});
