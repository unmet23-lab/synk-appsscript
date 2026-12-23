// 답장 말투 고르기: 예시에서 정해진 시작 인사, 요청 표현, 끝인사 종류만 번호로 골라 장부에 저장하고, 누를 때만 지금 답장 초안에 붙인다.
// 예시 원문과 답장 본문은 이 화면에만 두고 보내거나 저장하지 않는다. 직접 고친 답장과 확인이 필요한 답장은 건드리지 않는다.
function createVoiceDesk() {
  const HELLO = ['안녕하세요, 문의 감사합니다.', '반갑습니다, 내용 잘 확인했습니다.', '안녕하세요, 찾아 주셔서 고맙습니다.'];
  const END = ['확인 후 편하실 때 답장 부탁드립니다.', '궁금한 점은 언제든 말씀해 주세요.', '오늘도 편안한 하루 보내세요.'];
  const ASK = ['필요하신 내용을 알려 주시면 확인 후 안내드리겠습니다.', '필요한 내용 알려 주시면 확인하고 안내드릴게요.'];
  // 띄어쓰기를 뺀 어절로 찾는다. 둘 이상 걸리거나 하나도 없으면 애매한 것으로 보고 기본 문구(0)로 둔다.
  const FIND = {
    hello: [['문의감사'], ['반갑습니다', '잘확인했'], ['찾아주셔서']],
    end: [['답장부탁'], ['언제든', '궁금한점'], ['편안한하루', '좋은하루']],
    ask: [['드리겠습니다', '주시길'], ['드릴게요', '할게요', '주면']]
  };
  // 말투를 바꿀 때만 원래 초안의 맨 앞 고정 인사와 맨 끝 고정 인사를 바꾼다. 같은 줄에 이어진 본문, 금액, 질문은 그대로 둔다.
  const HELLO_RE = /^(?:반갑습니다, 내용 잘 확인했습니다\.\s*|(?:안녕하세요|반갑습니다)(?=[.,!\s]|$)[.,!]*\s*)?(?:(?:(?:케이크 )?(?:주문 )?문의(?:해 ?주셔서)? ?감사(?:합니다|드립니다)|찾아 ?주셔서 ?(?:고맙습니다|감사합니다))(?=[.!\s]|$)[.!]*\s*)?/;
  const END_RE = /(^|[.!?\n])\s*((?:(?:감사합니다|고맙습니다|감사드립니다)[.!]?\s*)?(?:오늘도 )?(?:편안한|좋은|즐거운|행복한) 하루 (?:보내세요|되세요)[.!]?|(?:감사합니다|고맙습니다|감사드립니다)[.!]?)$/;
  // 본문이 이미 묻거나 요청하고 있으면 요청 표현을 덧붙이지 않는다.
  const ASKED_RE = /[?？]|(?:알려|말씀해|보내|적어|골라|확인해)\s*주(?:세요|시면|시길|시겠|실)|부탁(?:드|합)/;
  const MSG = {
    lead: '예시에서 인사, 요청 표현만 뽑아 새 답장 초안에 써요.',
    check: '승인한 말투만 따로 저장하고, 원문과 고객 정보는 남기지 않아요.',
    vague: '표현이 애매하면 기본 문구로 보여 드려요.',
    applyNote: '말투 적용을 누를 때만 지금 답장 초안에 붙어요. 본문과 겹치는 요청 문구는 넣지 않고, 직접 고친 답장은 덮지 않아요.',
    keep: '말투 설정은 백업에 포함되지 않고 이 PC의 장부에만 저장돼요. 계정을 바꾸거나 화면을 닫으면 입력만 비워요.',
    picked: '예시에서 말투를 뽑았어요. 확인 후 말투 저장을 눌러 주세요.',
    applied: '말투를 적용했어요.',
    saved: '말투를 저장했어요.',
    cleared: '말투 설정을 해제했어요. 새 답장은 기본 문구 그대로예요.',
    none: '저장한 말투가 없어요. 미리보기 후 말투 저장을 눌러 주세요.',
    unsaved: '저장하지 않은 말투예요. 말투 저장을 누른 뒤 적용해 주세요.',
    noDraft: '지금 주문으로 정리한 초안이 없어 말투를 쓰지 않았어요.',
    review: '확인이 필요한 답장이라 말투를 쓰지 않았어요. 내용을 먼저 확인해 주세요.',
    edited: '직접 고친 답장은 덮어쓰지 않아요. 고친 내용은 그대로 복사해 쓰세요.',
    restored: '원래 답장으로 되돌렸어요.',
    noRestore: '답장을 직접 고쳤거나 주문이 바뀌어 되돌리지 않았어요.',
    moved: '주문이 바뀌어 원래 답장 복원을 닫았어요.',
    empty: '말투 예시를 붙여 넣어 주세요.',
    long: '예시가 6000자를 넘어 읽지 않았어요. 줄여서 넣어 주세요.',
    again: '기록이 바뀌어 미리보기를 비웠어요. 다시 미리보기를 눌러 주세요.'
  };
  const [sec, pane] = section('voice', '답장 말투 고르기');
  sec.classList.add('sgvoice');
  const choice = (list, zero) => {
    const s = field('select');
    [zero, ...list].forEach((t, i) => { const o = mk('option', '', t); o.value = String(i); s.append(o); });
    return s;
  };
  const srcSel = field('select');
  [['ex', '직접 붙여 넣은 예시'], ['draft', '지금 답장 초안']].forEach(([v, t]) => { const o = mk('option', '', t); o.value = v; srcSel.append(o); });
  const ex = field('textarea');
  ex.rows = 4; ex.spellcheck = false; ex.setAttribute('autocomplete', 'off');
  const exLab = lab('말투 예시', ex);
  const helloSel = choice(HELLO, '기본 문구'), askSel = choice(['공손하게', '편하게'], '없음'), endSel = choice(END, '기본 문구');
  const sels = [helloSel, askSel, endSel];
  const lines = mk('p', 'sgvoice-lines'), savedText = note(''), out = note('', 'sbo-note sgvoice-msg');
  const picks = mk('div', 'sgvoice-picks'), sampleBox = mk('div', 'sgvoice-sample');
  out.setAttribute('role', 'status'); out.setAttribute('aria-live', 'polite');
  const viewBtn = mkBtn('미리보기'), saveBtn = mkBtn('말투 저장', 'sbo-primary'), clearBtn = mkBtn('말투 해제');
  const applyBtn = mkBtn('말투 적용', 'sbo-primary'), backBtn = mkBtn('원래 답장 복원');
  picks.append(lab('시작 인사', helloSel), lab('요청 표현', askSel), lab('끝인사', endSel));
  sampleBox.append(mk('p', 'sbo-h', '답장 미리보기'), lines);
  pane.append(note(MSG.lead), lab('예시 가져올 곳', srcSel), exLab, note(MSG.check), acts(viewBtn), picks, sampleBox,
    acts(saveBtn, applyBtn, backBtn, clearBtn), out, savedText, note(MSG.applyNote), note(MSG.keep));
  root.insertBefore(sec, secBook);
  // look은 지금 판본에서 고른 말투 미리보기, applied는 이 화면이 마지막으로 붙인 답장과 그 원래 답장이다.
  let look = null, applied = null;

  const intOk = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
  function saved() {
    const g = view && view.growth && typeof view.growth === 'object' ? view.growth.voice : null;
    if (!g || typeof g !== 'object' || !intOk(g.hello, 3) || !intOk(g.end, 3) || !intOk(g.ask, 2)) return null;
    return { hello: g.hello, end: g.end, ask: g.ask };
  }
  const anyOn = (v) => !!v && !!(v.hello || v.end || v.ask);
  const chosen = () => ({ hello: Number(helloSel.value) || 0, end: Number(endSel.value) || 0, ask: Number(askSel.value) || 0 });
  // 미리보기에서 고른 말투가 저장한 말투와 다르면 저장 전에는 적용하지 않는다.
  const unsaved = () => {
    const c = chosen(), s = saved() || { hello: 0, end: 0, ask: 0 };
    return !!look && (c.hello !== s.hello || c.end !== s.end || c.ask !== s.ask);
  };
  const label = (list, i, zero) => (i ? list[i - 1] : zero);
  function tell(text, err) { out.textContent = text || ''; out.classList.toggle('sbo-warn', !!err); }
  function sniff(text) {
    const flat = String(text).replace(/\s+/g, '');
    const one = (groups) => {
      const hit = groups.map((g, i) => (g.some((w) => flat.includes(w)) ? i + 1 : 0)).filter(Boolean);
      return hit.length === 1 ? hit[0] : 0;
    };
    return { hello: one(FIND.hello), end: one(FIND.end), ask: one(FIND.ask) };
  }
  // 누르는 순간의 답장 상태를 본다. 정리 중이거나 검토, 보류, 편집 보호 중인 답장은 쓰지 않는다.
  function draftWhy() {
    if (!R || !R.draft || !R.result || !S || S.ocrJob || S.orgJob) return MSG.noDraft;
    if (!R.result.hidden && (!R.review.hidden || R.fields.hidden || S.draftWarn || (R.keptBox && !R.keptBox.hidden))) return MSG.review;
    if (R.result.hidden || R.draftBox.hidden || R.draft.readOnly || !R.draft.value.trim()) return MSG.noDraft;
    return '';
  }
  function compose(base, v) {
    let text = base.trim(), lead = '';
    if (v.hello) {
      // 맨 앞 고정 인사만 떼고, 인사와 본문 사이의 띄어쓰기나 줄바꿈은 원래대로 둔다.
      const cut = HELLO_RE.exec(text)[0], gap = /\s+$/.exec(cut);
      lead = HELLO[v.hello - 1] + (!cut ? '\n' : gap ? gap[0] : ' ');
      text = text.slice(cut.length);
    }
    const own = END.find((s) => text.endsWith(s)), hit = own ? null : END_RE.exec(text);
    let tail = own || (hit ? hit[2] : '');
    const body = text.slice(0, text.length - tail.length).trim();
    if (!body) return '';
    const core = v.ask ? body.split('\n').filter((x) => !ASK.includes(x.trim())).join('\n').trim() : body;
    const asks = !!v.ask && !ASKED_RE.test(core);
    if (!asks && !v.end) return lead + text;
    if (v.end) tail = body.includes(END[v.end - 1]) ? '' : END[v.end - 1];
    // 요청 표현은 본문 뒤, 끝인사 앞에 둔다.
    return lead + [asks ? core : body, asks ? ASK[v.ask - 1] : '', tail].filter(Boolean).join('\n');
  }
  function viewNow() {
    if (disposed) return;
    if (busy) { tell(T.busy, true); return; }
    if (!view) return;
    let text = '';
    if (srcSel.value === 'draft') {
      const why = draftWhy();
      if (why) { tell(why, true); return; }
      text = R.draft.value;
    } else {
      text = ex.value;
      if (!text.trim()) { tell(MSG.empty, true); return; }
    }
    if (text.length > LIMIT.text) { tell(MSG.long, true); return; }
    const c = sniff(text);
    helloSel.value = String(c.hello); askSel.value = String(c.ask); endSel.value = String(c.end);
    look = { rev: view.revision };
    tell(c.hello && c.end && c.ask ? MSG.picked : MSG.vague);
    render();
  }
  function save(off) {
    if (disposed) return;
    if (busy) { tell(T.busy, true); return; }
    if (!view) return;
    if (!off && (!look || look.rev !== view.revision)) { look = null; tell(MSG.again, true); render(); return; }
    const c = off ? { hello: 0, end: 0, ask: 0 } : chosen();
    tell('');
    run({ op: 'voice', revision: view.revision, hello: c.hello, end: c.end, ask: c.ask }, () => {
      look = null;
      const s = saved();
      const same = !!s && s.hello === c.hello && s.end === c.end && s.ask === c.ask;
      tell(!same ? ERR.STALE : anyOn(c) ? MSG.saved : MSG.cleared, !same);
    });
  }
  function applyNow() {
    if (disposed) return;
    if (busy) { tell(T.busy, true); return; }
    const v = saved();
    if (unsaved()) { tell(MSG.unsaved, true); return; }
    if (!anyOn(v)) { tell(MSG.none, true); return; }
    const why = draftWhy();
    if (why) { tell(why, true); return; }
    const cur = R.draft.value;
    const mine = !!applied && applied.gen === S.gen && applied.orig === S.draftOrig && cur === applied.text;
    const base = mine ? applied.orig : cur;
    if (base !== S.draftOrig) { applied = null; tell(MSG.edited, true); render(); return; }
    const next = compose(base, v);
    if (!next) { tell(MSG.noDraft, true); return; }
    R.draft.value = next;
    applied = { gen: S.gen, orig: base, text: next };
    tell(MSG.applied); render();
  }
  function restore() {
    if (disposed || !applied) return;
    if (busy) { tell(T.busy, true); return; }
    const ok = !draftWhy() && applied.gen === S.gen && applied.orig === S.draftOrig && R.draft.value === applied.text;
    if (ok) R.draft.value = applied.orig;
    applied = null;
    tell(ok ? MSG.restored : MSG.noRestore, !ok); render();
  }
  function render() {
    const ready = !!view;
    if (look && (!ready || look.rev !== view.revision)) { look = null; if (ready) tell(MSG.again); }
    if (applied && R && R.draft && S && (applied.gen !== S.gen || applied.orig !== S.draftOrig || R.draft.value !== applied.text)) {
      if (applied.gen !== S.gen || applied.orig !== S.draftOrig) tell(MSG.moved);
      applied = null;
    }
    const s = saved(), on1 = anyOn(s);
    if (!look) {
      const z = s || { hello: 0, end: 0, ask: 0 };
      helloSel.value = String(z.hello); askSel.value = String(z.ask); endSel.value = String(z.end);
    }
    const edit = unsaved();
    savedText.textContent = !ready ? '장부를 불러오면 저장한 말투가 보여요.' : edit ? MSG.unsaved : on1 ? '저장한 말투로 새 답장 초안에 쓸 수 있어요.' : '저장한 말투가 없어요. 새 답장은 기본 문구 그대로예요.';
    const c = chosen();
    // 고른 표현만 실제 답장 순서대로 이어 하나의 예문으로 보여 준다.
    lines.textContent = [label(HELLO, c.hello, ''), label(ASK, c.ask, ''), label(END, c.end, '')].filter(Boolean).join('\n') || '기본 문구';
    exLab.hidden = srcSel.value !== 'ex';
    const lock = !!busy || disposed;
    srcSel.disabled = lock;
    sels.forEach((x) => { x.disabled = lock || !ready; });
    viewBtn.disabled = lock || !ready;
    saveBtn.disabled = lock || !ready || !look;
    clearBtn.disabled = lock || !on1;
    applyBtn.disabled = lock || !on1 || edit;
    backBtn.hidden = !applied;
    backBtn.disabled = lock;
  }
  function wipe() {
    ex.value = ''; srcSel.value = 'ex'; look = null; applied = null;
    sels.forEach((x) => { x.value = '0'; });
    lines.replaceChildren(); tell('');
  }
  on(viewBtn, 'click', viewNow);
  on(saveBtn, 'click', () => save(false));
  on(clearBtn, 'click', () => save(true));
  on(applyBtn, 'click', applyNow);
  on(backBtn, 'click', restore);
  on(ex, 'input', () => { if (look) { look = null; render(); } });
  on(srcSel, 'change', () => { look = null; tell(''); render(); });
  sels.forEach((x) => on(x, 'change', () => { look = view ? { rev: view.revision } : null; render(); }));
  // 섹션을 접으면 붙여 넣은 원문과 저장하지 않은 미리보기를 비운다. 이미 붙인 답장의 복원 정보는 남긴다.
  on(sec, 'toggle', () => {
    if (sec.open) return;
    ex.value = ''; srcSel.value = 'ex'; look = null;
    tell(''); render();
  });
  return { render, wipe, open: () => sec.open };
}

function createConfirmDesk() {
  const [sec, pane] = section('spcard', '주문 확인서 발급');
  root.insertBefore(sec, secBook);
  const M = {
    bad: '데이터 오류로 저장과 계산을 멈췄습니다 기존 장부는 유지됩니다',
    lost: '변경으로 미리보기 무효 재확인 필요',
    noQuote: '최신 발송 견적 없음 또는 장부 불일치',
    gone: '취소 무효 주문 발급 불가',
    agree: '대조 확인 체크 필요',
    done: '확인서를 저장했습니다 고객에게 직접 전달해 주세요',
    need: '한 줄 입력 필수',
    noLet: '레터링 없음 입력 불가'
  };
  const CK = [['day', '픽업 날짜'], ['time', '픽업 시각'], ['flavor', '맛'], ['size', '크기'], ['count', '수량'], ['lettering', '레터링']];
  const FOOT = ['날짜와 시각, 디자인과 레터링을 다시 확인해 주세요', '수정은 주문하신 대화창으로 알려 주세요', '변경과 취소는 위 기준에 따릅니다'];
  let sheet = null, wantFocus = '', sheetHead = null, owner = '';

  const wrap = mk('div', 'spcard'), form = mk('div', 'spcard-col'), side = mk('div', 'spcard-col spcard-side');
  const sel = field('select');
  const line = () => { const n = field('input', 'text'); n.autocomplete = 'off'; n.spellcheck = false; n.enterKeyHint = 'done'; return n; };
  const fPlace = line(), fDesign = line(), fPolicy = line(), fLetter = line();
  const FL = [
    ['place', fPlace, 48, '픽업 장소', '장소'],
    ['design', fDesign, 80, '디자인 안내', '디자인'],
    ['policy', fPolicy, 100, '변경 취소 기준', '기준'],
    ['letter', fLetter, 40, '레터링 문구', '레터링']
  ];
  const info = mk('p', 'spcard-info'), guide = mk('p', 'spcard-guide'), errs = mk('ul', 'spcard-errs');
  errs.setAttribute('aria-live', 'polite');
  guide.id = `${gid}-spcard-guide`; fLetter.setAttribute('aria-describedby', guide.id);
  const prevBtn = mkBtn('미리보기'), saveBtn = mkBtn('확인서 저장', 'sbo-primary');
  const help = mk('details', 'spcard-help'), helpList = mk('ul', 'spcard-helplist');
  help.append(mk('summary', '', '더보기'), helpList);
  ['최신 발송 견적만 발급합니다', '수정 시 미리보기를 다시 확인합니다', '확인서에는 현재 내용만 들어가고 비교와 민감 정보는 빠집니다'].forEach((t) => helpList.append(mk('li', '', t)));
  form.append(
    (() => { const n = note('', 'sbo-note spcard-lead'); n.append(mk('span', '', '안내 항목은 한 줄 필수며'), ' ', mk('span', '', '기준은 예외 없어도 직접 적습니다')); return n; })(),
    lab('주문 선택', sel), info,
    ...FL.map((f) => lab(f[3], f[1])), guide, errs,
    acts(prevBtn), help
  );

  const fmt = mk('fieldset', 'spcard-fmt');
  fmt.append(mk('legend', '', '저장 형식'));
  const radios = [['pdf', 'PDF 문서'], ['png', 'PNG 이미지']].map(([v, t], i) => {
    const r = mk('input', 'spcard-radio');
    r.type = 'radio'; r.name = `${gid}-spcard-fmt`; r.value = v; r.checked = i === 0;
    const l = mk('label', 'spcard-opt'); l.append(r, mk('span', '', t)); fmt.append(l);
    on(r, 'change', () => { agree.checked = false; if (msg.textContent === M.done) setMsg(''); render(); });
    return r;
  });
  const [agreeLab, agree] = check('미리보기와 장부 내용을 대조했으며 확인서를 저장합니다');
  agreeLab.classList.add('spcard-agree');
  const msg = mk('p', 'spcard-msg'); msg.setAttribute('role', 'status'); msg.tabIndex = -1;
  const sheetBox = mk('div', 'spcard-sheet'), diffBox = mk('details', 'spcard-diff'), diffList = mk('ul', 'spcard-difflist');
  diffBox.append(mk('summary', '', '최근 장부 수정 비교 (확인서 제외)'), diffList);
  side.append(sheetBox, diffBox, fmt, agreeLab, acts(saveBtn), msg);
  wrap.append(form, side); pane.append(wrap);

  // 서버 판정과 같게 공백도 한 글자로 센다.
  const cnt = (s) => [...String(s)].length;
  const wonOf = (n) => `${n.toLocaleString('ko-KR')}원`;
  const dv = (k, v) => (k === 'lettering' ? (v ? '포함' : '미포함') : k === 'count' ? `${v}개` : String(v));
  const setMsg = (t, bad) => { msg.textContent = t || ''; msg.classList.toggle('spcard-bad', !!bad); };
  function quoteOf(o) {
    const a = view && o ? view.accounts.find((x) => x.number === o.number) : null;
    // 장부와 어긋났거나 무효인 최신 견적은 이전 회차로 대신하지 않고 발급 대상에서 뺀다.
    const q = a && !a.stale ? a.last : null;
    if (!q || typeof q !== 'object' || !Number.isSafeInteger(q.seq) || q.seq < 1 || q.voidAt) return null;
    return q.estimate && Number.isSafeInteger(q.estimate.letters) && q.estimate.letters >= 0 ? q : null;
  }
  const lettersOf = (q) => (q ? q.estimate.letters : null);
  const chosen = () => { const o = view && sel.value ? byId(sel.value) : null; return o && quoteOf(o) ? o : null; };
  function keyNow() {
    const o = chosen(), q = o && quoteOf(o);
    return JSON.stringify([o ? [o.id, o.number, o.day, o.time, o.flavor, o.size, o.count, !!o.lettering] : null, q ? q.seq : 0, fPlace.value, fDesign.value, fPolicy.value, fLetter.value]);
  }
  const planBad = () => !!view && (!view.planning || view.planning.bad === true);
  const sheetOk = () => !!(sheet && view && !planBad() && sheet.turn === readTurn && sheet.rev === view.revision && sheet.today === view.today && sheet.key === keyNow());
  // 레터링은 앞뒤 공백까지 원문 그대로 보낸다.
  const fieldsOf = (o) => ({ place: fPlace.value.trim(), design: fDesign.value.trim(), policy: fPolicy.value.trim(), letter: o && o.lettering ? fLetter.value : '' });

  function takeSheet(cs, number, seq) {
    const str = (x) => typeof x === 'string', won = (x) => Number.isSafeInteger(x) && x >= 0, prim = (x) => ['string', 'number', 'boolean'].includes(typeof x);
    if (!cs || typeof cs !== 'object' || cs.number !== number || cs.seq !== seq) return null;
    const f = cs.fields && typeof cs.fields === 'object' ? cs.fields : null;
    if (!realDate(cs.day) || !isTime(cs.time) || !str(cs.flavor) || !str(cs.size) || !Number.isSafeInteger(cs.count) || cs.count < 1) return null;
    if (typeof cs.lettering !== 'boolean' || !Array.isArray(cs.extras) || !cs.extras.every(str) || !f || !['place', 'design', 'policy', 'letter'].every((k) => str(f[k]))) return null;
    if (!won(cs.total) || !(cs.received === null || won(cs.received)) || !(cs.balance === null || Number.isSafeInteger(cs.balance))) return null;
    const diff = Array.isArray(cs.diff) ? cs.diff.filter((d) => d && CK.some(([k]) => k === d.key) && prim(d.before) && prim(d.after)).map((d) => ({ key: d.key, before: d.before, after: d.after })) : [];
    return {
      number, seq, day: cs.day, time: cs.time, flavor: cs.flavor, size: cs.size, count: cs.count,
      extras: cs.extras.slice(), lettering: cs.lettering,
      fields: { place: f.place, design: f.design, policy: f.policy, letter: f.letter },
      total: cs.total, received: cs.received, balance: cs.received === null ? null : cs.balance, diff
    };
  }

  function fillOrders() {
    const list = view ? view.orders.map((o) => [o, quoteOf(o)]).filter((x) => x[1]).sort((a, b) =>
      (!!a[0].done - !!b[0].done) || `${a[0].day} ${a[0].time}`.localeCompare(`${b[0].day} ${b[0].time}`) || a[0].number - b[0].number) : [];
    if (view && owner && !list.some(([o]) => o.id === owner)) clearFields();
    const sig = JSON.stringify(list.map(([o, q]) => [o.id, o.number, o.day, o.time, !!o.done, q.seq]));
    if (sel.dataset.sig === sig) return list.length;
    const keep = sel.value, first = mk('option', '', '주문 선택');
    first.value = '';
    sel.replaceChildren(first, ...list.map(([o, q]) => {
      const n = mk('option', '', `${o.number}번  견적 회차 ${q.seq}   ${String(o.day).slice(5).replace('-', '/')} ${o.time}${o.done ? ' 완료' : ''}`);
      n.title = `주문 번호 ${o.number} 견적 회차 ${q.seq} (${o.day} ${o.time} 픽업)${o.done ? ' 완료' : ''}`;
      n.value = o.id; return n;
    }));
    sel.dataset.sig = sig;
    sel.value = list.some(([o]) => o.id === keep) ? keep : '';
    if (view && keep && !sel.value) setMsg(cancelledOf(keep) ? M.gone : M.noQuote, true);
    return list.length;
  }

  function validate(o) {
    errs.replaceChildren();
    let first = null;
    FL.forEach(([k, n, max, name, short]) => {
      const v = k === 'letter' ? n.value : n.value.trim();
      let e = '';
      if (k === 'letter' && !o.lettering) e = v ? M.noLet : '';
      else if (!v.trim() || /[\r\n]/.test(n.value)) e = M.need;
      else if ([...v].length > max) e = `글자 초과 (${short} ${max})`;
      else if (k === 'letter' && lettersOf(quoteOf(o)) !== cnt(v)) e = `공백 포함 견적 ${lettersOf(quoteOf(o))}자와 입력 ${cnt(v)}자 불일치 확인 필요`;
      if (e) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid');
      if (!e) return;
      const li = mk('li', '', e === M.noLet ? e : `${name} ${e}`);
      li.dataset.key = k; errs.append(li);
      if (!first) first = n;
    });
    if (first && !first.disabled) first.focus();
    return !first;
  }

  function onEdit(e) {
    const had = !!sheet;
    if (e && e.target && e.target !== sel && e.target.removeAttribute) e.target.removeAttribute('aria-invalid');
    // 고친 칸의 지난 오류만 지워 옛 글자 수 안내가 남지 않게 한다.
    const hit = e ? FL.find((f) => f[1] === e.target) : null;
    if (hit) [...errs.children].forEach((x) => { if (x.dataset.key === hit[0]) x.remove(); });
    sheet = null; agree.checked = false;
    setMsg(had ? M.lost : '', had);
    render();
  }
  FL.forEach(([, n]) => {
    on(n, 'input', onEdit);
    on(n, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doPreview(); } });
  });
  // 입력값은 마지막으로 고른 주문의 것이라 다른 주문으로 넘기지 않는다.
  function clearFields() {
    owner = '';
    FL.forEach(([, n]) => { n.value = ''; n.removeAttribute('aria-invalid'); });
    errs.replaceChildren();
  }
  on(sel, 'change', (e) => {
    if (sel.value && sel.value !== owner) {
      if (owner) clearFields();
      owner = sel.value;
    }
    errs.replaceChildren();
    FL.forEach(([, n]) => n.removeAttribute('aria-invalid'));
    onEdit(e);
  });
  on(agree, 'change', () => { if (msg.textContent === M.agree) setMsg(''); });

  function doPreview() {
    if (!view || disposed) return;
    if (planBad()) { setMsg(M.bad, true); return; }
    if (busy) { say(T.busy); return; }
    const o = chosen(), q = o && quoteOf(o);
    if (!o) { setMsg(sel.value && cancelledOf(sel.value) ? M.gone : M.noQuote, true); if (!sel.disabled) sel.focus(); return; }
    setMsg('');
    if (!validate(o)) return;
    const key = keyNow(), seq = q.seq, number = o.number;
    sheet = null; agree.checked = false;
    run({ op: 'confirmPreview', revision: view.revision, id: o.id, seq, fields: fieldsOf(o) }, () => {
      const got = view ? takeSheet(view.confirmSheet, number, seq) : null;
      if (!got) { setMsg(M.noQuote, true); wantFocus = 'msg'; return; }
      sheet = { ...got, key, turn: readTurn, rev: view.revision, today: view.today };
      wantFocus = 'sheet';
    });
  }

  function doSave() {
    if (!view || disposed) return;
    if (planBad()) { setMsg(M.bad, true); return; }
    if (busy) { say(T.busy); return; }
    if (!sheetOk()) { sheet = null; agree.checked = false; setMsg(M.lost, true); render(); if (!prevBtn.disabled) prevBtn.focus(); return; }
    if (!agree.checked) { setMsg(M.agree, true); agree.focus(); return; }
    const o = chosen(), format = radios[1].checked ? 'png' : 'pdf';
    setMsg('');
    run({ op: 'confirmFile', revision: view.revision, id: o.id, seq: sheet.seq, fields: fieldsOf(o), format, confirmed: true }, () => {
      agree.checked = false;
      if (sheet && view && sheet.rev !== view.revision) sheet = null;
      setMsg(M.done); wantFocus = 'msg';
    });
  }
  tap(prevBtn, doPreview);
  tap(saveBtn, doSave);

  function renderGuide(o) {
    const want = o ? lettersOf(quoteOf(o)) : null, got = cnt(fLetter.value);
    guide.classList.remove('spcard-warn');
    if (!o) guide.textContent = '';
    else if (!o.lettering) guide.textContent = '레터링 없음은 비움';
    else if (want === null) guide.textContent = '';
    else if (got && !fLetter.value.trim()) { guide.textContent = `레터링 문구 ${M.need}`; guide.classList.add('spcard-warn'); }
    else if (want === got) guide.textContent = `공백 포함 견적 ${want}자와 입력 ${got}자 일치`;
    else { guide.textContent = `공백 포함 견적 ${want}자와 입력 ${got}자 불일치 확인 필요`; guide.classList.add('spcard-warn'); }
  }

  function renderSheet() {
    sheetBox.replaceChildren(); diffList.replaceChildren(); sheetHead = null;
    diffBox.hidden = !sheet;
    if (!sheet) { sheetBox.append(mk('p', 'spcard-empty', '확인서에는 현재 내용만 들어가고 비교와 민감 정보는 빠집니다')); return; }
    const c = sheet, doc = mk('div', 'spcard-doc');
    sheetHead = mk('h3', 'spcard-title', '주문 확인서');
    sheetHead.tabIndex = -1; sheetHead.id = `${gid}-spcard-doc`;
    doc.setAttribute('role', 'group'); doc.setAttribute('aria-labelledby', sheetHead.id);
    const grp = (rows) => {
      const dl = mk('dl', 'spcard-dl');
      rows.forEach(([t, v, x]) => { const r = mk('div', x || ''); r.append(mk('dt', '', t), mk('dd', '', v)); dl.append(r); });
      return dl;
    };
    const bal = c.balance === null ? '미확인' : c.balance < 0 ? `${wonOf(-c.balance)} 초과` : wonOf(c.balance);
    doc.append(
      sheetHead,
      grp([['주문 번호', c.number], ['견적 회차', c.seq], ['픽업 날짜', c.day], ['픽업 시각', c.time]]),
      grp([['맛', c.flavor], ['크기', c.size], ['수량', `${c.count}개`], ['추가 구성', c.extras.length ? c.extras.join(', ') : '추가 구성 없음'],
        ['레터링', c.lettering ? '포함' : '미포함'], ...(c.lettering ? [['레터링 문구', c.fields.letter, 'spcard-let']] : [])]),
      grp([['픽업 장소', c.fields.place], ['디자인 안내', c.fields.design], ['변경 취소 기준', c.fields.policy]]),
      grp([['총 금액', wonOf(c.total), 'spcard-sum'], ['입금 확인액', c.received === null ? '미확인' : wonOf(c.received)], ['잔액', bal, 'spcard-sum']])
    );
    const foot = mk('div', 'spcard-foot');
    foot.append(mk('h4', '', '이용 안내'), ...FOOT.map((t) => mk('p', '', t)));
    doc.append(foot); sheetBox.append(doc);
    if (!c.diff.length) diffList.append(mk('li', 'spcard-none', '수정 없음'));
    c.diff.forEach((d) => {
      const li = mk('li', '');
      li.append(mk('span', 'spcard-dk', CK.find(([k]) => k === d.key)[1]), mk('span', '', `이전 ${dv(d.key, d.before)}`), mk('span', '', `현재 ${dv(d.key, d.after)}`));
      diffList.append(li);
    });
    if (wantFocus === 'sheet') diffBox.open = c.diff.length > 0;
  }

  function render() {
    const ready = !!view, bad = planBad(), n = fillOrders();
    if (sheet && !sheetOk()) { sheet = null; agree.checked = false; if (ready) setMsg(M.lost, true); }
    if (bad) { if (msg.textContent !== M.bad) setMsg(M.bad, true); } else if (msg.textContent === M.bad) setMsg('');
    const o = chosen();
    info.replaceChildren(...(!ready || !o ? (ready && !n ? [M.noQuote] : []) : [['맛', o.flavor], ['크기', o.size], ['수량', `${o.count}개`], ['레터링', o.lettering ? '포함' : '미포함']].flatMap(([t, v], i) => { const s = mk('span', 'spcard-kv'); s.append(mk('span', 'spcard-k', t), ` ${v}`); return i ? [' ', s] : [s]; })));
    sel.disabled = !ready;
    [fPlace, fDesign, fPolicy].forEach((x) => { x.disabled = !ready; });
    fLetter.disabled = !ready || !!(o && !o.lettering && !fLetter.value && document.activeElement !== fLetter);
    radios.forEach((r) => { r.disabled = !ready; });
    prevBtn.disabled = !ready || bad || !o;
    if (!sheet) agree.checked = false;
    agree.disabled = !sheet; saveBtn.disabled = !sheet;
    if (!ready) errs.replaceChildren();
    renderGuide(o); renderSheet();
    if (wantFocus && !busy) {
      const t = wantFocus === 'sheet' ? sheetHead : msg;
      wantFocus = '';
      if (t && t.isConnected && !t.hidden) t.focus();
    }
  }

  function wipe() {
    sheet = null; wantFocus = ''; sheetHead = null; owner = '';
    sel.replaceChildren(); delete sel.dataset.sig; sel.value = '';
    FL.forEach(([, n]) => { n.value = ''; n.removeAttribute('aria-invalid'); });
    radios[0].checked = true; radios[1].checked = false; agree.checked = false;
    errs.replaceChildren(); setMsg(''); info.textContent = ''; guide.textContent = '';
    sheetBox.replaceChildren(); diffList.replaceChildren(); diffBox.hidden = true; diffBox.open = false;
  }
  /* 누락 보고
   - 확정 문구에 없는 표기는 기존 어휘 조합으로만 썼습니다: 주문 선택 항목 '주문 번호 N 견적 회차 S (날짜 시각 픽업)'와 끝의 '완료', 선택 주문 요약 '맛 크기 수량 N개 레터링 포함/미포함', 금액 단위 '원', 초과 입금 잔액 'N원 초과', 글자 초과 '(장소 48)'처럼 해당 칸만 표기.
   - 미리보기 빈 자리와 최신 발송 견적이 하나도 없을 때는 확정 도움말과 오류 문구를 그대로 다시 썼습니다.
   - 최신 회차와 레터링 글자수는 view.accounts[].last의 seq와 estimate.letters에서 읽습니다. last가 없거나 voidAt이 있거나 계정이 stale이면 발급 대상에서 뺍니다. 글자수는 앞뒤 공백까지 포함한 입력 원문 그대로 세고, 공백뿐이거나 견적과 다르면 미리보기를 막습니다. 최종 판정은 서버가 합니다. */
  return {render,wipe,open:()=>sec.open};
}
