function createSlotDesk() {
  const BAD = '데이터 오류로 저장과 계산을 멈췄습니다 기존 장부는 유지됩니다';
  const NEED = '영업 시간과 최대 수량을 설정해 주세요';
  const MOVED = '내용이 바뀌었습니다 다시 시도해 주세요';
  const WEEK = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const WHY = {
    closed: '휴무일',
    hours: '제작이나 픽업이 영업 밖',
    past: '제작 시작 경과',
    lead: '최소 준비시간 부족',
    limit: '하루 최대 초과',
    busy: '기존 미완료와 겹침',
    overdue: '이전 미완료로 보류',
    missing: '영업 설정 없음',
    uncertain: '당일 기존 일정 겹침이나 영업 밖 또는 제작 시작 건이 있어 현황 확인 필요'
  };
  const WHY_KEYS = Object.keys(WHY);
  let base = null, offDays = [], result = null, drawn = null, later = null;

  const [sec, pane] = section('sptime', '제작 일정 확인');
  sec.classList.add('sptime');
  root.insertBefore(sec, secBook);

  function live(cls) {
    const p = note('', 'sbo-note sptime-msg' + (cls ? ' ' + cls : ''));
    p.setAttribute('role', 'status');
    p.setAttribute('aria-live', 'polite');
    p.tabIndex = -1;
    return p;
  }
  function group(title, ...kids) {
    const f = mk('fieldset', 'sptime-set');
    f.append(mk('legend', 'sptime-legend', title), ...kids);
    return f;
  }
  function onEnter(n, fn) {
    on(n, 'keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      fn();
    });
  }

  const gate = live('sptime-gate');
  const fold = mk('details', 'sptime-fold');
  const foldSum = mk('summary', 'sptime-sum');
  const foldState = mk('span', 'sptime-state');
  foldSum.append(mk('span', 'sptime-name', '영업 시간과 휴무'), foldState);

  const openIn = field('input', 'time'), closeIn = field('input', 'time'), limitIn = num(1, 9999);
  const weekChecks = WEEK.map((name) => check(name));
  const weekBoxes = weekChecks.map((c) => c[1]);
  const weekGrid = mk('div', 'sptime-week');
  weekGrid.append(...weekChecks.map((c) => c[0]));
  const holIn = field('input', 'date');
  holIn.min = '2000-01-01';
  holIn.max = '2099-12-31';
  const addBtn = mkBtn('휴무일 추가');
  const addRow = mk('div', 'sptime-add');
  addRow.append(lab('날짜 선택', holIn), addBtn);
  const holList = mk('ul', 'sptime-days');
  const saveBtn = mkBtn('영업 설정 저장'), undoBtn = mkBtn('취소');

  const times = mk('div', 'sptime-pair');
  times.append(lab('영업 시작', openIn), lab('영업 종료', closeIn));
  const colA = mk('div', 'sptime-col'), colB = mk('div', 'sptime-col');
  colA.append(
    times,
    note('같은 날 단일 영업 시간만 설정합니다'),
    lab('하루 최대 수량', limitIn),
    note('최대 수량은 픽업일 기준 완료 포함 취소 제외입니다')
  );
  colB.append(
    group('정기 휴무', weekGrid),
    group('임시 휴무일', addRow, holList, note('임시 휴무일은 최대 90일입니다'))
  );
  const setGrid = mk('div', 'sptime-two');
  setGrid.append(colA, colB);
  const setBody = mk('div', 'sptime-body');
  setBody.append(setGrid, note('가게 업무의 영업시간과 같은 값이라 어느 쪽에서 고쳐도 됩니다'), note('이 PC 전용이며 백업과 타 계정에는 빠집니다'), acts(saveBtn, undoBtn));
  fold.append(foldSum, setBody);
  const hMsg = live();

  const qDay = field('input', 'date'), qTime = field('input', 'time'), qCount = num(1, 999), qMin = num(1, 1440);
  qDay.max = '2099-12-31';
  const askForm = mk('div', 'sptime-form');
  askForm.append(lab('픽업 날짜', qDay), lab('픽업 시각', qTime), lab('주문 수량', qCount), lab('총 제작 시간(분)', qMin));
  const askBtn = mkBtn('일정 확인', 'sbo-primary');
  const holdNote = note('', 'sbo-note sptime-msg');
  holdNote.id = `${gid}-sptime-hold`;
  askBtn.setAttribute('aria-describedby', holdNote.id);
  const qMsg = live();

  const verdict = mk('h4', 'sptime-verdict');
  const pickupAt = (day, time) => { const s = mk('span', 'sptime-at'); s.append(mk('span', 'sptime-date', shortDay(day)), ' ', mk('span', 'sptime-hour', time), ' 픽업'); return s; };
  verdict.tabIndex = -1;
  const askLine = mk('p', 'sptime-ask'), usedLine = mk('p', 'sptime-used');
  const facts = mk('div', 'sptime-facts'), alts = mk('div', 'sptime-alts');
  const left = mk('div', 'sptime-col'), right = mk('div', 'sptime-col');
  left.append(verdict, askLine, usedLine, facts, alts);
  const out = field('textarea');
  out.readOnly = true;
  out.classList.add('sptime-out');
  const copyBtn = mkBtn('답장 문구 복사'), copyMsg = live();
  out.setAttribute('aria-label', '답장 문구');
  const outFold = mk('details', 'sptime-more');
  outFold.append(mk('summary', '', '답장 문구'), out);
  right.append(outFold, acts(copyBtn), copyMsg);
  const outBox = mk('div', 'sptime-two sptime-result');
  outBox.hidden = true;
  outBox.append(left, right);

  pane.append(
    gate, fold, hMsg, askForm,
    note('제작 시간은 개당이 아닌 주문 전체 분 기준입니다'),
    acts(askBtn), holdNote, qMsg, outBox,
    note('참고용이며 자동 예약과 발송은 안 합니다')
  );

  function shortDay(day) {
    const [, m, d] = String(day).split('-').map(Number);
    return `${m}월 ${d}일`;
  }
  function longDay(day) {
    const [y, m, d] = String(day).split('-').map(Number);
    return `${y}년 ${m}월 ${d}일 ${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
  }
  function numbers(list) {
    const more = list.length > PAGE ? ` 외 ${list.length - PAGE}건` : '';
    return list.slice(0, PAGE).join(', ') + more;
  }
  function keyOf(h) {
    return JSON.stringify(h
      ? [h.open, h.close, String(h.limit), [...h.closed].sort(), [...h.holidays].sort()]
      : ['', '', '', [], []]);
  }
  const closedDays = () => weekBoxes.map((b, i) => (b.checked ? i : -1)).filter((i) => i >= 0);
  const draftKey = () => JSON.stringify([openIn.value, closeIn.value, limitIn.value.trim(), closedDays(), offDays]);
  const isDirty = () => base !== null && (draftKey() !== base || holIn.value !== '' || !!holIn.validity?.badInput);
  function savedHours() {
    const p = view && view.planning;
    return p && p.bad !== true && p.hours ? p.hours : null;
  }
  function putHours(h) {
    openIn.value = h ? h.open : '';
    closeIn.value = h ? h.close : '';
    limitIn.value = h ? String(h.limit) : '';
    weekBoxes.forEach((b, i) => { b.checked = !!h && h.closed.includes(i); });
    offDays = h ? [...h.holidays].sort() : [];
    holIn.value = '';
    base = keyOf(h);
  }
  function refuse(box, text, target) {
    box.textContent = text;
    if (target && !target.disabled) target.focus();
    return false;
  }
  const idle = () => !busy && !disposed && !!view;

  function addDay() {
    if (!idle()) return false;
    const day = holIn.value;
    if (!realDate(day)) return refuse(hMsg, '올바른 날짜를 입력해 주세요', holIn);
    if (offDays.includes(day)) return refuse(hMsg, '중복된 날짜입니다', holIn);
    if (offDays.length >= 90) return refuse(hMsg, '임시 휴무일 90일 초과', holIn);
    offDays = [...offDays, day].sort();
    holIn.value = '';
    hMsg.textContent = '';
    paint();
    holIn.focus();
    return true;
  }
  function dropDay(day) {
    if (!idle()) return;
    const at = offDays.indexOf(day);
    offDays = offDays.filter((d) => d !== day);
    hMsg.textContent = '';
    paint();
    const rest = holList.querySelectorAll('button');
    const next = rest[Math.min(at, rest.length - 1)] || holIn;
    if (!next.disabled) next.focus();
  }
  function saveHours() {
    if (!idle() || !isDirty()) return;
    if (holIn.validity?.badInput) { refuse(hMsg, '올바른 날짜를 입력해 주세요', holIn); return; }
    if (holIn.value && !addDay()) return;
    const open = openIn.value, close = closeIn.value, limit = intIn(limitIn.value, 1, 9999);
    if (!isTime(open)) { refuse(hMsg, NEED, openIn); return; }
    if (!isTime(close)) { refuse(hMsg, NEED, closeIn); return; }
    if (close <= open) { refuse(hMsg, '종료는 시작보다 늦어야 합니다', closeIn); return; }
    if (limit === null) { refuse(hMsg, '최대 수량은 1부터 9999 정수입니다', limitIn); return; }
    hMsg.textContent = '';
    const hours = { open, close, limit, closed: closedDays(), holidays: offDays.slice() };
    run({ op: 'setHours', revision: view.revision, hours }, () => {
      const h = savedHours();
      putHours(h);
      if (!h) return;
      hMsg.textContent = '영업 설정을 저장했습니다';
      fold.open = false;
      later = () => hMsg.focus();
    });
  }
  function undoHours() {
    if (!idle()) return;
    putHours(savedHours());
    hMsg.textContent = '';
    paint();
    foldSum.focus();
  }

  function readSlot(req) {
    const s = view && view.slot;
    if (!s || typeof s.ok !== 'boolean' || !Array.isArray(s.reasons)) return null;
    if (!s.reasons.every((r) => WHY_KEYS.includes(r)) || s.ok !== (s.reasons.length === 0)) return null;
    const ints = (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []);
    const amount = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
    const slot = {
      ok: s.ok,
      reasons: s.reasons.slice(),
      clashes: ints(s.clashes),
      overdue: ints(s.overdue),
      used: amount(s.used),
      limit: amount(s.limit),
      choices: (Array.isArray(s.choices) ? s.choices : [])
        .filter((c) => c && realDate(c.day) && isTime(c.time) && isTime(c.startTime))
        .slice(0, 3)
        .map((c) => ({ day: c.day, time: c.time, startTime: c.startTime }))
    };
    return { req, slot, turn: readTurn, rev: view.revision, today: view.today, sig: JSON.stringify([req, slot, view.today]) };
  }
  const onHold = (s) => s.reasons.includes('overdue') || s.reasons.includes('uncertain');
  // 문의 수량만으로 하루 최대를 넘으면 어느 날짜로도 받을 수 없다.
  const overMax = ({ req, slot }) => slot.limit > 0 && req.count > slot.limit;
  function replyOf({ req, slot }) {
    const head = `문의하신 ${shortDay(req.day)} ${req.time} 픽업은`;
    if (slot.ok) return `${head} 제작 가능합니다\n확정을 원하시면 답장해 주세요`;
    if (onHold(slot) || slot.reasons.includes('missing')) return '';
    if (overMax({ req, slot })) return `${head} 주문 수량 ${req.count}개가 하루 최대 수량 ${slot.limit}개를 초과하여 접수가 어렵습니다\n수량을 조정해 다시 문의해 주세요`;
    if (!slot.choices.length) return `${head} 접수가 어렵고 일주일 안에 대체 시간이 없습니다\n다른 날짜로 문의해 주세요`;
    const lines = slot.choices.map((c) => `${shortDay(c.day)} ${c.time} 픽업`);
    return `${head} 접수가 어렵습니다\n아래 가능 시간 중 선택해 답장해 주세요\n\n${lines.join('\n')}`;
  }
  function askSlot() {
    if (!idle() || !savedHours() || isDirty()) return;
    const day = qDay.value, time = qTime.value;
    const count = intIn(qCount.value, 1, 999), minutes = intIn(qMin.value, 1, 1440);
    if (!realDate(day)) { refuse(qMsg, '날짜와 시각을 입력해 주세요', qDay); return; }
    if (!isTime(time)) { refuse(qMsg, '날짜와 시각을 입력해 주세요', qTime); return; }
    if (count === null) { refuse(qMsg, '수량은 1부터 999 정수입니다', qCount); return; }
    if (minutes === null) { refuse(qMsg, '제작 시간은 1분부터 1440분입니다', qMin); return; }
    const req = { day, time, count, minutes };
    outFold.open = false;
    result = null;
    qMsg.textContent = '';
    paint();
    run({ op: 'trySlot', revision: view.revision, ...req }, () => {
      result = readSlot(req);
      if (!result) qMsg.textContent = MOVED;
      later = () => (result ? verdict : qMsg).focus();
    });
  }
  function copyReply() {
    if (!idle() || !result || !out.value || isDirty()) return;
    const old = result;
    qMsg.textContent = '';
    copyMsg.textContent = '';
    run({ op: 'trySlot', revision: view.revision, ...old.req }, () => {
      const fresh = readSlot(old.req);
      result = fresh;
      if (fresh && fresh.sig === old.sig) { later = () => sendOut(fresh); return; }
      qMsg.textContent = MOVED;
      later = () => (result ? verdict : qMsg).focus();
    });
  }
  function sendOut(mark) {
    if (result !== mark || !out.value) return;
    const text = out.value;
    const current = () => !disposed && result === mark;
    const done = () => { if (current()) copyMsg.textContent = '답장 문구를 복사했습니다 직접 붙여넣어 보내 주세요'; };
    const manual = () => {
      if (!current()) return;
      let copied = false;
      outFold.open = true;
      out.focus();
      out.select();
      try { copied = document.execCommand('copy') === true; } catch (e) { copied = false; }
      if (copied) done(); else copyMsg.textContent = '답장 문구를 직접 복사해 주세요';
    };
    if (!copyBtn.disabled) copyBtn.focus();
    const clip = navigator.clipboard;
    if (!clip || typeof clip.writeText !== 'function') { manual(); return; }
    try { clip.writeText(text).then(done, manual); } catch (e) { manual(); }
  }

  function drawDays(off) {
    const key = offDays.join();
    if (holList.dataset.key !== key) {
      holList.dataset.key = key;
      holList.replaceChildren(...offDays.map((day) => {
        const li = mk('li', 'sptime-day'), b = mkBtn('휴무일 빼기');
        b.setAttribute('aria-label', `${longDay(day)} 휴무일 빼기`);
        tap(b, () => dropDay(day));
        li.append(mk('span', '', longDay(day)), b);
        return li;
      }));
    }
    holList.hidden = !offDays.length;
    holList.querySelectorAll('button').forEach((b) => { b.disabled = off; });
  }
  function drawResult(off) {
    outBox.hidden = !result;
    if (drawn !== result) {
      drawn = result;
      [verdict, askLine, usedLine, copyMsg].forEach((n) => { n.textContent = ''; });
      facts.replaceChildren();
      alts.replaceChildren();
      out.value = '';
      if (result) {
        const { req, slot } = result;
        verdict.textContent = slot.ok ? '접수 가능' : onHold(slot) ? '현황 확인' : '접수 불가';
        outBox.classList.toggle('sptime-no', !slot.ok && !onHold(slot));
        if (askForm.parentNode && askForm.previousElementSibling !== outBox) askForm.before?.(outBox);
        for (const m of fold.parentNode?.querySelectorAll?.('.sptime-msg') || []) {
          if (m !== gate && m !== holdNote && !outBox.contains(m) && /저장/.test(m.textContent) && !/못|실패|오류/.test(m.textContent)) m.textContent = '';
        }
        globalThis.requestAnimationFrame?.(() => { if (!askForm.contains(document.activeElement)) outBox.scrollIntoView?.({ block: 'nearest' }); });
        askLine.replaceChildren(pickupAt(req.day, req.time), ' ', mk('span', 'sptime-load', `${req.count}개 ${req.minutes}분`));
        usedLine.textContent = `당일 ${slot.used}개 (최대 ${slot.limit}개)`;
        if (slot.reasons.length) {
          const ul = mk('ul', 'sptime-why');
          ul.append(...slot.reasons.map((r) => mk('li', '', WHY[r])));
          facts.append(ul);
        }
        if (slot.clashes.length) facts.append(mk('p', 'sptime-fact', `겹치는 주문 ${numbers(slot.clashes)}`));
        if (slot.overdue.length) facts.append(mk('p', 'sptime-fact', `이전 미완료 ${numbers(slot.overdue)}`));
        if (slot.choices.length) {
          const ol = mk('ol', 'sptime-choices');
          ol.append(...slot.choices.map((c, i) => {
            const li = mk('li', ''), same = i > 0 && slot.choices[i - 1].day === c.day;
            li.append(mk('span', 'sptime-date', same ? '' : shortDay(c.day)), ' ', mk('span', 'sptime-hour', c.time), ' ', mk('span', 'sptime-start', `시작 ${c.startTime}`));
            return li;
          }));
          alts.append(mk('h5', 'sptime-sub', '대체 가능 시간'), ol);
        } else if (!slot.ok && !onHold(slot) && !slot.reasons.includes('missing')) {
          if (overMax(result)) alts.append(mk('p', 'sptime-fact', '주문 수량이 하루 최대 수량을 초과합니다 수량을 조정해 주세요'));
          else alts.append(mk('h5', 'sptime-sub', '대체 가능 시간'), mk('p', 'sptime-fact', '7일 안에 빈 시간이 없습니다'));
        }
        const text = replyOf(result);
        out.value = text;
        out.rows = Math.max(3, text.split('\n').length + 1);
      }
      facts.hidden = !facts.childNodes.length;
      alts.hidden = !alts.childNodes.length;
      right.hidden = !out.value;
    }
    copyBtn.disabled = off || !out.value;
  }
  function paint() {
    const plan = view ? view.planning : null;
    const broken = !!view && (!plan || plan.bad === true);
    const saved = savedHours();
    if (view && keyOf(saved) !== base) {
      const lost = isDirty();
      putHours(saved);
      if (lost) hMsg.textContent = MOVED;
    }
    const dirty = isDirty();
    if (result && (!saved || dirty || result.turn !== readTurn || result.rev !== view.revision || result.today !== view.today)) {
      result = null;
      qMsg.textContent = view && !dirty ? MOVED : '';
    }
    const off = !view || broken || !!busy || disposed;
    [openIn, closeIn, limitIn, holIn, addBtn, undoBtn, qDay, qTime, qCount, qMin, ...weekBoxes].forEach((n) => { n.disabled = off; });
    saveBtn.disabled = off || !dirty;
    undoBtn.hidden = !dirty;
    askBtn.disabled = off || !saved || dirty;
    qDay.min = view ? view.today : '2000-01-01';
    gate.textContent = broken ? BAD : view && !saved ? NEED : '';
    foldState.textContent = saved ? `${saved.open}부터 ${saved.close}까지 최대 ${saved.limit}개` : view && !broken ? WHY.missing : '';
    holdNote.textContent = view && !broken && dirty ? '영업 설정 저장 후 다시 시도해 주세요' : '';
    drawDays(off);
    drawResult(off);
  }
  function render() {
    paint();
    if (!later || busy || disposed) return;
    const next = later;
    later = null;
    next();
  }
  function wipe() {
    later = null;
    result = null;
    putHours(null);
    base = null;
    [qDay, qTime, qCount, qMin].forEach((n) => { n.value = ''; });
    [gate, hMsg, holdNote, qMsg, copyMsg].forEach((n) => { n.textContent = ''; });
    fold.open = false;
    paint();
  }

  const onDraft = () => { hMsg.textContent = ''; paint(); };
  const onAsk = () => { qMsg.textContent = ''; result = null; paint(); };
  [openIn, closeIn, limitIn, holIn].forEach((n) => on(n, 'input', onDraft));
  weekBoxes.forEach((n) => on(n, 'change', onDraft));
  [qDay, qTime, qCount, qMin].forEach((n) => { on(n, 'input', onAsk); onEnter(n, askSlot); });
  [openIn, closeIn, limitIn].forEach((n) => onEnter(n, saveHours));
  onEnter(holIn, addDay);
  on(addBtn, 'click', addDay);
  on(saveBtn, 'click', saveHours);
  on(undoBtn, 'click', undoHours);
  on(askBtn, 'click', askSlot);
  on(copyBtn, 'click', copyReply);

  return {render,wipe,open:()=>sec.open};
}
