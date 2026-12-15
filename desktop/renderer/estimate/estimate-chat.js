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
    moreHelp: '같은 손님의 같은 주문 답장만 붙여 넣고 다시 정리하세요. 잘못 붙였다면 추가 답장 지우기로 되돌리며 원문, 초안, 이미지, 이름은 저장하지 않습니다.',
    fresh: '새 주문을 시작해 이전 입력, 임시 편집값, 연결 코드, 조회 결과를 모두 지웠습니다.',
    moreOver: '원문과 추가 답장을 합쳐 6000자를 넘길 수 없습니다. 내용을 줄인 뒤 다시 정리해 주세요.',
    diffHelp: '보류된 결과를 포함해 원문과 전후 항목을 확인하세요. 변경을 말한 답장은 원문을 직접 고쳐 다시 정리해 주세요.',
    held: '다른 손님이거나 변경 내용이 불분명해 기존 결과를 유지했습니다. 원문을 고쳐 다시 정리해 주세요.',
    draftHeld: '편집 중인 답장 초안을 지키기 위해 덮어쓰지 않았습니다. 바뀐 내용만 확인해 반영해 주세요.',
    lateImage: '이전 사진 읽기 결과가 늦게 도착해 현재 화면에 반영하지 않았습니다.',
    ruleGone: '규칙이 바뀌었거나 계정이 전환되어 정리 결과와 비교 화면을 비웠습니다.',
    srcGone: '원문이 바뀌어 제작표로 옮긴 기본값을 비웠습니다. 검토를 마친 뒤 다시 옮겨 주세요.',
    onceOff: '주문이 바뀌어 이번만 적용을 풀었습니다. 편집 중인 숫자는 그대로 둡니다.',
    numBad: '숫자 칸을 확인해 주세요. 준비 시간은 1에서 720, 무료 글자 수는 0에서 50 사이 정수이고 빈칸은 기준 해제입니다.'
  };
  const CODE = { STALE: 'stale', TIMEOUT: 'busy', BUSY: 'busy', OCR_UNSUPPORTED: 'ocrNo', FILE: 'file', CONFLICT: 'conflict' };

  const S = {
    gen: 0, suggestGen: 0, rules: null, unavailable: false, once: null, image: null,
    fromOcr: false, organized: false, draftOrig: '', draftWarn: null, ocrJob: null, orgJob: null, ruleJob: null,
    base: null, valid: null, kept: null, added: [], offered: false
  };
  let api = null;
  let R = null;
  let observer = null;
  let disposed = false;
  // 가게 제작표가 저장이나 갱신 요청을 처리하는 동안에만 손님 원문 수정과 새 주문 시작을 막는다.
  // disabled 대신 읽기 전용과 aria-disabled만 바꿔서 포커스, 읽기, 입력값, 원래 비활성 상태를 그대로 둔다.
  let hold = null;
  function holdSource(lock) {
    if (!R || !R.text || lock === !!hold) return;
    const boxes = [R.text, R.reply], keys = [R.reset, R.add, R.wipe, R.read, R.pick];
    if (lock) {
      hold = { ro: boxes.map((n) => n.readOnly), aria: keys.map((n) => n.getAttribute('aria-disabled')) };
      boxes.forEach((n) => { n.readOnly = true; });
      keys.forEach((n) => n.setAttribute('aria-disabled', 'true'));
      return;
    }
    boxes.forEach((n, i) => { n.readOnly = hold.ro[i]; });
    keys.forEach((n, i) => { if (hold.aria[i] === null) n.removeAttribute('aria-disabled'); else n.setAttribute('aria-disabled', hold.aria[i]); });
    hold = null;
  }
  function onHold() {
    if (!hold) return false;
    alertMsg(T.busy);
    return true;
  }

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
    r.note = el('p', 'scx-note', null, { role: 'status', 'aria-live': 'polite' });
    r.diffList = el('ul', 'scx-diff-list');
    r.diff = el('div', 'scx-diff');
    r.diff.append(el('h4', 'scx-sub', '정리 전후 6항목 비교'), r.diffList, el('p', 'scx-meta', T.diffHelp));
    r.fill = btn('검토 마친 값 제작표에 채우기');
    r.fillRow = row(r.fill);
    r.result.append(r.fields, r.review, r.diff, r.summary, r.draftBox, r.fillRow);
    r.keptText = el('p', 'scx-meta');
    r.keptText.style.whiteSpace = 'pre-wrap';
    r.keptText.style.overflowWrap = 'anywhere';
    r.keptBox = el('details', 'scx-kept');
    r.keptBox.append(el('summary', null, T.draftHeld), r.keptText);
    r.out.append(el('h3', null, '정리 결과', { id: 'scx-out-h' }), r.empty, r.note, r.result, r.keptBox, el('p', 'scx-meta', T.money));

    r.more = el('section', 'scx-panel scx-more', null, { 'aria-labelledby': 'scx-more-h' });
    r.reply = secure(el('textarea', null, null, { id: 'scx-reply', rows: '4', 'aria-describedby': 'scx-more-help scx-more-count' }));
    r.reply.placeholder = '예시 오후 3시, 1호로요';
    r.moreCount = el('p', 'scx-meta', null, { id: 'scx-more-count' });
    r.moreOver = el('p', 'scx-note is-strong', T.moreOver, { role: 'alert' });
    r.same = el('input', null, null, { id: 'scx-same', type: 'checkbox', autocomplete: 'off' });
    const same = el('label', 'scx-check');
    same.append(r.same, el('span', null, '같은 손님의 같은 주문임을 확인했어요'));
    r.add = btn('덧붙여 다시 정리', 'is-main');
    r.wipe = btn('추가 답장 지우기');
    r.more.append(el('h3', null, '손님 추가 답장 이어서 정리', { id: 'scx-more-h' }), el('p', 'scx-meta', T.moreHelp, { id: 'scx-more-help' }),
      labeled('손님 추가 답장', r.reply), r.moreCount, r.moreOver, same, row(r.add, r.wipe));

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
    r.ruleCount = el('p', 'scx-meta', null, { id: 'scx-rule-count' });
    r.ruleOver = el('p', 'scx-note is-strong', null, { id: 'scx-rule-over', role: 'alert' });
    r.ruleText.setAttribute('aria-describedby', 'scx-rule-count scx-rule-over');
    r.tipAlert = el('p', 'scx-note is-strong', null, { role: 'alert' });
    r.tipStatus = el('p', 'scx-note', null, { role: 'status', 'aria-live': 'polite' });
    r.editor.append(labeled('직접 쓴 기준 문장 (500자까지)', r.ruleText), r.ruleCount, r.ruleOver, r.tipAlert, r.tipStatus,
      row(r.suggest), nums, r.explain, row(r.save, r.once, r.cancel));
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
    grid.after(r.more);
    for (const n of [r.more, r.moreOver, r.diff, r.fillRow]) n.hidden = true;
    r.book = createShopBook(body);

    for (const n of [r.ocrNote, r.imageInfo, r.onceBox, r.result, r.review, r.draftBox, r.keptBox, r.unavail, r.confirm, r.editor]) n.hidden = true;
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
  function put(top, near, tip, m, at) {
    if (disposed) return;
    const to = at === 'text' ? tip : at ? near : top;
    for (const n of [top, near, tip]) if (n !== to) n.textContent = '';
    to.textContent = m || '';
    if (at && m && R.rules.contains(document.activeElement)) to.scrollIntoView({ block: 'nearest' });
  }
  const say = (m, at) => put(R.status, R.ruleStatus, R.tipStatus, m, at);
  const alertMsg = (m, at) => put(R.alert, R.ruleAlert, R.tipAlert, m, at);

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
    meterRule();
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
    const sum = joined();
    const over = !!R.reply.value && sum > LIMIT.text;
    R.moreCount.textContent = `합계 ${sum}자, 최대 6000자`;
    R.moreOver.hidden = !over;
  }
  function fits(ta, add, max) {
    const v = ta.value;
    const next = v.slice(0, ta.selectionStart) + add.replace(/\r\n?/g, '\n') + v.slice(ta.selectionEnd);
    return len(ta === R.ruleText ? next.trim() : next) <= max;
  }
  function dropOnce() {
    if (!S.once) return;
    S.once = null;
    say(T.onceOff);
  }
  function clearResult(why) {
    R.result.hidden = true;
    R.empty.hidden = false;
    R.fields.replaceChildren();
    R.summary.textContent = '';
    R.draft.value = '';
    S.draftOrig = '';
    S.draftWarn = null;
    S.organized = false;
    S.valid = null;
    R.diff.hidden = true;
    R.diffList.replaceChildren();
    const was = S.offered;
    S.offered = false;
    if (R.book.invalidate() === true && was) note(why || T.srcGone);
  }
  function note(m) {
    R.note.textContent = m;
  }
  function meterRule() {
    const n = len(R.ruleText.value.trim());
    const m = n > LIMIT.rule ? T.ruleLong : '';
    R.ruleCount.textContent = `${n} / 500자`;
    if (R.ruleOver.textContent !== m) R.ruleOver.textContent = m;
  }
  function joined() {
    const add = R.reply.value;
    return len(R.text.value) + (add ? 1 + len(add) : 0);
  }
  function canAdd() {
    const free = !S.ocrJob && !S.orgJob && !!S.rules && !(S.ruleJob && S.ruleJob.save);
    return free && !!R.text.value.trim() && !!R.reply.value.trim() && R.same.checked && joined() <= LIMIT.text;
  }
  function tail() {
    const last = S.added[S.added.length - 1];
    return last && R.text.value.endsWith(`\n${last.text}`) ? last : null;
  }
  function holdDraft() {
    if (R.result.hidden || R.draftBox.hidden || R.draft.value === S.draftOrig || !R.draft.value.trim()) return;
    R.keptText.textContent = R.draft.value;
    R.keptBox.hidden = false;
  }
  function dropKept() {
    S.kept = null;
    R.keptText.textContent = '';
    R.keptBox.open = false;
    R.keptBox.hidden = true;
  }
  function fresh() {
    S.gen++;
    S.base = null;
    S.added = [];
    S.fromOcr = false;
    R.reply.value = '';
    R.same.checked = false;
    dropKept();
    clearResult();
    R.book.reset();
  }
  function forgetBase() {
    const had = !!S.base;
    S.base = null;
    for (const a of S.added) a.base = null;
    clearResult(T.ruleGone);
    if (had) note(T.ruleGone);
  }
  function touched() {
    S.gen++;
    holdDraft();
    clearResult();
    dropOnce();
    R.same.checked = false;
    updateCount();
    sync();
  }
  async function addReply() {
    if (!canAdd() || onHold()) return;
    const add = R.reply.value;
    S.added.push({ text: add, base: S.base });
    R.text.value = `${R.text.value}\n${add}`;
    R.reply.value = '';
    R.same.checked = false;
    S.gen++;
    dropOnce();
    updateCount();
    await organize();
    if (disposed) return;
    const to = !R.result.hidden ? R.diff : R.alert.textContent ? R.alert : null;
    if (to && to.scrollIntoView) to.scrollIntoView({ block: 'nearest' });
  }
  function wipeReply() {
    if (S.ocrJob || S.orgJob || onHold()) return;
    const last = tail();
    if (R.reply.value) {
      R.reply.value = '';
    } else if (last) {
      R.text.value = R.text.value.slice(0, -(len(last.text) + 1));
      S.added.pop();
      S.base = last.base;
    } else {
      return;
    }
    touched();
    R.reply.focus();
  }
  function settle(d, revision, held) {
    const f = d.fields && typeof d.fields === 'object' ? d.fields : {};
    const now = {};
    for (const [key] of FIELDS) now[key] = f[key] == null ? '' : String(f[key]).trim();
    const review = d.review === true;
    const old = S.base;
    R.diffList.replaceChildren();
    if (old) {
      for (const [key, label] of FIELDS) {
        const changed = old.fields[key] !== now[key];
        const item = el('li', changed ? 'is-changed' : null);
        item.append(el(changed ? 'strong' : 'span', null, `${label} 전 ${old.fields[key] || '빠짐'}, 후 ${now[key] || '빠짐'}`));
        R.diffList.append(item);
      }
    }
    R.diff.hidden = !old;
    if (!held) S.base = { fields: now, review };
    const full = !review && !R.draftBox.hidden && FIELDS.every(([key]) => now[key]);
    S.valid = full ? { fields: now, revision } : null;
    if (held) note(T.held);
  }
  function sendSpec() {
    const v = S.valid;
    if (!v || S.ocrJob || S.orgJob || R.result.hidden || v.revision !== S.rules.revision) return;
    const none = /^(?:(?:레터링|문구)\s*)?(?:없음|없이|안\s*함|필요\s*없음)$/.test(v.fields.lettering);
    if (R.book.offer({ ...v.fields, lettering: !none }) === true) S.offered = true;
  }
  function dropImage() {
    S.image = null;
    R.file.value = '';
    R.imageInfo.textContent = '';
  }
  function keepDraft(key) {
    const edited = !R.result.hidden && !R.draftBox.hidden && R.draft.value !== S.draftOrig;
    const kept = key === 'reset' && !R.keptBox.hidden;
    if ((!edited && !kept) || S.draftWarn === key) return true;
    S.draftWarn = key;
    alertMsg(T.draftKeep, key !== 'organize' && key !== 'onceOff' && key !== 'reset');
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
    R.more.hidden = !S.base && !S.added.length && !R.reply.value;
    R.add.disabled = !canAdd();
    R.wipe.disabled = busy || (!R.reply.value && !tail());
    R.fillRow.hidden = !S.valid || S.valid.revision !== S.rules.revision;
    R.fill.disabled = busy || !!(S.ruleJob && S.ruleJob.save);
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
    R.undo.disabled = rb || busy || !ok || !r.canUndo;
    R.del.disabled = rb || !ok || (r.leadHours == null && r.freeLetters == null && !r.canUndo);
    R.suggest.disabled = rb || !ok;
    for (const b of [R.once, R.save, R.delYes]) b.disabled = rb || busy || !ok;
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
    const prev = S.rules ? S.rules.revision : null;
    setRules(res.ok ? res.data : null);
    if (prev !== null && prev !== S.rules.revision) {
      S.gen++;
      S.once = null;
      dropKept();
      forgetBase();
    }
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
    dropKept();
    forgetBase();
    closeEditor();
    R.confirm.hidden = true;
    say('');
    sync();
    if (await loadRules(!(S.ruleJob && S.ruleJob.save))) alertMsg(T.staleLoaded, at);
  }

  async function commit(name, input, done) {
    if (S.ruleJob || S.ocrJob || S.orgJob || !canEdit() || !keepDraft(name)) return;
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
    forgetBase();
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
    if (S.ocrJob || S.orgJob) return;
    if (R.reply.value.trim()) {
      say(T.moreHelp, true);
      R.reply.focus();
      return;
    }
    if (!R.text.value.trim()) {
      alertMsg('주문 글을 먼저 넣은 뒤 이번만 적용을 눌러 주세요.');
      R.text.focus();
      return;
    }
    const v = readNums();
    if (!v || !keepDraft('once')) return;
    S.once = v;
    S.gen++;
    clearResult(T.ruleGone);
    alertMsg('', true);
    say('이번 주문에만 적용했습니다. 저장되지 않으며, 정리를 다시 눌러야 반영됩니다.', true);
    sync();
  }

  async function suggest() {
    if (S.ruleJob || !canEdit()) return;
    const text = R.ruleText.value.trim();
    if (!text) {
      alertMsg('기준 문장을 먼저 적어 주세요.', 'text');
      R.ruleText.focus();
      return;
    }
    if (len(text) > LIMIT.rule) {
      meterRule();
      R.ruleText.focus();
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
      say(T.late, 'text');
      return;
    }
    if (!res.ok) {
      alertMsg(res.message, 'text');
      return;
    }
    const lead = asNum(res.data.leadHours);
    const free = asNum(res.data.freeLetters);
    if (lead !== null) R.lead.value = String(lead);
    if (free !== null) R.free.value = String(free);
    explain();
    say(lead === null && free === null
      ? '문장에서 숫자 기준을 찾지 못했습니다. 숫자 칸에 직접 적어 주세요.'
      : '제안한 숫자를 칸에 넣었습니다. 아직 저장되지 않았으니 확인 후 골라 주세요.', 'text');
  }

  function isImage(b) {
    const png = b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const jpg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    return png || jpg;
  }
  async function takeImage(f) {
    if (S.ocrJob || S.orgJob || hold) {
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
    if (!S.image || S.ocrJob || S.orgJob || onHold()) return;
    const bytes = S.image.bytes;
    dropImage();
    if (R.text.value.trim()) {
      alertMsg(T.hasText);
      sync();
      return;
    }
    fresh();
    const job = { gen: S.gen };
    S.ocrJob = job;
    alertMsg('');
    say(T.reading);
    sync();
    const res = await call('chatOcr', { bytes });
    if (disposed) return;
    if (S.ocrJob !== job) {
      if (!S.ocrJob && !S.orgJob) say(T.lateImage);
      return;
    }
    S.ocrJob = null;
    sync();
    if (job.gen !== S.gen) {
      say(T.lateImage);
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
    if (R.reply.value.trim()) {
      say(T.moreHelp);
      R.reply.focus();
      return;
    }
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
    const job = { gen: S.gen, draft: R.draft.value };
    S.orgJob = job;
    note('');
    alertMsg('');
    say(T.organizing);
    sync();
    const res = await call('chatOrganize', input);
    if (disposed) return;
    if (S.orgJob !== job) {
      if (!S.orgJob && !S.ocrJob) say(T.late);
      return;
    }
    S.orgJob = null;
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
    if (R.draft.value !== job.draft) holdDraft();
    if (S.offered) {
      S.offered = false;
      R.book.invalidate();
    }
    const held = res.data.review === true && !!S.base && !S.base.review;
    showResult(res.data, held);
    settle(res.data, input.revision, held);
    S.organized = true;
    say(held ? '' : res.data.review === true ? T.reviewed : R.draftBox.hidden ? T.noDraft : T.organized);
    sync();
  }

  function showResult(d, held) {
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
    R.fields.hidden = held === true;
    R.review.hidden = !review;
    R.summary.textContent = summary;
    R.summary.hidden = held === true || !summary;
    R.draft.value = draft;
    S.draftOrig = draft;
    S.draftWarn = null;
    R.draftBox.hidden = !draft;
    R.empty.hidden = true;
    R.result.hidden = false;
  }

  async function copyDraft() {
    const v = R.draft.value;
    const g = S.gen;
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
      if (disposed || g !== S.gen || R.result.hidden || R.draftBox.hidden || R.draft.value !== v) return;
      R.draft.focus();
      R.draft.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    }
    if (disposed || g !== S.gen || R.draft.value !== v) return;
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
      explain();
      alertMsg('두 곳 이상 고쳐 사이의 원문이 섞일 수 있어 옮기지 않았습니다. 기준 문장 칸에 직접 적어 주세요.', 'text');
      R.ruleText.focus();
      return;
    }
    if (!part) {
      alertMsg('직접 고친 부분이 없습니다. 초안에서 기준 문장을 고친 뒤 눌러 주세요.');
      return;
    }
    if (len(part) > LIMIT.rule) {
      openEditor();
      R.ruleText.focus();
      alertMsg('고친 부분이 500자를 넘습니다. 기준 문장만 짧게 고쳐 주세요.', 'text');
      return;
    }
    openEditor();
    R.ruleText.value = part;
    S.suggestGen++;
    alertMsg('', true);
    explain();
    say('직접 고친 부분만 기준 문장 칸에 옮겼습니다. 확인하고 제안 미리보기를 눌러 주세요.', 'text');
    R.ruleText.focus();
  }

  function resetAll() {
    if (onHold() || !keepDraft('reset')) return;
    S.ocrJob = null;
    S.orgJob = null;
    dropImage();
    fresh();
    S.once = null;
    R.text.value = '';
    note('');
    closeEditor();
    R.confirm.hidden = true;
    alertMsg('');
    say(T.fresh);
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
      alertMsg(e.target === R.text ? T.file : T.pasteHere);
      sync();
      return null;
    }
    const limits = new Map([[R.text, LIMIT.text], [R.ruleText, LIMIT.rule]]);
    if (limits.has(e.target) && !fits(e.target, cd ? cd.getData('text/plain') : '', limits.get(e.target))) {
      e.preventDefault();
      alertMsg(T.pasteLong, e.target === R.ruleText ? 'text' : false);
    }
  }

  function wire() {
    let whole = false;
    on(R.text, 'beforeinput', () => {
      const t = R.text;
      whole = t.value !== '' && t.selectionStart === 0 && t.selectionEnd === t.value.length;
    });
    on(R.text, 'input', () => {
      const swap = whole || !R.text.value.trim();
      whole = false;
      S.gen++;
      dropImage();
      if (swap) fresh();
      else holdDraft();
      R.same.checked = false;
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
      if (onHold()) return null;
      if (!R.text.value.trim()) return R.file.click();
      dropImage();
      alertMsg(T.hasText);
      return sync();
    });
    on(R.file, 'cancel', () => sync());
    on(R.file, 'change', () => {
      const files = Array.from(R.file.files || []);
      R.file.value = '';
      if (!files.length) return sync();
      if (files.length !== 1) {
        alertMsg(T.file);
        return sync();
      }
      return takeImage(files[0]);
    });
    on(R.read, 'click', readImage);
    on(R.reply, 'input', touched);
    on(R.same, 'change', () => sync());
    on(R.add, 'click', addReply);
    on(R.wipe, 'click', (e) => {
      if (!(e.detail > 1)) wipeReply();
    });
    on(R.fill, 'click', sendSpec);
    on(R.go, 'click', organize);
    on(R.reset, 'click', resetAll);
    on(R.onceOff, 'click', () => {
      if (!keepDraft('onceOff')) return;
      alertMsg('');
      S.once = null;
      S.gen++;
      clearResult(T.ruleGone);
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
    on(R.ruleText, 'input', () => {
      S.suggestGen++;
      meterRule();
    });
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
    S.base = S.valid = S.kept = null;
    S.added = [];
    if (R && R.reply) R.reply.value = '';
    if (R && R.book) R.book.reset();
  }

function createShopBook(host) {
  const T = {
    keep: '직접 확인한 제작 사양만 이 PC에 보관하며 제작표와 시간 비교는 각각 최대 2000건입니다. 실명, 연락처, 문구, 원문, 초안, 이미지는 저장할 수 없습니다.',
    scope: '솔리오는 메일이나 채널이 연결되지 않아도 이용할 수 있습니다. 예약과 외부 발송은 하지 않습니다.',
    filled: '검토를 마친 안전한 항목만 채웠습니다. 연도 없는 날짜와 애매한 시각은 비워 두니 날짜와 시각은 직접 확인해 주세요.',
    invalid: '원문이 바뀌어 제작표로 옮긴 기본값을 비웠습니다. 검토를 마친 뒤 다시 옮겨 주세요.',
    fresh: '새 주문을 시작해 이전 입력, 임시 편집값, 연결 코드, 조회 결과를 모두 지웠습니다.',
    letterNote: '레터링 유무만 기록합니다. 실제 문구는 저장하지 않으니 따로 확인해 주세요.',
    dup: '같은 날짜와 사양의 주문이 이미 있습니다. 다른 주문이면 그대로 저장할 수 있습니다.',
    addTitle: '새 제작 기록 미리보기',
    addGuide: '사양과 연결 설정을 확인한 뒤 저장을 눌러 주세요. 날짜와 시각은 직접 확인해 주세요.',
    listGuide: '선택한 날짜가 픽업일이나 제작 시작일에 해당하는 주문을 모두 보여 줍니다. 제작 시작순과 픽업순을 바꿀 수 있습니다.',
    prevStart: '전날 시작',
    letterOn: '레터링 있음, 문구 별도 확인',
    old: '90일 지난 완료',
    oldGuide: '90일이 지나도 자동 삭제되지 않습니다. 일괄 삭제는 없으니 필요 없는 완료 기록만 개별 삭제해 주세요.',
    empty: '보여 줄 제작 기록이 없습니다. 날짜나 미완료 전체 필터를 확인하거나 주문을 직접 기록해 주세요.',
    noEdit: '완료된 기록은 수정할 수 없습니다. 미완료로 되돌린 뒤 수정해 주세요.',
    editGuide: '바뀌는 항목을 확인한 뒤 저장을 눌러 주세요. 연결 코드는 수정하거나 완료해도 바뀌지 않습니다.',
    linkGuide: '동의받은 사양은 코드 해제나 개별 삭제 전까지 이 PC에서만 보관합니다. 12자리 연결 코드는 임의 생성이나 재활용을 할 수 없으며 선택은 매번 초기화됩니다.',
    cmpHelp: '실제 같은 작업을 각각 잰 두 초 값을 1~86400초 사이 정수로 입력합니다. 미측정 건은 빼고 음수도 그대로 보여 줍니다.',
    sampleDel: '선택한 시간 비교 기록을 삭제했습니다.',
    overlapSeen: '겹치는 시간을 확인했습니다',
    overlapOk: '겹침 예외 확인하기',
    historyDel: '주문을 삭제하면 해당 이력도 함께 제거됩니다.',
    cancelLink: '주문을 취소하면 연결이 제거되며, 재개해도 기존 연결은 복구되지 않습니다.',
    cancelQuiet: '주문을 취소해도 손님에게 통지되지 않습니다.',
    stay: '그대로 유지',
    busy: '이전 작업을 처리하는 중입니다. 끝난 뒤 다시 눌러 주세요.',
    total: '재료 설정은 개당 기준이며 준비 시간은 주문 수량 전체에 걸리는 시간을 분 단위로 표시합니다.',
    missing: '배합이 누락된 주문은 표시된 합계에서 제외됩니다.'
  };
  const ERR = {
    VALUE: '입력값이 잘못되었거나 범위를 벗어났습니다. 2000~2099년 날짜, 24시간 시각, 메뉴, 수량, 실측 1~86400초, 금지 정보를 확인해 주세요.',
    STALE: '다른 작업으로 기록이 먼저 바뀌었습니다. 최신 내용을 새로고침한 뒤 다시 진행해 주세요.',
    AUTH_CHANGED: '계정이 바뀌었습니다. 화면을 새로 불러와 로그인 계정을 확인해 주세요.',
    CONSENT: '손님 연결 동의와 확인이 빠져 연결할 수 없습니다. 직접 확인한 뒤 체크해 주세요.',
    NOT_FOUND: '요청한 제작 기록, 비교 기록, 연결 코드를 찾을 수 없습니다. 삭제 여부나 코드를 확인해 주세요.',
    FULL: '저장 한도 2000건에 도달했습니다. 필요 없는 기록을 개별 삭제한 뒤 다시 시도해 주세요.',
    STORE: '저장소 처리 중 오류가 났습니다. 기존 기록을 지키기 위해 덮어쓰지 않았으니 앱을 다시 열어 확인해 주세요.',
    OVERLAP: '작업 시간이 다른 제작 번호와 겹칩니다. 시간을 조정하거나 예외 확인 후 진행합니다.',
    BACKUP_OPEN: '백업 파일(.soliobook)을 열지 못했습니다. 파일, 비밀번호, 같은 SYNK 회원 여부를 확인합니다.',
    BACKUP_SAVE: '백업 .soliobook 파일 저장에 실패하면 기존 파일은 덮어쓰지 않으니 새 이름으로 저장해 주세요.',
    BACKUP_CANCEL: '백업 또는 복구 작업을 취소했습니다.',
    NOT_EMPTY: '빈 장부가 아니어서 복원할 수 없습니다. 기록이 없는 상태에서 다시 시도합니다.',
    EXPIRED: '백업 미리보기를 확인한 지 5분이 지났거나 내용이 변경되어 백업을 다시 불러와야 합니다.',
    RATE: '가격과 재료 설정 입력이 올바르지 않으니 값을 다시 확인해 주세요.',
    NO_PRICE: '선택한 맛과 크기의 기본가가 없습니다. 가격과 재료 설정에서 먼저 등록합니다.',
    OPTION: '선택한 옵션을 사용할 수 없거나 요금 설정이 올바르지 않습니다.',
    QUOTE: '입력값 또는 가격 설정 문제로 견적을 계산할 수 없습니다.',
    BUSY: '다른 저장소 작업이 진행 중입니다. 끝난 뒤 다시 시도합니다.',
    CANCELLED: '취소된 주문에는 이 작업을 진행할 수 없습니다. 필요하면 취소를 되돌린 뒤 진행합니다.'
  };
  const F = { day: '픽업 날짜', time: '픽업 시각', flavor: '맛', size: '크기', count: '수량', minutes: '준비 시간', lettering: '레터링' };
  const KEYS = ['day', 'time', 'flavor', 'size', 'count', 'minutes', 'lettering'];
  const LINK = { none: '연결 안 함', new: '새 12자리 코드 만들기', existing: '기존 12자리 코드에 연결' };
  const PAGE = 20;
  const READS = ['read', 'calc', 'backup', 'inspect'];
  const gid = 'sbo' + Math.random().toString(36).slice(2, 8);
  let cid = 0;
  let view = null, busy = false, autoTried = false, epoch = 0, backTo = 0;
  let filter = { kind: 'day', day: '' }, sort = 'start', listPage = 0, lookPage = 0, samplePage = 0, month = '';
  let editing = null, preview = null, offered = false, wantFlavor = '', wantSize = '';
  // pendDel은 제작표 행 안의 확인창 하나({ id, kind: 'delete' | 'undo' | 'cancel' }), ask는 취소된 주문용 별도 확인창이다.
  let linkMode = 'none', lookup = '', pendDel = null, pendForget = null, pendSample = null, sameSig = '', ask = null;

  const pad = (n) => String(n).padStart(2, '0');
  const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s));
  function realDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 2000 || y > 2099) return false;
    const t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  }
  function shiftDay(s, n) {
    const [y, m, d] = String(s).split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  }
  function intIn(v, a, b) {
    const s = String(v == null ? '' : v).trim();
    if (!/^\d{1,6}$/.test(s)) return null;
    const n = Number(s);
    return n >= a && n <= b ? n : null;
  }
  const show = (k, v) => (k === 'lettering' ? (v ? '있음' : '없음') : k === 'count' ? `${v}개` : k === 'minutes' ? `${v}분` : String(v));
  const pick = (o) => ({ day: o.day, time: o.time, flavor: o.flavor, size: o.size, count: o.count, minutes: o.minutes, lettering: !!o.lettering });
  const normCode = (v) => String(v || '').trim().toUpperCase();
  const codeOk = (c) => /^[A-Z0-9]{12}$/.test(c);
  const byId = (id) => (view ? view.orders.find((o) => o.id === id) : null);
  const cancelledOf = (id) => (view ? view.cancelled.find((o) => o.id === id) : null);
  // 다시 그릴 때마다 새로 생기는 버튼은 요소와 함께 사라지도록 직접 등록한다.
  const tap = (n, fn) => n.addEventListener('click', () => { if (!disposed) fn(); });
  // 현지 벽시계 값을 UTC로 놓고 분으로 바꿔, 날짜를 넘는 제작 시간도 그대로 비교한다.
  function minuteOf(day, time) {
    const [y, m, d] = String(day).split('-').map(Number), [h, mi] = String(time).split(':').map(Number);
    return Date.UTC(y, m - 1, d, h, mi) / 60000;
  }
  function overlapOf(s, exceptId) {
    if (!view) return [];
    const end = minuteOf(s.day, s.time), start = end - s.minutes;
    return view.orders.filter((o) => {
      if (o.done || o.id === exceptId) return false;
      const e = minuteOf(o.day, o.time);
      return start < e && e - o.minutes < end;
    }).map((o) => o.number).sort((a, b) => a - b);
  }
  function overlapText(hit) {
    const more = hit.length > PAGE ? ` 외 ${hit.length - PAGE}건` : '';
    return `작업 시간이 다른 제작 번호(${hit.slice(0, PAGE).join(', ')}${more})와 겹칩니다. 확인 후 예외로 진행할 수 있습니다.`;
  }
  const withHit = (input, hit) => (hit.length ? { ...input, overlap: hit } : input);
  // 기존 코드 연결과 이전 사양 조회는 '완료된' 이전 사양이 1건 이상 있을 때만 된다(done 필터는 일부러 유지).
  // 미완료 주문만 걸린 코드는 조회 결과가 비고 기존 연결도 막히며, 코드 연결 전체 해제(forget)만 할 수 있다.
  const pastOf = (c) => (view && c ? view.orders.filter((o) => o.done && o.code === c) : []);
  const sigOf = (c) => JSON.stringify(pastOf(c).map((o) => [o.id, pick(o)]));
  const sameSpec = (a, b) => !!a && !!b && KEYS.every((k) => a[k] === b[k]);
  const linkedOf = (c) => (view && c ? view.orders.filter((o) => o.code === c) : []);
  const looked = () => (lookup && lookup === normCode(codeIn.value) ? lookup : '');

  const mk = (tag, cls, text) => el(tag, cls || '', text == null ? '' : String(text));
  const note = (text, cls) => mk('p', cls || 'sbo-note', text);
  function mkBtn(text, cls) { const b = btn(text, 'sbo-btn' + (cls ? ' ' + cls : '')); b.type = 'button'; return b; }
  function field(tag, type) { const n = mk(tag, 'sbo-field'); if (type) n.type = type; return n; }
  function num(a, b) { const n = field('input', 'number'); n.min = String(a); n.max = String(b); n.step = '1'; n.inputMode = 'numeric'; return n; }
  function lab(text, control) { const w = labeled(text, control); w.classList.add('sbo-lab'); return w; }
  function check(text) {
    const box = mk('input', 'sbo-box'); box.type = 'checkbox';
    const l = mk('label', 'sbo-check'); l.append(box, mk('span', '', text));
    return [l, box];
  }
  function acts(...kids) { const r = row(...kids); r.classList.add('sbo-acts'); return r; }
  function section(key, title) {
    const d = mk('details', 'sbo-sec'), s = mk('summary', 'sbo-sum', title), p = mk('div', 'sbo-pane');
    s.id = `${gid}-${key}`; d.append(s, p);
    on(d, 'toggle', () => { if (d.open) ensureLoad(); });
    return [d, p, s.id];
  }
  function confirmBox(text, okText, ok, cancel, noText) {
    const box = mk('div', 'sbo-confirm'), p = mk('p', 'sbo-confirm-text', text);
    p.id = `${gid}-c${++cid}`; box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', p.id);
    const yes = mkBtn(okText, 'sbo-danger'), no = mkBtn(noText || '취소');
    tap(yes, ok); tap(no, () => { cancel(); });
    box.append(p, acts(yes, no));
    return box;
  }
  function focusConfirm(scope) { const b = scope.querySelector('.sbo-confirm .sbo-danger'); if (b && !b.disabled) b.focus(); }
  function pagerBtns(total, page, pickPage) {
    const pages = Math.ceil(total / PAGE);
    if (pages <= 1) return [];
    return [...new Set([0, page - 1, page, page + 1, pages - 1])].filter((p) => p >= 0 && p < pages).sort((a, b) => a - b).map((p) => {
      const b = mkBtn(String(p + 1), 'sbo-page');
      if (p === page) b.setAttribute('aria-current', 'page');
      on(b, 'click', () => {
        // 다시 그리면 누른 번호가 사라지므로 같은 페이저의 현재 번호로, 그 페이저도 없으면 구역 제목으로 포커스를 옮긴다.
        const box = b.parentNode, sec = b.closest('.sbo-sec');
        pickPage(p);
        const a = document.activeElement;
        if (disposed || (a && a !== document.body && a.isConnected)) return;
        const t = (box && box.isConnected && box.querySelector('[aria-current="page"]')) || (sec && sec.querySelector('summary'));
        if (t && !t.disabled) t.focus();
      });
      return b;
    });
  }
  function fill(sel, items, blank) {
    const key = items.join('\n');
    if (sel.dataset.key === key) return;
    const keep = sel.value;
    sel.dataset.key = key; sel.replaceChildren();
    if (blank) sel.append(new Option('', ''));
    items.forEach((v) => sel.append(new Option(v, v)));
    sel.value = items.includes(keep) ? keep : (blank ? '' : items[0] || '');
  }

  const root = mk('div', 'sbo');
  const status = mk('div', 'sbo-status');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.hidden = true; status.tabIndex = -1;
  const statusText = mk('p', 'sbo-status-text'), statusBtn = mkBtn('최신 내용 새로고침');
  statusBtn.hidden = true; status.append(statusText, statusBtn);
  const codeNote = mk('div', 'sbo-note');
  codeNote.setAttribute('role', 'status'); codeNote.hidden = true; codeNote.tabIndex = -1;

  const [secBook, pBook, bookId] = section('book', '가게 제작표');
  const todayBtn = mkBtn('오늘'), openBtn = mkBtn('미완료 전체'), startBtn = mkBtn('제작 시작순'), pickBtn = mkBtn('픽업순'), refreshBtn = mkBtn('최신 내용 새로고침');
  const dayIn = field('input', 'date'); dayIn.min = '2000-01-01'; dayIn.max = '2099-12-31';
  const bar = row(todayBtn, lab('날짜 선택', dayIn), openBtn, startBtn, pickBtn, refreshBtn); bar.classList.add('sbo-bar');
  const listBox = mk('ul', 'sbo-list'); listBox.setAttribute('aria-labelledby', bookId);
  const emptyNote = note(T.empty), oldNote = note(T.oldGuide), listPager = mk('div', 'sbo-pager');
  const form = mk('div', 'sbo-form'), formHead = mk('h4', 'sbo-h');
  const fDay = field('input', 'date'); fDay.min = '2000-01-01'; fDay.max = '2099-12-31';
  const fTime = field('input', 'time'); fTime.step = '60';
  const fFlavor = field('select'), fSize = field('select'), fCount = num(1, 999), fMin = num(1, 1440);
  const [letLab, fLet] = check('레터링 있음');
  const dupNote = note(T.dup, 'sbo-warn');
  const prevBtn = mkBtn('미리보기', 'sbo-primary'), cancelEditBtn = mkBtn('취소'), newBtn = mkBtn('새 주문 시작');
  const previewBox = mk('div', 'sbo-preview');
  const grid = mk('div', 'sbo-grid');
  grid.append(lab('픽업 날짜 2000~2099년', fDay), lab('픽업 시각 24시간', fTime), lab('맛', fFlavor), lab('크기', fSize), lab('수량 1~999개', fCount), lab('준비 시간 1~1440분', fMin));
  form.append(formHead, grid, note(T.total), letLab, note(T.letterNote), dupNote, acts(prevBtn, cancelEditBtn, newBtn), previewBox);
  pBook.append(note(T.keep), note(T.scope), bar, note(T.listGuide), listBox, emptyNote, oldNote, listPager, form);

  const [secLink, pLink, linkId] = section('link', '손님 이전 사양 연결과 조회');
  const linkFs = mk('fieldset', 'sbo-fs'); linkFs.append(mk('legend', 'sbo-legend', '연결 방식'));
  const radios = Object.keys(LINK).map((v) => {
    const r = mk('input', 'sbo-box'); r.type = 'radio'; r.name = `${gid}-link`; r.value = v;
    const l = mk('label', 'sbo-check'); l.append(r, mk('span', '', LINK[v])); linkFs.append(l);
    on(r, 'change', () => { if (!r.checked) return; linkMode = v; consentChk.checked = false; sameChk.checked = false; dropAdd(); renderAll(); });
    return r;
  });
  const [consentLab, consentChk] = check('손님에게 이전 사양 연결 동의를 직접 받았습니다');
  const codeIn = field('input', 'text');
  codeIn.maxLength = 12; codeIn.autocomplete = 'off'; codeIn.spellcheck = false; codeIn.setAttribute('autocapitalize', 'characters'); secure(codeIn);
  const lookupBtn = mkBtn('이전 사양 조회');
  const codeRow = row(lab('12자리 연결 코드 영문 대문자와 숫자', codeIn), lookupBtn); codeRow.classList.add('sbo-coderow');
  const lookBox = mk('div', 'sbo-look'), forgetBox = mk('div', 'sbo-look');
  const [sameLab, sameChk] = check('조회한 이전 사양과 같은 손님임을 확인했습니다');
  const forgetBtn = mkBtn('코드 연결 전체 해제');
  pLink.append(note(T.linkGuide), linkFs, consentLab, codeRow, lookBox, sameLab, acts(forgetBtn), forgetBox);

  const [secCmp, pCmp, cmpId] = section('cmp', '월별 작업 시간 비교');
  const monthSel = field('select'), summary = mk('p', 'sbo-sumline'), sampleEmpty = note('');
  const sampleList = mk('ul', 'sbo-slist'); sampleList.setAttribute('aria-labelledby', cmpId);
  const samplePager = mk('div', 'sbo-pager'), sBefore = num(1, 86400), sAfter = num(1, 86400), addSampleBtn = mkBtn('실측 기록 추가');
  const sampleForm = row(lab('수작업 실측 1~86400초', sBefore), lab('솔리오 실측 1~86400초', sAfter), addSampleBtn); sampleForm.classList.add('sbo-coderow');
  pCmp.append(note(T.cmpHelp), lab('조회 월', monthSel), summary, sampleForm, sampleEmpty, sampleList, samplePager);

  const askBox = mk('div', 'sbo-look');
  root.append(status, codeNote, askBox, secBook, secLink, secCmp);
  host.append(root);

  function say(text, err, refresh) {
    status.setAttribute('aria-live', err ? 'assertive' : 'polite');
    statusText.textContent = text || '';
    status.hidden = !text;
    status.classList.toggle('is-err', !!err);
    statusBtn.hidden = !refresh;
  }
  function focusStatus() {
    if (disposed || status.hidden) return;
    if (!statusBtn.hidden && !statusBtn.disabled) statusBtn.focus(); else status.focus();
  }
  function lockAll() { root.querySelectorAll('button, input, select').forEach((n) => { n.disabled = true; }); }
  function clean(d) {
    if (!d || typeof d !== 'object' || typeof d.revision !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.today))) return null;
    const arr = (v, f) => (Array.isArray(v) ? v.filter(f) : []);
    const str = (x) => typeof x === 'string';
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
    const order = (o) => o && str(o.id) && str(o.day) && str(o.time) && str(o.startDay) && str(o.startTime);
    return {
      revision: d.revision, today: d.today, now: isTime(d.now) ? d.now : '',
      flavors: arr(d.flavors, str), sizes: arr(d.sizes, str),
      orders: arr(d.orders, order), cancelled: arr(d.cancelled, order),
      samples: arr(d.samples, (s) => s && str(s.id) && str(s.day)),
      months: arr(d.months, (m) => m && str(m.month)),
      changes: arr(d.changes, (c) => c && Number.isInteger(c.number) && str(c.at) && str(c.kind) && obj(c.after)),
      catalog: arr(d.catalog, (r) => r && str(r.flavor) && str(r.size) && Array.isArray(r.extras) && Array.isArray(r.recipe)),
      options: arr(d.options, str), ingredients: arr(d.ingredients, str), units: arr(d.units, str),
      materials: arr(d.materials, (m) => m && str(m.day) && Array.isArray(m.totals) && Array.isArray(m.missing)),
      empty: d.empty === true, estimate: obj(d.estimate), recovery: obj(d.recovery)
    };
  }
  function wipe() {
    view = null; clearForm(); clearLink();
    pendDel = pendForget = pendSample = ask = null;
    sBefore.value = ''; sAfter.value = '';
    filter = { kind: 'day', day: '' }; listPage = 0; samplePage = 0; month = ''; dayIn.value = '';
    [fFlavor, fSize, monthSel].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
    [askBox, listBox, listPager, previewBox, lookBox, forgetBox, sampleList, samplePager].forEach((n) => n.replaceChildren());
    priceDesk.wipe(); dayDesk.wipe();
  }
  function dispose() { epoch += 1; busy = false; root.removeAttribute('aria-busy'); holdSource(false); wipe(); say(''); }
  function reload() { if (!disposed && ([secBook, secLink, secCmp].some((d) => d.open) || priceDesk.open() || dayDesk.open())) ensureLoad(); }
  function dropStaleEdit() {
    if (!editing || !view) return false;
    const o = byId(editing.id);
    if (o && !o.done && sameSpec(pick(o), editing.base)) return false;
    clearForm(); return true;
  }
  function fail(res) {
    const code = res && res.code;
    const msg = ERR[code] || (res && typeof res.message === 'string' && res.message) || ERR.STORE;
    // 끊긴 세션은 전부 비우고 자동 재조회를 막는다. 새로 읽기는 새로고침 버튼으로만 한다.
    if (code === 'AUTH_CHANGED') { wipe(); autoTried = true; }
    // 실패한 요청의 확인창은 서버와 어긋난 값일 수 있으니 닫고, 다시 열 때 최신 값으로 확인받는다.
    pendDel = pendForget = pendSample = ask = null;
    // 다른 화면이 먼저 바꾼 경우 편집 폼·미리보기·동의·조회값·목록 상세를 걷어 내고 수동 새로고침을 기다린다.
    if (code === 'STALE' || code === 'NOT_FOUND') {
      dropCode(); view = null; autoTried = true; preview = null; pendDel = pendForget = pendSample = ask = null;
      if (editing) clearForm();
      resetChoice(); lookup = ''; lookPage = 0;
    }
    // 입력이나 파일 문제는 다시 읽어도 풀리지 않으므로 새로고침을 권하지 않는다. 스스로 취소한 백업은 오류로 강조하지 않는다.
    say(msg, code !== 'BACKUP_CANCEL', !['VALUE', 'CONSENT', 'FULL', 'RATE', 'NO_PRICE', 'OPTION', 'QUOTE', 'BACKUP_OPEN', 'BACKUP_SAVE', 'BACKUP_CANCEL', 'EXPIRED'].includes(code));
  }
  async function run(input, done, auto) {
    if (disposed) { dispose(); return; }
    if (busy) { say(T.busy); return; }
    const ep = epoch;
    // 저장이나 갱신 요청 중에는 바깥 원문 수정과 새 주문을 막아서 응답, 발급 코드, 오류 안내가 버려지지 않게 한다. 비밀번호 칸은 요청마다 비운다.
    dayDesk.pw();
    if (input.op !== 'read') holdSource(true);
    busy = input.op; root.setAttribute('aria-busy', 'true'); lockAll();
    let res = null;
    try { res = await call('shopBook', input); } catch (e) { res = null; }
    busy = false; root.removeAttribute('aria-busy'); holdSource(false);
    if (disposed) { dispose(); return; }
    const data = res && res.ok === true ? clean(res.data) : null;
    if (ep !== epoch) {
      // reset·invalidate 뒤 늦은 응답은 성공 안내·발급 코드·실패 처리를 모두 버린다. 계정이 바뀐 응답만은 epoch와 무관하게 개인 내용을 모두 비운다.
      if (res && res.ok === false && res.code === 'AUTH_CHANGED') { fail(res); renderAll(); return; }
      // 비워지지 않은 같은 회원 화면이면 최신 보기만 조용히 받고, 무효화된 첫 자동 조회는 자동 조회 기회를 한 번 되살려 다시 읽는다.
      // 늦게 온 견적 결과와 복구 토큰은 화면에 남기지 않는다.
      if (view && data) { view = { ...data, estimate: null, recovery: null }; pendDel = pendForget = pendSample = ask = null; if (preview && preview.rev !== view.revision) preview = null; dropStaleEdit(); }
      else if (auto && !view) autoTried = false;
      renderAll(); reload(); return;
    }
    if (!data) { fail(res && res.ok === false ? res : { code: 'STORE' }); renderAll(); focusStatus(); return; }
    view = data; pendDel = pendForget = pendSample = ask = null;
    if (preview && preview.rev !== view.revision) preview = null;
    if (!READS.includes(input.op)) dropCode();
    if (done) done();
    const lost = dropStaleEdit();
    renderAll();
    if (lost) { dropCode(); say(ERR.STALE, true, true); focusStatus(); }
  }
  function ensureLoad() { if (!view && !autoTried && !busy && !disposed) { autoTried = true; run({ op: 'read' }, null, true); } }
  function refresh() { if (busy) { say(T.busy); return; } run({ op: 'read' }, () => say('')); }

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
    editing = null; preview = null; offered = false; wantFlavor = ''; wantSize = '';
  }
  function resetChoice() { linkMode = 'none'; consentChk.checked = false; sameChk.checked = false; sameSig = ''; }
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
        say(`제작 번호 ${p.number} 기록을 저장했습니다.`);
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
    run({ op: 'delete', revision: view.revision, id: o.id }, () => {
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
      : confirmBox(`${nameOf(o)} 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다. ${T.historyDel}`, '삭제', runAsk, closeAsk);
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
    li.append(head, meta, acts(doneB, editB, ...(o.done ? [] : [cancelB]), quoteB, histB, delB));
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
        li.append(confirmBox(`${nameOf(o)} 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다. ${T.historyDel}`, '삭제',
          () => run({ op: 'delete', revision: view.revision, id: o.id }, () => { if (editing && editing.id === o.id) clearForm(); say(`제작 번호 ${o.number} 기록을 삭제했습니다.`); }),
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
    } else {
      previewBox.append(mk('h4', 'sbo-h', `제작 번호 ${p.number} 수정 미리보기`), note(T.editGuide));
      const ul = mk('ul', 'sbo-diff');
      p.changed.forEach((k) => ul.append(mk('li', '', `${F[k]} 전 ${show(k, p.before[k])}, 후 ${show(k, s[k])}`)));
      previewBox.append(ul);
      if (dupOf(s, p.id)) previewBox.append(note(T.dup, 'sbo-warn'));
    }
    if (s.lettering) previewBox.append(note(T.letterNote));
    const save = mkBtn('저장', 'sbo-primary'), cancel = mkBtn('취소');
    const canSave = () => (p.mode !== 'edit' || p.changed.length > 0) && (!p.overlap.length || p.agreed);
    if (p.overlap.length) {
      const [seenLab, seenChk] = check(T.overlapSeen);
      seenChk.checked = p.agreed;
      seenChk.addEventListener('change', () => { p.agreed = seenChk.checked; save.disabled = !canSave(); });
      previewBox.append(note(overlapText(p.overlap), 'sbo-warn'), seenLab);
    }
    save.disabled = !canSave();
    on(save, 'click', savePreview);
    on(cancel, 'click', () => { preview = null; dropCode(); renderAll(); });
    previewBox.append(acts(save, cancel));
  }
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
      past.slice(lookPage * PAGE, lookPage * PAGE + PAGE).forEach((o) => ul.append(mk('li', '', `${o.day} ${o.flavor} ${o.size} ${o.count}개, 레터링 ${o.lettering ? '있음' : '없음'}`)));
      const pg = mk('div', 'sbo-pager');
      pg.append(...pagerBtns(past.length, lookPage, (p) => { lookPage = p; renderAll(); }));
      lookBox.append(head, ul, pg);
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
function createPriceDesk() {
  const S = {
    base: '맛+크기 단위 개당 기본가(원)', free: '레터링 무료 글자 수', per: '초과 글자당 요금(원)',
    opts: '선택한 고정 옵션 요금', ings: '재료명 단위 개당 양(정수)',
    save: '설정 저장하기', confirm: '수정 전 변경 내용을 확인합니다. 저장하면 현재 기준에 반영됩니다.', drop: '설정 삭제하기',
    rule: '한 개당 같은 조건 금액 × 수량으로 계산합니다.', letHelp: '실제 문구 입력 없이 전체 글자 수만 숫자로 입력합니다.',
    none: '가격이 등록되지 않은 맛과 크기입니다.', optOff: '선택한 옵션은 사용할 수 없습니다.',
    err: '설정 또는 입력 오류로 견적을 계산하지 못했습니다.',
    draft: '손님에게 보여 줄 초안입니다. 검토 후 복사합니다. 주문, 예약, 결제, 발송이 아닙니다.',
    copy: '견적 초안 복사하기', recalc: '현재 기준으로 다시 계산하기',
    recalcNote: '기존 주문 행을 현재 기준으로 다시 계산한 참고값이며 실제 견적이 아닙니다.',
    internal: '공방 내부 기록용이며 실제 결제, 확정, 보내기 기능이 아닙니다.',
    saved: '가격과 재료를 저장했습니다.', dropped: '가격과 재료를 삭제했습니다.',
    calc: '견적 계산', fromTitle: '제작표에서 사양 가져오기', check: '계산 전 입력값을 확인해 주세요.',
    menu: '메뉴를 선택해 주세요.', letters: '글자 수를 직접 확인해 주세요.'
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
  const resDl = mk('dl', 'sbo-dl'), resTotal = mk('p', 'sprice-total'), recalcNote = note(S.recalcNote, 'sbo-warn');
  const draftOut = secure(field('textarea')); draftOut.classList.add('sprice-draft'); draftOut.readOnly = true; draftOut.rows = 6;
  const copyBtn = mkBtn(S.copy, 'sbo-primary');
  resBox.append(resDl, resTotal, note(S.rule), recalcNote, note(S.draft), lab('견적 초안', draftOut), acts(copyBtn));
  pQuote.append(note(S.internal), fromBox, qGrid, note(S.letHelp), letWarn, qMenuNote, qOptFs, acts(calcBtn), resBox);
  root.append(secPrice, secQuote);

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
        for (const [k, d] of drafts) if (!d.dirty) drafts.delete(k);
        loadMenu();
      } else if (cur() !== shown) { pend = null; loadMenu(); }
    }
    renderPrice(ready); renderQuote(ready);
    if (jumpTo && ready) {
      const n = jumpTo; jumpTo = null;
      if (!n.disabled && !n.hidden) { n.focus(); if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function wipe() {
    drafts.clear(); qExtras.clear();
    pend = quote = from = qWant = jumpTo = resBuilt = shown = null;
    ver += 1; built = catBuilt = pendBuilt = qBuilt = lastRev = ''; had = false; pPage = iPage = 0; optDropped = false;
    [pBase, pFree, pPer, qCount, qLetters, draftOut].forEach((n) => { n.value = ''; });
    [pFlavor, pSize, qFlavor, qSize].forEach((x) => { x.replaceChildren(); delete x.dataset.key; });
    [optBox, ingBox, ingPager, pendBox, catList, catPager, qOptBox, resDl, resTotal].forEach((n) => n.replaceChildren());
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
  const open = () => secPrice.open || secQuote.open;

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
    if (e.key === 'Enter' && (e.target === qCount || e.target === qLetters)) { e.preventDefault(); if (!busy && view) calc(); }
  });
  on(calcBtn, 'click', calc);
  on(copyBtn, 'click', copy);

  function forget() { quote = null; from = null; }
  return { render, wipe, offer, open, forget };
}

function createDayDesk() {
  const KIND = { add: '처음 기록', edit: '수정', done: '완료', undo: '미완료로', cancel: '주문 취소', resume: '취소 되돌리기' };
  const MSG = {
    expired: '백업 미리보기를 확인한 지 5분이 지났거나 내용이 변경되어 백업을 다시 불러와야 합니다.',
    notEmpty: '빈 장부가 아니어서 복원할 수 없습니다. 기록이 없는 상태에서 다시 시도합니다.',
    open: '백업 파일(.soliobook)을 열지 못했습니다. 파일, 비밀번호, 같은 SYNK 회원 여부를 확인합니다.',
    rule: '비밀번호는 공백 없이 10~128자로 입력해야 하며 저장할 때는 같은 값을 두 번 입력해 주세요.',
    oldFile: '백업 시점 이후 삭제한 주문도 돌아오므로 오래된 파일 복원 시 주의합니다.',
    delWarn: '주문을 삭제하면 해당 이력도 함께 제거됩니다.'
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
    note('포함: 주문, 취소, 이력, 시간 비교, 가격표, 배합'), note('제외: 이전 사양 코드, 동의일, 이 PC의 별도 최소 주문시간과 공방 문구 규칙'),
    saveFs, openFs);
  root.append(secHist, secCancel, secBackup);
  [secHist, secCancel, secBackup].forEach(seeOnOpen);
  on(secBackup, 'toggle', () => { if (!secBackup.open) clearPw(); });

  function dropRec() { if (recTimer) clearTimeout(recTimer); recTimer = 0; rec = null; pendRestore = false; focusRec = false; }
  function clearPw() { pw1.value = ''; pw2.value = ''; pw3.value = ''; }
  function setRec(r) {
    const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
    dropRec();
    rec = { token: r.token, at: typeof r.at === 'string' ? r.at : '', rev: view.revision, exp: Date.now() + LIVE, orders: n(r.orders), cancelled: n(r.cancelled), samples: n(r.samples), rates: n(r.rates), changes: n(r.changes) };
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
      const li = itemRow(o, [['주문 취소', 'is-strong']], [...cancelBtns(o), histBtn(o)]), box = askAt(o.id, secCancel);
      if (box) li.append(box);
      cList.append(li);
    });
    cPager.append(...pagerBtns(list.length, cPage, pageTo((p) => { cPage = p; }, cPager)));
  }

  function renderRec() {
    recBox.replaceChildren(); recBox.hidden = !rec;
    if (!rec) return;
    const dl = mk('dl', 'sbo-dl');
    [['주문', rec.orders], ['취소', rec.cancelled], ['이력', rec.changes], ['시간 비교', rec.samples], ['가격표', rec.rates]]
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
      priceDesk.wipe(); wipeDay();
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

  return { render: renderDay, wipe: wipeDay, open: openDay, history: showHistory, pw: clearPw };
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
    lookupBtn.disabled = !ready || !codeOk(normCode(codeIn.value));
    forgetBtn.disabled = !ready || !lk || !linkedOf(lk).length;
    renderLookup();
  }
  function renderAll() {
    if (disposed) { dispose(); return; }
    const ready = !!view;
    if (ready) {
      if (!filter.day) filter.day = view.today;
      fill(fFlavor, view.flavors, true); fill(fSize, view.sizes, true);
      if (wantFlavor) fFlavor.value = view.flavors.includes(wantFlavor) ? wantFlavor : '';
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
    wantFlavor = str(fields.flavor).replace(/초코릿/g, '초콜릿').replace(/\s*케이크$/, '').trim();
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
    lookup = c; lookPage = 0; pendForget = null; sameChk.checked = false; dropAdd(); renderAll();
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

  const priceDesk = createPriceDesk();
  const dayDesk = createDayDesk();
  void linkId;
  renderAll();
  return { reset, invalidate, offer };
}
/* 누락 보고
 - 확정 문구에 없는 표시는 확정 문구의 일부만 다시 썼습니다: 목록 '제작 번호 N', 수정 전후 항목명(픽업 날짜·픽업 시각·맛·크기·수량·준비 시간·레터링), 값 단위 'N개'·'N분'·'N초', 레터링 '있음/없음', 상태 '완료/미완료', 페이지 번호 숫자 버튼.
 - 수정 미리보기의 바뀐 항목 줄은 '변경 비교 항목 표시' 형식을 그대로 다시 썼습니다.
 - '검토 마친 값 제작표에 채우기' 버튼은 정리 화면(동료 담당)에 있고 offer()만 부르는 것으로 보고, 이 함수에는 넣지 않았습니다.
 - 기존 코드 연결은 완료된 이전 사양이 1건 이상 조회되어야 '같은 손님 확인'을 체크할 수 있습니다. 미완료 주문만 걸린 코드는 연결할 수 없습니다.
 - 수정 내용이 없을 때, 동기화 실패 뒤 다시 읽는 중일 때를 따로 알리는 확정 문구가 없어 저장 버튼을 끄는 것으로만 처리했습니다. */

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
