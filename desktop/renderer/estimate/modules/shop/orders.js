function dropCode() { codeNote.replaceChildren(); codeNote.hidden = true; }
function showCode(c) {
  codeNote.replaceChildren('동의 연결 코드는 다시 표시되지 않을 수 있으니 따로 안전하게 적어 두세요. ', mk('span', 'sbo-code', c));
  codeNote.hidden = false; codeNote.focus();
  if (codeNote.scrollIntoView) codeNote.scrollIntoView({ block: 'nearest' });
}
function clearForm() {
  dropCode();
  [fDay, fTime, fCount, fMin].forEach((n) => { n.value = ''; });
  fFlavor.value = ''; fSize.value = ''; fLet.checked = false;
  editing = null; preview = null; offered = false; wantFlavor = ''; wantSize = ''; loaded = null;
}
function resetChoice() { dropLoaded(); pendLoad = null; linkMode = 'none'; consentChk.checked = false; sameChk.checked = false; sameSig = ''; resetMemo(); }
function clearLink() { resetChoice(); codeIn.value = ''; lookup = ''; pendForget = null; lookPage = 0; }
function dropAdd() { dropCode(); if (preview && preview.mode === 'add') preview = null; }
function readSpec() {
  if (!view) return null;
  const s = { day: fDay.value, time: String(fTime.value).slice(0, 5), flavor: fFlavor.value, size: fSize.value, count: intIn(fCount.value, 1, 999), minutes: intIn(fMin.value, 1, 1440), lettering: !!fLet.checked };
  if (!realDate(s.day) || !isTime(s.time) || !view.flavors.includes(s.flavor) || !view.sizes.includes(s.size) || s.count === null || s.minutes === null) return null;
  return s;
}
function badField() {
  if (!realDate(fDay.value)) return fDay;
  if (!isTime(String(fTime.value).slice(0, 5))) return fTime;
  if (!view || !view.flavors.includes(fFlavor.value)) return fFlavor;
  if (!view.sizes.includes(fSize.value)) return fSize;
  if (intIn(fCount.value, 1, 999) === null) return fCount;
  return intIn(fMin.value, 1, 1440) === null ? fMin : null;
}
function dupOf(s, exceptId) {
  return !!view && view.orders.some((o) => o.id !== exceptId && o.day === s.day && o.flavor === s.flavor && o.size === s.size && o.count === s.count && !!o.lettering === s.lettering);
}
function updateDup() { const s = readSpec(); dupNote.hidden = !(s && dupOf(s, editing ? editing.id : null)); }

function makePreview() {
  if (busy) { say(T.busy); return; }
  if (!view) return;
  const s = readSpec();
  if (!s) { say(ERR.VALUE, true); const bad = badField(); if (bad) bad.focus(); return; }
  if (editing) {
    const o = byId(editing.id);
    if (!o || o.done || !sameSpec(pick(o), editing.base)) {
      clearForm(); renderAll();
      say(!o ? ERR.NOT_FOUND : o.done ? T.noEdit : ERR.STALE, true, !(o && o.done));
      focusStatus(); return;
    }
    const before = editing.base;
    preview = { mode: 'edit', rev: view.revision, id: o.id, number: o.number, spec: s, before, changed: KEYS.filter((k) => before[k] !== s[k]) };
  } else {
    const c = linkMode === 'existing' ? looked() : '';
    // 완료된 이전 사양이 없는 코드는 기존 연결이 안 된다. 새 코드로 바꿔 연결하지 않는다.
    if (linkMode === 'existing' && codeOk(c) && !pastOf(c).length) { say(`코드 ${c}와 정확히 일치하는 연결 사양이 없습니다.`, true); focusStatus(); return; }
    const okLink = linkMode === 'none' || (consentChk.checked && (linkMode === 'new' || (codeOk(c) && sameChk.checked && pastOf(c).length > 0 && sigOf(c) === sameSig)));
    if (!okLink) { say(ERR.CONSENT, true); focusStatus(); return; }
    preview = { mode: 'add', rev: view.revision, spec: s, link: linkMode, code: linkMode === 'existing' ? c : '', consent: linkMode !== 'none' };
  }
  // 바뀐 항목이 없는 수정은 저장할 수 없으므로 겹침 확인도 묻지 않는다.
  preview.overlap = preview.mode === 'edit' && !preview.changed.length ? [] : overlapOf(s, editing ? editing.id : null);
  preview.agreed = false;
  const target = preview.overlap.length ? '.sbo-box' : '.sbo-primary';
  renderAll();
  const b = previewBox.querySelector(target);
  if (b && !b.disabled) b.focus();
}
function savePreview() {
  const p = preview;
  if (!p || !view) return;
  if (busy) { say(T.busy); return; }
  // 미리보기 뒤 사양·연결 설정·대상 기록이 바뀌었으면 저장하지 않고 다시 확인하게 한다.
  const s = readSpec();
  const hit = s ? overlapOf(s, p.mode === 'edit' ? p.id : null) : [];
  let ok = p.rev === view.revision && !!s && sameSpec(s, p.spec) && hit.join() === p.overlap.join() && (!hit.length || p.agreed);
  if (ok && p.mode === 'edit') {
    const o = byId(p.id);
    ok = !!(editing && editing.id === p.id && o && !o.done && sameSpec(pick(o), p.before));
  } else if (ok) {
    ok = !editing && linkMode === p.link && (p.link === 'none' || consentChk.checked)
      && (p.link !== 'existing' || (codeOk(p.code) && looked() === p.code && sameChk.checked && pastOf(p.code).length > 0 && sigOf(p.code) === sameSig));
  }
  if (!ok) { preview = null; renderAll(); say(ERR.STALE, true, true); focusStatus(); return; }
  // 저장을 보낸 값은 사용자가 확인한 기록이므로, 이후 원문이 바뀌어도 지우지 않고 응답도 버리지 않는다.
  preview = null; offered = false;
  if (p.mode === 'edit') {
    run(withHit({ op: 'edit', revision: view.revision, id: p.id, spec: p.spec }, hit), () => {
      clearForm();
      const a = accountOf(p.number);
      say(`제작 번호 ${p.number} 기록을 저장했습니다.${a && a.last && a.stale ? ' ' + T.staleQuote : ''}`);
    });
    return;
  }
  const known = new Set(view.orders.map((o) => o.id));
  run(withHit({ op: 'add', revision: view.revision, spec: p.spec, link: p.link, code: p.code, consent: p.consent }, hit), () => {
    const n = view.orders.find((o) => !known.has(o.id));
    clearForm(); clearLink();
    const msg = n ? [`제작 번호 ${n.number} 기록을 저장했습니다.`] : [];
    const got = n && p.link === 'new' && codeOk(n.code) && n.consented ? n.code : '';
    if (got) msg.push(`제작 번호 ${n.number}에 12자리 코드를 연결했습니다. 동의일 ${n.consented}`);
    say(msg.join(' '));
    if (got) showCode(got);
  });
}
function startEdit(o) {
  if (busy) { say(T.busy); return; }
  if (o.done) { say(T.noEdit); return; }
  clearForm(); resetChoice(); priceDesk.forget();
  editing = { id: o.id, number: o.number, base: pick(o) };
  fDay.value = o.day; fTime.value = o.time; fFlavor.value = o.flavor; fSize.value = o.size;
  fCount.value = String(o.count); fMin.value = String(o.minutes); fLet.checked = !!o.lettering;
  renderAll(); fDay.focus();
}

const nameOf = (o) => `제작 번호 ${o.number} ${o.day} ${o.time} ${o.flavor} ${o.size}`;
const accountOf = (n) => (view ? view.accounts.find((a) => a.number === n) || null : null);
// 견적이나 수금 기록이 있는 주문은 삭제 버튼에서도 함께 지워진다는 사실을 밝힌다.
function delText(o) {
  const a = accountOf(o.number);
  return a && (a.quotes.length || a.cash.length) ? '연결 기록 함께 삭제' : '삭제';
}
function moneyBtn(o) {
  const b = mkBtn(T.money);
  tap(b, () => { if (busy) { say(T.busy); return; } moneyDesk.offer(o); });
  return b;
}
// seen은 사용자가 확인창에서 본 겹침 번호다. 지금 계산한 번호와 다르면 저장하지 않고 다시 확인받는다.
function setDone(id, seen) {
  if (busy) { say(T.busy); return; }
  const o = byId(id);
  if (!o) return;
  const hit = o.done ? overlapOf(o, o.id) : [];
  if (hit.length && (!seen || seen.join() !== hit.join())) {
    pendDel = { id, kind: 'undo' }; renderAll(); focusConfirm(listBox); return;
  }
  run(withHit({ op: 'done', revision: view.revision, id, done: !o.done }, hit), () => {
    if (editing && editing.id === id) clearForm();
    say(`제작 번호 ${o.number} 상태를 ${o.done ? '미완료' : '완료'}로 바꿨습니다.`);
    if (hit.length) focusStatus(); else backTo = o.number;
  });
}
function cancelOrder(id) {
  if (busy) { say(T.busy); return; }
  const o = byId(id);
  if (!o || o.done) {
    pendDel = null; renderAll();
    say(o ? ERR.STALE : ERR.NOT_FOUND, true, true); focusStatus(); return;
  }
  run({ op: 'cancel', id, revision: view.revision }, () => {
    if (editing && editing.id === id) clearForm();
    say(`제작 번호 ${o.number} 상태를 주문 취소로 바꿨습니다.`);
    focusStatus();
  });
}
function openAsk(kind, target) {
  if (disposed || !view) return;
  if (busy) { say(T.busy); return; }
  const o = target ? cancelledOf(target.id) : null;
  if (!o) { ask = null; renderAll(); say(ERR.NOT_FOUND, true, true); focusStatus(); return; }
  const from = root.contains(document.activeElement) ? document.activeElement : null;
  pendDel = null;
  ask = { kind, id: o.id, rev: view.revision, overlap: kind === 'resume' ? overlapOf(o, o.id) : [], from, sec: from ? from.closest('.sbo-sec') : null };
  renderAll();
  const box = root.querySelector('[data-ask]');
  if (box) { focusConfirm(box.parentNode); if (box.scrollIntoView) box.scrollIntoView({ block: 'nearest' }); }
}
function resumeOrder(o) { openAsk('resume', o); }
function deleteCancelled(o) { openAsk('delete', o); }
function closeAsk() {
  const a = ask;
  ask = null; renderAll();
  if (!a) return;
  // 목록을 다시 그리면 눌렀던 버튼이 사라지므로 그 버튼이 있던 구역의 제목으로 돌아간다.
  const back = a.from && a.from.isConnected && !a.from.disabled ? a.from : a.sec && a.sec.querySelector('.sbo-sum');
  if (back) back.focus();
}
function runAsk() {
  const a = ask;
  if (!a || !view) return;
  if (busy) { say(T.busy); return; }
  const o = cancelledOf(a.id);
  const hit = o && a.kind === 'resume' ? overlapOf(o, o.id) : [];
  if (!o || a.rev !== view.revision || hit.join() !== a.overlap.join()) {
    ask = null; renderAll(); say(ERR.STALE, true, true); focusStatus(); return;
  }
  if (a.kind === 'resume') {
    run(withHit({ op: 'resume', id: o.id, revision: view.revision }, hit), () => {
      say(`제작 번호 ${o.number} 상태를 미완료로 바꿨습니다.`); focusStatus();
    });
    return;
  }
  run({ op: 'delete', revision: view.revision, id: o.id, ack: true }, () => {
    say(`제작 번호 ${o.number} 기록을 삭제했습니다.`); focusStatus();
  });
}
// 취소한 주문의 확인창은 버튼을 누른 행 안에 연다. 그 행이 화면에 없을 때만 맨 위 자리에 둔다.
let askPlaced = false;
function askNode() {
  if (!ask || !view) return null;
  const o = cancelledOf(ask.id);
  if (!o || ask.rev !== view.revision) { ask = null; return null; }
  const hit = ask.overlap;
  const box = ask.kind === 'resume'
    ? confirmBox(`${nameOf(o)}. ${hit.length ? overlapText(hit) + ' ' : ''}${T.cancelLink}`,
      hit.length ? T.overlapOk : '취소 되돌리기', runAsk, closeAsk, T.stay)
    : confirmBox(`${nameOf(o)} 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다. ${T.historyDel}`, delText(o), runAsk, closeAsk);
  box.dataset.ask = '1';
  return box;
}
function askAt(id, sec) {
  if (!ask || ask.id !== id || ask.sec !== sec) return null;
  const box = askNode();
  if (box) askPlaced = true;
  return box;
}
function renderAsk() {
  askBox.replaceChildren();
  const box = askPlaced ? null : askNode();
  askPlaced = false;
  if (box) askBox.append(box);
}

function orderRow(o) {
  const li = mk('li', 'sbo-item' + (o.done ? ' is-done' : ''));
  const head = mk('div', 'sbo-head');
  head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', `${o.day} ${o.time}`), mk('span', '', `${o.flavor} ${o.size} ${o.count}개`));
  const meta = mk('div', 'sbo-meta');
  const tag = (t, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), t));
  tag(`제작 시작 ${o.startDay} ${o.startTime}`);
  if (o.startDay === shiftDay(o.day, -1)) tag(T.prevStart, 'is-strong');
  if (o.lettering) tag(T.letterOn, 'is-strong');
  if (o.done) tag('완료');
  if (o.old) tag(T.old);
  const doneB = mkBtn(o.done ? '미완료로 되돌리기' : '완료'), editB = mkBtn('수정'), delB = mkBtn('삭제');
  const cancelB = mkBtn('주문 취소'), quoteB = mkBtn('견적 계산'), histB = mkBtn('변경 이력');
  const pend = (kind) => { if (busy) { say(T.busy); return; } pendDel = { id: o.id, kind }; renderAll(); focusConfirm(listBox); };
  li.dataset.no = String(o.number);
  tap(doneB, () => setDone(o.id));
  tap(editB, () => startEdit(o));
  tap(cancelB, () => pend('cancel'));
  tap(quoteB, () => { if (busy) { say(T.busy); return; } priceDesk.offer(o); });
  tap(histB, () => { if (busy) { say(T.busy); return; } dayDesk.history(o); });
  tap(delB, () => pend('delete'));
  li.append(head, meta, acts(doneB, editB, ...(o.done ? [] : [cancelB]), quoteB, moneyBtn(o), histB, delB));
  if (pendDel && pendDel.id === o.id) {
    const close = () => {
      pendDel = null; renderAll();
      const back = listBox.querySelector(`[data-no="${o.number}"] button`);
      if (back) back.focus();
    };
    if (pendDel.kind === 'undo') {
      const hit = overlapOf(o, o.id);
      li.append(confirmBox(`${nameOf(o)}. ${overlapText(hit)}`, T.overlapOk, () => setDone(o.id, hit), close));
    } else if (pendDel.kind === 'cancel') {
      li.append(confirmBox(`${nameOf(o)}. ${T.cancelLink} ${T.cancelQuiet}`, '주문 취소', () => cancelOrder(o.id), close, T.stay));
    } else {
      li.append(confirmBox(`${nameOf(o)} 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다. ${T.historyDel}`, delText(o),
        () => run({ op: 'delete', revision: view.revision, id: o.id, ack: true }, () => { if (editing && editing.id === o.id) clearForm(); say(`제작 번호 ${o.number} 기록을 삭제했습니다.`); }),
        close));
    }
  }
  return li;
}
function renderList() {
  listBox.replaceChildren(); listPager.replaceChildren();
  emptyNote.hidden = true; oldNote.hidden = true;
  if (!view) return;
  let list = view.orders.filter((o) => (filter.kind === 'open' ? !o.done : o.day === filter.day || o.startDay === filter.day));
  if (sort === 'pickup') list = list.slice().sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`) || a.number - b.number);
  emptyNote.hidden = list.length > 0;
  listPage = Math.min(listPage, Math.max(0, Math.ceil(list.length / PAGE) - 1));
  const part = list.slice(listPage * PAGE, listPage * PAGE + PAGE);
  part.forEach((o) => listBox.append(orderRow(o)));
  oldNote.hidden = !part.some((o) => o.old);
  listPager.append(...pagerBtns(list.length, listPage, (p) => { listPage = p; pendDel = null; renderAll(); }));
}
// 저장 전에 이 PC의 지금 날짜와 시각으로 지난 픽업, 제작 시간 부족, 전날 시작, 옵션 확인을 알린다. 겹침과 중복 안내, 저장 차단은 기존 그대로 둔다.
function preCheck(p) {
  const s = p.spec, box = mk('div', 'sbo-look'), ul = mk('ul', 'sbo-diff');
  const n = pcNow(), now = minuteOf(n.day, n.time), end = minuteOf(s.day, s.time), start = end - s.minutes;
  const at = new Date(start * 60000), day = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
  const menu = view.catalog.find((r) => r.flavor === s.flavor && r.size === s.size);
  let warn = p.overlap.length > 0 || dupOf(s, p.mode === 'edit' ? p.id : null);
  const add = (t, w) => { ul.append(mk('li', w ? 'sbo-warn' : '', t)); if (w) warn = true; };
  if (end <= now) add('픽업 시각이 이미 지났어요. 날짜와 시각을 다시 확인해 주세요.', true);
  else if (start < now) add(`제작 시간 부족이에요. 준비 시간 ${s.minutes}분, 픽업까지 ${end - now}분 남았어요.`, true);
  if (day !== s.day) add(`제작 시작 ${day} ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}, ${T.prevStart}`, false);
  if (!menu) add('가격표에 없는 메뉴라 옵션은 확인할 수 없어요.', true);
  else if (menu.extras.length) add('옵션이 있는 메뉴예요. 옵션은 따로 확인한 뒤 저장해 주세요.', true);
  box.append(mk('h4', 'sbo-h', '저장 전 한 번 더 확인해요'), note('현재 지역 날짜와 시각으로 일정 겹침과 제작 시간 부족을 살펴드려요. 확인 후 저장해 주세요.'));
  if (ul.firstChild) box.append(ul);
  if (!warn) box.append(note('겹치는 일정이나 제작 시간 부족 안내가 없어요.'));
  box.append(note('필수 항목이 비었거나 다른 곳에서 먼저 바뀐 내역은 저장할 수 없어요.'));
  return box;
}
function renderPreview() {
  previewBox.replaceChildren();
  previewBox.hidden = !(preview && view);
  if (previewBox.hidden) return;
  const p = preview, s = p.spec;
  if (p.mode === 'add') {
    previewBox.append(mk('h4', 'sbo-h', T.addTitle), note(T.addGuide));
    const dl = mk('dl', 'sbo-dl');
    KEYS.forEach((k) => dl.append(mk('dt', '', F[k]), mk('dd', '', show(k, s[k]))));
    dl.append(mk('dt', '', '연결 방식'), mk('dd', p.link === 'existing' ? 'sbo-code' : '', LINK[p.link] + (p.link === 'existing' ? ` ${p.code}` : '')));
    previewBox.append(dl);
    if (dupOf(s, null)) previewBox.append(note(T.dup, 'sbo-warn'));
    if (loaded) previewBox.append(note('이전 완료 사양에서 불러온 초안입니다. 날짜, 시각, 옵션은 직접 다시 확인한 뒤 저장해 주세요.', 'sbo-warn'));
    // 같은 기존 코드로 방금 연 단골 메모가 있으면 저장된 항목만 함께 보여 준다.
    if (p.link === 'existing' && memo && memo.code === p.code && memo.ep === epoch && memoOk.checked && memoSame.checked && (memo.prefs.length || memo.cauts.length)) {
      previewBox.append(mk('h4', 'sbo-h', '단골 손님 선호와 주의 메모'));
      if (memo.prefs.length) previewBox.append(note(`선호 ${memo.prefs.join(', ')}`));
      if (memo.cauts.length) previewBox.append(note(`주의 ${memo.cauts.join(', ')}`, 'sbo-warn'));
    }
  } else {
    previewBox.append(mk('h4', 'sbo-h', `제작 번호 ${p.number} 수정 미리보기`), note(T.editGuide));
    const ul = mk('ul', 'sbo-diff');
    p.changed.forEach((k) => ul.append(mk('li', '', `${F[k]} 전 ${show(k, p.before[k])}, 후 ${show(k, s[k])}`)));
    previewBox.append(ul);
    if (dupOf(s, p.id)) previewBox.append(note(T.dup, 'sbo-warn'));
    // 저장하면 최근 보낸 견적과 사양이 달라지는 수정은 저장 전에 미리 알린다.
    const sent = accountOf(p.number);
    if (p.changed.length && sent && sent.last && !sameSpec(sent.last.spec, s)) previewBox.append(note(T.staleQuote, 'sbo-warn'));
  }
  if (s.lettering) previewBox.append(note(T.letterNote));
  previewBox.append(preCheck(p));
  const save = mkBtn('확인하고 저장', 'sbo-primary'), cancel = mkBtn('다시 보기');
  const canSave = () => (p.mode !== 'edit' || p.changed.length > 0) && (!p.overlap.length || p.agreed);
  if (p.overlap.length) {
    const [seenLab, seenChk] = check(T.overlapSeen);
    seenChk.checked = p.agreed;
    seenChk.addEventListener('change', () => { p.agreed = seenChk.checked; save.disabled = !canSave(); });
    previewBox.append(note(overlapText(p.overlap), 'sbo-warn'), seenLab);
  }
  save.disabled = !canSave();
  on(save, 'click', savePreview);
  on(cancel, 'click', () => { preview = null; dropCode(); renderAll(); if (!fDay.disabled) fDay.focus(); });
  previewBox.append(acts(save, cancel));
}
