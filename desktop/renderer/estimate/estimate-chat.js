(() => {
  'use strict';

  const LIMIT = { text: 6000, rule: 500, bytes: 8 * 1024 * 1024 };
  const FIELDS = [
    ['date', '날짜'], ['time', '픽업 시각'], ['flavor', '케이크 종류'],
    ['size', '크기'], ['count', '수량'], ['lettering', '레터링 문구']
  ];
  const T = {
    lead: '외부 채널 연동 없이 PC에서만 처리합니다. 복사한 글이나 캡처 한 장을 직접 넣어 정리하세요. 초안, 원문, 이미지, 손님 이름은 저장하지 않습니다.',
    reading: 'PC에서 글자를 읽는 중입니다.',
    ocrCheck: '글자를 다 읽었습니다. 확인 후 정리를 눌러야 정리됩니다.',
    hasText: '입력칸에 이전 주문 글이 있어 캡처를 받지 않았습니다. 새 주문을 눌러 비운 뒤 넣어 주세요.',
    pasteHere: '캡처는 손님 주문 입력칸에 붙여넣거나 캡처 1장 선택으로만 넣을 수 있습니다.',
    reviewed: '6항목을 정리했습니다. 검토가 필요해 답장 초안은 만들지 않았습니다.',
    noDraft: '6항목을 정리했습니다. 이번에는 답장 초안이 없습니다.',
    staleLoaded: '기준이 바뀌어 이전 결과와 편집을 닫고 새로 불러왔습니다. 새 기준을 직접 확인한 뒤 다시 진행해 주세요.',
    draftKeep: '직접 고친 초안이 지워집니다. 필요하면 초안 복사로 보관한 뒤 같은 버튼을 한 번 더 눌러 주세요.',
    ocrWarn: '오인식이 있을 수 있습니다. 읽은 글을 확인하고 고친 뒤 정리해 주세요.',
    organizing: '주문을 정리하는 중입니다.',
    organized: '6항목과 빠진 내용, 확인할 점, 초안을 정리했습니다.',
    review: '아래 내용을 확인한 뒤 다시 정리해 주세요.',
    money: '금액은 임의로 계산하지 않습니다. 예약, 발송, 장부 연동 없이 초안만 돕습니다.',
    noAuto: '손님 말이나 AI 결과로 공방 기준이 자동 저장되지 않습니다.',
    saved: '숫자 기준(준비 시간, 무료 글자 수)만 저장했습니다.',
    file: 'PNG나 JPEG 한 장만 넣을 수 있습니다. 크기나 용량 제한을 넘으면 줄여서 넣어 주세요.',
    ocrNo: '이 PC는 한국어 글자 읽기를 지원하지 않습니다. 주문 글을 직접 붙여넣어 주세요.',
    busy: '처리 시간이 넘었거나 요청이 겹쳤습니다. 잠시 후 다시 시도해 주세요.',
    stale: '계정이나 창이 바뀌었거나 늦은 결과, 오래된 수정이라 차단했습니다.',
    conflict: '기존 사업계획서 기준과 다릅니다. 적용을 멈췄으니 확인 후 선택해 주세요.',
    unknown: '예상하지 못한 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.',
    unavailable: '저장된 기준을 읽지 못했습니다. 다시 불러오기 전까지 기준은 고칠 수 없지만 주문 정리는 할 수 있습니다.',
    tooLong: '주문 글이 6000자를 넘어 정리할 수 없습니다. 잘라내지 않으니 줄여서 넣어 주세요.',
    pasteLong: '붙여넣으면 글자 수 제한을 넘어서 받지 않았습니다. 잘라내지 않으니 나눠서 넣어 주세요.',
    ruleLong: '기준 문장이 500자를 넘습니다. 직접 쓴 기준만 짧게 넣어 주세요.',
    late: '입력이 바뀌어 늦게 온 결과는 넣지 않았습니다.',
    onceOff: '주문이 바뀌어 이번만 적용을 풀었습니다. 편집 중인 숫자는 그대로 둡니다.',
    numBad: '숫자 칸을 확인해 주세요. 준비 시간은 1에서 720, 무료 글자 수는 0에서 50 사이 정수이고 빈칸은 기준 해제입니다.'
  };
  const CODE = { STALE: 'stale', TIMEOUT: 'busy', BUSY: 'busy', OCR_UNSUPPORTED: 'ocrNo', FILE: 'file', CONFLICT: 'conflict' };

  const S = {
    gen: 0, suggestGen: 0, rules: null, unavailable: false, once: null, image: null,
    fromOcr: false, organized: false, draftOrig: '', draftWarn: null, ocrJob: null, orgJob: null, ruleJob: null
  };
  let api = null;
  let R = null;
  let observer = null;
  let disposed = false;

  const len = (s) => s.length;

  function el(tag, cls, text, attrs) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]);
    return n;
  }
  const btn = (text, cls) => el('button', 'scx-btn' + (cls ? ' ' + cls : ''), text, { type: 'button' });
  function row(...kids) { const r = el('div', 'scx-row'); r.append(...kids); return r; }
  function labeled(text, control) { const l = el('label', null, text); l.append(control); return l; }
  function secure(n) {
    n.spellcheck = false;
    n.setAttribute('autocomplete', 'off');
    n.setAttribute('autocorrect', 'off');
    n.setAttribute('autocapitalize', 'off');
    return n;
  }
  function numInput(id) {
    return secure(el('input', null, null, { id, type: 'text', inputmode: 'numeric', 'aria-describedby': 'scx-explain' }));
  }

  function build() {
    const r = {};
    r.root = el('details', 'scx', null, { id: 'scx-tool' });
    const head = el('summary');
    head.append(el('span', 'scx-title', '카톡과 인스타 주문 정리'), el('span', 'scx-badge', '메일 연결 없이 사용 가능'));
    r.status = el('p', 'scx-status', null, { role: 'status', 'aria-live': 'polite' });
    r.alert = el('p', 'scx-warn scx-err', null, { role: 'alert' });

    r.order = el('section', 'scx-panel', null, { 'aria-labelledby': 'scx-order-h' });
    r.text = secure(el('textarea', null, null, { id: 'scx-text', rows: '6', 'aria-labelledby': 'scx-order-h', 'aria-describedby': 'scx-count' }));
    r.text.placeholder = "예) 12/20 오후 3시, 생크림 1호 1개, 문구 '축하해' 가능할까요?";
    r.count = el('p', 'scx-meta', null, { id: 'scx-count' });
    r.ocrNote = el('p', 'scx-warn', T.ocrWarn);
    r.imageInfo = el('p', 'scx-meta');
    r.file = el('input', null, null, { type: 'file', accept: 'image/png,image/jpeg', hidden: '', tabindex: '-1', 'aria-hidden': 'true' });
    r.pick = btn('캡처 1장 선택');
    r.read = btn('글자 읽기');
    r.go = btn('확인 후 정리', 'is-main');
    r.reset = btn('새 주문');
    r.onceText = el('p');
    r.onceOff = btn('이번만 해제');
    r.onceBox = el('div', 'scx-warn');
    r.onceBox.append(r.onceText, row(r.onceOff));
    r.order.append(el('h3', null, '손님 주문 입력', { id: 'scx-order-h' }), r.text, r.count, r.ocrNote,
      row(r.pick, r.read), r.imageInfo, r.onceBox, row(r.go, r.reset), r.file);

    r.out = el('section', 'scx-panel', null, { 'aria-labelledby': 'scx-out-h' });
    r.empty = el('p', 'scx-meta', '주문 글을 넣고 확인 후 정리를 누르면 6항목과 답장 초안이 여기에 나옵니다.');
    r.fields = el('dl', 'scx-fields');
    r.review = el('p', 'scx-warn', T.review);
    r.summary = el('p', 'scx-summary');
    r.draft = secure(el('textarea', null, null, { id: 'scx-draft', rows: '6' }));
    r.copy = btn('초안 복사', 'is-main');
    r.fromEdit = btn('고친 부분으로 기준 제안');
    r.draftBox = el('div', 'scx-result');
    r.draftBox.append(labeled('답장 초안', r.draft), el('p', 'scx-meta', '빠진 항목만 묻는 초안입니다. 고친 뒤 복사해 쓰세요.'), row(r.copy, r.fromEdit));
    r.result = el('div', 'scx-result');
    r.result.append(r.fields, r.review, r.summary, r.draftBox);
    r.out.append(el('h3', null, '정리 결과', { id: 'scx-out-h' }), r.empty, r.result, el('p', 'scx-meta', T.money));

    r.rules = el('details', 'scx-rules');
    r.ruleSum = el('span', 'scx-meta');
    const rs = el('summary', null, '내 공방 기준');
    rs.append(r.ruleSum);
    r.reload = btn('다시 불러오기');
    r.unavail = el('div', 'scx-warn scx-err');
    r.unavail.append(el('p', null, T.unavailable), row(r.reload));
    r.edit = btn('수정');
    r.undo = btn('되돌리기');
    r.del = btn('삭제', 'is-danger');
    r.delYes = btn('정말 삭제', 'is-danger');
    r.delNo = btn('그만두기');
    r.confirm = el('div', 'scx-warn scx-err');
    r.confirm.append(el('p', null, '저장한 기준과 이전본을 모두 지웁니다. 되돌릴 수 없습니다.'), row(r.delYes, r.delNo));
    r.ruleText = secure(el('textarea', null, null, { id: 'scx-rule-text', rows: '3' }));
    r.ruleText.placeholder = '예) 최소 2일 전 예약, 레터링 10자까지 무료';
    r.suggest = btn('제안 미리보기');
    r.lead = numInput('scx-lead');
    r.free = numInput('scx-free');
    r.explain = el('p', 'scx-meta', null, { id: 'scx-explain' });
    r.once = btn('이번만 적용');
    r.save = btn('다음에도 기억', 'is-main');
    r.cancel = btn('취소');
    const nums = el('div', 'scx-nums');
    nums.append(labeled('최소 준비 시간 (1~720시간)', r.lead), labeled('무료 레터링 글자 수 (0~50자)', r.free));
    r.editor = el('div', 'scx-editor');
    r.editor.append(labeled('직접 쓴 기준 문장 (500자까지)', r.ruleText), row(r.suggest), nums, r.explain, row(r.save, r.once, r.cancel));
    const rb = el('div', 'scx-rules-body');
    r.ruleStatus = el('p', 'scx-status', null, { role: 'status', 'aria-live': 'polite' });
    r.ruleAlert = el('p', 'scx-warn scx-err', null, { role: 'alert' });
    rb.append(r.unavail, row(r.edit, r.undo, r.del), r.confirm, r.editor, r.ruleStatus, r.ruleAlert, el('p', 'scx-meta', T.noAuto));
    r.rules.append(rs, rb);

    const grid = el('div', 'scx-grid');
    grid.append(r.order, r.out);
    const body = el('div', 'scx-body');
    body.append(el('p', 'scx-lead', T.lead), r.status, r.alert, grid, r.rules);
    r.root.append(head, body);

    for (const n of [r.ocrNote, r.imageInfo, r.onceBox, r.result, r.review, r.draftBox, r.unavail, r.confirm, r.editor]) n.hidden = true;
    return r;
  }

  function on(node, type, fn) {
    node.addEventListener(type, (e) => {
      try {
        const p = fn(e);
        if (p && typeof p.catch === 'function') p.catch(oops);
      } catch (err) {
        oops();
      }
    });
  }
  function oops() {
    if (disposed) return;
    alertMsg(T.unknown);
    try { sync(); } catch (e) { /* 화면 복구 실패는 무시 */ }
  }
  function put(top, near, m, at) {
    if (disposed) return;
    const to = at ? near : top;
    (at ? top : near).textContent = '';
    to.textContent = m || '';
    if (at && m && R.rules.contains(document.activeElement)) to.scrollIntoView({ block: 'nearest' });
  }
  const say = (m, at) => put(R.status, R.ruleStatus, m, at);
  const alertMsg = (m, at) => put(R.alert, R.ruleAlert, m, at);

  async function call(name, input) {
    try {
      const r = await api.action(name, input);
      if (r && r.ok === true) return { ok: true, data: r.data || {} };
      const code = r && typeof r.code === 'string' ? r.code : 'ERROR';
      const msg = r && typeof r.message === 'string' && r.message.trim() ? r.message : T[CODE[code]] || T.unknown;
      return { ok: false, code, message: msg };
    } catch (e) {
      return { ok: false, code: 'ERROR', message: T.unknown };
    }
  }

  function hoursText(h) {
    if (h % 24 === 0) return `${h / 24}일(${h}시간)`;
    return h > 24 ? `${h}시간(약 ${Math.round((h / 24) * 10) / 10}일)` : `${h}시간`;
  }
  function describe(r) {
    const parts = [];
    if (r.leadHours != null) parts.push(`최소 ${hoursText(r.leadHours)} 전 예약`);
    if (r.freeLetters != null) parts.push(r.freeLetters === 0 ? '레터링 무료 없음' : `레터링 ${r.freeLetters}자까지 무료`);
    return parts.join(', ') || '아직 저장한 기준이 없습니다';
  }
  function parseNum(v, min, max) {
    const s = v.trim();
    if (!s) return null;
    if (!/^\d{1,4}$/.test(s)) return undefined;
    const n = Number(s);
    return n >= min && n <= max ? n : undefined;
  }
  const asNum = (v) => (Number.isInteger(v) ? v : null);
  const canEdit = () => !!S.rules && !S.unavailable;

  function explain() {
    const lead = parseNum(R.lead.value, 1, 720);
    const free = parseNum(R.free.value, 0, 50);
    const a = lead === undefined ? '준비 시간은 1에서 720 사이 정수로 적어 주세요.'
      : lead === null ? '준비 시간 기준은 쓰지 않습니다.' : `픽업 ${hoursText(lead)} 전까지 주문을 받습니다.`;
    const b = free === undefined ? '무료 글자 수는 0에서 50 사이 정수로 적어 주세요.'
      : free === null ? '무료 글자 기준은 쓰지 않습니다.'
        : free === 0 ? '무료 레터링을 제공하지 않습니다(무료 없음).'
        : `레터링은 공백을 포함해 ${free}자까지 무료이고, 한글 한 글자나 이모지 하나를 1자로 셉니다.`;
    R.explain.textContent = `${a} ${b}`;
  }
  function readNums() {
    const leadHours = parseNum(R.lead.value, 1, 720);
    const freeLetters = parseNum(R.free.value, 0, 50);
    if (leadHours === undefined || freeLetters === undefined) {
      alertMsg(T.numBad, true);
      (leadHours === undefined ? R.lead : R.free).focus();
      return null;
    }
    if (leadHours === null && freeLetters === null) {
      alertMsg('두 칸이 모두 비어 있어 적용할 수 없습니다. 기준을 모두 지우려면 삭제를 눌러 주세요.', true);
      R.lead.focus();
      return null;
    }
    return { leadHours, freeLetters };
  }

  function updateCount() {
    const n = len(R.text.value);
    R.count.textContent = n > LIMIT.text ? `${n}자, 6000자를 넘어 정리할 수 없습니다` : `${n} / 6000자`;
  }
  function fits(ta, add, max) {
    const v = ta.value;
    return len(v) - len(v.slice(ta.selectionStart, ta.selectionEnd)) + len(add.replace(/\r\n?/g, '\n')) <= max;
  }
  function dropOnce() {
    if (!S.once) return;
    S.once = null;
    say(T.onceOff);
  }
  function clearResult() {
    R.result.hidden = true;
    R.empty.hidden = false;
    R.fields.replaceChildren();
    R.summary.textContent = '';
    R.draft.value = '';
    S.draftOrig = '';
    S.draftWarn = null;
    S.organized = false;
  }
  function dropImage() {
    S.image = null;
    R.file.value = '';
    R.imageInfo.textContent = '';
  }
  function keepDraft(key) {
    if (R.result.hidden || R.draftBox.hidden || R.draft.value === S.draftOrig || S.draftWarn === key) return true;
    S.draftWarn = key;
    alertMsg(T.draftKeep, key !== 'organize' && key !== 'onceOff');
    return false;
  }
  function fillNums(r) {
    R.lead.value = r && r.leadHours != null ? String(r.leadHours) : '';
    R.free.value = r && r.freeLetters != null ? String(r.freeLetters) : '';
    explain();
  }
  function openEditor() {
    if (!canEdit()) return;
    if (R.editor.hidden) fillNums(S.rules);
    R.editor.hidden = false;
    R.confirm.hidden = true;
    R.rules.open = true;
  }
  function closeEditor() {
    R.editor.hidden = true;
    R.ruleText.value = '';
    S.suggestGen++;
    fillNums(S.rules);
  }

  function sync() {
    const busy = !!(S.ocrJob || S.orgJob);
    R.pick.disabled = busy;
    R.read.disabled = busy || !S.image;
    R.copy.disabled = busy;
    R.go.disabled = busy || !S.rules || !!(S.ruleJob && S.ruleJob.save) || !R.text.value.trim();
    R.go.textContent = S.orgJob ? '정리하는 중' : S.organized ? '다시 정리' : '확인 후 정리';
    R.imageInfo.hidden = !S.image;
    R.ocrNote.hidden = !S.fromOcr;
    R.onceBox.hidden = !S.once;
    if (S.once) R.onceText.textContent = `이번 주문에만 적용: ${describe(S.once)}`;

    const rb = !!S.ruleJob;
    const ok = canEdit();
    const r = S.rules;
    R.ruleSum.textContent = S.unavailable ? '저장된 기준을 읽지 못했습니다' : r ? describe(r) : '불러오는 중';
    R.unavail.hidden = !S.unavailable;
    R.reload.disabled = rb;
    R.edit.disabled = rb || !ok;
    const ocr = !!S.ocrJob;
    R.undo.disabled = rb || ocr || !ok || !r.canUndo;
    R.del.disabled = rb || !ok || (r.leadHours == null && r.freeLetters == null && !r.canUndo);
    R.suggest.disabled = rb || !ok;
    for (const b of [R.once, R.save, R.delYes]) b.disabled = rb || ocr || !ok;
    R.cancel.disabled = R.delNo.disabled = rb && S.ruleJob.save === true;
    R.fromEdit.disabled = rb || !ok;
    if (!ok) {
      R.editor.hidden = true;
      R.confirm.hidden = true;
    }
  }

  function setRules(d) {
    const rev = d && typeof d.revision === 'string' ? d.revision : null;
    if (!d || d.unavailable === true || rev === null) {
      S.rules = { revision: rev === null ? 'unavailable' : rev, leadHours: null, freeLetters: null, canUndo: false };
      S.unavailable = true;
    } else {
      S.rules = { revision: rev, leadHours: asNum(d.leadHours), freeLetters: asNum(d.freeLetters), canUndo: d.canUndo === true };
      S.unavailable = false;
    }
  }

  async function loadRules(force) {
    if (S.ruleJob && force !== true) return false;
    const job = {};
    S.ruleJob = job;
    sync();
    const res = await call('chatRules', {});
    if (disposed || S.ruleJob !== job) return false;
    S.ruleJob = null;
    const was = S.unavailable;
    setRules(res.ok ? res.data : null);
    if (S.unavailable) R.rules.open = true;
    alertMsg(res.ok ? '' : res.message, true);
    if (res.ok && (S.unavailable || was)) say(S.unavailable ? '내 공방 기준을 읽지 못해 아래에 펼쳐 두었습니다.' : '저장된 기준을 다시 불러왔습니다.', true);
    if (R.editor.hidden) fillNums(S.rules);
    sync();
    return res.ok && !S.unavailable;
  }

  async function onStale(at) {
    S.gen++;
    S.once = null;
    clearResult();
    closeEditor();
    R.confirm.hidden = true;
    say('');
    sync();
    if (await loadRules(!(S.ruleJob && S.ruleJob.save))) alertMsg(T.staleLoaded, at);
  }

  async function commit(name, input, done) {
    if (S.ruleJob || S.ocrJob || !canEdit() || !keepDraft(name)) return;
    const job = { save: true };
    S.ruleJob = job;
    alertMsg('', true);
    sync();
    const res = await call(name, input);
    if (disposed || S.ruleJob !== job) return;
    S.ruleJob = null;
    if (!res.ok) {
      if (res.code === 'STALE') return onStale(true);
      alertMsg(res.message, true);
      sync();
      return;
    }
    setRules(res.data);
    S.gen++;
    S.once = null;
    clearResult();
    closeEditor();
    R.confirm.hidden = true;
    say(R.text.value.trim() ? `${done} 바뀐 기준으로 확인 후 정리를 다시 눌러 주세요.` : done, true);
    sync();
  }

  function saveRules() {
    const v = readNums();
    if (v) commit('chatSave', { revision: S.rules.revision, leadHours: v.leadHours, freeLetters: v.freeLetters }, T.saved);
  }
  function applyOnce() {
    if (S.ocrJob) return;
    if (!R.text.value.trim()) {
      alertMsg('주문 글을 먼저 넣은 뒤 이번만 적용을 눌러 주세요.');
      R.text.focus();
      return;
    }
    const v = readNums();
    if (!v || !keepDraft('once')) return;
    S.once = v;
    S.gen++;
    clearResult();
    alertMsg('', true);
    say('이번 주문에만 적용했습니다. 저장되지 않으며, 정리를 다시 눌러야 반영됩니다.', true);
    sync();
  }

  async function suggest() {
    if (S.ruleJob || !canEdit()) return;
    const text = R.ruleText.value.trim();
    if (!text) {
      alertMsg('기준 문장을 먼저 적어 주세요.', true);
      R.ruleText.focus();
      return;
    }
    if (len(text) > LIMIT.rule) {
      alertMsg(T.ruleLong, true);
      return;
    }
    const g = ++S.suggestGen;
    const job = {};
    S.ruleJob = job;
    alertMsg('', true);
    sync();
    const res = await call('chatSuggest', { text });
    if (disposed || S.ruleJob !== job) return;
    S.ruleJob = null;
    sync();
    if (R.editor.hidden) return;
    if (g !== S.suggestGen) {
      say(T.late, true);
      return;
    }
    if (!res.ok) {
      alertMsg(res.message, true);
      return;
    }
    const lead = asNum(res.data.leadHours);
    const free = asNum(res.data.freeLetters);
    if (lead !== null) R.lead.value = String(lead);
    if (free !== null) R.free.value = String(free);
    explain();
    say(lead === null && free === null
      ? '문장에서 숫자 기준을 찾지 못했습니다. 숫자 칸에 직접 적어 주세요.'
      : '제안한 숫자를 칸에 넣었습니다. 아직 저장되지 않았으니 확인 후 골라 주세요.', true);
  }

  function isImage(b) {
    const png = b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const jpg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    return png || jpg;
  }
  async function takeImage(f) {
    if (S.ocrJob || S.orgJob) {
      alertMsg(T.busy);
      return;
    }
    alertMsg('');
    dropImage();
    const bad = R.text.value.trim() ? T.hasText
      : !f || !/^image\/(png|jpeg)$/.test(f.type) || f.size <= 0 || f.size > LIMIT.bytes ? T.file : '';
    if (bad) {
      alertMsg(bad);
      sync();
      return;
    }
    S.gen++;
    clearResult();
    dropOnce();
    sync();
    const g = S.gen;
    let bytes;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch (e) {
      bytes = null;
    }
    if (disposed || g !== S.gen) return;
    if (!bytes || !isImage(bytes)) {
      alertMsg(T.file);
      return;
    }
    S.image = { bytes };
    R.imageInfo.textContent = `캡처 1장 준비됨 (${(f.size / 1048576).toFixed(1)}MB). 글자 읽기를 눌러 주세요.`;
    sync();
  }

  async function readImage() {
    if (!S.image || S.ocrJob || S.orgJob) return;
    const bytes = S.image.bytes;
    dropImage();
    if (R.text.value.trim()) {
      alertMsg(T.hasText);
      sync();
      return;
    }
    S.gen++;
    clearResult();
    const job = { gen: S.gen };
    S.ocrJob = job;
    alertMsg('');
    say(T.reading);
    sync();
    const res = await call('chatOcr', { bytes });
    if (disposed || S.ocrJob !== job) return;
    S.ocrJob = null;
    sync();
    if (job.gen !== S.gen) {
      say(T.late);
      return;
    }
    if (!res.ok) {
      say('');
      alertMsg(res.message);
      return;
    }
    const got = typeof res.data.text === 'string' ? res.data.text.trim() : '';
    const bad = R.text.value.trim() ? T.hasText
      : !got ? '캡처에서 글자를 찾지 못했습니다. 주문 글을 직접 붙여넣어 주세요.'
        : len(got) > LIMIT.text ? '캡처에서 읽은 글이 6000자를 넘어 넣지 않았습니다. 잘라내지 않으니 주문 글을 나눠서 붙여넣어 주세요.' : '';
    if (bad) {
      say('');
      alertMsg(bad);
      return;
    }
    R.text.value = got;
    S.gen++;
    S.fromOcr = true;
    clearResult();
    updateCount();
    say(T.ocrCheck);
    sync();
    R.text.focus();
  }

  async function organize() {
    if (S.ocrJob || S.orgJob || !S.rules || (S.ruleJob && S.ruleJob.save)) return;
    const text = R.text.value;
    if (!text.trim()) {
      alertMsg('주문 글을 먼저 넣어 주세요.');
      R.text.focus();
      return;
    }
    if (len(text) > LIMIT.text) {
      alertMsg(T.tooLong);
      return;
    }
    if (!keepDraft('organize')) return;
    const input = { text, revision: S.rules ? S.rules.revision : 'unavailable' };
    if (S.once) input.once = { leadHours: S.once.leadHours, freeLetters: S.once.freeLetters };
    const job = { gen: S.gen };
    S.orgJob = job;
    alertMsg('');
    say(T.organizing);
    sync();
    const res = await call('chatOrganize', input);
    if (S.orgJob === job) S.orgJob = null;
    if (disposed) return;
    sync();
    if (job.gen !== S.gen) {
      say(T.late);
      return;
    }
    if (!res.ok) {
      say('');
      if (res.code === 'STALE') return onStale();
      alertMsg(res.message);
      return;
    }
    showResult(res.data);
    S.organized = true;
    say(res.data.review === true ? T.reviewed : R.draftBox.hidden ? T.noDraft : T.organized);
    sync();
  }

  function showResult(d) {
    const f = d.fields && typeof d.fields === 'object' ? d.fields : {};
    R.fields.replaceChildren();
    for (const [key, label] of FIELDS) {
      const v = f[key] == null ? '' : String(f[key]).trim();
      const box = el('div');
      box.append(el('dt', null, label), el('dd', v ? null : 'is-empty', v || '빠짐'));
      R.fields.append(box);
    }
    const review = d.review === true;
    const summary = typeof d.summary === 'string' ? d.summary : '';
    const draft = !review && typeof d.draft === 'string' ? d.draft : '';
    R.review.hidden = !review;
    R.summary.textContent = summary;
    R.summary.hidden = !summary;
    R.draft.value = draft;
    S.draftOrig = draft;
    S.draftWarn = null;
    R.draftBox.hidden = !draft;
    R.empty.hidden = true;
    R.result.hidden = false;
  }

  async function copyDraft() {
    const v = R.draft.value;
    if (S.ocrJob || S.orgJob || R.result.hidden || R.draftBox.hidden) {
      alertMsg('지금 주문으로 정리한 초안이 없어 복사하지 않았습니다.');
      return;
    }
    if (!v.trim()) {
      alertMsg('복사할 초안이 비어 있습니다.');
      return;
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(v);
      ok = true;
    } catch (e) {
      R.draft.focus();
      R.draft.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    }
    say(ok ? '초안을 복사했습니다. 보내기 전에 한 번 더 확인해 주세요.' : '자동 복사가 막혔습니다. 선택된 초안을 Ctrl+C로 복사해 주세요.');
  }

  const RULE_WORD = /^(레터링|문구|글씨|글자|최소|준비|시간|예약|무료|픽업)/;
  function editedPart(before, after) {
    const a = Array.from(before);
    const b = Array.from(after);
    let s = 0;
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let e = 0;
    while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    const old = a.slice(s, a.length - e).join('');
    const mid = b.slice(s, b.length - e).join('');
    if (!/\S/.test(old + mid)) return '';
    const words = (t) => t.split(/\s+/).map((w) => w.replace(/^[.,!?~]+|[.,!?~]+$/g, '')).filter(Boolean);
    const ow = words(old);
    const mw = words(mid);
    for (let i = 0; i + 1 < mw.length; i++) {
      if (RULE_WORD.test(mw[i]) && RULE_WORD.test(mw[i + 1])) continue;
      for (let j = 0; j + 1 < ow.length; j++) {
        if (mw[i] === ow[j] && mw[i + 1] === ow[j + 1]) return null;
      }
    }
    const sp = (c) => /\s/.test(c);
    const stop = (c) => /[.!?]/.test(c);
    if (!/\S/.test(mid) || (/^\d+$/.test(mid.trim()) && /^\d*$/.test(old.trim()))) {
      let i = s;
      let j = s;
      while (i > 0 && !stop(b[i - 1]) && b[i - 1] !== '\n') i--;
      while (j < b.length && !stop(b[j]) && b[j] !== '\n') j++;
      while (j < b.length && stop(b[j])) j++;
      const line = b.slice(i, j).join('').trim();
      return /\d|최소|무료|하루|이틀|사흘|나흘/.test(line) ? line : '';
    }
    let end = b.length - e;
    while (s < end && sp(b[s])) s++;
    while (end > s && sp(b[end - 1])) end--;
    if (s >= end) return '';
    while (s > 0 && !sp(b[s - 1]) && !stop(b[s - 1])) s--;
    while (end < b.length && !sp(b[end]) && !stop(b[end - 1])) end++;
    for (let n = 0; n < 3; n++) {
      let i = s;
      while (i > 0 && sp(b[i - 1])) i--;
      if (b.slice(i, s).includes('\n')) break;
      let j = i;
      while (j > 0 && !sp(b[j - 1])) j--;
      const w = b.slice(j, i).join('');
      if (!w || !RULE_WORD.test(w) || stop(w.slice(-1))) break;
      s = j;
    }
    return b.slice(s, end).join('').trim();
  }
  function suggestFromEdit() {
    if (!canEdit()) {
      alertMsg(T.unavailable);
      return;
    }
    const part = editedPart(S.draftOrig, R.draft.value);
    if (part === null) {
      openEditor();
      R.ruleText.value = '';
      S.suggestGen++;
      alertMsg('두 곳 이상 고쳐 사이의 원문이 섞일 수 있어 옮기지 않았습니다. 기준 문장 칸에 직접 적어 주세요.', true);
      R.ruleText.focus();
      return;
    }
    if (!part) {
      alertMsg('직접 고친 부분이 없습니다. 초안에서 기준 문장을 고친 뒤 눌러 주세요.');
      return;
    }
    if (len(part) > LIMIT.rule) {
      alertMsg('고친 부분이 500자를 넘습니다. 기준 문장만 짧게 고쳐 주세요.');
      return;
    }
    openEditor();
    R.ruleText.value = part;
    S.suggestGen++;
    alertMsg('', true);
    say('직접 고친 부분만 기준 문장 칸에 옮겼습니다. 확인하고 제안 미리보기를 눌러 주세요.', true);
    R.ruleText.focus();
  }

  function resetAll() {
    S.gen++;
    S.ocrJob = null;
    S.image = null;
    S.once = null;
    S.fromOcr = false;
    S.organized = false;
    R.text.value = '';
    R.file.value = '';
    clearResult();
    closeEditor();
    R.confirm.hidden = true;
    alertMsg('');
    say('새 주문을 받을 준비가 됐습니다. 이전 글과 결과, 저장하지 않은 기준은 지웠습니다.');
    updateCount();
    sync();
    R.text.focus();
  }

  function onPaste(e) {
    const cd = e.clipboardData;
    const imgs = cd ? Array.from(cd.files || []).filter((f) => f.type.startsWith('image/')) : [];
    if (imgs.length) {
      e.preventDefault();
      if (e.target === R.text && imgs.length === 1) return takeImage(imgs[0]);
      dropImage();
      alertMsg(e.target === R.text ? T.file : T.pasteHere);
      sync();
      return null;
    }
    const limits = new Map([[R.text, LIMIT.text], [R.ruleText, LIMIT.rule]]);
    if (limits.has(e.target) && !fits(e.target, cd ? cd.getData('text/plain') : '', limits.get(e.target))) {
      e.preventDefault();
      alertMsg(T.pasteLong);
    }
  }

  function wire() {
    let whole = false;
    on(R.text, 'beforeinput', () => {
      const t = R.text;
      whole = t.value !== '' && t.selectionStart === 0 && t.selectionEnd === t.value.length;
    });
    on(R.text, 'input', () => {
      S.gen++;
      dropImage();
      if (!R.text.value || whole) S.fromOcr = false;
      whole = false;
      clearResult();
      dropOnce();
      updateCount();
      sync();
    });
    on(R.text, 'keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        return organize();
      }
      return null;
    });
    on(R.root, 'paste', onPaste);
    on(R.pick, 'click', () => {
      if (!R.text.value.trim()) return R.file.click();
      dropImage();
      alertMsg(T.hasText);
      return sync();
    });
    on(R.file, 'cancel', () => {
      dropImage();
      sync();
    });
    on(R.file, 'change', () => {
      const files = Array.from(R.file.files || []);
      R.file.value = '';
      if (files.length !== 1) {
        dropImage();
        alertMsg(T.file);
        return sync();
      }
      return takeImage(files[0]);
    });
    on(R.read, 'click', readImage);
    on(R.go, 'click', organize);
    on(R.reset, 'click', resetAll);
    on(R.onceOff, 'click', () => {
      if (!keepDraft('onceOff')) return;
      alertMsg('');
      S.once = null;
      S.gen++;
      clearResult();
      say('이번만 적용을 풀었습니다.');
      sync();
    });
    on(R.copy, 'click', copyDraft);
    on(R.fromEdit, 'click', suggestFromEdit);
    on(R.reload, 'click', loadRules);
    on(R.edit, 'click', () => {
      openEditor();
      R.lead.focus();
    });
    on(R.cancel, 'click', () => {
      closeEditor();
      alertMsg('', true);
      say('편집하던 기준을 되돌렸습니다.', true);
      R.edit.focus();
    });
    on(R.ruleText, 'input', () => { S.suggestGen++; });
    for (const n of [R.lead, R.free]) {
      on(n, 'input', () => {
        S.suggestGen++;
        explain();
      });
    }
    on(R.draft, 'input', () => { S.draftWarn = null; });
    on(R.suggest, 'click', suggest);
    on(R.once, 'click', applyOnce);
    on(R.save, 'click', saveRules);
    on(R.undo, 'click', () => commit('chatUndo', { revision: S.rules.revision }, '바로 전 기준으로 되돌렸습니다.'));
    on(R.del, 'click', () => {
      closeEditor();
      R.confirm.hidden = false;
      R.delNo.focus();
    });
    on(R.delNo, 'click', () => {
      R.confirm.hidden = true;
      R.del.focus();
    });
    on(R.delYes, 'click', () => commit('chatClear', { revision: S.rules.revision }, '저장한 기준과 이전본을 모두 지웠습니다.'));
  }

  function place(root) {
    // 견적 비서의 「메신저 주문」 자리가 있으면 그 안에 펼쳐 둔다.
    const host = document.getElementById('scx-host');
    if (host) {
      if (R.root.parentNode !== host) host.append(R.root);
      R.root.open = true;
      return;
    }
    const shell = root.querySelector('.shell');
    if (!shell) {
      root.prepend(R.root);
      return;
    }
    const top = shell.firstElementChild;
    if (top && top !== R.root) shell.insertBefore(R.root, top.nextSibling);
    else shell.prepend(R.root);
  }

  function dispose() {
    disposed = true;
    S.gen++;
    S.suggestGen++;
    S.image = null;
    S.once = null;
    if (observer) observer.disconnect();
    if (R && R.root) R.root.remove();
  }

  function mount() {
    if (R) return;
    const a = window.solioEstimate;
    if (!a || typeof a.action !== 'function' || a.demo === true || a.isDemo === true || a.mode === 'demo') return;
    const root = document.getElementById('estimate-root');
    if (!root) return;
    api = a;
    R = build();
    wire();
    place(root);
    observer = new MutationObserver(() => {
      if (!disposed && !R.root.isConnected) place(root);
    });
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener('pagehide', dispose, { once: true });
    updateCount();
    explain();
    sync();
    loadRules().catch(oops);
  }

  function start() {
    try {
      mount();
    } catch (e) {
      if (R && R.root) R.root.remove();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
