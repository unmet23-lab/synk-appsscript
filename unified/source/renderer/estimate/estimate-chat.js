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
    keep: '직접 확인한 제작 사양과 보낸 견적, 수금, 원가 기록만 이 PC에 보관하며 제작표와 시간 비교는 각각 최대 2000건입니다. 실명, 연락처, 문구, 원문, 초안, 이미지는 저장할 수 없습니다.',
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
    historyDel: '주문을 삭제하면 해당 이력과 연결된 보낸 견적, 수금, 원가 기록까지 모두 함께 삭제됩니다.',
    money: '보낸 견적과 원가',
    staleQuote: '주문 사양이 바뀌어 최근 보낸 견적과 다릅니다. 다시 확인해 주세요.',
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
    NO_PRICE: '선택한 상품 또는 맛, 크기 또는 구분의 기본가가 없습니다. 가격과 재료 설정에서 먼저 등록합니다.',
    OPTION: '선택한 옵션을 사용할 수 없거나 요금 설정이 올바르지 않습니다.',
    QUOTE: '입력값 또는 가격 설정 문제로 견적을 계산할 수 없습니다.',
    BUSY: '다른 저장소 작업이 진행 중입니다. 끝난 뒤 다시 시도합니다.',
    CANCELLED: '취소된 주문에는 이 작업을 진행할 수 없습니다. 필요하면 취소를 되돌린 뒤 진행합니다.'
  };
  // 같은 오류 코드라도 장부 작업에서는 원인이 다르므로 작업별 안내를 먼저 쓴다.
  const LEDGER_ERR = {
    VALUE: '입력 형식이나 범위를 확인하고 필수 항목을 모두 채워주세요.',
    QUOTE: '견적 금액이나 사양이 현재 주문과 맞지 않아 저장할 수 없습니다.',
    NO_PRICE: '가격표가 없거나 금액 설정이 맞지 않아 처리할 수 없습니다.',
    RATE: '가격표가 없거나 금액 설정이 맞지 않아 처리할 수 없습니다.',
    OPTION: '설정에서 허용되지 않은 추가 옵션입니다.',
    CANCELLED: '취소된 주문에는 보낸 견적이나 원가를 기록할 수 없습니다.',
    NOT_FOUND: '해당 주문이나 견적 기록을 찾을 수 없습니다.',
    FULL: '장부 기록 한도 5000건에 도달해 삭제 후 다시 저장하세요.'
  };
  const VOID_ERR = '가장 최근 유효 견적만 무효 처리할 수 있습니다.';
  const USED_ERR = '기존 주문이나 이력에 쓰인 메뉴와 옵션은 삭제할 수 없습니다.';
  const OP_ERR = {
    sent: { ...LEDGER_ERR, VALUE: LEDGER_ERR.QUOTE },
    voidSent: { ...LEDGER_ERR, VALUE: VOID_ERR, QUOTE: VOID_ERR },
    cash: LEDGER_ERR,
    cost: LEDGER_ERR,
    label: { VALUE: LEDGER_ERR.VALUE, OPTION: LEDGER_ERR.VALUE, FULL: '메뉴 100개, 옵션 12개 한도에 도달했습니다. 필요 없는 항목을 삭제한 뒤 다시 저장하세요.' },
    dropLabel: { VALUE: USED_ERR, OPTION: USED_ERR },
    starter: { VALUE: LEDGER_ERR.VALUE, FULL: '메뉴 100개, 옵션 12개 한도에 도달했습니다. 필요 없는 항목을 삭제한 뒤 다시 저장하세요.', RATE: '이미 있는 메뉴는 덮지 않아요. 최신 내용 새로고침 뒤 다시 확인해 주세요.' },
    pricePreview: { VALUE: LEDGER_ERR.VALUE },
    priceBatch: { VALUE: LEDGER_ERR.VALUE, FULL: '메뉴 100개, 옵션 12개 한도에 도달했습니다. 필요 없는 항목을 삭제한 뒤 다시 저장하세요.', RATE: '이미 있는 메뉴는 덮지 않아요. 최신 내용 새로고침 뒤 다시 확인해 주세요.' },
    voice: { VALUE: LEDGER_ERR.VALUE },
    billPlan: { VALUE: LEDGER_ERR.VALUE, QUOTE: LEDGER_ERR.QUOTE, NOT_FOUND: LEDGER_ERR.NOT_FOUND },
    returnPlan: { VALUE: LEDGER_ERR.VALUE }
  };
  const F = { day: '픽업 날짜', time: '픽업 시각', flavor: '상품 또는 맛', size: '크기 또는 구분', count: '수량', minutes: '준비 시간', lettering: '레터링' };
  const KEYS = ['day', 'time', 'flavor', 'size', 'count', 'minutes', 'lettering'];
  const LINK = { none: '연결 안 함', new: '새 12자리 코드 만들기', existing: '기존 12자리 코드에 연결' };
  // 단골 메모는 정해진 가벼운 항목만 고른다. 자유 글은 받지 않는다.
  const MEMO = { prefs: ['간단한 안내', '자세한 안내', '포장 최소화', '선물용 포장'], cauts: ['문구 재확인', '시간 재확인', '옵션 재확인', '수량 재확인'] };
  const PAGE = 20;
  const READS = ['read', 'calc', 'backup', 'inspect', 'quotePdf', 'pricePreview', 'trySlot', 'stockNeeds', 'confirmPreview', 'confirmFile'];
  // 주문 확인서 전용 안내. 여기에 없는 PDF 오류는 견적서와 같은 안내를 쓴다.
  const CONFIRM_OPS = ['confirmPreview', 'confirmFile'];
  const CONFIRM_ERR = {
    QUOTE: '최신 발송 견적 없음 또는 장부 불일치',
    CONSENT: '대조 확인 체크 필요',
    PDF_SAVE: '저장 실패 경로와 권한 확인, 파일 열림 또는 공간 부족',
    PDF_CANCEL: '저장 취소'
  };
  const gid = 'sbo' + Math.random().toString(36).slice(2, 8);
  let cid = 0;
  let view = null, busy = false, autoTried = false, epoch = 0, backTo = 0;
  let filter = { kind: 'day', day: '' }, sort = 'start', listPage = 0, lookPage = 0, samplePage = 0, month = '';
  let editing = null, preview = null, offered = false, wantFlavor = '', wantSize = '';
  // pendDel은 제작표 행 안의 확인창 하나({ id, kind: 'delete' | 'undo' | 'cancel' }), ask는 취소된 주문용 별도 확인창이다.
  // pendLoad는 이전 완료 사양 불러오기 확인창, loaded는 지금 입력란에 불러온 원본 기록이다.
  let linkMode = 'none', lookup = '', pendDel = null, pendForget = null, pendSample = null, sameSig = '', ask = null, pendLoad = null, loaded = null;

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
  // 확인창이 열리자마자 누른 Enter가 삭제나 저장으로 이어지지 않도록 취소 쪽 버튼에 포커스를 둔다.
  function focusConfirm(scope) { const b = scope.querySelector('.sbo-confirm button:not(.sbo-danger)'); if (b && !b.disabled) b.focus(); }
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
  grid.append(lab('픽업 날짜(방문 또는 수령일) 2000~2099년', fDay), lab('픽업 시각(방문 또는 예약 시각) 24시간', fTime), lab(F.flavor, fFlavor), lab(F.size, fSize), lab('수량 1~999개', fCount), lab('준비 시간 1~1440분', fMin));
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
  // 단골 메모는 기존 연결 코드에 완료 이력이 있을 때만, 연결 동의와 따로 받은 동의와 본인 확인 뒤 보고 고친다. 열람한 내용은 화면에만 잠깐 둔다.
  const memoBox = mk('div', 'sbo-look'), memoHead = mk('h4', 'sbo-h', '단골 손님 선호와 주의 메모'), memoView = mk('div', 'sbo-look');
  memoHead.tabIndex = -1;
  const [memoOkLab, memoOk] = check('손님에게 메모 동의를 직접 받았습니다');
  const [memoSameLab, memoSame] = check('단골 본인임을 확인했습니다');
  const memoSeeBtn = mkBtn('메모 보기'), memoDelBtn = mkBtn('지우기'), memoSaveBtn = mkBtn('동의하고 저장', 'sbo-primary');
  let memo = null;
  memoBox.append(memoHead, note('단골 본인 확인과 동의, 기존 연결 코드가 있을 때만 정해진 가벼운 항목을 골라 적어요. 따로 요청해 보거나 언제든 지울 수 있고 공유나 내보내기에는 빠져요.'), note('확인과 동의 없이는 저장하거나 볼 수 없어요.'), note('메모 동의가 철회되면 연결 해제 또는 지우기로 바로 정리해 주세요.'), memoOkLab, memoSameLab, acts(memoSeeBtn, memoDelBtn), memoView);
  pLink.append(note(T.linkGuide), linkFs, consentLab, codeRow, lookBox, sameLab, acts(forgetBtn), forgetBox, memoBox);

  const [secCmp, pCmp, cmpId] = section('cmp', '월별 작업 시간 비교');
  const monthSel = field('select'), summary = mk('p', 'sbo-sumline'), sampleEmpty = note('');
  const sampleList = mk('ul', 'sbo-slist'); sampleList.setAttribute('aria-labelledby', cmpId);
  const samplePager = mk('div', 'sbo-pager'), sBefore = num(1, 86400), sAfter = num(1, 86400), addSampleBtn = mkBtn('실측 기록 추가');
  const sampleForm = row(lab('수작업 실측 1~86400초', sBefore), lab('솔리오 실측 1~86400초', sAfter), addSampleBtn); sampleForm.classList.add('sbo-coderow');
  pCmp.append(note(T.cmpHelp), lab('조회 월', monthSel), summary, sampleForm, sampleEmpty, sampleList, samplePager);

  const askBox = mk('div', 'sbo-look');
  const clockBox = mk('div', 'sbo-look'), clockText = note('', 'sbo-warn'), clockBtn = mkBtn('최신 내용 새로고침');
  clockBox.hidden = true; clockBox.append(clockText, acts(clockBtn));
  on(clockBtn, 'click', refresh);
  root.append(status, clockBox, codeNote, askBox, secBook, secLink, secCmp);
  // 길게 누른 키의 반복 입력이 새로 포커스된 버튼까지 누르지 않게 막는다. 입력칸의 Space 반복은 그대로 둔다.
  root.addEventListener('keydown', (e) => {
    if (!e.repeat) return;
    if (e.key === 'Enter' || (e.key === ' ' && e.target.closest('button, summary'))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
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
  // 여러 줄 입력칸은 잠그기 전 상태를 기억했다가 요청이 끝나면 그대로 되돌린다.
  const lockedText = new Map();
  function lockAll() {
    root.querySelectorAll('textarea').forEach((n) => { if (!lockedText.has(n)) lockedText.set(n, n.disabled); });
    root.querySelectorAll('button, input, select, textarea').forEach((n) => { n.disabled = true; });
  }
  function freeText() { lockedText.forEach((was, n) => { n.disabled = was; }); lockedText.clear(); }
  function clean(d, withNote, withPrice, op) {
    if (!d || typeof d !== 'object' || typeof d.revision !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.today))) return null;
    // 단골 메모는 메모 보기 응답에서만 받고, 정해진 항목이 아니거나 겹치면 버린다.
    const memoList = (v, list) => (Array.isArray(v) && v.length <= list.length && new Set(v).size === v.length && v.every((x) => list.includes(x)) ? v.slice() : null);
    const sn = withNote && d.serviceNote && typeof d.serviceNote === 'object' && !Array.isArray(d.serviceNote) ? d.serviceNote : null;
    const sp = sn && memoList(sn.preferences, MEMO.prefs), sc = sn && memoList(sn.cautions, MEMO.cauts);
    const arr = (v, f) => (Array.isArray(v) ? v.filter(f) : []);
    const str = (x) => typeof x === 'string';
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
    const order = (o) => o && str(o.id) && str(o.day) && str(o.time) && str(o.startDay) && str(o.startTime);
    // 장부 필드가 없는 응답에서도 화면이 멈추지 않도록 빈 값으로 받는다.
    const zero = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
    const custom = obj(d.custom) || {}, insight = obj(d.insight) || {};
    // 말투, 지급 계획, 재주문일은 형식이 맞는 값만 받고 없으면 설정 없음으로 본다.
    const grow = obj(d.growth) || {}, gv = obj(grow.voice) || {};
    const upto = (x, n) => (Number.isInteger(x) && x >= 0 && x <= n ? x : 0);
    const wonOk = (x) => Number.isSafeInteger(x) && x >= 0;
    const growth = {
      voice: { hello: upto(gv.hello, 3), end: upto(gv.end, 3), ask: upto(gv.ask, 2) },
      bills: arr(grow.bills, (b) => obj(b) && str(b.id) && Number.isSafeInteger(b.seq) && wonOk(b.deposit) && (b.deposit ? realDate(b.first) : b.first === '') && realDate(b.final)),
      returns: arr(grow.returns, (r) => obj(r) && str(r.id) && realDate(r.day))
    };
    // 가격표 미리보기는 미리보기 요청의 응답에서만 받는다.
    const pp = withPrice ? obj(d.pricePreview) : null;
    const pricePreview = pp ? {
      skipped: zero(pp.skipped),
      rows: arr(pp.rows, (r) => obj(r) && Number.isSafeInteger(r.line) && str(r.flavor) && str(r.size) && wonOk(r.base) && Array.isArray(r.extras) && r.extras.every((x) => obj(x) && str(x.name) && wonOk(x.price)))
    } : null;
    // 영업 시간과 보유 재고는 하나라도 형식이 어긋나면 일부만 쓰지 않고 통째로 막는다. 장부는 그대로 보여 준다.
    const every = (v, f) => Array.isArray(v) && v.every((x) => f(x));
    const amountOk = (x) => Number.isFinite(x) && x >= 0;
    const plan = obj(d.planning), ph = plan ? obj(plan.hours) : null;
    const hoursOk = !!plan && (plan.hours === null || (!!ph && isTime(ph.open) && isTime(ph.close) && ph.open < ph.close
      && Number.isInteger(ph.limit) && ph.limit >= 1 && ph.limit <= 9999
      && every(ph.closed, (x) => Number.isInteger(x) && x >= 0 && x <= 6) && every(ph.holidays, realDate)));
    const lotsOk = !!plan && every(plan.lots, (l) => obj(l) && str(l.id) && str(l.name) && str(l.unit) && Number.isSafeInteger(l.amount) && l.amount > 0 && (l.expiry === '' || realDate(l.expiry)));
    const planOk = !!plan && plan.bad === false && hoursOk && lotsOk;
    const planning = {
      hours: planOk && ph ? { open: ph.open, close: ph.close, limit: ph.limit, closed: ph.closed.slice(), holidays: ph.holidays.slice() } : null,
      lots: planOk ? plan.lots.map((l) => ({ id: l.id, name: l.name, unit: l.unit, amount: l.amount, expiry: l.expiry })) : [],
      bad: !planOk
    };
    // 일정 확인, 재료 계산, 확인서 미리보기는 각각 그 요청의 응답에서만 받는다.
    const sl = op === 'trySlot' ? obj(d.slot) : null;
    const slot = sl && typeof sl.ok === 'boolean' && every(sl.reasons, str) && every(sl.clashes, Number.isSafeInteger) && every(sl.overdue, Number.isSafeInteger) ? {
      ok: sl.ok, reasons: sl.reasons.slice(), clashes: sl.clashes.slice(), overdue: sl.overdue.slice(),
      choices: arr(sl.choices, (c) => obj(c) && realDate(c.day) && isTime(c.time) && isTime(c.startTime)),
      used: zero(sl.used), limit: zero(sl.limit)
    } : null;
    const st = op === 'stockNeeds' ? obj(d.stockPlan) : null;
    const stockPlan = st && every(st.rows, (r) => obj(r) && str(r.name) && str(r.unit) && [r.need, r.stock, r.used, r.short, r.expired].every(amountOk) && (r.firstShort === '' || realDate(r.firstShort)))
      && every(st.missing, Number.isSafeInteger) && every(st.overdue, Number.isSafeInteger) && every(st.expiredIds, str) && every(st.unknownIds, str) ? {
      rows: st.rows.slice(), missing: st.missing.slice(), overdue: st.overdue.slice(), expiredIds: st.expiredIds.slice(), unknownIds: st.unknownIds.slice()
    } : null;
    const cs = op === 'confirmPreview' ? obj(d.confirmSheet) : null, cf = cs ? obj(cs.fields) : null;
    const confirmSheet = cs && cf && Number.isSafeInteger(cs.number) && Number.isSafeInteger(cs.seq) && realDate(cs.day) && isTime(cs.time)
      && str(cs.flavor) && str(cs.size) && Number.isSafeInteger(cs.count) && every(cs.extras, str) && typeof cs.lettering === 'boolean'
      && [cf.place, cf.design, cf.policy, cf.letter].every(str) && wonOk(cs.total)
      && (cs.received === null || Number.isSafeInteger(cs.received)) && (cs.balance === null || Number.isSafeInteger(cs.balance))
      && every(cs.diff, (x) => obj(x) && str(x.key)) ? {
      number: cs.number, seq: cs.seq, day: cs.day, time: cs.time, flavor: cs.flavor, size: cs.size, count: cs.count,
      extras: cs.extras.slice(), lettering: cs.lettering,
      fields: { place: cf.place, design: cf.design, policy: cf.policy, letter: cf.letter },
      total: cs.total, received: cs.received, balance: cs.balance,
      diff: cs.diff.map((x) => ({ key: x.key, before: x.before, after: x.after }))
    } : null;
    // 공방 작업 계산이 실패하면 work는 null로 오고, 기존 화면은 그대로 쓴다.
    const w = obj(d.work);
    const work = w ? {
      ...w,
      plan: arr(w.plan, obj),
      morning: obj(w.morning),
      materials: arr(w.materials, (m) => m && str(m.day) && Array.isArray(m.totals) && Array.isArray(m.missing)),
      reports: arr(w.reports, (r) => r && str(r.month)),
      repriced: arr(w.repriced, (r) => r && Number.isInteger(r.number))
    } : null;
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
      accounts: arr(d.accounts, (a) => a && Number.isInteger(a.number) && Array.isArray(a.quotes) && Array.isArray(a.cash)),
      closing: arr(d.closing, (c) => c && str(c.day)),
      insight: { edits: zero(insight.edits), fields: arr(insight.fields, (f) => f && str(f.key) && Number.isSafeInteger(f.count)), timed: zero(insight.timed), minutes: zero(insight.minutes) },
      custom: Object.fromEntries(['menus', 'addons', 'menuFirst', 'menuLast', 'addonFirst', 'addonLast'].map((k) => [k, arr(custom[k], str)])),
      empty: d.empty === true, estimate: obj(d.estimate), recovery: obj(d.recovery), work,
      serviceNote: sp && sc ? { preferences: sp, cautions: sc } : null,
      growth, pricePreview, planning, slot, stockPlan, confirmSheet
    };
  }
  function wipe() {
    view = null; clearForm(); clearLink();
    pendDel = pendForget = pendSample = ask = null;
    sBefore.value = ''; sAfter.value = '';
    filter = { kind: 'day', day: '' }; listPage = 0; samplePage = 0; month = ''; dayIn.value = '';
    [fFlavor, fSize, monthSel].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
    [askBox, listBox, listPager, previewBox, lookBox, forgetBox, memoView, sampleList, samplePager].forEach((n) => n.replaceChildren());
    priceDesk.wipe(); dayDesk.wipe(); moneyDesk.wipe(); closeDesk.wipe(); workDesk.wipe(); learnDesk.wipe();
    growDesks.forEach((d) => d.wipe());
    clockBox.hidden = true; clockText.textContent = ''; autoAt = 0; autoDay = ''; typed.clear();
  }
  function dispose() { stopClock(); epoch += 1; busy = false; root.removeAttribute('aria-busy'); holdSource(false); wipe(); say(''); }
  // 가상 연습 중에는 실제 장부를 자동으로 다시 읽지 않는다.
  function reload() { if (!disposed && !learnDesk.practicing() && ([secBook, secLink, secCmp].some((d) => d.open) || priceDesk.open() || dayDesk.open() || moneyDesk.open() || closeDesk.open() || workDesk.open() || learnDesk.open() || growDesks.some((d) => d.open()))) ensureLoad(); }
  // 매장 PC 달력 기준으로 지금 날짜와 시각을 읽는다.
  function pcNow() {
    const d = new Date();
    return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  function clockGap() {
    if (!view) return null;
    const p = pcNow();
    if (p.day !== view.today) return { day: true, p, min: 0 };
    return view.now ? { day: false, p, min: minuteOf(p.day, p.time) - minuteOf(view.today, view.now) } : null;
  }
  // 입력 중인 폼, 미리보기, 확인창, 발급 코드, 백업과 비밀번호, 가상 연습이 하나라도 있으면 자동으로 다시 읽지 않는다.
  function calm() {
    if (!view || busy || disposed || document.visibilityState !== 'visible' || learnDesk.practicing()) return false;
    if (editing || preview || pendDel || pendForget || pendSample || ask || !codeNote.hidden) return false;
    if ([priceDesk, moneyDesk, closeDesk, ...growDesks].some((d) => d.open()) || dayDesk.keep()) return false;
    if (codeIn.value || lookup || linkMode !== 'none' || [fDay, fTime, fCount, fMin, sBefore, sAfter].some((n) => n.value) || fFlavor.value || fSize.value || fLet.checked) return false;
    for (const [n, rev] of typed) if (!n.isConnected || rev !== view.revision) typed.delete(n);
    if ([...typed.keys()].some((n) => (n.type === 'checkbox' || n.type === 'radio' ? n.checked : n.value))) return false;
    const a = document.activeElement;
    return !(a && (a.matches('input, select, textarea') || a.isContentEditable));
  }
  // 타이머는 기준 시각 안내만 고치고 전체 화면은 다시 그리지 않는다.
  function renderClock() {
    const g = clockGap(), old = !!g && (g.day || g.min >= 30);
    clockBox.hidden = !old;
    clockText.textContent = !old ? '' : g.day
      ? `PC 날짜가 ${g.p.day}로 바뀌어 기준 날짜 ${view.today} 내용이 지났습니다. 최신 내용 새로고침을 눌러 주세요.`
      : `기준 시각 ${view.now} 이후 ${g.min}분이 지났습니다. 일정과 금액은 최신 내용 새로고침 뒤 확인해 주세요.`;
    clockBtn.disabled = !!busy || !!disposed;
  }
  function tick(back) {
    if (disposed) { stopClock(); return; }
    renderClock();
    const g = clockGap();
    if (!g || !(g.day || (back && g.min >= 2)) || !(workDesk.open() || dayDesk.open() || secCmp.open || learnDesk.open()) || !calm()) return;
    // 자동으로 다시 읽은 뒤 2분 안에는 되풀이하지 않되, 그사이 PC 날짜가 바뀌었으면 바로 다시 읽는다.
    if (Date.now() - autoAt < 120000 && !(g.day && g.p.day !== autoDay)) return;
    autoAt = Date.now(); autoDay = g.p.day;
    run({ op: 'read' });
  }
  function stopClock() {
    clearInterval(clockTimer);
    clearTimeout(backTimer); backTimer = 0;
    document.removeEventListener('visibilitychange', onBack);
    window.removeEventListener('focus', onBack);
  }
  function dropStaleEdit() {
    if (!editing || !view) return false;
    const o = byId(editing.id);
    if (o && !o.done && sameSpec(pick(o), editing.base)) return false;
    clearForm(); return true;
  }
  function fail(res, op) {
    const code = res && res.code;
    const msg = (CONFIRM_OPS.includes(op) && CONFIRM_ERR[code]) || ((op === 'quotePdf' || CONFIRM_OPS.includes(op)) && priceDesk.pdfErr[code]) || (OP_ERR[op] && OP_ERR[op][code]) || ERR[code] || (res && typeof res.message === 'string' && res.message) || ERR.STORE;
    // 끊긴 세션은 전부 비우고 자동 재조회를 막는다. 새로 읽기는 새로고침 버튼으로만 한다.
    if (code === 'AUTH_CHANGED') { wipe(); autoTried = true; }
    // 실패한 요청의 확인창은 서버와 어긋난 값일 수 있으니 닫고, 다시 열 때 최신 값으로 확인받는다.
    pendDel = pendForget = pendSample = ask = null;
    // 다른 화면이 먼저 바꾼 경우 편집 폼·미리보기·동의·조회값·목록 상세를 걷어 내고 수동 새로고침을 기다린다.
    if (code === 'STALE' || code === 'NOT_FOUND') {
      dropCode(); view = null; autoTried = true; preview = null; pendDel = pendForget = pendSample = ask = null;
      moneyDesk.wipe(); closeDesk.wipe();
      growDesks.forEach((d) => d.wipe());
      if (editing) clearForm();
      resetChoice(); lookup = ''; lookPage = 0;
    }
    // 입력이나 파일 문제는 다시 읽어도 풀리지 않으므로 새로고침을 권하지 않는다. 스스로 취소한 백업은 오류로 강조하지 않는다.
    say(msg, code !== 'BACKUP_CANCEL' && code !== 'PDF_CANCEL', !['VALUE', 'CONSENT', 'FULL', 'RATE', 'NO_PRICE', 'OPTION', 'QUOTE', 'BACKUP_OPEN', 'BACKUP_SAVE', 'BACKUP_CANCEL', 'EXPIRED', 'PDF_CANCEL', 'PDF_LOGO', 'PDF_INPUT', 'PDF_SAVE'].includes(code) || (['starter', 'priceBatch'].includes(op) && code === 'RATE'));
  }
  // 장부 조회가 성공할 때마다 올라가며, 확인서 미리보기와 대조 동의를 새로 받게 하는 기준이다.
  let readTurn = 0;
  async function run(input, done, auto) {
    if (disposed) { dispose(); return; }
    if (busy) { say(T.busy); return; }
    const ep = epoch;
    // 단골 메모 열람 결과는 메모 보기가 아닌 다른 요청이 시작되면 바로 지운다.
    if (input.op !== 'recall') memo = null;
    // 저장이나 갱신 요청 중에는 바깥 원문 수정과 새 주문을 막아서 응답, 발급 코드, 오류 안내가 버려지지 않게 한다. 비밀번호 칸은 요청마다 비운다.
    dayDesk.pw();
    if (input.op !== 'read') holdSource(true);
    busy = input.op; root.setAttribute('aria-busy', 'true'); lockAll();
    let res = null;
    try { res = await call('shopBook', input); } catch (e) { res = null; }
    busy = false; root.removeAttribute('aria-busy'); holdSource(false); freeText();
    if (disposed) { dispose(); return; }
    const data = res && res.ok === true ? clean(res.data, input.op === 'recall', input.op === 'pricePreview', input.op) : null;
    // 같은 판을 다시 읽었거나 자동으로 읽은 경우도 모두 센다.
    if (data && input.op === 'read') readTurn += 1;
    if (ep !== epoch) {
      // reset·invalidate 뒤 늦은 응답은 성공 안내·발급 코드·실패 처리를 모두 버린다. 계정이 바뀐 응답만은 epoch와 무관하게 개인 내용을 모두 비운다.
      if (res && res.ok === false && res.code === 'AUTH_CHANGED') { fail(res); renderAll(); return; }
      // 비워지지 않은 같은 회원 화면이면 최신 보기만 조용히 받고, 무효화된 첫 자동 조회는 자동 조회 기회를 한 번 되살려 다시 읽는다.
      // 늦게 온 견적 결과와 복구 토큰은 화면에 남기지 않는다.
      if (view && data) { followToday(data); view = { ...data, estimate: null, recovery: null, serviceNote: null, pricePreview: null, slot: null, stockPlan: null, confirmSheet: null }; pendDel = pendForget = pendSample = ask = null; if (preview && preview.rev !== view.revision) preview = null; dropStaleEdit(); }
      else if (auto && !view) autoTried = false;
      renderAll(); reload(); return;
    }
    if (!data) { fail(res && res.ok === false ? res : { code: 'STORE' }, input.op); renderAll(); focusStatus(); return; }
    followToday(data); view = data; pendDel = pendForget = pendSample = ask = null;
    if (preview && preview.rev !== view.revision) preview = null;
    if (!READS.includes(input.op)) dropCode();
    if (done) done();
    // 가격표 미리보기, 일정 확인, 재료 계산, 확인서 미리보기는 성공 콜백에서만 쓰고 화면 값에는 남기지 않는다.
    if (view) { view.pricePreview = null; view.slot = null; view.stockPlan = null; view.confirmSheet = null; }
    const lost = dropStaleEdit();
    renderAll();
    if (lost) { dropCode(); say(ERR.STALE, true, true); focusStatus(); }
  }
  // 오늘 날짜를 보던 목록만 새 판의 오늘로 따라가고, 다른 날짜와 미완료 목록은 그대로 둔다.
  function followToday(next) {
    if (view && next && filter.kind === 'day' && filter.day === view.today && next.today !== view.today) { filter.day = next.today; listPage = 0; }
  }
  function ensureLoad() { if (!view && !autoTried && !busy && !disposed && !learnDesk.practicing()) { autoTried = true; run({ op: 'read' }, null, true); } }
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
  function createIntakeDesk() {
    const M = {
      lead: '엑셀 xlsx 첫 시트와 CSV는 파일 고르기로, 가격표는 붙여넣기로 100줄까지 메뉴, 크기, 옵션만 불러와요.',
      how: '한 줄에 메뉴, 크기, 기본가, 옵션, 추가금 순서로 적어요. 예: 딸기,1호,42000,토퍼,1000 크기가 없으면 기본으로 넣어요.',
      size: '엑셀 xlsx는 4MB, CSV는 256KB, 사진은 8MB까지 한 번에 한 개만 넣어요. 사진 글자 읽기는 Windows 한국어 글자 인식에서만 돼요.',
      skip: '수식, 중복, 기존 단가, 애매한 줄은 건너뛰어요.',
      check: '원본을 대조해 주세요. 파일과 원문은 저장하지 않고, 문구비와 재료는 비워 둬요.',
      need: '문구비와 재료는 필요하면 등록한 뒤 가격과 재료 설정에서 직접 넣어 주세요.',
      backup: '파일, 원문, 입력 칸은 남기지 않고 등록한 가격표는 장부 백업에 함께 들어가요.',
      agree: '원본과 한 줄씩 대조했어요.',
      file: 'xlsx, CSV, PNG, JPEG 파일 한 개만 정해진 용량 안에서 넣을 수 있어요.',
      hasText: '입력칸에 글이 있어 사진을 받지 않았어요. 글을 비운 뒤 다시 넣어 주세요.',
      reading: '사진에서 글자를 읽는 중이에요.',
      ocrDone: '사진 글자를 입력칸에 넣었어요. 잘못 읽은 곳을 고친 뒤 불러오기를 눌러 주세요.',
      ocrNo: '이 PC에서는 사진 글자 읽기를 쓸 수 없어요. 가격표를 직접 붙여넣어 주세요.',
      ocrBad: '사진에서 글자를 읽지 못했어요. 가격표를 직접 붙여넣어 주세요.',
      ready: '파일을 골랐어요. 불러오기를 눌러 미리 확인해 주세요.',
      long: '글이 너무 길어요. 100줄 안으로 나눠서 넣어 주세요.',
      late: '입력이 바뀌어 늦게 온 결과는 넣지 않았어요. 다시 불러와 주세요.',
      none: '등록할 수 있는 줄이 없어요. 수식, 중복, 기존 단가, 애매한 줄은 건너뛰어요.',
      stale: '장부가 바뀌어 미리보기를 닫았어요. 다시 불러와 대조해 주세요.',
      editFile: '원본 파일을 고친 뒤 다시 골라 주세요.',
      done: '선택 메뉴를 등록했어요.'
    };
    // 가격표 미리보기는 공통 안내가 먼저 있어도 형식 오류만 전용 안내로 덮고, 나머지 정해진 안내는 그대로 둔다.
    OP_ERR.pricePreview = { ...(OP_ERR.pricePreview || {}), VALUE: '불러올 수 있는 형식이 아니에요. 엑셀 xlsx 첫 시트, CSV, 붙여넣은 글을 확인해 주세요.' };
    if (!OP_ERR.priceBatch) OP_ERR.priceBatch = { VALUE: LEDGER_ERR.VALUE, OPTION: LEDGER_ERR.OPTION, FULL: '메뉴 100개, 옵션 12개 한도에 도달했습니다. 필요 없는 항목을 삭제한 뒤 다시 저장하세요.', RATE: '이미 있는 메뉴는 덮지 않아요. 최신 내용 새로고침 뒤 다시 확인해 주세요.' };
    if (!READS.includes('pricePreview')) READS.push('pricePreview');
    const MAX_TEXT = 12000, CAP = { xlsx: 4 * 1048576, csv: 256 * 1024, img: 8 * 1048576 };
    let gen = 0, job = null, src = null, fromOcr = false, pv = null, drawn = null, boxes = [];

    const [sec, pane] = section('intake', '가격표 한꺼번에 등록');
    pane.classList.add('sgintake');
    const fileIn = field('input', 'file');
    fileIn.accept = '.xlsx,.csv,.png,.jpg,.jpeg,image/png,image/jpeg';
    const txt = field('textarea');
    txt.rows = 6; txt.wrap = 'off'; txt.spellcheck = false; txt.placeholder = '딸기,1호,42000,토퍼,1000';
    const fileInfo = note('', 'sbo-note sgintake-file');
    const msg = note('', 'sbo-note sgintake-msg');
    msg.tabIndex = -1; msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    const loadBtn = mkBtn('불러오기', 'sbo-primary');
    const pvBox = mk('div', 'sgintake-pv'), pvHead = mk('p', 'sbo-h', '불러온 메뉴 대조'), count = note('', 'sbo-note sgintake-count');
    pvHead.tabIndex = -1;
    const list = mk('ul', 'sgintake-list');
    const allBtn = mkBtn('모두 선택'), noneBtn = mkBtn('모두 해제');
    const [agreeLab, agreeBox] = check(M.agree);
    const saveBtn = mkBtn('선택 등록', 'sbo-primary'), editBtn = mkBtn('수정'), cancelBtn = mkBtn('취소');
    pvBox.append(pvHead, count, note(M.check), acts(allBtn, noneBtn), list, agreeLab, acts(saveBtn, editBtn, cancelBtn));
    pvBox.hidden = true; fileInfo.hidden = true;
    const pickLab = lab('엑셀 xlsx, CSV, 사진 파일 고르기', fileIn);
    pickLab.classList.add('sgintake-pick');
    const help = mk('details', 'sgintake-help');
    help.append(mk('summary', '', '도움말'), note(M.how), note(M.size), note(M.skip), note(M.need), note(M.backup));
    pane.append(note(M.lead), pickLab, fileInfo, lab('가격표 붙여넣기', txt), acts(loadBtn), msg, help, pvBox);
    root.insertBefore(sec, secBook);

    const tell = (t) => { msg.textContent = t || ''; };
    const won = (n) => `${n.toLocaleString('ko-KR')}원`;
    const okInt = (x, a, b) => Number.isSafeInteger(x) && x >= a && x <= b;
    const okName = (s) => typeof s === 'string' && !!s.trim() && s.length <= 60;
    const idle = () => !!view && !busy && !job && !disposed;
    function magic(kind, b) {
      if (kind === 'xlsx') return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
      if (kind === 'img') return (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff);
      return b.length > 0;
    }
    // 장부가 돌려준 미리보기는 정해진 모양만 받고, 하나라도 어긋나면 통째로 버린다.
    function takePv(p) {
      if (!p || typeof p !== 'object' || !Array.isArray(p.rows) || p.rows.length > 100 || !okInt(p.skipped, 0, 1e6)) return null;
      const rows = [];
      for (const r of p.rows) {
        if (!r || !okInt(r.line, 1, 1e6) || !okName(r.flavor) || typeof r.size !== 'string' || r.size.length > 60 || !okInt(r.base, 0, 100000000) || !Array.isArray(r.extras) || r.extras.length > 12) return null;
        const extras = [];
        for (const e of r.extras) {
          if (!e || !okName(e.name) || !okInt(e.price, 0, 10000000)) return null;
          extras.push({ name: e.name, price: e.price });
        }
        rows.push({ line: r.line, flavor: r.flavor, size: r.size, base: r.base, extras });
      }
      return { rows, skipped: p.skipped };
    }
    function dropPv() { pv = null; drawn = null; boxes = []; list.replaceChildren(); agreeBox.checked = false; pvBox.hidden = true; }
    function drawPv() {
      list.replaceChildren(); boxes = []; drawn = pv;
      pvBox.hidden = !pv;
      if (!pv) return;
      const cur = pv;
      cur.rows.forEach((r, i) => {
        const extra = r.extras.map((e) => `옵션 ${e.name} 추가금 ${won(e.price)}`).join(', ');
        const full = `${r.line}번째 줄, ${r.flavor}, ${r.size || '기본'}, 기본가 ${won(r.base)}${extra ? `, ${extra}` : ''}`;
        const [l, box] = check(full);
        // 화면에는 금액을 오른쪽 열로 맞춰 나누고, 읽어 주는 이름은 한 문장 그대로 둔다.
        box.setAttribute('aria-label', full);
        l.querySelector('span').replaceChildren(
          mk('span', 'sgintake-line', `${r.line}번째 줄`),
          mk('span', 'sgintake-name', `${r.flavor}, ${r.size || '기본'}`),
          mk('span', 'sgintake-cost', `기본가 ${won(r.base)}`),
          ...r.extras.flatMap((e) => [mk('span', 'sgintake-opt', `옵션 ${e.name}`), mk('span', 'sgintake-add', `추가금 ${won(e.price)}`)])
        );
        box.checked = cur.on[i];
        on(box, 'change', () => { cur.on[i] = box.checked; agreeBox.checked = false; syncPv(); });
        boxes.push(box);
        const li = mk('li', 'sgintake-row');
        li.append(l); list.append(li);
      });
    }
    function syncPv() {
      if (!pv) return;
      const ok = idle(), n = pv.on.filter(Boolean).length;
      count.textContent = `${pv.rows.length}줄 중 ${n}줄 선택, 건너뛴 줄 ${pv.skipped}줄`;
      boxes.forEach((b) => { b.disabled = !ok; });
      [allBtn, noneBtn, editBtn, cancelBtn, agreeBox].forEach((b) => { b.disabled = !ok; });
      saveBtn.disabled = !ok || !agreeBox.checked || !n;
    }
    function render() {
      if (view && view.pricePreview != null) view.pricePreview = null;
      if (pv && (!view || pv.rev !== view.revision)) { dropPv(); tell(M.stale); }
      const ok = idle();
      fileIn.disabled = !ok;
      txt.readOnly = !!job;
      loadBtn.disabled = !ok || !(src || txt.value.trim());
      fileInfo.hidden = !src;
      fileInfo.textContent = src ? `고른 파일: ${src.name}` : '';
      if (drawn !== pv) drawPv();
      syncPv();
    }
    function wipe() {
      gen += 1; job = null; src = null; fromOcr = false;
      txt.value = ''; txt.readOnly = false; fileIn.value = '';
      dropPv(); tell('');
      fileInfo.hidden = true; fileInfo.textContent = '';
    }

    async function pickFile() {
      const f = fileIn.files && fileIn.files[0];
      // 같은 파일을 다시 골라도 바뀜이 잡히도록 바로 비운다.
      fileIn.value = '';
      if (!f || disposed) return;
      if (!view || busy || job) { say(T.busy); return; }
      const name = String(f.name || ''), ep = epoch;
      const kind = /\.xlsx$/i.test(name) ? 'xlsx' : /\.csv$/i.test(name) ? 'csv'
        : /\.(png|jpe?g)$/i.test(name) || /^image\/(png|jpeg)$/.test(f.type) ? 'img' : '';
      gen += 1; src = null; dropPv(); tell('');
      if (!kind || f.size <= 0 || f.size > CAP[kind]) { tell(M.file); render(); return; }
      if (kind === 'img' && txt.value.trim()) { tell(M.hasText); render(); return; }
      const g = gen, mine = {};
      job = mine;
      if (kind === 'img') tell(M.reading);
      render();
      const alive = () => !disposed && g === gen && ep === epoch && job === mine;
      const lost = () => { if (job === mine) { job = null; tell(M.late); render(); } };
      let bytes = null;
      try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { bytes = null; }
      if (!alive()) { lost(); return; }
      if (!bytes || !magic(kind, bytes)) { job = null; tell(M.file); render(); return; }
      if (kind !== 'img') { job = null; src = { kind, bytes, name }; tell(M.ready); render(); return; }
      let res = null;
      try { res = await call('chatOcr', { bytes }); } catch (e) { res = null; }
      if (!alive()) { lost(); return; }
      job = null;
      const got = res && res.ok === true && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : '';
      if (!got) { tell(res && res.ok === false && res.code === 'OCR_UNSUPPORTED' ? M.ocrNo : M.ocrBad); render(); return; }
      if (got.length > MAX_TEXT) { tell(M.long); render(); return; }
      txt.value = got; fromOcr = true;
      tell(M.ocrDone); render(); txt.focus();
    }
    async function load() {
      if (!view || disposed) return;
      if (busy || job) { say(T.busy); return; }
      gen += 1; dropPv(); tell('');
      let source = null;
      if (src) source = { kind: src.kind, bytes: src.bytes };
      else {
        const t = txt.value.trim();
        if (!t) { render(); return; }
        if (t.length > MAX_TEXT) { tell(M.long); render(); return; }
        source = { kind: fromOcr ? 'ocr' : 'text', text: t };
      }
      const g = gen;
      let got = false;
      await run({ op: 'pricePreview', revision: view.revision, source }, () => {
        const raw = view.pricePreview;
        view.pricePreview = null;
        // 기다리는 동안 접거나 계정이 바뀌어 비워졌으면 결과를 조용히 버린다.
        if (g !== gen) return;
        const p = takePv(raw);
        if (!p || !p.rows.length) { tell(M.none); return; }
        pv = { ...p, rev: view.revision, on: p.rows.map(() => true) };
        got = true;
        tell(`${p.rows.length}줄을 불러왔어요. 원본을 대조해 주세요.`);
      });
      if (got && pv && !disposed) pvHead.focus();
    }
    async function save() {
      if (!pv || !view || disposed) return;
      if (busy || job) { say(T.busy); return; }
      if (pv.rev !== view.revision) { dropPv(); tell(M.stale); render(); return; }
      if (!agreeBox.checked) return;
      const cur = pv, g = gen;
      const rows = cur.rows.filter((r, i) => cur.on[i]).map((r) => ({ line: r.line, flavor: r.flavor, size: r.size, base: r.base, extras: r.extras.map((e) => ({ name: e.name, price: e.price })) }));
      if (!rows.length) return;
      // 결과와 상관없이 다시 등록하려면 새로 불러와 대조하도록 미리보기와 확인을 먼저 걷는다.
      dropPv(); tell('');
      let ok = false;
      await run({ op: 'priceBatch', revision: cur.rev, rows, checked: true }, () => { ok = g === gen; if (ok) tell(M.done); });
      if (ok && !disposed) msg.focus();
    }
    function setAll(v) {
      if (!pv) return;
      pv.on.fill(v); agreeBox.checked = false;
      boxes.forEach((b) => { b.checked = v; });
      syncPv();
    }

    on(fileIn, 'change', pickFile);
    // 전체를 골라 바꾸는 입력은 사진에서 읽은 글이 아니므로 사진 표시를 푼다.
    on(txt, 'beforeinput', () => {
      if (!job && fromOcr && txt.selectionStart === 0 && txt.selectionEnd === txt.value.length) fromOcr = false;
    });
    on(txt, 'input', () => {
      if (job) return;
      gen += 1; src = null; dropPv(); tell('');
      if (!txt.value.trim()) fromOcr = false;
      render();
    });
    on(loadBtn, 'click', load);
    on(saveBtn, 'click', save);
    on(agreeBox, 'change', syncPv);
    on(allBtn, 'click', () => setAll(true));
    on(noneBtn, 'click', () => setAll(false));
    on(editBtn, 'click', () => {
      const wasFile = !!src;
      dropPv(); tell(wasFile ? M.editFile : ''); render();
      const t = wasFile ? fileIn : txt;
      if (!t.disabled) t.focus();
    });
    on(cancelBtn, 'click', () => {
      dropPv(); tell(''); render();
      if (!loadBtn.disabled) loadBtn.focus();
    });
    // 접으면 저장하지 않은 원문과 미리보기, 손으로 바꾼 칸 기록을 남기지 않고 진행 중이던 읽기 결과도 버린다. 토글 이벤트는 늦게 오거나 하나로 합쳐질 수 있어 올 때마다 비운다.
    on(sec, 'toggle', () => {
      wipe();
      typed.forEach((_, n) => { if (pane.contains(n)) typed.delete(n); });
    });
    return { render, wipe, open: () => sec.open };
  }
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

  // 웹 견적 이어하기: 복사한 한 줄을 이 화면에서만 다시 계산하고, 장부와 앱 어디에도 저장하거나 보내지 않는다.
  function createWebDesk() {
    const W = {
      lead: '복사한 웹 견적의 상품, 단가, 옵션, 수량, 합계를 다시 계산해요.',
      warn: '장부 저장, 자동 전달 없이 복사해 직접 답장해요.',
      hint: '웹 견적에서 복사한 한 줄을 칸에 붙여넣고 견적 확인하기를 눌러 주세요.',
      bad: '형식 오류나 빈 항목은 직접 확인해 주세요.',
      loaded: '견적을 다시 계산했어요. 금액을 확인한 뒤 답장을 복사해 주세요.',
      other: '다른 견적이라 이전 확인을 풀었어요. 다시 확인해 주세요.',
      changed: '원문이 바뀌어 이전 결과와 복사를 비웠어요. 다시 견적 확인하기를 눌러 주세요.',
      again: '장부가 새로 바뀌어 확인을 풀었어요. 단가를 다시 대조해 주세요.',
      agree: '가상 견적이며 단가는 직접 넣은 값이고 장부 가격이 아님을 확인했어요.',
      extra: '배송비 같은 부가 비용은 합계에 넣지 않았어요. 따로 확인해 주세요.',
      noView: '장부를 불러오면 같은 상품과 크기의 단가를 참고로 보여 드려요.',
      noRef: '장부에 같은 상품과 크기가 없어 단가를 비교하지 않았어요. 장부에 쓰려면 가격과 재료 설정에서 직접 추가해 주세요.',
      copied: '답장용 견적을 복사했어요.',
      manual: '자동 복사가 막혔어요. 선택된 답장을 Ctrl+C로 복사해 주세요.'
    };
    const HEAD = 'SOLIO-QUOTE-1 ';
    const WKEYS = ['industry', 'product', 'price', 'quantity', 'option', 'extra'];
    const NAME = { cake: '케이크', flower: '꽃', nail: '네일', photo: '사진', cup: '각인컵' };
    const MAX = 9999999;
    // 제어 문자와 방향 바꿈 문자, 보이지 않는 서식 문자는 받지 않는다.
    const BAD = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/;
    const fmt = (n) => n.toLocaleString('ko-KR');
    const wInt = (v, a, b) => { const s = String(v == null ? '' : v).trim(); if (!/^\d{1,7}$/.test(s)) return null; const n = Number(s); return n >= a && n <= b ? n : null; };
    const wNum = (x, a, b) => Number.isSafeInteger(x) && x >= a && x <= b;
    const wTxt = (x) => typeof x === 'string' && !BAD.test(x) && x.trim().length <= 60;

    const [sec, pane] = section('sgweb', '웹 견적 이어하기');
    sec.classList.add('sgweb');
    const hint = note(W.hint);
    hint.id = `${gid}-sgweb-hint`;
    const src = field('textarea');
    src.classList.add('sgweb-src');
    // 한 줄 높이로 보이되 줄바꿈이 섞인 원문을 걸러 내는 검사가 그대로 돌도록 textarea를 유지한다.
    src.rows = 1; src.wrap = 'off'; src.maxLength = 1000; src.spellcheck = false; src.autocomplete = 'off';
    src.setAttribute('autocorrect', 'off'); src.setAttribute('autocapitalize', 'off');
    src.setAttribute('aria-describedby', hint.id);
    const parseBtn = mkBtn('견적 확인하기', 'sbo-primary'), clearBtn = mkBtn('비우기');
    // 한 줄 칸에서 Enter는 보이지 않는 줄바꿈 대신 견적 확인하기로 잇는다.
    on(src, 'keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault(); parseBtn.click();
    });
    const msg = note('', 'sbo-note sgweb-msg');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.hidden = true;
    const box = mk('div', 'sgweb-box');
    const info = note('', 'sbo-note sgweb-info'), sum = mk('p', 'sbo-h sgweb-sum'), ref = note('');
    const fPrice = num(0, MAX), fExtra = num(0, MAX), fQty = num(1, 999);
    const [agreeLab, agree] = check(W.agree);
    const out = field('textarea');
    out.classList.add('sgweb-out');
    out.rows = 7; out.readOnly = true; out.spellcheck = false;
    const copyBtn = mkBtn('답장 복사', 'sbo-primary');
    const grid = mk('div', 'sbo-grid');
    grid.append(lab('단가(원)', fPrice), lab('옵션 가격(원)', fExtra), lab('수량', fQty));
    const calcPart = mk('div', 'sgweb-part'), replyPart = mk('div', 'sgweb-part'), srcRow = mk('div', 'sbo-coderow sgweb-row');
    calcPart.append(info, grid, sum, note(W.extra), ref);
    replyPart.append(lab('답장 미리보기', out), agreeLab, acts(copyBtn), note(W.warn));
    srcRow.append(lab('웹 견적 한 줄', src), parseBtn, clearBtn);
    box.append(calcPart, replyPart);
    box.hidden = true;
    pane.classList.add('sgweb-pane');
    pane.append(note(W.lead), srcRow, hint, msg, box);
    root.insertBefore(sec, secBook);

    let cur = null, job = 0, seenRev = '', seenEp = epoch;

    function tell(text, err) {
      msg.textContent = text || '';
      msg.hidden = !text;
      msg.classList.toggle('is-err', !!err);
    }
    // 원문 그대로 다시 직렬화해 같아야 하므로 키 순서, 중복 키, 모르는 키, 소수, 지수 표기가 모두 걸러진다.
    function parseLine(raw) {
      if (typeof raw !== 'string' || /[\r\n\u2028\u2029]/.test(raw)) return null;
      const s = raw.trim();
      if (!s || s.length > 1000 || !s.startsWith(HEAD)) return null;
      const body = s.slice(HEAD.length);
      if (body[0] !== '{') return null;
      let d = null;
      try { d = JSON.parse(body); } catch (e) { return null; }
      if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
      const ks = Object.keys(d);
      if (ks.length !== WKEYS.length || ks.some((k, i) => k !== WKEYS[i])) return null;
      if (JSON.stringify(d) !== body) return null;
      if (typeof d.industry !== 'string' || !Object.prototype.hasOwnProperty.call(NAME, d.industry)) return null;
      if (!wTxt(d.product) || !wTxt(d.option)) return null;
      if (!wNum(d.price, 0, MAX) || !wNum(d.extra, 0, MAX) || !wNum(d.quantity, 1, 999)) return null;
      const product = d.product.trim(), option = d.option.trim();
      if (!product || (d.extra > 0 && !option)) return null;
      return { industry: d.industry, product, price: d.price, quantity: d.quantity, option, extra: d.extra };
    }
    function mark(n, bad) { if (bad) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); }
    function now() {
      if (!cur) return null;
      const price = wInt(fPrice.value, 0, MAX), extra = wInt(fExtra.value, 0, MAX), quantity = wInt(fQty.value, 1, 999);
      const extraBad = extra === null || (extra > 0 && !cur.option);
      mark(fPrice, price === null); mark(fExtra, extraBad); mark(fQty, quantity === null);
      if (price === null || extraBad || quantity === null) return null;
      return { ...cur, price, extra, quantity, total: (price + extra) * quantity };
    }
    // 장부 메뉴와는 상품 이름이 정확히 '맛 크기'(케이크는 '맛 케이크 크기'도)로 하나만 맞을 때만 짝짓는다.
    function refOf(q) {
      if (!view) return null;
      const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
      const p = norm(q.product);
      const hits = view.catalog.filter((r) => {
        const f = norm(r.flavor), z = norm(r.size), names = [`${f} ${z}`];
        if (q.industry === 'cake') names.push(`${f} 케이크 ${z}`);
        return names.includes(p);
      });
      if (hits.length !== 1 || !wNum(hits[0].base, 0, Number.MAX_SAFE_INTEGER)) return null;
      const ex = q.option ? hits[0].extras.filter((x) => x && x.name === q.option && wNum(x.price, 0, Number.MAX_SAFE_INTEGER)) : [];
      return { base: hits[0].base, extra: ex.length === 1 ? ex[0].price : null };
    }
    function refText(q) {
      if (!view) return W.noView;
      const r = refOf(q);
      if (!r) return W.noRef;
      const cmp = (label, mine, book) => (mine === book ? `${label} 내 장부와 같아요(${fmt(book)}원).` : `${label} 내 장부 ${fmt(book)}원보다 ${fmt(Math.abs(mine - book))}원 ${mine > book ? '높아요' : '낮아요'}.`);
      const parts = [cmp('단가가', q.price, r.base)];
      if (r.extra !== null) parts.push(cmp('옵션 가격이', q.extra, r.extra));
      return parts.join(' ');
    }
    function replyOf(q) {
      const lines = ['안녕하세요, 문의 감사합니다.', `상품: ${q.product}`, `단가: ${fmt(q.price)}원`];
      if (q.option) lines.push(`옵션: ${q.option} ${fmt(q.extra)}원`);
      lines.push(`수량: ${q.quantity}`, `합계: ${fmt(q.total)}원, 부가 비용 별도`, '확인 후 편하실 때 답장 부탁드립니다.');
      return lines.join('\n');
    }
    function paint() {
      const q = now();
      box.hidden = !cur;
      if (!cur) { info.textContent = ''; sum.textContent = ''; ref.textContent = ''; out.value = ''; copyBtn.disabled = true; return; }
      info.textContent = `업종 ${NAME[cur.industry]}, 상품 ${cur.product}, 옵션 ${cur.option || '없음'}`;
      if (q) sum.replaceChildren('합계 ', mk('strong', 'sgweb-total', `${fmt(q.total)}원`));
      else sum.textContent = W.bad;
      ref.textContent = q ? refText(q) : '';
      out.value = q ? replyOf(q) : '';
      copyBtn.disabled = !!busy || disposed || !q || !agree.checked;
    }
    function drop() {
      cur = null; job += 1;
      fPrice.value = ''; fExtra.value = ''; fQty.value = '';
      [fPrice, fExtra, fQty].forEach((n) => mark(n, false));
      agree.checked = false; out.value = '';
      paint();
    }
    async function copyReply() {
      if (disposed || busy || !sec.open || !cur || !agree.checked) return;
      const q = now();
      if (!q) { tell(W.bad, true); paint(); return; }
      const text = replyOf(q), t = ++job, ep = epoch;
      let ok = false;
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard');
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (e) { ok = false; }
      // 기다리는 동안 원문, 금액, 확인, 계정이 바뀌었으면 결과를 버린다.
      if (disposed || !sec.open || t !== job || ep !== epoch || !cur || !agree.checked || out.value !== text) return;
      if (ok) { tell(W.copied); return; }
      out.focus(); out.select();
      tell(W.manual, true);
    }

    on(parseBtn, 'click', () => {
      if (disposed || busy) return;
      const prev = cur, q = parseLine(src.value);
      drop();
      if (!q) { tell(W.bad, true); render(); src.focus(); return; }
      cur = q;
      fPrice.value = String(q.price); fExtra.value = String(q.extra); fQty.value = String(q.quantity);
      src.scrollLeft = 0;
      tell(prev && JSON.stringify(prev) !== JSON.stringify(q) ? W.other : W.loaded, !!prev && JSON.stringify(prev) !== JSON.stringify(q));
      render();
    });
    on(clearBtn, 'click', () => {
      if (disposed || busy) return;
      src.value = ''; drop(); tell(''); render(); src.focus();
    });
    on(src, 'input', () => {
      if (cur || agree.checked) { drop(); tell(W.changed, true); render(); return; }
      job += 1;
      if (!msg.hidden) tell('');
    });
    [fPrice, fExtra, fQty].forEach((n) => on(n, 'input', () => { job += 1; agree.checked = false; tell(''); paint(); }));
    on(agree, 'change', () => { job += 1; tell(''); paint(); });
    on(copyBtn, 'click', copyReply);
    // 닫으면 붙여넣은 원문과 계산 결과를 남기지 않는다. 토글 이벤트는 늦게 오거나 하나로 합쳐질 수 있어 올 때마다 비운다.
    on(sec, 'toggle', () => { src.value = ''; drop(); tell(''); });

    function render() {
      if (disposed) return;
      const rev = view ? view.revision : '';
      if (rev !== seenRev || epoch !== seenEp) {
        seenRev = rev; seenEp = epoch;
        if (agree.checked) { agree.checked = false; job += 1; tell(W.again, true); }
      }
      const lock = !!busy;
      src.readOnly = lock;
      [parseBtn, clearBtn].forEach((n) => { n.disabled = lock; });
      [fPrice, fExtra, fQty, agree].forEach((n) => { n.disabled = lock || !cur; });
      paint();
    }
    function wipe() {
      src.value = ''; drop(); tell('');
      seenRev = ''; seenEp = epoch;
    }
    function open() { return sec.open; }
    return { render, wipe, open };
  }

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

  function createWorkDesk() {
  const PLAN_PAGE = 5, DUE_PAGE = 8, MAT_PAGE = 8;
  const brief = root.querySelector('summary[id$="-brief"]');
  const pane = brief.nextElementSibling;
  const idOf = (k) => `${gid}-swrk-${k}`;
  // 보유량은 이 화면에만 잠시 두고 저장하거나 보내지 않는다.
  const stock = new Map();
  let scope = 'today', date = '', planOpen = false, dueOpen = false, stockOpen = false;
  let planPage = 0, duePage = 0, matPage = 0;
  let stockKey = '', matSig = '', items = [], rows = [], cleared = false, again = false;

  const won = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;
  const qty = (n, unit) => `${Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 3 })}${unit}`;
  const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  const keyOf = (t) => `${t.name}\n${t.unit}`;
  function span(total) {
    const m = Math.max(0, Math.round(total)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
    return [d ? `${d}일` : '', h ? `${h}시간` : '', r || !m ? `${r}분` : ''].filter(Boolean).join(' ');
  }
  function dayText(day) {
    const [y, m, d] = String(day).split('-').map(Number);
    const short = `${m}월 ${d}일`;
    return view && String(day).slice(0, 4) === view.today.slice(0, 4) ? short : `${y}년 ${short}`;
  }
  const at = (day, time) => `${dayText(day)} ${time}`;
  function nums(list, max) {
    const more = list.length > max ? ` 외 ${list.length - max}건` : '';
    return list.slice(0, max).map((n) => `${n}번`).join(', ') + more;
  }
  function workOf() {
    const w = view && view.work;
    return w && Array.isArray(w.plan) && w.morning && typeof w.morning === 'object' && Array.isArray(w.materials) ? w : null;
  }
  // 공용 페이저는 20건 단위이므로 이 화면의 쪽수에 맞춰 건수를 환산해 넘긴다.
  function pages(box, total, size, page, pickPage) {
    box.replaceChildren(...pagerBtns(Math.ceil(total / size) * PAGE, page, pickPage));
  }
  const clamp = (page, total, size) => Math.min(page, Math.max(0, Math.ceil(total / size) - 1));

  const box = mk('div', 'swrk');
  const title = mk('h4', 'sbo-h', '오늘 작업 요약');
  title.id = idOf('title');
  const clock = mk('span', 'swrk-clock'), nowBtn = mkBtn('지금 시각으로 갱신');
  const top = mk('div', 'swrk-top');
  top.append(title, clock, nowBtn);
  const msg = note('');
  const stats = mk('dl', 'swrk-stats');
  stats.setAttribute('aria-labelledby', title.id);
  const STAT = {};
  [['pickup', '오늘 남은 픽업'], ['start', '오늘 제작'], ['carry', '밀린 주문'], ['delayed', '추천 순서대로면 늦음'], ['due', '수금 확인 미수금'], ['unknown', '수금 미확인'], ['unpriced', '견적 미정']].forEach(([k, text]) => {
    const cell = mk('div', 'swrk-stat'), value = mk('dd', '');
    cell.append(mk('dt', '', text), value);
    stats.append(cell);
    STAT[k] = { cell, value };
  });
  const warn = note('', 'sbo-warn');
  const basis = note('금액은 오늘까지 픽업하는 주문 기준입니다');

  const planBtn = mkBtn('추천 순서 보기', 'sbo-primary'), dueBtn = mkBtn('미수 내역 보기');
  const tools = acts(planBtn, dueBtn);

  const dueBox = mk('div', 'swrk-panel');
  dueBox.id = idOf('due');
  dueBox.setAttribute('role', 'group'); dueBox.setAttribute('aria-label', '미수 내역');
  const dueList = mk('ul', 'swrk-due'), duePager = mk('div', 'sbo-pager');
  dueBox.append(dueList, duePager);
  dueBtn.setAttribute('aria-controls', dueBox.id);

  const planBox = mk('div', 'swrk-panel');
  planBox.id = idOf('plan');
  planBtn.setAttribute('aria-controls', planBox.id);
  const planHead = mk('h4', 'sbo-h', '추천 작업 순서');
  planHead.id = idOf('plan-title');
  planBox.setAttribute('role', 'group'); planBox.setAttribute('aria-labelledby', planHead.id);
  const todayPick = mkBtn('오늘'), nextPick = mkBtn('내일'), allPick = mkBtn('미완료 전체');
  const dayPick = field('input', 'date');
  dayPick.min = '2000-01-01'; dayPick.max = '2099-12-31';
  const scopeBar = row(todayPick, nextPick, lab('날짜 선택', dayPick), allPick);
  scopeBar.classList.add('sbo-bar');
  const planLine = note('', 'swrk-line'), carryNote = note('');
  const finNote = note('밀린 주문 중 이미 끝낸 주문은 가게 제작표에서 완료 처리해 주세요', 'sbo-warn');
  finNote.classList.add('swrk-fin');
  const planList = mk('ul', 'sbo-list'), planPager = mk('div', 'sbo-pager');
  planList.setAttribute('aria-labelledby', planHead.id);

  const matBox = mk('div', 'swrk-mats');
  const matHead = mk('h4', 'sbo-h'), missNote = note('', 'sbo-warn'), matEmpty = note('합계로 보여 줄 재료가 없습니다');
  matHead.id = idOf('mat-title');
  const matList = mk('ul', 'swrk-matlist'), matPager = mk('div', 'sbo-pager');
  matList.setAttribute('aria-labelledby', matHead.id);
  const stockBtn = mkBtn('보유량 입력'), clearBtn = mkBtn('보유량 지우기');
  stockBtn.setAttribute('aria-controls', idOf('mats'));
  matList.id = idOf('mats');
  const stockActs = acts(stockBtn, clearBtn);
  const stockSum = mk('p', 'swrk-line');
  stockSum.setAttribute('role', 'status'); stockSum.setAttribute('aria-live', 'polite');
  const stockNote = note('보유량은 저장하거나 발주하지 않습니다. 날짜, 회원, 주문 버전 변경이나 창 종료 시 보유량이 지워집니다');
  matBox.append(matHead, missNote, matEmpty, matList, matPager, stockActs, stockSum, stockNote);

  const allNote = note('날짜를 고르면 그날 시작하는 작업의 재료를 확인할 수 있습니다');
  const ruleNote = note('1인 작업 역배치 참고 순서이며 원래 주문 시간은 바뀌지 않습니다. 픽업 시각에서 거꾸로 잡고, 시작할 때가 지난 작업은 현재 시각부터 차례로 밀어 오늘에 포함합니다. 매장 PC 달력 기준이며 휴무와 야간 제외는 지원하지 않습니다');
  planBox.append(planHead, scopeBar, finNote, planLine, carryNote, planList, planPager, matBox, allNote, ruleNote);

  const differ = note('아래 선택일 요약은 주문마다 픽업 시각에서 준비 시간을 뺀 값이라 추천 순서의 건수나 합계와 다를 수 있습니다');
  const more = mk('details', 'swrk-more');
  more.append(mk('summary', '', '집계 기준'), note('유효하고 사양이 맞는 견적과 수기 확인 금액만 집계합니다. 실제 결제와 자동 발송은 지원하지 않습니다'), differ);
  box.append(top, msg, stats, warn, tools, dueBox, planBox, basis, more);
  pane.prepend(box);

  function parse(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { kind: 'none' };
    const t = /^\d{1,3}(,\d{3})+(\.\d{1,3})?$/.test(s) ? s.replace(/,/g, '') : s;
    return /^\d{1,9}(\.\d{1,3})?$/.test(t) ? { kind: 'ok', value: Number(t) } : { kind: 'bad' };
  }
  // 미입력은 모름, 0은 전부 부족, 잘못된 글자는 다시 입력으로 각각 나눠 보여 준다.
  function judge(item) {
    const p = parse(stock.get(keyOf(item)));
    if (p.kind === 'none') return { kind: 'none', text: '모름' };
    if (p.kind === 'bad') return { kind: 'bad', text: '0 이상의 숫자로 입력해 주세요' };
    const short = Math.round((item.amount - p.value) * 1000) / 1000;
    return short > 0 ? { kind: 'short', text: `부족 ${qty(short, item.unit)}`, short } : { kind: 'enough', text: '충분' };
  }
  // 입력칸은 그대로 두고 상태 글만 바꿔 타이핑 중 포커스와 커서를 지킨다.
  function paint() {
    rows.forEach((r) => {
      const j = judge(r.item);
      put(r.state, j.text);
      r.state.hidden = !stockOpen && !stock.size;
      r.state.classList.toggle('is-hot', j.kind === 'short' || j.kind === 'bad');
      if (r.input) r.input.setAttribute('aria-invalid', String(j.kind === 'bad'));
    });
    const tally = { none: 0, bad: 0, short: 0, enough: 0 }, lacks = [];
    items.forEach((item) => {
      const j = judge(item);
      tally[j.kind] += 1;
      if (j.kind === 'short') lacks.push(`${item.name} ${qty(j.short, item.unit)}`);
    });
    let text = '';
    if (stock.size) {
      const parts = [`부족 ${tally.short}가지`, `충분 ${tally.enough}가지`, `모름 ${tally.none}가지`];
      if (tally.bad) parts.push(`다시 입력 ${tally.bad}가지`);
      text = parts.join(', ');
      if (lacks.length) text += `. 단위별 부족량은 ${lacks.slice(0, 6).join(', ')}${lacks.length > 6 ? ` 외 ${lacks.length - 6}가지` : ''}`;
    } else if (cleared) text = '기준이 바뀌어 입력한 보유량을 지웠습니다';
    else if (stockOpen) text = '보유량 미입력 항목은 모름으로 표시됩니다';
    put(stockSum, text);
    stockSum.hidden = !text || !items.length;
    clearBtn.hidden = !stockOpen && !stock.size;
    clearBtn.disabled = !stock.size;
  }
  function syncStock(key) {
    if (key === stockKey) return;
    cleared = stock.size > 0;
    stock.clear(); stockKey = key; matSig = ''; matPage = 0;
  }
  function focusStock() {
    const first = matList.querySelector('input');
    if (first && !first.disabled) first.focus();
  }
  function buildMats() {
    rows = [];
    matList.replaceChildren(...items.slice(matPage * MAT_PAGE, (matPage + 1) * MAT_PAGE).map((item, i) => {
      const li = mk('li', 'swrk-mat'), info = mk('div', 'swrk-info'), state = mk('span', 'swrk-state');
      state.id = idOf(`state${i}`);
      info.append(mk('span', 'swrk-name', item.name), mk('span', 'swrk-need', `필요 ${qty(item.amount, item.unit)}`));
      li.append(info);
      let input = null;
      if (stockOpen) {
        const wrap = mk('div', 'swrk-have');
        input = field('input', 'text');
        input.inputMode = 'decimal'; input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 15;
        input.placeholder = '보유량';
        input.setAttribute('aria-label', `${item.name} 보유량 ${item.unit}`);
        input.setAttribute('aria-describedby', state.id);
        input.value = stock.get(keyOf(item)) || '';
        input.addEventListener('input', () => {
          if (disposed) return;
          if (input.value.trim()) stock.set(keyOf(item), input.value); else stock.delete(keyOf(item));
          cleared = false;
          paint();
        });
        input.addEventListener('keydown', (e) => {
          if (disposed || e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          const next = rows[i + 1];
          if (next && next.input) { next.input.focus(); next.input.select(); }
        });
        wrap.append(input, mk('span', 'swrk-unit', item.unit));
        li.append(wrap);
      }
      li.append(state);
      rows.push({ item, input, state });
      return li;
    }));
  }
  function renderMats(entry, day) {
    put(matHead, scope === 'today' ? '오늘 재료 준비' : `${dayText(day)} 시작일 재료 합계`);
    items = (entry && Array.isArray(entry.totals) ? entry.totals : []).filter((t) => t && Number.isFinite(t.amount));
    const missing = entry && Array.isArray(entry.missing) ? entry.missing : [];
    missNote.hidden = !missing.length;
    put(missNote, missing.length ? `배합 미등록 ${nums(missing, PAGE)}. 이 주문의 재료는 아래 합계에서 빠져 있습니다` : '');
    matEmpty.hidden = items.length > 0;
    matList.hidden = stockActs.hidden = stockNote.hidden = !items.length;
    matPage = clamp(matPage, items.length, MAT_PAGE);
    const sig = JSON.stringify([stockKey, stockOpen, matPage, items.map((t) => [t.name, t.unit, t.amount])]);
    if (sig !== matSig) { matSig = sig; buildMats(); }
    rows.forEach((r) => { if (r.input) r.input.disabled = false; });
    pages(matPager, items.length, MAT_PAGE, matPage, (p) => { matPage = p; render(); });
    stockBtn.disabled = false;
    put(stockBtn, stockOpen ? '보유량 입력 접기' : '보유량 입력');
    stockBtn.setAttribute('aria-expanded', String(stockOpen));
    paint();
  }

  function planItem(p) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), when = mk('div', 'swrk-when'), tags = mk('div', 'sbo-meta');
    const start = mk('p', 'swrk-start', `권장 시작 ${at(p.startDay, p.startTime)}`);
    head.append(mk('span', 'sbo-num', `제작 ${p.number}`), mk('span', '', `${p.flavor} ${p.size} ${p.count}개`), mk('span', '', `제작 시간 ${span(p.minutes)}`));
    when.append(
      mk('span', '', `권장 종료 ${p.endDay === p.startDay ? p.endTime : at(p.endDay, p.endTime)}`),
      mk('span', '', `픽업 ${at(p.day, p.time)}`)
    );
    const gap = minuteOf(p.endDay, p.endTime) - minuteOf(p.day, p.time);
    const tag = (text, strong) => tags.append(mk('span', 'sbo-tag' + (strong ? ' is-strong' : ''), text));
    if (p.overdue) tag('픽업 시각 지남', true);
    if (p.delayed && gap > 0) tag(`${span(gap)} 늦음`, true);
    else if (p.moved && gap < 0) tag(`${span(-gap)} 앞당김`);
    if (p.late) when.append(mk('span', 'swrk-ideal', `필요한 시작 ${at(p.idealDay, p.idealTime)} 지남`));
    if (p.startDay < p.day) tag(p.startDay === shiftDay(p.day, -1) ? T.prevStart : '미리 시작');
    li.append(start);
    if (tags.childNodes.length) li.append(tags);
    li.append(head, when);
    return li;
  }
  function renderPlan(w, day) {
    [todayPick, nextPick, allPick, dayPick].forEach((n) => { n.disabled = false; });
    todayPick.setAttribute('aria-pressed', String(scope !== 'all' && day === view.today));
    nextPick.setAttribute('aria-pressed', String(scope !== 'all' && day === shiftDay(view.today, 1)));
    allPick.setAttribute('aria-pressed', String(scope === 'all'));
    if (scope === 'all') dayPick.value = '';
    else if (day && dayPick.value !== day) dayPick.value = day;
    const list = scope === 'all' ? w.plan : w.plan.filter((p) => p.startDay === day);
    const total = list.reduce((n, p) => n + (Number(p.minutes) || 0), 0);
    const name = scope === 'all' ? '미완료 전체' : `${dayText(day)} 시작`;
    finNote.hidden = !(w.morning.carry > 0 || w.plan.some((p) => p.overdue));
    put(planLine, list.length ? `${name} ${list.length}건, 제작 시간 합계 ${span(total)}` : `${dayText(day)}에 시작할 추천 작업이 없습니다`);
    const carried = scope === 'all' ? [] : w.plan.filter((p) => p.startDay < day && p.endDay === day && p.endTime !== '00:00');
    carryNote.hidden = !carried.length;
    put(carryNote, carried.length ? `전날 시작해 이날 이어지는 작업 ${carried.slice(0, 3).map((p) => `${p.number}번 ${p.endTime} 종료`).join(', ')}` : '');
    planPage = clamp(planPage, list.length, PLAN_PAGE);
    planList.hidden = !list.length;
    planList.replaceChildren(...list.slice(planPage * PLAN_PAGE, (planPage + 1) * PLAN_PAGE).map(planItem));
    pages(planPager, list.length, PLAN_PAGE, planPage, (p) => { planPage = p; render(); });
    allNote.hidden = scope !== 'all';
    matBox.hidden = scope === 'all' || !list.length;
    if (matBox.hidden) { items = []; rows = []; matSig = ''; matList.replaceChildren(); matPager.replaceChildren(); }
    else renderMats(w.materials.find((m) => m && m.day === day), day);
  }
  function renderDue(unpaid) {
    duePage = clamp(duePage, unpaid.length, DUE_PAGE);
    dueList.replaceChildren(...unpaid.slice(duePage * DUE_PAGE, (duePage + 1) * DUE_PAGE).map((u) => {
      const li = mk('li', '');
      li.append(mk('span', '', `제작 ${u.number}`), mk('span', 'sbo-num', won(u.balance)));
      return li;
    }));
    pages(duePager, unpaid.length, DUE_PAGE, duePage, (p) => { duePage = p; render(); });
  }
  function keepFocus() {
    // 갱신 중 잠겨 잃은 포커스를 누른 버튼으로 돌려놓는다.
    if (!again || busy) return;
    again = false;
    const a = document.activeElement;
    if (!a || a === document.body) nowBtn.focus();
  }

  function render() {
    if (disposed) return;
    const w = workOf(), empty = !!view && !view.orders.length, live = !!w && !empty;
    nowBtn.disabled = false;
    clock.hidden = !view;
    put(clock, view ? `${dayText(view.today)}${view.now ? ` ${view.now}` : ''} 매장 PC 기준` : '');
    stats.hidden = basis.hidden = more.hidden = !live;
    if (!live) {
      warn.hidden = tools.hidden = dueBox.hidden = planBox.hidden = true;
      syncStock('');
      msg.hidden = false;
      if (empty) put(msg, '아직 기록한 주문이 없습니다. 가게 제작표에서 첫 주문을 기록하면 추천 순서가 나타납니다');
      else if (view) put(msg, '추천 순서와 요약을 계산하지 못했습니다. 저장된 주문은 그대로이며 아래 현황과 제작표는 계속 쓸 수 있습니다');
      else put(msg, busy || !autoTried ? '작업 현황을 불러오는 중입니다' : '작업 현황을 불러오지 못했습니다. 갱신을 눌러 주세요');
      keepFocus();
      return;
    }
    const m = w.morning, unpaid = Array.isArray(m.unpaid) ? m.unpaid : [];
    const delayed = w.plan.filter((p) => p.delayed).map((p) => p.number);
    const count = (k, n, hot) => {
      put(STAT[k].value, Number.isFinite(n) ? `${n.toLocaleString('ko-KR')}건` : '모름');
      STAT[k].cell.classList.toggle('is-hot', !!hot && n > 0);
    };
    count('pickup', m.pickup); count('start', m.start); count('carry', m.carry, true); count('delayed', delayed.length, true);
    count('unknown', m.unknown); count('unpriced', m.unpriced);
    put(STAT.due.value, m.dueCount > 0 ? `${won(m.due)} ${m.dueCount}건` : (m.unknown > 0 || m.unpriced > 0 ? '확인된 금액 없음' : '0원'));

    msg.hidden = w.plan.length > 0;
    put(msg, w.plan.length ? '' : '남은 제작이 없습니다. 미완료 주문이 생기면 추천 순서가 나타납니다');
    const alerts = [];
    if (delayed.length) alerts.push(`먼저 확인할 주문이 있습니다. 추천 순서대로 하면 픽업보다 늦게 끝나는 주문은 ${nums(delayed, 5)}입니다`);
    else if (m.late > 0) alerts.push(`예정 시각이 현재보다 지났습니다. 필요한 시작이 지난 ${m.late}건을 현재 시각부터 차례로 다시 잡았습니다`);
    warn.hidden = !alerts.length;
    put(warn, alerts.join(' '));

    planBtn.disabled = dueBtn.disabled = false;
    planBtn.hidden = !w.plan.length;
    dueBtn.hidden = !unpaid.length;
    tools.hidden = planBtn.hidden && dueBtn.hidden;
    const showPlan = planOpen && !planBtn.hidden, showDue = dueOpen && !dueBtn.hidden;
    put(planBtn, showPlan ? '추천 순서 접기' : '추천 순서 보기');
    put(dueBtn, showDue ? '미수 내역 접기' : '미수 내역 보기');
    planBtn.setAttribute('aria-expanded', String(showPlan));
    dueBtn.setAttribute('aria-expanded', String(showDue));
    planBox.hidden = !showPlan;
    dueBox.hidden = !showDue;

    const day = scope === 'all' ? '' : scope === 'next' ? shiftDay(view.today, 1) : scope === 'date' ? date : view.today;
    syncStock(`${view.revision}|${view.today}|${day || 'all'}`);
    if (showDue) renderDue(unpaid);
    if (showPlan) renderPlan(w, day);
    keepFocus();
  }
  function choose(next, value) {
    if (!view) return;
    scope = next; date = value || ''; planPage = 0; matPage = 0;
    render();
  }
  function wipe() {
    scope = 'today'; date = ''; planOpen = dueOpen = stockOpen = false;
    planPage = duePage = matPage = 0;
    stock.clear(); stockKey = ''; matSig = ''; items = []; rows = []; cleared = false; again = false;
    dayPick.value = '';
    [planList, planPager, dueList, duePager, matList, matPager].forEach((n) => n.replaceChildren());
    [clock, msg, warn, planLine, carryNote, matHead, missNote, stockSum].forEach((n) => { n.textContent = ''; });
    Object.keys(STAT).forEach((k) => { STAT[k].value.textContent = ''; STAT[k].cell.classList.remove('is-hot'); });
    [stats, warn, tools, dueBox, planBox, basis, more].forEach((n) => { n.hidden = true; });
  }

  on(nowBtn, 'click', () => { if (!busy) again = true; refresh(); });
  on(planBtn, 'click', () => { planOpen = !planOpen; planPage = 0; render(); });
  on(dueBtn, 'click', () => { dueOpen = !dueOpen; duePage = 0; render(); });
  on(todayPick, 'click', () => choose('today'));
  on(nextPick, 'click', () => choose('next'));
  on(allPick, 'click', () => choose('all'));
  on(dayPick, 'change', () => { if (realDate(dayPick.value)) choose('date', dayPick.value); });
  on(stockBtn, 'click', () => { stockOpen = !stockOpen; cleared = false; render(); if (stockOpen) focusStock(); });
  on(clearBtn, 'click', () => {
    stock.clear(); cleared = false;
    rows.forEach((r) => { if (r.input) r.input.value = ''; });
    if (stockOpen) focusStock(); else stockBtn.focus();
    paint();
  });

  return { render, wipe, open: () => !!pane.parentNode && pane.parentNode.open === true };
}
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
function createFollowDesk() {
  const M = {
    lead: '오늘 PC 날짜로 픽업일 유효 견적 합계와 주문, 수금을 보여요.',
    basis: '합계, 미수금, 수금 미확인, 견적 수정과 누락은 오늘 픽업 주문 기준이며 실제 매출이 아니에요. 제작 지연은 픽업 시각이 지난 미완료 주문이에요.',
    first: '수정, 미확인은 따로 표시되니 먼저 확인할 일부터 보세요.',
    calm: '지금 먼저 확인할 일이 없어요.',
    loaded: '오늘 요약을 불러왔어요.',
    bill: '최신 견적, 등록 수금액으로 기한을 정해 초안을 만들어요. 자동 발송, 결제 없이 남은 금액과 수금 미확인을 나눠요.',
    billNone: '정해 둔 기한이 없어요.',
    billBad: '예약금은 0원부터 견적 금액까지 정수로 적고, 기한은 예약금, 잔금 순서로 정해 주세요. 예약금이 0원이면 예약금 기한은 비워요.',
    billCheck: '최신 견적과 등록 수금액을 다시 확인했어요.',
    back: '동의 단골의 완료 주문별 재주문일을 정하면 예정 일정도 관리할 수 있어요. 오늘과 지난 일정만 안내 초안을 만들어요. 재주문, 철회, 취소, 삭제 시 멈춰요.',
    backNone: '정해 둔 재주문 일정이 없어요.',
    backBad: '재주문일은 완료한 주문의 픽업일보다 뒤여야 해요.',
    backAsk: '같은 단골인지와 별도 수신 동의를 확인하고 모두 체크해 주세요.',
    backCheck: '별도 수신 동의가 지금도 유지되는지 확인했어요.',
    need: '확인란을 체크한 뒤 초안을 만들어 주세요.',
    keep: '기한과 재주문일은 이 PC에만 저장하고 백업에는 들어가지 않아요.',
    copyFail: '복사하지 못했어요. 다시 복사해 주세요.'
  };
  const HELLO = '안녕하세요, 찾아 주셔서 고맙습니다.';
  const [sec, pane] = section('follow', '오늘 영업 브리핑');
  pane.classList.add('sgfollow');
  root.insertBefore(sec, secBook);

  // seen은 마지막으로 그린 장부 응답이다. 새로 읽은 응답이면 이전 확인과 초안을 모두 거둔다.
  let seen = null, accView = null, accs = new Map();
  let billSeq = null, billPage = 0, backPage = 0, talk = null, draft = '', focusTo = null, draftRev = '', talkGen = 0;
  // copying은 다시 확인을 마친 복사 명령이 도는 동안에만 켜진다.
  let copying = false;

  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const longDay = (s) => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
  const whenOf = (day) => (day < view.today ? '지난' : day === view.today ? '오늘' : '예정');
  function head(text) { const h = mk('h4', 'sbo-h', text); h.tabIndex = -1; return h; }
  function part(...kids) { const d = mk('div', 'sgfollow-part'); d.append(...kids); return d; }
  function numbers(list) {
    const all = list.slice().sort((a, b) => a - b);
    return `제작 번호 ${all.slice(0, PAGE).join(', ')}${all.length > PAGE ? ` 외 ${all.length - PAGE}건` : ''}`;
  }
  function stepItem(title, rows, ...buttons) {
    const li = mk('li', 'sgfollow-item'), t = mk('p', 'sgfollow-text', title);
    t.classList.add('sgfollow-num');
    li.append(t, ...rows.map(([key, rest]) => {
      const p = mk('p', 'sgfollow-text');
      p.classList.add('sgfollow-step');
      p.append(mk('span', 'sgfollow-amt', key));
      if (rest) p.append(mk('span', '', rest));
      return p;
    }));
    if (buttons.length) li.append(acts(...buttons));
    return li;
  }
  function item(text, ...buttons) {
    const li = mk('li', 'sgfollow-item');
    li.append(mk('p', 'sgfollow-text', text));
    if (buttons.length) li.append(acts(...buttons));
    return li;
  }
  function small(text, fn) { const b = mkBtn(text); tap(b, fn); return b; }

  // 오늘 요약
  const stats = mk('dl', 'sgfollow-stats'), STAT = {};
  [['total', '오늘 픽업 유효 견적 합계'], ['due', '수금 확인 미수금'], ['late', '제작 지연'], ['unknown', '수금 미확인'], ['check', '견적 수정, 누락'], ['over', '초과 수금']].forEach(([k, text]) => {
    const cell = mk('div', 'sgfollow-stat');
    if (k === 'total' || k === 'due') cell.classList.add('sgfollow-key');
    STAT[k] = mk('dd', '');
    cell.append(mk('dt', '', text), STAT[k]);
    stats.append(cell);
  });
  const freshBtn = mkBtn('새로 고침'), todoList = mk('ul', 'sgfollow-list');
  const todoPart = part(head('먼저 확인할 일'), todoList);
  pane.append(part(head('오늘 챙길 일 요약'), note(M.lead), stats, note(M.basis), acts(freshBtn)), todoPart);

  // 예약금과 잔금 기한
  const billHead = head('예약금, 잔금 안내'), billList = mk('ul', 'sgfollow-list'), billPager = mk('div', 'sbo-pager');
  const billSel = field('select'), goalIn = field('input', 'text'), firstIn = field('input', 'date'), finalIn = field('input', 'date');
  goalIn.inputMode = 'numeric'; goalIn.maxLength = 12; goalIn.autocomplete = 'off';
  const billInfo = note(''), billSave = mkBtn('기한 정하기', 'sbo-primary'), billDrop = mkBtn('기한 삭제');
  const billGrid = mk('div', 'sgfollow-form');
  billGrid.append(lab('주문', billSel), billInfo, lab('예약금 목표(원)', goalIn), lab('예약금 기한', firstIn), lab('잔금 기한', finalIn));
  pane.append(part(billHead, note(M.bill), billList, billPager, billGrid, acts(billSave, billDrop)));

  // 단골 재주문 일정
  const backHead = head('단골 재주문 일정'), backList = mk('ul', 'sgfollow-list'), backPager = mk('div', 'sbo-pager');
  const backSel = field('select'), backDay = field('input', 'date');
  const [sameLab, sameBox] = check('같은 단골의 마지막 완료 주문이 맞아요.');
  const [okLab, okBox] = check('재주문 안내를 받겠다는 별도 수신 동의를 확인했어요.');
  const backSave = mkBtn('동의, 저장', 'sbo-primary'), backInfo = note('');
  const backGrid = mk('div', 'sgfollow-form');
  backGrid.append(lab('완료 주문', backSel), backInfo, lab('재주문일', backDay));
  pane.append(part(backHead, note(M.back), backList, backPager, backGrid, sameLab, okLab, acts(backSave)));

  // 안내 초안
  const talkHead = head(''), kindSel = field('select'), kindLab = lab('보낼 문구', kindSel);
  const [talkLab, talkCheck] = check(''), talkText = talkLab.querySelector('span');
  const makeBtn = mkBtn('초안 만들기', 'sbo-primary'), closeBtn = mkBtn('닫기');
  const out = field('textarea'), outLab = lab('안내 초안', out), copyBtn = mkBtn('초안 복사', 'sbo-primary');
  out.readOnly = true; out.rows = 7; out.classList.add('sgfollow-out');
  const copyRow = acts(copyBtn);
  const talkPart = part(talkHead, kindLab, talkLab, acts(makeBtn, closeBtn), outLab, copyRow);
  pane.append(talkPart, note(M.keep));

  function growth() {
    const g = (view && view.growth) || {};
    return { bills: Array.isArray(g.bills) ? g.bills : [], returns: Array.isArray(g.returns) ? g.returns : [] };
  }
  function accountOf(number) {
    if (accView !== view) { accView = view; accs = new Map(view.accounts.map((a) => [a.number, a])); }
    return accs.get(number);
  }
  // 최신 유효 견적만 믿는다. 수금을 읽지 못하면 0원이 아니라 미확인(null)으로 둔다.
  function quoteOf(o) {
    const a = accountOf(o.number), last = a && a.last;
    const total = last && last.estimate ? last.estimate.totalWon : null;
    if (!last || a.stale || !Number.isInteger(last.seq) || !Number.isSafeInteger(total) || total < 0) return { ok: false };
    const got = Number.isSafeInteger(a.received) && a.received >= 0 ? a.received : null;
    return { ok: true, seq: last.seq, total, got, over: !!a.overpaid || (got !== null && got > total) };
  }
  const canPlan = (q) => q.ok && !q.over && (q.got === null || q.got < q.total);
  // 확인된 수금은 예약금부터 채우고, 예약금을 넘는 금액만 잔금에서 뺀다.
  function stepsOf(p, q) {
    if (q.over) return [];
    const steps = [], rest = q.total - Math.max(q.got || 0, p.deposit);
    if (p.deposit > 0 && (q.got === null || q.got < p.deposit)) steps.push({ name: '예약금', day: p.first, left: q.got === null ? null : p.deposit - q.got });
    if (rest > 0) steps.push({ name: '잔금', day: p.final, left: q.got === null ? null : rest });
    return steps;
  }
  function billsNow() {
    return growth().bills.map((p) => {
      const o = byId(p.id), q = o && quoteOf(o);
      return q && q.ok && q.seq === p.seq ? { p, o, q, steps: stepsOf(p, q) } : null;
    }).filter(Boolean).sort((a, b) => {
      const x = a.steps.length ? a.steps[0].day : '9999', y = b.steps.length ? b.steps[0].day : '9999';
      return x < y ? -1 : x > y ? 1 : a.o.number - b.o.number;
    });
  }
  // 같은 코드의 주문이 모두 완료일 때 번호가 가장 큰 것만 대상이다. 앞뒤 어느 주문이든 미완료가 하나라도 있으면 빠진다.
  function lastDone() {
    const last = new Map(), undone = new Set();
    view.orders.forEach((o) => {
      if (!o.code) return;
      if (!o.done) undone.add(o.code);
      if (!last.has(o.code) || last.get(o.code).number < o.number) last.set(o.code, o);
    });
    return [...last.values()].filter((o) => !undone.has(o.code)).sort((a, b) => b.number - a.number);
  }
  function returnsNow() {
    const able = new Map(lastDone().map((o) => [o.id, o]));
    return growth().returns.filter((r) => able.has(r.id)).map((r) => ({ o: able.get(r.id), day: r.day })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.o.number - b.o.number));
  }
  const askable = (b) => b.q.got !== null && !b.q.over && b.steps.length > 0;
  function textOf(t, name) {
    if (!view || !t) return '';
    if (t.kind === 'return') {
      const r = returnsNow().find((x) => x.o.id === t.id);
      return r && r.day <= view.today ? `${HELLO}\n수신 동의해 주신 재주문 시기가 되어 인사드리며, 필요하실 때 답장해 주시고 중단을 원하시면 알려 주세요.` : '';
    }
    const b = billsNow().find((x) => x.o.id === t.id), step = b && askable(b) && b.steps.find((s) => s.name === name);
    if (!step) return '';
    const other = b.steps.find((s) => s !== step);
    const lines = [HELLO, `장부상 ${won(b.q.total)} 중 ${won(b.q.got)} 입금,`, `이번에 남은 ${step.name} ${won(step.left)},`, `기한 ${longDay(step.day)}입니다.`];
    if (other) lines.push(`남은 ${other.name} ${won(other.left)},`, `기한 ${longDay(other.day)}입니다.`);
    return [...lines, '입금하셨다면 확인하겠습니다.'].join('\n');
  }

  function options(sel, list, text) {
    const keep = sel.value, none = mk('option', '', '주문 선택');
    none.value = '';
    sel.replaceChildren(none, ...list.map((o) => { const n = mk('option', '', text(o)); n.value = o.id; return n; }));
    sel.value = list.some((o) => o.id === keep) ? keep : '';
  }
  function loadBill(id) {
    const o = view && id ? byId(id) : null, q = o ? quoteOf(o) : null;
    const p = q && q.ok ? growth().bills.find((x) => x.id === id && x.seq === q.seq) : null;
    billSel.value = q && q.ok ? id : '';
    billSeq = q && q.ok ? q.seq : null;
    goalIn.value = p ? String(p.deposit) : '';
    firstIn.value = p ? p.first : '';
    finalIn.value = p ? p.final : '';
    paintBill();
  }
  function loadBack(id) {
    const r = view && id ? returnsNow().find((x) => x.o.id === id) : null;
    backSel.value = id || '';
    backDay.value = r ? r.day : '';
    sameBox.checked = false; okBox.checked = false;
    paintBack();
  }
  function paintBill() {
    const o = view && billSel.value ? byId(billSel.value) : null, q = o ? quoteOf(o) : null, ready = !!(q && q.ok);
    billInfo.textContent = ready ? `픽업 ${o.day}, 견적 금액 ${won(q.total)}, ${q.got === null ? '수금 미확인' : `장부 등록 수금액 ${won(q.got)}`}` : '';
    billInfo.hidden = !ready;
    [goalIn, finalIn, billSave].forEach((n) => { n.disabled = !ready; });
    firstIn.disabled = !ready || /^0+$/.test(goalIn.value.trim());
    billDrop.disabled = !ready;
    billDrop.hidden = !ready || !growth().bills.some((p) => p.id === o.id && p.seq !== q.seq);
  }
  function paintBack() {
    const id = view ? backSel.value : '', o = id ? byId(id) : null, r = o ? returnsNow().find((x) => x.o.id === id) : null;
    [backDay, sameBox, okBox, backSave].forEach((n) => { n.disabled = !id; });
    backInfo.textContent = o ? `픽업 ${o.day}${r ? `, 재주문일 ${r.day}` : ''}` : '';
    backInfo.hidden = !o;
  }
  function paintTalk() {
    talkPart.hidden = !talk;
    out.value = draft;
    outLab.hidden = !draft; copyRow.hidden = !draft;
    if (!talk) { talkHead.textContent = ''; kindSel.replaceChildren(); return; }
    const bill = talk.kind === 'bill', o = byId(talk.id);
    talkHead.textContent = `제작 번호 ${o ? o.number : ''} ${bill ? '예약금, 잔금 안내' : '재주문 문구'}`;
    talkText.textContent = bill ? M.billCheck : M.backCheck;
    copyBtn.textContent = bill ? '초안 복사' : '문구 복사';
    kindLab.hidden = !bill;
    const keep = kindSel.value, b = bill ? billsNow().find((x) => x.o.id === talk.id) : null, names = b ? b.steps.map((s) => s.name) : [];
    kindSel.replaceChildren(...names.map((n) => { const x = mk('option', '', `${n} 안내`); x.value = n; return x; }));
    if (names.includes(keep)) kindSel.value = keep;
  }
  function openTalk(kind, id) {
    talk = { kind, id }; draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1;
    kindSel.replaceChildren();
    paintTalk(); talkHead.focus();
  }
  function dropDraft() { draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1; paintTalk(); }

  function paintBrief(bills, dues) {
    const today = view.today, no = { late: [], unknown: [], check: [], over: [] };
    let total = 0, due = 0;
    view.orders.forEach((o) => {
      if (!o.done && (o.day < today || (o.day === today && view.now && o.time < view.now))) no.late.push(o.number);
      if (o.day !== today) return;
      const q = quoteOf(o);
      if (!q.ok) { no.check.push(o.number); return; }
      total += q.total;
      if (q.over) no.over.push(o.number);
      else if (q.got === null) no.unknown.push(o.number);
      else due += q.total - q.got;
    });
    STAT.total.textContent = won(total); STAT.due.textContent = won(due);
    for (const k of ['late', 'unknown', 'check', 'over']) {
      STAT[k].textContent = `${no[k].length}건`;
      STAT[k].parentNode.classList.toggle('sgfollow-hot', no[k].length > 0);
      STAT[k].parentNode.classList.toggle('sgfollow-zero', !no[k].length);
    }
    const rows = [['제작 지연', no.late], ['견적 수정, 누락', no.check], ['수금 미확인', no.unknown], ['초과 수금', no.over]];
    for (const when of ['지난', '오늘']) {
      for (const name of ['예약금', '잔금']) {
        const hit = bills.map((b) => [b.o.number, b.steps.find((s) => s.name === name && whenOf(s.day) === when)]).filter((x) => x[1]);
        const known = hit.filter((x) => x[1].left !== null);
        const unknown = hit.filter((x) => x[1].left === null);
        rows.push([`${when} ${name} 기한`, known.map((x) => x[0]), known.reduce((n, x) => n + x[1].left, 0)]);
        rows.push([`${when} ${name} 기한, 수금 미확인`, unknown.map((x) => x[0])]);
      }
    }
    rows.push(['재주문 일정', dues.map((r) => r.o.number)]);
    const some = rows.filter((r) => r[1].length);
    todoList.replaceChildren(...(some.length ? some.map(([k, list, left]) => item(`${k}: ${numbers(list)}${left ? `, 남은 금액 ${won(left)}` : ''}`)) : [item(M.calm)]));
  }
  function paintLists(bills, backs) {
    billPage = clampPage(billPage, bills.length); backPage = clampPage(backPage, backs.length);
    billList.replaceChildren(...(bills.length ? bills.slice(billPage * PAGE, (billPage + 1) * PAGE).map((b) => {
      const rows = b.q.over ? [['초과 수금이라 확인이 필요해요', '']] : b.steps.length ? b.steps.map((s) => [`${whenOf(s.day)} ${s.name} ${s.left === null ? '수금 미확인' : won(s.left)}`, `기한 ${longDay(s.day)}`]) : [['남은 금액이 없어요', '']];
      const keys = [];
      if (askable(b)) keys.push(small('안내 초안', () => openTalk('bill', b.o.id)));
      if (canPlan(b.q)) keys.push(small('기한 고치기', () => { loadBill(b.o.id); goalIn.focus(); }));
      keys.push(small('기한 삭제', () => clearBill(b.o.id)));
      return stepItem(`제작 번호 ${b.o.number}`, rows, ...keys);
    }) : [item(M.billNone)]));
    billPager.replaceChildren(...pagerBtns(bills.length, billPage, (p) => { billPage = p; render(); }));
    backList.replaceChildren(...(backs.length ? backs.slice(backPage * PAGE, (backPage + 1) * PAGE).map((r) => {
      const keys = [];
      if (r.day <= view.today) keys.push(small('재주문 문구', () => openTalk('return', r.o.id)));
      keys.push(small('일정 고치기', () => { loadBack(r.o.id); backDay.focus(); }), small('동의 철회, 삭제', () => clearBack(r.o.id)));
      return stepItem(`제작 번호 ${r.o.number}`, [[`${whenOf(r.day)} 재주문일`, longDay(r.day)]], ...keys);
    }) : [item(M.backNone)]));
    backPager.replaceChildren(...pagerBtns(backs.length, backPage, (p) => { backPage = p; render(); }));
  }
  function clampPage(page, total) { return Math.min(page, Math.max(0, Math.ceil(total / PAGE) - 1)); }

  function saveBill() {
    const o = view && byId(billSel.value), q = o && quoteOf(o);
    if (!q || !canPlan(q) || q.seq !== billSeq) { say(ERR.STALE, true, true); return; }
    // 쉼표는 세 자리 구분으로 맞게 쓴 것만 받는다.
    const raw = goalIn.value.trim(), deposit = /^(?:\d{1,12}|[1-9]\d{0,2}(?:,\d{3})+)$/.test(raw) ? Number(raw.replace(/,/g, '')) : -1;
    const first = deposit === 0 ? '' : firstIn.value, final = finalIn.value;
    if (deposit < 0 || deposit > q.total || (deposit > 0 && !realDate(first)) || !realDate(final) || (first && first > final)) { say(M.billBad, true); return; }
    run({ op: 'billPlan', revision: view.revision, id: o.id, seq: q.seq, deposit, first, final }, () => { focusTo = billHead; say('기한을 저장했어요.'); });
  }
  function clearBill(id) {
    if (!view || !id) return;
    run({ op: 'billClear', revision: view.revision, id }, () => {
      if (billSel.value === id) loadBill('');
      focusTo = billHead; say('기한을 삭제했어요.');
    });
  }
  function saveBack() {
    const o = view && lastDone().find((x) => x.id === backSel.value), day = backDay.value;
    if (!o) { say(ERR.STALE, true, true); return; }
    if (!realDate(day) || day <= o.day) { say(M.backBad, true); return; }
    if (!sameBox.checked || !okBox.checked) { say(M.backAsk, true); return; }
    run({ op: 'returnPlan', revision: view.revision, id: o.id, day, same: true, consent: true }, () => { focusTo = backHead; say('저장했어요. 오늘과 지난 일정만 안내 초안을 만들어요.'); });
  }
  function clearBack(id) {
    if (!view || !id) return;
    run({ op: 'returnClear', revision: view.revision, id }, () => {
      if (backSel.value === id) loadBack('');
      focusTo = backHead; say('동의를 철회하고 일정을 삭제했어요.');
    });
  }
  // 초안은 장부를 다시 읽어 판본이 그대로이고, 브리핑이 열려 있으며 작업 세대가 같을 때만 화면에 보여 준다.
  async function makeDraft() {
    if (!view || !talk || busy || !sec.open) return;
    if (!talkCheck.checked) { say(M.need, true); return; }
    const at = talk, name = kindSel.value, rev = view.revision, gen = talkGen;
    await run({ op: 'read' }, () => {
      if (gen !== talkGen || !sec.open || talk !== at) return;
      const text = view.revision === rev ? textOf(at, name) : '';
      if (!text) { talk = null; say(ERR.STALE, true); return; }
      seen = view; draft = text; draftRev = view.revision; talkGen += 1; focusTo = copyBtn; say('');
    });
    // 새 초안을 만들지 못했으면 먼저 보이던 초안과 확인을 지운다.
    if (gen === talkGen) dropDraft();
  }
  // 복사 직전에 장부를 다시 읽어 판본, 대상, 금액, 동의가 초안과 같을 때만 초안을 그대로 두고 복사한다. 바뀌었으면 바로 숨긴다.
  async function copyDraft() {
    if (!draft || !view || !talk || busy || disposed || !sec.open || seen !== view) return;
    const at = talk, name = kindSel.value, text = draft, rev = draftRev, gen = talkGen, ep = epoch, bill = at.kind === 'bill';
    // 다시 확인하지 못한 초안만 지우고, 그사이 새로 만든 초안은 건드리지 않는다.
    const shut = () => { if (gen === talkGen && draft === text) dropDraft(); };
    let state = '';
    await run({ op: 'read' }, () => {
      if (gen !== talkGen || !sec.open || talk !== at || draft !== text) return;
      if (view.revision === rev && textOf(at, name) === text) { state = 'same'; seen = view; focusTo = copyBtn; return; }
      state = 'gone'; talk = null; draft = ''; draftRev = ''; talkCheck.checked = false; talkGen += 1;
      focusTo = bill ? billHead : backHead;
    });
    if (state === 'gone') { say(ERR.STALE, true); return; }
    if (state !== 'same' || disposed || ep !== epoch || gen !== talkGen || draft !== text || !sec.open) { shut(); return; }
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
    if (disposed || ep !== epoch || gen !== talkGen || draft !== text || !sec.open) { shut(); return; }
    if (!ok) {
      out.focus(); out.select();
      copying = true;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; } finally { copying = false; }
    }
    say(ok ? (bill ? '안내 초안을 복사했어요.' : '재주문 문구를 복사했어요.') : M.copyFail, !ok);
  }

  on(freshBtn, 'click', () => run({ op: 'read' }, () => { focusTo = freshBtn; say(M.loaded); }));
  on(billSel, 'change', () => loadBill(billSel.value));
  on(goalIn, 'input', paintBill);
  on(billSave, 'click', saveBill);
  on(billDrop, 'click', () => clearBill(billSel.value));
  on(backSel, 'change', () => loadBack(backSel.value));
  on(backSave, 'click', saveBack);
  on(kindSel, 'change', dropDraft);
  on(talkCheck, 'change', () => { if (!talkCheck.checked) dropDraft(); });
  on(makeBtn, 'click', makeDraft);
  on(copyBtn, 'click', copyDraft);
  // 키보드와 우클릭 복사도 장부를 다시 확인한 뒤에만 복사하고, 끌어서 옮기기는 막는다.
  on(out, 'copy', (e) => {
    if (copying) return;
    e.preventDefault();
    copyDraft();
  });
  on(out, 'dragstart', (e) => e.preventDefault());
  // 토글 이벤트는 접고 편 뒤 늦게 오거나 하나로 합쳐질 수 있어, 올 때마다 초안과 확인을 지우고 작업 세대를 올린다.
  // 접은 상태면 저장하지 않은 기한, 재주문일, 동의 확인도 비운다.
  on(sec, 'toggle', () => {
    if (!sec.open) { talk = null; loadBill(''); loadBack(''); }
    dropDraft();
  });
  on(closeBtn, 'click', () => {
    const to = talk && talk.kind === 'return' ? backHead : billHead;
    talk = null; dropDraft(); to.focus();
  });

  function render() {
    // 판본이 바뀌면 고르던 주문의 기한과 재주문일을 최신 장부 값으로 다시 맞춘다.
    const ready = !!view, moved = ready && (!seen || seen.revision !== view.revision);
    if (!ready || view !== seen) {
      draft = ''; talkCheck.checked = false; sameBox.checked = false; okBox.checked = false;
      seen = view;
    }
    freshBtn.disabled = false;
    [billSel, backSel, kindSel, talkCheck, makeBtn, closeBtn, copyBtn].forEach((n) => { n.disabled = !ready; });
    stats.hidden = !ready; todoPart.hidden = !ready;
    if (!ready) {
      talk = null; focusTo = null;
      [todoList, billList, billPager, backList, backPager].forEach((n) => n.replaceChildren());
      Object.values(STAT).forEach((n) => { n.textContent = ''; });
      paintBill(); paintBack(); paintTalk();
      return;
    }
    const bills = billsNow(), backs = returnsNow(), dues = backs.filter((r) => r.day <= view.today);
    paintBrief(bills, dues); paintLists(bills, backs);
    const hadBill = billSel.value, hadBack = backSel.value;
    options(billSel, view.orders.filter((o) => canPlan(quoteOf(o))).sort((a, b) => b.number - a.number), (o) => `제작 번호 ${o.number}`);
    options(backSel, lastDone(), (o) => `제작 번호 ${o.number}`);
    // 고르던 주문이 빠지거나 보낸 견적이 바뀌면 적던 값을 다른 기준으로 저장하지 않게 비운다. 다른 창에서 기한이나 재주문일을 고치거나 지웠으면 최신 값으로 다시 불러온다.
    if (hadBill && (!billSel.value || quoteOf(byId(billSel.value)).seq !== billSeq)) loadBill(''); else if (moved && billSel.value) loadBill(billSel.value); else paintBill();
    if (hadBack && !backSel.value) loadBack(''); else if (moved && backSel.value) loadBack(backSel.value); else paintBack();
    if (talk && !(talk.kind === 'bill' ? bills.some((b) => b.o.id === talk.id && askable(b)) : dues.some((r) => r.o.id === talk.id))) { talk = null; draft = ''; }
    paintTalk();
    if (focusTo) {
      const n = focusTo;
      focusTo = null;
      if (sec.open && !n.disabled && !n.closest('[hidden]')) n.focus();
    }
  }
  function wipeAll() {
    seen = null; accView = null; accs = new Map();
    billSeq = null; billPage = 0; backPage = 0; talk = null; draft = ''; focusTo = null; draftRev = ''; talkGen += 1;
    [goalIn, firstIn, finalIn, backDay, out].forEach((n) => { n.value = ''; });
    [sameBox, okBox, talkCheck].forEach((n) => { n.checked = false; });
    [billSel, backSel, kindSel, todoList, billList, billPager, backList, backPager].forEach((n) => n.replaceChildren());
    Object.values(STAT).forEach((n) => { n.textContent = ''; });
    billInfo.textContent = ''; backInfo.textContent = ''; talkHead.textContent = '';
    stats.hidden = true; todoPart.hidden = true; billInfo.hidden = true; backInfo.hidden = true; billDrop.hidden = true;
    talkPart.hidden = true; outLab.hidden = true; copyRow.hidden = true;
  }
  return { render, wipe: wipeAll, open: () => sec.open };
}
function createMoneyDesk() {
  const M = {
    privacy: '손님 이름, 연락처, 레터링 문구는 저장하지 않습니다.',
    scope: '자동 전송, 수금, 환불, 카드, 세무 처리는 지원하지 않습니다.',
    sentGuide: '견적은 손님에게 직접 보낸 뒤에만 기록하세요.',
    cashZero: '미입력은 확인 전이고 0원은 받은 돈이 없다는 뜻입니다.',
    cashLimit: '수금 누계는 직접 적은 참고 기록이며 실제 입금을 보장하지 않습니다.',
    profitLimit: '예상 이익률은 보낸 견적 금액 대비 남는 금액 비율이며 비용이 크면 음수로 표시됩니다. 입력한 비용만 반영해 미입력 고정비와 세금은 제외됩니다.',
    rateLabel: '예상 이익률',
    rateZero: '계산 안 함(견적 0원)',
    limitLabel: '기록 저장 한도',
    limitHelp: '보낸 견적, 수금, 원가는 각각 5,000건까지 저장됩니다.',
    limitNear: "추가 기록 한도 직전입니다. 더 기록하기 전에 '제작표 백업과 복구'에서 백업해 주세요.",
    voidBtn: '최근 견적 무효',
    saveCash: '수금 누계 저장',
    saveCost: '원가 저장',
    confirmVoid: '가장 최근 유효 견적을 무효 처리할까요? 기록은 이력에 남습니다.',
    confirmCash: '환불을 뺀 현재 총 수금액을 원 단위로 저장할까요?',
    confirmCost: '입력한 원가와 직접 작업 분으로 저장할까요?',
    confirmCostReplace: '이 견적의 기존 원가를 새 입력값으로 바꿀까요?',
    saved: '기록을 저장했습니다.',
    voided: '최근 견적을 무효 처리했습니다.',
    stale: '주문 사양이 바뀌어 최근 보낸 견적과 다릅니다. 다시 확인해 주세요.',
    histTitle: '보낸 견적 이력',
    deltaGuide: '직전 유효 견적과 비교한 금액 차이를 원으로 보여줍니다.',
    voidLabel: '무효 처리됨',
    snapGuide: '저장된 견적은 가격표가 바뀌어도 당시 금액을 유지합니다.',
    doneGuide: '완료된 주문도 보낸 견적을 기록할 수 있습니다.',
    cashInput: '환불을 반영한 현재 총 수금액을 0원부터 1조원까지 적으세요.',
    cashStatus: '수금 누계는 견적과 별도로 완료나 취소 주문에도 적을 수 있습니다.',
    cashUnknown: '수금 미확인',
    refundGuide: '취소 주문에 적힌 수금 누계는 환불 확인 대상 합계입니다.',
    costInput: '재료, 포장, 기타 원가와 직접 작업 분, 시급을 모두 입력하세요.',
    costWhole: '재료, 포장, 기타 원가와 직접 작업 분은 주문 수량 전체 기준입니다.',
    costLabor: '인건비는 직접 작업 분과 시급으로 반올림해 원 단위로 계산합니다.',
    costLeft: '예상 남는 금액은 견적에서 원가 합계를 뺀 값이며 음수도 허용합니다.',
    costRule: '최근 유효 견적과 현재 사양이 모두 맞고 미취소일 때만 적습니다.',
    costLimit: '원가 항목은 1억원, 작업은 10080분, 시급은 100만원까지입니다.',
    errValue: '입력 형식이나 범위를 확인하고 필수 항목을 모두 채워주세요.',
    errDupCash: '직전 수금 누계와 같은 금액은 다시 저장할 수 없습니다.',
    errVoidLatest: '가장 최근 유효 견적만 무효 처리할 수 있습니다.',
    errCancelled: '취소된 주문에는 보낸 견적이나 원가를 기록할 수 없습니다.',
    errNotFound: '해당 주문이나 견적 기록을 찾을 수 없습니다.',
    intro: '가게 제작표 주문에서 열거나 제작 번호를 직접 입력해 주세요.',
    sentEmpty: '보여 줄 보낸 견적 기록이 없습니다.',
    cashEmpty: '보여 줄 수금 누계 기록이 없습니다.'
  };
  const COST = ['materials', 'packaging', 'other', 'minutes', 'hourly'];
  const CMAX = { materials: 100000000, packaging: 100000000, other: 100000000, minutes: 10080, hourly: 1000000 };
  const CLAB = { materials: '재료 0~1억원', packaging: '포장 0~1억원', other: '기타 원가 0~1억원', minutes: '직접 작업 0~10080분', hourly: '시급 0~100만원' };
  const CASH_MAX = 1000000000000;
  let sel = null, mode = 'sent', pend = null, gen = 0, sentPage = 0, cashPage = 0;
  let dirtyCash = false, dirtyCost = false, seedCash = null, seedCost = null;

  const won = (n) => (Number.isSafeInteger(n) ? `${n.toLocaleString('ko-KR')}원` : '금액 미정');
  const signed = (n) => (Number.isSafeInteger(n) ? `${n > 0 ? '+' : ''}${won(n)}` : '');
  const estTotal = (q) => (q && q.estimate && Number.isSafeInteger(q.estimate.totalWon) ? q.estimate.totalWon : null);
  function readInt(n, max) {
    const s = String(n.value == null ? '' : n.value).trim();
    if (!/^\d{1,13}$/.test(s)) return null;
    const v = Number(s);
    return Number.isSafeInteger(v) && v <= max ? v : null;
  }
  function target() {
    if (!view || sel == null) return null;
    let o = view.orders.find((x) => x.number === sel);
    if (o) return { o, gone: false };
    o = view.cancelled.find((x) => x.number === sel);
    return o ? { o, gone: true } : null;
  }
  function account(n) {
    if (!view || !Array.isArray(view.accounts)) return null;
    return view.accounts.find((x) => x && x.number === n) || null;
  }
  function fit(t, a) {
    return !!(t && !t.gone && a && a.last && !a.stale && a.last.spec && sameSpec(pick(t.o), a.last.spec) && estTotal(a.last) !== null);
  }
  function readCost() {
    const c = {};
    for (const k of COST) {
      const v = readInt(costIn[k], CMAX[k]);
      if (v === null) return { bad: k };
      c[k] = v;
    }
    return { cost: c };
  }
  function calcOf(c, total) {
    const labor = Math.round((c.minutes * c.hourly) / 60);
    const sum = c.materials + c.packaging + c.other + labor;
    return { labor, sum, left: total - sum };
  }
  function mnyRate(left, total) {
    if (!Number.isSafeInteger(left) || !Number.isSafeInteger(total) || total < 0) return '금액 미정';
    if (total === 0) return M.rateZero;
    const base = BigInt(total);
    const tenths = (BigInt(Math.abs(left)) * 2000n + base) / (base * 2n);
    return `${left < 0 && tenths > 0n ? '-' : ''}${(tenths / 10n).toLocaleString('ko-KR')}.${tenths % 10n}%`;
  }
  function mnyLimitPaint() {
    const list = view && Array.isArray(view.accounts) ? view.accounts : [];
    let quotes = 0, cash = 0;
    list.forEach((x) => {
      if (x && Array.isArray(x.quotes)) quotes += x.quotes.length;
      if (x && Array.isArray(x.cash)) cash += x.cash.length;
    });
    const near = [['보낸 견적', quotes], ['수금 누계', cash]].filter((x) => x[1] >= 4800);
    limitWarn.hidden = !near.length;
    limitWarn.textContent = near.length
      ? `${near.map(([k, n]) => `${k} ${n.toLocaleString('ko-KR')}건`).join(', ')}. ${M.limitNear}`
      : '';
  }
  function sigOf(kind) {
    if (kind === 'cash') return String(cashIn.value).trim();
    if (kind === 'cost') return COST.map((k) => String(costIn[k].value).trim()).join('|');
    const a = account(sel);
    return a && a.last ? String(a.last.seq) : '';
  }
  const paneOf = (k) => (k === 'void' ? 'sent' : k);

  function mnyFold(title, ...kids) {
    const d = mk('details', 'smny-fold');
    d.append(mk('summary', '', title), ...kids);
    return d;
  }
  function mnyDl(rows) {
    const d = mk('dl', 'sbo-dl smny-dl');
    rows.forEach(([k, v, c]) => {
      const p = mk('div', 'smny-pair' + (c ? ' ' + c : ''));
      p.append(mk('dt', '', k), mk('dd', '', v));
      d.append(p);
    });
    return d;
  }
  const [sec, pane] = section('money', '보낸 견적과 원가');
  root.insertBefore(sec, secLink);

  const noIn = num(1, 999999999); noIn.autocomplete = 'off';
  const noBtn = mkBtn('확인');
  const pickRow = row(lab('제작 번호', noIn), noBtn); pickRow.classList.add('sbo-coderow', 'smny-pick');
  const msg = mk('p', 'sbo-note'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.hidden = true;
  const intro = note(M.intro);

  const stateId = `${gid}-mny-state`;
  const state = mk('div', 'smny-state'); state.tabIndex = -1; state.setAttribute('role', 'group'); state.setAttribute('aria-labelledby', stateId);
  const calcBtn = mkBtn('견적 계산');
  const stateActs = acts(calcBtn); stateActs.classList.add('smny-acts');

  const MODES = [['sent', M.histTitle], ['cash', '수금 누계'], ['cost', '원가']];
  const modeBtns = MODES.map(([k, text]) => { const b = mkBtn(text); b.dataset.mode = k; return b; });
  const modeBar = row(...modeBtns); modeBar.classList.add('sbo-bar', 'smny-modes');
  modeBar.setAttribute('role', 'group'); modeBar.setAttribute('aria-label', '보낸 견적과 원가');

  const voidBtn = mkBtn(M.voidBtn);
  const sentHead = mk('h4', 'sbo-h', M.histTitle); sentHead.id = `${gid}-mny-sent`;
  const sentList = mk('ul', 'sbo-list'); sentList.setAttribute('aria-labelledby', sentHead.id);
  const sentEmpty = note(M.sentEmpty), sentPager = mk('div', 'sbo-pager'), sentAsk = mk('div', 'sbo-look');
  const sentPane = mk('div', 'smny-pane');
  sentPane.append(sentHead, mnyFold(M.sentGuide, note(M.snapGuide), note(M.deltaGuide), note(M.doneGuide)), acts(voidBtn), sentAsk, sentEmpty, sentList, sentPager);

  const cashIn = num(0, CASH_MAX); cashIn.autocomplete = 'off';
  const saveCashBtn = mkBtn(M.saveCash, 'sbo-primary');
  const cashRow = row(lab('수금 누계 0~1조원', cashIn), saveCashBtn); cashRow.classList.add('sbo-coderow', 'smny-pick');
  const cashAsk = mk('div', 'sbo-look'), refundNote = note(M.refundGuide, 'sbo-warn');
  const cashHead = mk('h4', 'sbo-h', '수금 누계 이력'); cashHead.id = `${gid}-mny-cash`;
  const cashList = mk('ul', 'sbo-list'); cashList.setAttribute('aria-labelledby', cashHead.id);
  const cashEmpty = note(M.cashEmpty), cashPager = mk('div', 'sbo-pager');
  const cashPane = mk('div', 'smny-pane');
  cashPane.append(mnyFold(M.cashInput, note(M.cashZero), note(M.cashStatus), note(M.cashLimit)), refundNote, cashRow, cashAsk, cashHead, cashEmpty, cashList, cashPager);

  const costIn = {};
  const costGrid = mk('div', 'sbo-grid smny-cgrid');
  COST.forEach((k) => { costIn[k] = num(0, CMAX[k]); costIn[k].autocomplete = 'off'; costGrid.append(lab(CLAB[k], costIn[k])); });
  const costCalc = mk('div', 'sbo-sumline smny-calc');
  const saveCostBtn = mkBtn(M.saveCost, 'sbo-primary');
  const costAsk = mk('div', 'sbo-look'), costWhy = mk('div', 'sbo-look');
  const costForm = mk('div', 'smny-pane');
  costForm.append(costGrid, costCalc, acts(saveCostBtn), costAsk);
  const costPane = mk('div', 'smny-pane');
  costPane.append(costWhy, costForm, mnyFold('계산 기준', note(M.costRule), note(M.costInput), note(M.costWhole), note(M.costLimit), note(M.costLabor), note(M.costLeft), note(M.profitLimit)));

  const body = mk('div', 'smny-body'); body.hidden = true;
  body.append(state, stateActs, modeBar, sentPane, cashPane, costPane);
  const limitWarn = note('', 'sbo-warn'); limitWarn.hidden = true;
  pane.append(mnyFold(M.privacy, note(M.scope), note(`${M.limitLabel}: ${M.limitHelp}`)), limitWarn, intro, pickRow, msg, body);

  function hint(text, err) {
    msg.textContent = text || '';
    msg.hidden = !text;
    msg.className = err ? 'sbo-warn' : 'sbo-note';
    msg.setAttribute('aria-live', err ? 'assertive' : 'polite');
  }
  function bad(input, text) {
    input.setAttribute('aria-invalid', 'true');
    hint(text, true);
    if (!input.disabled) input.focus();
  }
  function landState() { if (!disposed && !body.hidden) state.focus(); }
  function choose(n) {
    if (n !== sel) {
      sel = n; pend = null; sentPage = 0; cashPage = 0;
      dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
      [cashIn, ...COST.map((k) => costIn[k])].forEach((x) => x.removeAttribute('aria-invalid'));
      const t = target();
      mode = t && t.gone ? 'cash' : 'sent';
    }
    hint('');
    noIn.value = String(n);
    noIn.removeAttribute('aria-invalid');
  }
  function pickNo() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    if (!view) return;
    const s = String(noIn.value).trim();
    const n = /^\d{1,9}$/.test(s) ? Number(s) : 0;
    const found = n > 0 && (view.orders.some((o) => o.number === n) || view.cancelled.some((o) => o.number === n));
    if (!found) { bad(noIn, n > 0 ? M.errNotFound : M.errValue); return; }
    choose(n); render(); landState();
  }
  function setMode(k) {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    if (mode === k) return;
    mode = k; pend = null; hint(''); render();
  }
  function touched(kind) {
    if (msg.classList.contains('sbo-warn')) hint('');
    if (pend && pend.kind === kind) { pend = null; render(); } else paintCalc();
  }
  function alive(p) {
    if (!p || p.gen !== gen || !view || view.revision !== p.rev || sel !== p.number || mode !== paneOf(p.kind)) return false;
    const t = target();
    if (!t || t.o.id !== p.id || sigOf(p.kind) !== p.sig) return false;
    const a = account(sel);
    if (p.kind === 'void') return !!(a && a.last && a.last.seq === p.seq);
    if (p.kind === 'cost') return fit(t, a) && a.last.seq === p.seq;
    return true;
  }
  function closePend() {
    const k = pend && pend.kind;
    pend = null; render();
    const b = k === 'void' ? voidBtn : k === 'cash' ? saveCashBtn : saveCostBtn;
    if (b && !b.disabled && !b.hidden) b.focus();
  }

  function askVoid() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    if (!a || !a.last) { hint(M.errVoidLatest, true); return; }
    const q = a.last;
    pend = {
      kind: 'void', gen, rev: view.revision, id: t.o.id, number: t.o.number, seq: q.seq, sig: String(q.seq),
      text: `제작 번호 ${t.o.number}의 보낸 견적 ${q.seq}, ${q.at}, ${won(estTotal(q))}. ${M.confirmVoid}`
    };
    hint(''); render(); focusConfirm(sentAsk);
  }
  function askCash() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    const v = readInt(cashIn, CASH_MAX);
    if (v === null) { bad(cashIn, M.errValue); return; }
    const prev = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (prev !== null && prev === v) { bad(cashIn, M.errDupCash); return; }
    cashIn.removeAttribute('aria-invalid');
    const parts = [`제작 번호 ${t.o.number} 수금 누계 ${won(v)}.`];
    if (prev !== null) parts.push(v < prev ? `직전 수금 누계 ${won(prev)}보다 ${won(prev - v)} 줄어듭니다.` : `직전 수금 누계는 ${won(prev)}입니다.`);
    if (v === 0) parts.push(M.cashZero);
    const total = fit(t, a) ? estTotal(a.last) : null;
    if (total !== null && v > total) parts.push(`최근 유효 견적 ${won(total)}보다 ${won(v - total)} 많은 초과 입금입니다.`);
    if (t.gone) parts.push(M.refundGuide);
    parts.push(M.confirmCash);
    pend = { kind: 'cash', gen, rev: view.revision, id: t.o.id, number: t.o.number, val: v, sig: sigOf('cash'), text: parts.join(' ') };
    hint(''); render(); focusConfirm(cashAsk);
  }
  function askCost() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target(), a = account(sel);
    if (!view || !t) return;
    if (t.gone) { hint(M.errCancelled, true); return; }
    if (!fit(t, a)) { hint(a && a.last ? M.stale : M.costRule, true); return; }
    const r = readCost();
    if (!r.cost) { bad(costIn[r.bad], M.errValue); return; }
    COST.forEach((k) => costIn[k].removeAttribute('aria-invalid'));
    const c = r.cost, total = estTotal(a.last), x = calcOf(c, total);
    const replace = !!(a.cost && a.cost.seq === a.last.seq);
    const text = `제작 번호 ${t.o.number}의 보낸 견적 ${a.last.seq} ${won(total)} 기준입니다. `
      + `재료 ${won(c.materials)}, 포장 ${won(c.packaging)}, 기타 원가 ${won(c.other)}, 직접 작업 ${c.minutes}분, 시급 ${won(c.hourly)}. `
      + `인건비 ${won(x.labor)}, 원가 합계 ${won(x.sum)}, 예상 남는 금액 ${won(x.left)}, ${M.rateLabel} ${mnyRate(x.left, total)}. `
      + (replace ? M.confirmCostReplace : M.confirmCost);
    pend = { kind: 'cost', gen, rev: view.revision, id: t.o.id, number: t.o.number, seq: a.last.seq, cost: c, sig: sigOf('cost'), text };
    hint(''); render(); focusConfirm(costAsk);
  }
  async function commit() {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const p = pend;
    if (!p) return;
    if (!alive(p)) { pend = null; render(); return; }
    pend = null;
    const g = gen;
    let ok = false;
    const input = p.kind === 'void'
      ? { op: 'voidSent', revision: p.rev, id: p.id, seq: p.seq }
      : p.kind === 'cash'
        ? { op: 'cash', revision: p.rev, id: p.id, received: p.val }
        : { op: 'cost', revision: p.rev, id: p.id, seq: p.seq, cost: { ...p.cost } };
    await run(input, () => {
      ok = true;
      if (p.kind === 'cash') { dirtyCash = false; cashPage = 0; }
      if (p.kind === 'cost') dirtyCost = false;
      if (p.kind === 'void') sentPage = 0;
      hint('');
      say(p.kind === 'void' ? M.voided : M.saved);
    });
    if (ok && !disposed && g === gen && sel === p.number) landState();
  }

  function seed(a) {
    const rec = a && Number.isSafeInteger(a.received) ? a.received : null;
    const ck = `${sel}|${rec === null ? '' : rec}`;
    // 저장된 값이 실제로 바뀐 때에만 입력을 새 저장본으로 바꾸고, 그 밖의 렌더에서는 편집값을 지킨다.
    if (seedCash !== ck) {
      if (cashIn.hasAttribute('aria-invalid')) hint('');
      seedCash = ck; dirtyCash = false; cashIn.value = rec === null ? '' : String(rec); cashIn.removeAttribute('aria-invalid');
    }
    const c = a && a.cost && a.last && a.cost.seq === a.last.seq ? a.cost : null;
    const kk = `${sel}|${a && a.last ? a.last.seq : ''}|${a && a.stale ? 'stale' : ''}|${c ? COST.map((k) => c[k]).join(',') : ''}`;
    if (seedCost !== kk) {
      if (COST.some((k) => costIn[k].hasAttribute('aria-invalid'))) hint('');
      seedCost = kk; dirtyCost = false;
      COST.forEach((k) => { costIn[k].value = c && Number.isSafeInteger(c[k]) ? String(c[k]) : ''; costIn[k].removeAttribute('aria-invalid'); });
    }
  }
  function paintCalc() {
    const t = target(), a = t ? account(sel) : null;
    if (!fit(t, a)) { costCalc.textContent = ''; costCalc.hidden = true; return; }
    const total = estTotal(a.last), r = readCost();
    costCalc.hidden = false;
    const sent = [`보낸 견적 ${a.last.seq}`, won(total)];
    if (!r.cost) { costCalc.replaceChildren(mnyDl([sent])); return; }
    const x = calcOf(r.cost, total);
    costCalc.replaceChildren(mnyDl([
      ['예상 남는 금액', won(x.left), 'is-key'],
      [M.rateLabel, mnyRate(x.left, total), 'is-key'],
      sent,
      ['인건비', won(x.labor)],
      ['원가 합계', won(x.sum)]
    ]));
  }
  function paintState(t, a) {
    const o = t.o;
    const h = mk('h4', 'sbo-h', `제작 번호 ${o.number}`); h.id = stateId;
    const line = mk('div', 'sbo-head');
    line.append(mk('span', '', `${o.day} ${o.time}`), mk('span', '', `${o.flavor} ${o.size} ${o.count}개`));
    const meta = mk('div', 'sbo-meta');
    const tag = (text, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), text));
    if (t.gone) tag('취소된 주문', 'is-strong'); else if (o.done) tag('완료');
    if (a && a.stale) tag('사양 다름', 'is-strong');
    if (!a || !a.last) tag('금액 미정');
    const rec = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (rec === null) tag(M.cashUnknown, 'is-strong');
    const key = [], info = [['수금 누계', rec === null ? M.cashUnknown : won(rec)]];
    if (t.gone) key.push(['환불 확인 대상', rec === null ? M.cashUnknown : won(rec), 'is-key']);
    else if (a && Number.isSafeInteger(a.balance)) key.push([a.balance < 0 ? '초과 입금' : '미수금', won(Math.abs(a.balance)), 'is-key']);
    else key.push(['미수금', rec === null ? M.cashUnknown : a && a.last && a.stale ? '사양 다름' : '금액 미정', 'is-key']);
    info.push(['최근 유효 견적', a && a.last ? `${won(estTotal(a.last))}, 보낸 견적 ${a.last.seq}` : '금액 미정', 'is-wide']);
    if (!t.gone && a && a.cost && a.last && a.cost.seq === a.last.seq) {
      key.push(['예상 남는 금액', won(a.cost.left), 'is-key'], [M.rateLabel, mnyRate(a.cost.left, estTotal(a.last)), 'is-key']);
      info.push(['원가 합계', `${won(a.cost.total)}, 인건비 ${won(a.cost.labor)}`, 'is-wide']);
    }
    state.replaceChildren(h, line, meta, mnyDl([...key, ...info]));
    if (a && a.stale) state.append(note(M.stale, 'sbo-warn'));
    if (t.gone) state.append(note(M.errCancelled), note(M.refundGuide));
  }
  function quoteRow(q, a) {
    const e = q.estimate || {}, s = q.spec || {};
    const li = mk('li', 'sbo-item' + (q.voidAt ? ' is-done' : ''));
    const head = mk('div', 'sbo-head');
    head.append(mk('span', 'sbo-num', `보낸 견적 ${q.seq}`), mk('span', '', q.at), mk('strong', '', won(e.totalWon)));
    const meta = mk('div', 'sbo-meta');
    const tag = (text, c) => meta.append(mk('span', 'sbo-tag' + (c ? ' ' + c : ''), text));
    if (q.voidAt) tag(`${M.voidLabel} ${q.voidAt}`, 'is-strong');
    else if (a && a.last && a.last.seq === q.seq) tag(a.stale ? '최근 유효 견적, 사양 다름' : '최근 유효 견적', a.stale ? 'is-strong' : '');
    if (Number.isSafeInteger(q.delta)) tag(`금액 차이 ${signed(q.delta)}`);
    const ex = Array.isArray(e.extras) ? e.extras : [];
    const opt = ex.length ? '옵션 ' + ex.map((x) => `${x && x.name} ${won(x && x.price)}`).join(', ') : '옵션 없음';
    const basis = [['개당 기본가', e.base, won], ['레터링 글자 수', e.letters, String], ['레터링 무료 글자 수', e.free, String],
      ['초과 글자당 요금', e.per, won], ['개당 초과 요금', e.letterWon, won]]
      .filter((x) => Number.isSafeInteger(x[1])).map(([k, v, f]) => `${k} ${f(v)}`).join(', ');
    li.append(head, meta,
      mk('p', 'smny-line', KEYS.map((k) => `${F[k]} ${show(k, s[k])}`).join(', ')),
      ...(basis ? [mk('p', 'smny-line', basis)] : []),
      mk('p', 'smny-line', `${opt}, 개당 ${won(e.unitWon)}`));
    return li;
  }
  function cashRowOf(c, older, first) {
    const li = mk('li', 'sbo-item');
    const head = mk('div', 'sbo-head');
    head.append(mk('span', '', c.at), mk('strong', '', won(c.received)));
    const meta = mk('div', 'sbo-meta');
    if (first) meta.append(mk('span', 'sbo-tag is-strong', '현재 수금 누계'));
    if (older && Number.isSafeInteger(older.received) && Number.isSafeInteger(c.received)) meta.append(mk('span', 'sbo-tag', `금액 차이 ${signed(c.received - older.received)}`));
    li.append(head);
    if (meta.childNodes.length) li.append(meta);
    return li;
  }
  function renderSent(a) {
    const qs = a && Array.isArray(a.quotes) ? a.quotes : [];
    const pages = Math.max(1, Math.ceil(qs.length / PAGE));
    if (sentPage >= pages) sentPage = pages - 1;
    sentEmpty.hidden = qs.length > 0; sentList.hidden = !qs.length;
    sentList.replaceChildren(...qs.slice(sentPage * PAGE, sentPage * PAGE + PAGE).map((q) => quoteRow(q, a)));
    sentPager.replaceChildren(...pagerBtns(qs.length, sentPage, (p) => { sentPage = p; render(); }));
    sentAsk.replaceChildren();
    if (pend && pend.kind === 'void') sentAsk.append(confirmBox(pend.text, M.voidBtn, commit, closePend));
  }
  function renderCash(t, a) {
    const cs = a && Array.isArray(a.cash) ? a.cash : [];
    const pages = Math.max(1, Math.ceil(cs.length / PAGE));
    if (cashPage >= pages) cashPage = pages - 1;
    const from = cashPage * PAGE;
    refundNote.hidden = !t.gone;
    cashEmpty.hidden = cs.length > 0; cashList.hidden = !cs.length;
    cashList.replaceChildren(...cs.slice(from, from + PAGE).map((c, i) => cashRowOf(c, cs[from + i + 1], from + i === 0)));
    cashPager.replaceChildren(...pagerBtns(cs.length, cashPage, (p) => { cashPage = p; render(); }));
    cashAsk.replaceChildren();
    if (pend && pend.kind === 'cash') cashAsk.append(confirmBox(pend.text, M.saveCash, commit, closePend));
  }
  function renderCost(t, a, can) {
    costWhy.replaceChildren();
    if (t.gone) costWhy.append(note(M.errCancelled, 'sbo-warn'));
    else if (!a || !a.last) costWhy.append(note(M.sentGuide, 'sbo-warn'));
    else if (!can) costWhy.append(note(M.stale, 'sbo-warn'));
    costForm.hidden = !can;
    costAsk.replaceChildren();
    if (pend && pend.kind === 'cost') costAsk.append(confirmBox(pend.text, M.saveCost, commit, closePend));
    paintCalc();
  }
  function clearDyn() {
    [state, sentList, sentPager, sentAsk, cashList, cashPager, cashAsk, costAsk, costWhy].forEach((n) => n.replaceChildren());
    costCalc.textContent = ''; costCalc.hidden = true;
  }

  function render() {
    if (disposed) return;
    const ready = !!view;
    let t = ready && sel != null ? target() : null;
    if (ready && sel != null && !t) {
      sel = null; pend = null; noIn.value = ''; dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
      hint('');
    }
    noIn.disabled = !ready; noBtn.disabled = !ready;
    intro.hidden = !!t; body.hidden = !t;
    mnyLimitPaint();
    const own = [calcBtn, voidBtn, cashIn, saveCashBtn, saveCostBtn, ...modeBtns, ...COST.map((k) => costIn[k])];
    if (!t) { pend = null; clearDyn(); own.forEach((x) => { x.disabled = true; }); return; }
    const a = account(sel);
    seed(a);
    if (pend && !alive(pend)) pend = null;
    const can = fit(t, a);
    paintState(t, a);
    calcBtn.hidden = t.gone; calcBtn.disabled = false;
    modeBtns.forEach((b) => { b.disabled = false; b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
    sentPane.hidden = mode !== 'sent'; cashPane.hidden = mode !== 'cash'; costPane.hidden = mode !== 'cost';
    voidBtn.hidden = !(a && a.last); voidBtn.disabled = false;
    cashIn.disabled = false; saveCashBtn.disabled = false;
    COST.forEach((k) => { costIn[k].disabled = !can; });
    saveCostBtn.disabled = !can;
    renderSent(a); renderCash(t, a); renderCost(t, a, can);
  }
  function wipe() {
    gen += 1; sel = null; pend = null; mode = 'sent'; sentPage = 0; cashPage = 0;
    dirtyCash = false; dirtyCost = false; seedCash = null; seedCost = null;
    noIn.value = ''; cashIn.value = ''; COST.forEach((k) => { costIn[k].value = ''; });
    limitWarn.textContent = ''; limitWarn.hidden = true;
    [noIn, cashIn, ...COST.map((k) => costIn[k])].forEach((n) => n.removeAttribute('aria-invalid'));
    clearDyn(); hint(''); body.hidden = true; intro.hidden = false;
  }
  function open() { return !!sec.open; }
  function offer(o) {
    if (disposed || !o || !Number.isSafeInteger(o.number) || o.number < 1) return;
    if (busy) { say(T.busy); return; }
    choose(o.number);
    const t = target();
    mode = t && t.gone ? 'cash' : 'sent'; sentPage = 0;
    if (!sec.open) sec.open = true;
    render();
    landState();
  }

  on(noBtn, 'click', pickNo);
  on(noIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pickNo(); } });
  modeBtns.forEach((b) => on(b, 'click', () => setMode(b.dataset.mode)));
  on(calcBtn, 'click', () => {
    if (disposed) return;
    if (busy) { say(T.busy); return; }
    const t = target();
    if (t && !t.gone) priceDesk.offer(t.o);
  });
  on(voidBtn, 'click', askVoid);
  on(saveCashBtn, 'click', askCash);
  on(saveCostBtn, 'click', askCost);
  on(cashIn, 'input', () => { dirtyCash = true; cashIn.removeAttribute('aria-invalid'); touched('cash'); });
  on(cashIn, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); askCash(); } });
  COST.forEach((k) => {
    on(costIn[k], 'input', () => { dirtyCost = true; costIn[k].removeAttribute('aria-invalid'); touched('cost'); });
    on(costIn[k], 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); askCost(); } });
  });

  return { render, wipe, open, offer };
}

function createCloseDesk() {
  const W = {
    cmpSlower: '더 오래 걸린 건수',
    cmpAdded: '추가 시간 합계(초)',
    cmpFaster: '줄어든 건수',
    cmpSaved: '절약된 시간 합계(초)',
    cmpSame: '같은 시간 건수',
    cmpHelp: '사장님이 같은 업무의 전과 후 시간을 초 단위로 직접 비교한 표본 집계입니다. 더 오래 걸린 건의 추가 시간 합계, 줄어든 건의 절약된 초, 같은 시간 건수를 나누어 보여주며 어떤 수정이 원인인지는 알 수 없습니다.',
    cmpEmpty: "비교 기록이 없습니다. 기존 '월별 작업 시간 비교'를 열어 전과 후 시간을 측정해 보세요.",
    basis: '선택한 픽업일의 현재 완료 상태로 계산한 참고 마감이며 회계, 카드, 실제 매출 기록이 아닙니다.',
    scope: '자동 전송, 수금, 환불, 카드, 세무 처리는 지원하지 않습니다.',
    sales: '픽업일별 마감 매출은 완료되고 사양이 맞는 유효 견적의 합계입니다.',
    unpriced: '견적이 없거나 사양이 다른 완료 주문은 금액 미정으로 봅니다.',
    due: '미수금과 초과 입금은 수금을 확인한 완료 주문만 계산합니다.',
    refund: '취소 주문에 적힌 수금 누계는 환불 확인 대상 합계입니다.',
    zero: '미입력은 확인 전이고 0원은 받은 돈이 없다는 뜻입니다.',
    limit: '수금 누계는 직접 적은 참고 기록이며 실제 입금을 보장하지 않습니다.',
    unknown: '수금 미확인',
    noDay: '이 픽업일에는 기록된 주문이 없습니다.',
    checkGuide: '합계에서 빠졌거나 수금을 확인할 완료나 취소 주문입니다. 상태 확인을 눌러 주문별 견적과 수금 기록을 확인해 주세요.',
    checkNone: '이 픽업일에는 따로 확인할 주문이 없습니다.',
    prep: '내일 준비는 픽업일과 별개로 다음 날짜가 제작 시작일인 미완료 주문과 재료 합계를 보여 줍니다.',
    prepNone: '다음 날짜에 제작을 시작할 미완료 주문이 없습니다.',
    prepEnd: '2099년 12월 31일 다음 날짜는 기록할 수 없어 내일 준비를 보여 드릴 수 없습니다.',
    matNone: '다음 날짜에 합산할 재료가 없습니다.',
    missing: '배합이 누락된 주문은 표시된 합계에서 제외됩니다.',
    insight: '변경 이력의 수정 건수와 많이 바뀐 사양, 직접 작업 총 분을 보여줍니다.',
    whole: '선택한 날짜와 관계없이 현재 장부에 보관된 최근 변경 이력 전체를 기준으로 합니다.',
    noEdits: '보관된 변경 이력에 수정 기록이 없습니다.',
    work: '직접 작업 합계는 사양이 맞는 원가 입력 주문의 작업 분만 더합니다.',
    notWaste: '직접 작업 분은 원가에 적은 실제 작업 시간이며 수정에 쓴 시간이 아닙니다.',
    wait: '저장된 기록을 불러오면 보여 드립니다. 불러오지 못했다면 최신 내용 새로고침을 눌러 주세요.',
    labelGuide: '추가한 메뉴와 옵션은 가격과 재료 설정에서 단가를 넣은 뒤 견적에 쓸 수 있습니다.',
    privacy: '손님 이름, 연락처, 레터링 문구는 저장하지 않습니다.',
    menuGuide: '메뉴명은 직접 입력 대신 준비된 재료와 형태 두 낱말로 조합합니다.',
    addonGuide: '추가 옵션도 준비된 품목 이름 조합으로만 등록할 수 있습니다.',
    inUse: '기존 주문이나 이력에 쓰인 메뉴와 옵션은 삭제할 수 없습니다.',
    exists: '이미 등록된 이름입니다. 다른 조합을 골라 주세요.',
    noWords: '준비된 조합 낱말이 없어 지금은 추가할 수 없습니다.',
    saved: '기록을 저장했습니다.'
  };
  const TIP = {
    day: '픽업 날짜 수정이 잦다면 확정 때 날짜와 요일을 함께 확인하세요.',
    time: '픽업 시간 수정이 잦다면 마감 시각과 준비 여유 분을 먼저 알리세요.',
    count: '수량 수정이 잦다면 상자 크기와 개당 가격 기준을 먼저 확인하세요.',
    flavor: '맛 수정이 잦다면 주재료와 알레르기 안내를 상담 초기에 전하세요.',
    size: '크기 수정이 잦다면 인원수 기준 지름과 높이 예시를 먼저 보여주세요.',
    minutes: '준비 시간 수정이 잦다면 장식 단계별 표준 분을 미리 적어두세요.',
    lettering: '레터링 여부 수정이 잦다면 무료 글자 수와 추가 비용을 먼저 알리세요.'
  };
  const MAX = { menu: 100, addon: 12 };
  const KIND = {
    menu: {
      title: '내 메뉴', list: 'menus', all: 'flavors', first: 'menuFirst', last: 'menuLast',
      a: '재료 낱말', b: '형태 낱말', add: '조합 메뉴 추가', guide: W.menuGuide,
      pickText: '재료 낱말과 형태 낱말을 골라 조합해 주세요.', none: '등록한 내 메뉴가 없습니다.',
      full: '내 메뉴는 100개까지 등록할 수 있습니다. 쓰지 않는 메뉴를 삭제한 뒤 추가해 주세요.',
      after: (n) => `${n} 조합 메뉴를 추가했습니다. 가격과 재료 설정에서 이 메뉴의 크기별 기본가를 넣어야 견적에 쓸 수 있습니다.`
    },
    addon: {
      title: '추가 옵션', list: 'addons', all: 'options', first: 'addonFirst', last: 'addonLast',
      a: '품목 앞 낱말', b: '품목 뒤 낱말', add: '조합 옵션 추가', guide: W.addonGuide,
      pickText: '품목 앞 낱말과 뒤 낱말을 골라 조합해 주세요.', none: '등록한 추가 옵션이 없습니다.',
      full: '추가 옵션은 12개까지 등록할 수 있습니다. 쓰지 않는 옵션을 삭제한 뒤 추가해 주세요.',
      after: (n) => `${n} 조합 옵션을 추가했습니다. 가격과 재료 설정에서 이 옵션의 요금을 넣어야 견적에 쓸 수 있습니다.`
    }
  };

  const arrOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
  const cnt = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const hm = (m) => (m < 60 ? `${m}분` : `${m}분 (${Math.floor(m / 60)}시간 ${m % 60}분)`);
  const clamp = (p, total) => Math.max(0, Math.min(p, Math.ceil(total / PAGE) - 1));
  const slice = (list, p) => list.slice(p * PAGE, p * PAGE + PAGE);
  const pages = (box, total, page, set) => box.replaceChildren(...pagerBtns(total, page, (p) => { set(p); render(); }));
  const block = (...kids) => { const d = mk('div', 'sclo-block'); d.append(...kids); return d; };
  function heading(text, key) { const h = mk('h4', 'sbo-h', text); h.id = `${gid}-sclo-${key}`; return h; }
  function dl(rows, cls) {
    const d = mk('dl', 'sbo-dl ' + (cls || 'sclo-dl'));
    rows.forEach(([k, val, hot, mark]) => {
      const p = mk('div', 'sclo-pair' + (mark ? ' ' + mark : ''));
      p.append(mk('dt', '', k), mk('dd', hot ? 'sclo-hot' : '', val));
      d.append(p);
    });
    return d;
  }
  function cloFold(title, ...kids) {
    const d = mk('details', 'sclo-fold');
    d.append(mk('summary', '', title), ...kids);
    return d;
  }

  let pickDay = '', checkPage = 0, prepPage = 0, matPage = 0, missPage = 0;
  let pend = null, labNote = null, focusTo = null, placed = false;

  const [secClose, pClose] = section('close', '하루 마감');
  const cToday = mkBtn('오늘'), cRefresh = mkBtn('현황 새로고침');
  const cDay = field('input', 'date'); cDay.min = '2000-01-01'; cDay.max = '2099-12-31';
  const cBar = row(cToday, lab('마감 날짜 선택', cDay), cRefresh); cBar.classList.add('sbo-bar', 'sclo-bar');
  const cEmpty = note(W.wait), cBody = mk('div', 'sclo-wrap sclo-body');
  const sumHead = heading('', 'sum'), sumBox = mk('div', 'sclo-wrap');
  const checkHead = heading('', 'check'), checkEmpty = note(W.checkNone), checkList = mk('ul', 'sbo-list sclo-items'), checkPager = mk('div', 'sbo-pager');
  checkList.setAttribute('aria-labelledby', checkHead.id);
  const prepHead = heading('', 'prep'), prepEnd = note(W.prepEnd, 'sbo-warn'), prepEmpty = note(W.prepNone), prepList = mk('ul', 'sbo-list sclo-items'), prepPager = mk('div', 'sbo-pager');
  prepList.setAttribute('aria-labelledby', prepHead.id);
  const matHead = heading('', 'mat'), missBox = mk('div', 'sbo-look'), missPager = mk('div', 'sbo-pager');
  const matEmpty = note(W.matNone), matList = mk('ul', 'sclo-mlist'), matPager = mk('div', 'sbo-pager');
  matList.setAttribute('aria-labelledby', matHead.id);
  const insHead = heading('반복 수정과 작업 시간 돌아보기', 'ins'), insBox = mk('div', 'sclo-wrap');
  const prepBlock = block(prepHead, note(W.prep), prepEnd, prepEmpty, prepList, prepPager, matHead, missBox, missPager, matEmpty, matList, matPager);
  const sumBasis = mk('details', 'sclo-fold');
  sumBasis.append(mk('summary', '', '계산 기준'), note(W.basis), note(W.sales), note(W.unpriced), note(W.due), note(W.refund), note(W.zero), note(W.limit), note(W.scope));
  const cmpNote = note(W.cmpHelp); cmpNote.hidden = true;
  cBody.append(
    block(sumHead, sumBox, sumBasis),
    block(checkHead, note(W.checkGuide), checkEmpty, checkList, checkPager),
    prepBlock,
    block(insHead, note(W.insight), insBox, cloFold('계산 기준', note(W.whole), note(W.work), note(W.notWaste), cmpNote))
  );
  pClose.append(cBar, cEmpty, cBody);

  const [secLabels, pLabels] = section('labels', '내 메뉴와 옵션');
  const lEmpty = note(W.wait), lBody = mk('div', 'sclo-parts');
  const parts = { menu: part('menu'), addon: part('addon') };
  lBody.append(parts.menu.box, parts.addon.box);
  pLabels.append(cloFold(W.labelGuide, note(W.privacy), note(W.menuGuide), note(W.addonGuide)), lEmpty, lBody);

  root.insertBefore(secClose, secBook);
  place();

  on(cToday, 'click', async () => {
    if (!view || busy) return;
    let ok = false;
    // 자정을 넘긴 화면에서도 맞는 날짜로 가도록 새로 읽은 오늘을 쓴다.
    await run({ op: 'read' }, () => { ok = true; say(''); setDay(view.today); });
    if (ok && !disposed && !cToday.disabled && document.activeElement === document.body) cToday.focus({ preventScroll: true });
  });
  on(cDay, 'change', () => {
    if (!view || busy || !realDate(cDay.value)) return;
    setDay(cDay.value);
  });
  on(cRefresh, 'click', refresh);
  on(secClose, 'toggle', () => { if (secClose.open) reveal(view ? sumHead : cBar); });
  on(secLabels, 'toggle', () => { if (secLabels.open) reveal(parts.menu.box); });

  function part(kind) {
    const K = KIND[kind];
    const box = mk('div', 'sclo-part'), head = heading(K.title, `lab-${kind}`), count = mk('p', 'sbo-note');
    const selA = field('select'), selB = field('select');
    const pickRow = row(lab(K.a, selA), lab(K.b, selB)); pickRow.classList.add('sbo-coderow', 'sclo-pick');
    const pre = mk('p', 'sbo-sumline sclo-pre'), why = note('', 'sbo-warn'), add = mkBtn(K.add, 'sbo-primary');
    const msg = mk('div', 'sbo-look'), empty = note(K.none), list = mk('ul', 'sclo-list'), pager = mk('div', 'sbo-pager');
    pre.setAttribute('aria-live', 'polite');
    list.setAttribute('aria-labelledby', head.id);
    box.append(head, count, pickRow, pre, why, acts(add), msg, empty, list, pager);
    const P = { kind, K, box, count, selA, selB, pre, why, add, msg, empty, list, pager, page: 0 };
    const changed = () => { if (labNote && labNote.kind === kind && labNote.warn) labNote = null; render(); };
    on(selA, 'change', changed); on(selB, 'change', changed);
    on(add, 'click', () => { addLabel(P); });
    return P;
  }
  function custom() {
    const c = view && view.custom && typeof view.custom === 'object' ? view.custom : {};
    return {
      menus: strs(c.menus), addons: strs(c.addons), menuFirst: strs(c.menuFirst), menuLast: strs(c.menuLast),
      addonFirst: strs(c.addonFirst), addonLast: strs(c.addonLast)
    };
  }
  function nameOf(P, c) {
    const a = P.selA.value, b = P.selB.value;
    return a && b && c[P.K.first].includes(a) && c[P.K.last].includes(b) ? a + b : '';
  }
  function blockOf(P, c, name) {
    if (!c[P.K.first].length || !c[P.K.last].length) return W.noWords;
    if (c[P.K.list].length >= MAX[P.kind]) return P.K.full;
    if (!name) return 'pick';
    const all = view && Array.isArray(view[P.K.all]) ? view[P.K.all] : [];
    if (c[P.K.list].includes(name) || all.includes(name)) return W.exists;
    return '';
  }
  function inUse(kind, name) {
    if (!view) return false;
    const orders = [...arrOf(view.orders), ...arrOf(view.cancelled)];
    if (kind === 'menu') {
      if (orders.some((o) => o.flavor === name)) return true;
      if (arrOf(view.changes).some((c) => (c.after && c.after.flavor === name) || (c.before && c.before.flavor === name))) return true;
    } else if (orders.some((o) => Array.isArray(o.options) && o.options.includes(name))) return true;
    return arrOf(view.accounts).some((a) => arrOf(a.quotes).some((q) => {
      const e = q.estimate && typeof q.estimate === 'object' ? q.estimate : null;
      if (kind === 'menu') return (q.spec && q.spec.flavor === name) || (e && e.flavor === name);
      return !!e && arrOf(e.extras).some((x) => x.name === name);
    }));
  }
  function inRate(kind, name) {
    if (!view) return false;
    return arrOf(view.catalog).some((r) => (kind === 'menu' ? r.flavor === name : arrOf(r.extras).some((x) => x.name === name)));
  }
  async function addLabel(P) {
    if (!view || busy) return;
    const c = custom(), name = nameOf(P, c), why = blockOf(P, c, name);
    if (why) {
      labNote = { kind: P.kind, text: why === 'pick' ? P.K.pickText : why, warn: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    labNote = null; pend = null;
    await run({ op: 'label', revision: view.revision, kind: P.kind, name }, () => {
      labNote = { kind: P.kind, text: P.K.after(name), price: true, ep: epoch };
      P.selA.value = ''; P.selB.value = '';
      say(W.saved); focusTo = `msg\n${P.kind}`;
    });
  }
  function askDrop(P, nm) {
    if (!view || busy) return;
    labNote = null;
    if (!custom()[P.K.list].includes(nm)) { pend = null; render(); return; }
    if (inUse(P.kind, nm)) {
      pend = null;
      labNote = { kind: P.kind, text: `${W.inUse} ${nm} 항목이 주문이나 이력에 남아 있습니다.`, warn: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    if (inRate(P.kind, nm)) {
      pend = null;
      labNote = { kind: P.kind, text: `${nm} 항목은 가격과 재료 설정에서 사용 중입니다. 설정을 먼저 확인해 주세요.`, warn: true, price: true, ep: epoch };
      focusTo = `msg\n${P.kind}`; render(); return;
    }
    pend = { kind: P.kind, name: nm, rev: view.revision, ep: epoch };
    focusTo = 'confirm'; render();
  }
  async function dropLabel(P, nm) {
    const p = pend;
    pend = null;
    if (busy) { say(T.busy); render(); return; }
    if (!p || !view || p.ep !== epoch || p.rev !== view.revision || p.kind !== P.kind || p.name !== nm || !custom()[P.K.list].includes(nm)) {
      say(ERR.STALE, true, true); render(); focusStatus(); return;
    }
    const ep = epoch;
    let ok = false;
    await run({ op: 'dropLabel', revision: p.rev, kind: p.kind, name: p.name }, () => {
      ok = true;
      labNote = { kind: p.kind, text: `${P.K.title} 목록에서 ${nm} 항목을 삭제했습니다.`, ep: epoch };
      say(W.saved); focusTo = `msg\n${p.kind}`;
    });
    const said = statusText.textContent;
    if (!ok && !disposed && ep === epoch && view && (said === USED_ERR || said === ERR.RATE)) {
      labNote = { kind: p.kind, text: said === USED_ERR ? W.inUse : ERR.RATE, warn: true, price: said === ERR.RATE, ep: epoch };
      render();
    }
  }
  function cloTimeTally(list) {
    const r = { total: 0, slower: 0, added: 0, faster: 0, saved: 0, same: 0 };
    const valid = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 86400;
    (Array.isArray(list) ? list : []).forEach((x) => {
      if (!x || !valid(x.before) || !valid(x.after)) return;
      const gap = x.after - x.before;
      r.total += 1;
      if (gap > 0) { r.slower += 1; r.added += gap; }
      else if (gap < 0) { r.faster += 1; r.saved -= gap; }
      else r.same += 1;
    });
    return r;
  }
  function priceSec() {
    const s = root.querySelector(`#${gid}-price`);
    return s && s.parentNode && s.parentNode.tagName === 'DETAILS' ? s.parentNode : null;
  }
  function openPrice() {
    const sec = priceSec();
    if (!sec) return;
    if (!sec.open) sec.open = true;
    const s = sec.querySelector('summary');
    if (s) { s.focus(); s.scrollIntoView({ block: 'nearest' }); }
  }
  function place() {
    if (placed) return;
    const sec = priceSec();
    if (sec && sec.parentNode) { sec.parentNode.insertBefore(secLabels, sec); placed = true; }
    else if (!secLabels.parentNode) root.append(secLabels);
  }
  function reveal(n) {
    requestAnimationFrame(() => {
      if (disposed || !n.isConnected) return;
      const d = n.closest('details');
      if (d && d.open) n.scrollIntoView({ block: 'nearest' });
    });
  }
  function setDay(d) {
    pickDay = view && d === view.today ? '' : d; checkPage = prepPage = matPage = missPage = 0;
    render();
  }

  function stateOf(o, cancelled, a) {
    const got = a && Number.isSafeInteger(a.received) ? a.received : null;
    if (cancelled) {
      if (got === null) return { issue: true, tags: [['취소', false], ['취소 수금 미확인', true]] };
      if (got > 0) return { issue: true, tags: [['취소', false], [`환불 확인 대상 ${won(got)}`, true]] };
      return { issue: false, tags: [] };
    }
    if (!o.done) return { issue: false, tags: [] };
    const last = a && a.last && typeof a.last === 'object' ? a.last : null;
    if (!last || a.stale) {
      return { issue: true, tags: [['완료', false], [last ? '최근 견적과 사양 다름' : '유효 견적 없음', true], ['금액 미정', false]] };
    }
    const total = last.estimate && Number.isSafeInteger(last.estimate.totalWon) ? last.estimate.totalWon : null;
    const head = [['완료', false]];
    if (total !== null) head.push([`견적 ${won(total)}`, false]);
    if (got === null) return { issue: true, tags: [...head, [W.unknown, true]] };
    const bal = Number.isSafeInteger(a.balance) ? a.balance : 0;
    if (bal > 0) return { issue: true, tags: [...head, [`미수금 ${won(bal)}`, true]] };
    if (bal < 0) return { issue: true, tags: [...head, [`초과 입금 ${won(-bal)}`, true]] };
    return { issue: false, tags: [] };
  }
  function checkItem({ o, cancelled, st }) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
    head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', `${o.day} ${o.time} 픽업`),
      mk('span', '', `${o.flavor} ${o.size} ${show('count', o.count)}`));
    st.tags.forEach(([t, strong]) => meta.append(mk('span', 'sbo-tag' + (strong ? ' is-strong' : ''), t)));
    const b = mkBtn('상태 확인');
    b.setAttribute('aria-label', `제작 번호 ${o.number} 상태 확인`);
    tap(b, () => {
      if (!view || busy) return;
      const cur = cancelled ? cancelledOf(o.id) : byId(o.id);
      if (!cur) { render(); return; }
      moneyDesk.offer(cur);
    });
    li.append(head, meta, acts(b));
    return li;
  }
  function prepItem(o, miss) {
    const li = mk('li', 'sbo-item'), head = mk('div', 'sbo-head'), meta = mk('div', 'sbo-meta');
    head.append(mk('span', 'sbo-num', `제작 번호 ${o.number}`), mk('span', '', `${o.startTime} 제작 시작`), mk('span', '', `${o.day} ${o.time} 픽업`));
    [[o.flavor, false], [o.size, false], [show('count', o.count), false], [`준비 ${show('minutes', o.minutes)}`, false],
      [o.lettering ? T.letterOn : '레터링 없음', !!o.lettering]].forEach(([t, s]) => meta.append(mk('span', 'sbo-tag' + (s ? ' is-strong' : ''), t)));
    if (miss.includes(o.number)) meta.append(mk('span', 'sbo-tag is-strong', '배합 누락'));
    li.append(head, meta);
    return li;
  }

  function renderClose() {
    const v = view;
    cToday.disabled = cDay.disabled = !v;
    cRefresh.disabled = false;
    cEmpty.hidden = !!v; cBody.hidden = !v;
    if (!v) {
      cToday.setAttribute('aria-pressed', 'false');
      [sumBox, checkList, checkPager, prepList, prepPager, missBox, missPager, matList, matPager, insBox].forEach((n) => n.replaceChildren());
      return;
    }
    const day = realDate(pickDay) ? pickDay : realDate(v.today) ? v.today : '2000-01-01';
    if (cDay.value !== day) cDay.value = day;
    cToday.setAttribute('aria-pressed', String(day === v.today));

    const accs = new Map(arrOf(v.accounts).filter((a) => Number.isInteger(a.number)).map((a) => [a.number, a]));
    const mine = [
      ...arrOf(v.orders).filter((o) => o.day === day).map((o) => ({ o, cancelled: false })),
      ...arrOf(v.cancelled).filter((o) => o.day === day).map((o) => ({ o, cancelled: true }))
    ].map((x) => ({ ...x, st: stateOf(x.o, x.cancelled, accs.get(x.o.number)) }));
    const cl = arrOf(v.closing).find((c) => c.day === day) || null;
    sumHead.textContent = `픽업일 마감 ${day}`;
    if (!cl && !mine.length) sumBox.replaceChildren(note(W.noDay));
    else {
      const z = cl || {};
      const sales = cnt(z.sales), priced = cnt(z.priced), unpriced = cnt(z.unpriced), pending = cnt(z.pending), cancelled = cnt(z.cancelled);
      const unknown = cnt(z.unknown), due = cnt(z.due), over = cnt(z.over), refund = cnt(z.refund);
      const cUnknown = mine.filter((x) => x.cancelled && !Number.isSafeInteger((accs.get(x.o.number) || {}).received)).length;
      const ex = unpriced + pending + cancelled, z0 = (n) => (n > 0 ? '' : 'is-zero');
      sumBox.replaceChildren(dl([
        ['마감 매출', `${won(sales)}, ${priced}건`, false, 'is-key'],
        ['미수금', won(due), due > 0, 'is-key'],
        ['초과 입금', won(over), over > 0, z0(over)],
        ['환불 확인 대상', won(refund), refund > 0, z0(refund)]
      ]), dl([
        ['합산 제외', `${ex}건`, false, z0(ex)],
        ['금액 미정 완료', `${unpriced}건`, unpriced > 0, z0(unpriced)],
        ['미완료', `${pending}건`, false, z0(pending)],
        ['취소', `${cancelled}건`, false, z0(cancelled)],
        [W.unknown, `${unknown}건`, unknown > 0, z0(unknown)],
        ['취소 수금 미확인', `${cUnknown}건`, cUnknown > 0, z0(cUnknown)]
      ], 'sclo-dl sclo-counts'));
    }

    const issues = mine.filter((x) => x.st.issue)
      .sort((a, b) => String(a.o.time).localeCompare(String(b.o.time)) || a.o.number - b.o.number);
    checkHead.textContent = `주문별 확인 ${issues.length}건`;
    checkEmpty.hidden = issues.length > 0;
    checkPage = clamp(checkPage, issues.length);
    checkList.replaceChildren(...slice(issues, checkPage).map(checkItem));
    pages(checkPager, issues.length, checkPage, (p) => { checkPage = p; });

    const next = shiftDay(day, 1), can = realDate(next);
    prepEnd.hidden = can;
    prepHead.textContent = can ? `내일 준비 ${next} 제작 시작` : '내일 준비';
    if (!can) {
      prepEmpty.hidden = true; matHead.hidden = true; matEmpty.hidden = true;
      [prepList, prepPager, missBox, missPager, matList, matPager].forEach((n) => n.replaceChildren());
    } else {
      const mat = arrOf(v.materials).find((m) => m.day === next) || null;
      const miss = mat && Array.isArray(mat.missing) ? mat.missing.filter(Number.isInteger) : [];
      const todo = arrOf(v.orders).filter((o) => !o.done && o.startDay === next)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)) || a.number - b.number);
      prepEmpty.hidden = todo.length > 0;
      prepPage = clamp(prepPage, todo.length);
      prepList.replaceChildren(...slice(todo, prepPage).map((o) => prepItem(o, miss)));
      pages(prepPager, todo.length, prepPage, (p) => { prepPage = p; });
      matHead.hidden = false;
      matHead.textContent = `내일 재료 합계 ${next}`;
      if (miss.length) {
        missPage = clamp(missPage, miss.length);
        missBox.replaceChildren(note(W.missing, 'sbo-warn'),
          note(`배합 누락 ${miss.length}건 제작 번호 ${slice(miss, missPage).join(', ')}`, 'sbo-warn'));
        pages(missPager, miss.length, missPage, (p) => { missPage = p; });
      } else { missBox.replaceChildren(); missPager.replaceChildren(); }
      const totals = mat && Array.isArray(mat.totals)
        ? mat.totals.filter((t) => t && typeof t.name === 'string' && typeof t.unit === 'string' && Number.isFinite(t.amount)) : [];
      matEmpty.hidden = totals.length > 0;
      matPage = clamp(matPage, totals.length);
      matList.replaceChildren(...slice(totals, matPage).map((t) => {
        const li = mk('li');
        li.append(mk('span', '', t.name), mk('span', 'sclo-amt', `${t.amount.toLocaleString('ko-KR')}${t.unit}`));
        return li;
      }));
      pages(matPager, totals.length, matPage, (p) => { matPage = p; });
    }

    const ins = v.insight && typeof v.insight === 'object' ? v.insight : {};
    const edits = cnt(ins.edits), timed = cnt(ins.timed), mins = cnt(ins.minutes);
    const fields = arrOf(ins.fields).filter((f) => KEYS.includes(f.key) && Number.isSafeInteger(f.count) && f.count > 0)
      .sort((a, b) => b.count - a.count || KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
    insBox.replaceChildren(dl([
      ['수정 저장 건수', `${edits}건`, false],
      ['원가 입력 건수', `${timed}건`, false],
      ['직접 작업 합계', hm(mins), false]
    ]));
    if (!fields.length) insBox.append(note(W.noEdits));
    else {
      const ul = mk('ul', 'sbo-diff');
      ul.setAttribute('aria-label', '많이 바뀐 사양');
      fields.forEach((f) => ul.append(mk('li', '', `${F[f.key]} ${f.count}회`)));
      const top = fields.filter((f) => f.count === fields[0].count);
      insBox.append(mk('p', 'sbo-h', '많이 바뀐 사양'), ul, ...top.map((f) => note(TIP[f.key], 'sbo-warn')));
    }
    const cmp = cloTimeTally(v.samples);
    cmpNote.hidden = !cmp.total;
    if (!cmp.total) insBox.append(note(W.cmpEmpty));
    else {
      insBox.append(dl([
        [W.cmpSlower, `${cmp.slower.toLocaleString('ko-KR')}건`, false],
        [W.cmpAdded, cmp.added.toLocaleString('ko-KR'), false],
        [W.cmpFaster, `${cmp.faster.toLocaleString('ko-KR')}건`, false],
        [W.cmpSaved, cmp.saved.toLocaleString('ko-KR'), false],
        [W.cmpSame, `${cmp.same.toLocaleString('ko-KR')}건`, false]
      ]));
    }
  }

  function renderLabels() {
    const v = view, c = custom();
    lEmpty.hidden = !!v; lBody.hidden = !v;
    Object.values(parts).forEach((P) => {
      const K = P.K, list = c[K.list];
      fill(P.selA, c[K.first], true); fill(P.selB, c[K.last], true);
      const name = v ? nameOf(P, c) : '', why = v ? blockOf(P, c, name) : '';
      P.selA.disabled = P.selB.disabled = !v || !c[K.first].length || !c[K.last].length;
      P.add.disabled = !v || !!why;
      P.count.textContent = `${K.title} ${list.length}개 등록, 최대 ${MAX[P.kind]}개`;
      P.pre.textContent = name ? `미리보기 ${name}` : K.pickText;
      P.pre.classList.toggle('is-on', !!name);
      P.why.textContent = why && why !== 'pick' ? why : '';
      P.why.hidden = !P.why.textContent;
      P.msg.replaceChildren();
      if (labNote && labNote.kind === P.kind) {
        const m = mk('p', labNote.warn ? 'sbo-warn sclo-msg' : 'sclo-msg', labNote.text);
        m.tabIndex = -1;
        P.msg.append(m);
        if (labNote.price) {
          const go = mkBtn('가격과 재료 설정 열기');
          go.disabled = !v || !priceSec();
          tap(go, openPrice);
          P.msg.append(acts(go));
        }
      }
      P.empty.hidden = !v || list.length > 0;
      P.page = clamp(P.page, list.length);
      P.list.replaceChildren(...slice(list, P.page).map((nm) => {
        const li = mk('li', 'sclo-row'), del = mkBtn('삭제');
        del.dataset.name = nm; del.setAttribute('aria-label', `${nm} 삭제`); del.disabled = !v;
        tap(del, () => askDrop(P, nm));
        li.append(mk('span', 'sclo-name', nm), del);
        if (pend && pend.kind === P.kind && pend.name === nm) {
          li.append(confirmBox(`${K.title} 목록에서 ${nm} 항목을 삭제할까요?`, '삭제',
            () => { dropLabel(P, nm); },
            () => { pend = null; focusTo = `del\n${P.kind}\n${nm}`; render(); }));
        }
        return li;
      }));
      pages(P.pager, list.length, P.page, (p) => { P.page = p; pend = null; });
    });
  }

  function landFocus() {
    if (!focusTo || busy || disposed) return;
    const t = focusTo;
    focusTo = null;
    if (t === 'confirm') { focusConfirm(lBody); return; }
    const [k, kind, nm] = t.split('\n'), P = parts[kind];
    if (!P) return;
    let n = null;
    if (k === 'msg') n = P.msg.querySelector('.sclo-msg');
    else if (k === 'del') n = [...P.list.querySelectorAll('button[data-name]')].find((b) => b.dataset.name === nm) || (P.add.disabled ? P.selA : P.add);
    if (n && n.isConnected && !n.disabled) n.focus();
  }
  function render() {
    if (disposed) return;
    place();
    if (!view || (pend && (pend.ep !== epoch || pend.rev !== view.revision))) pend = null;
    if (labNote && (!view || labNote.ep !== epoch)) labNote = null;
    renderClose();
    renderLabels();
    landFocus();
  }
  function wipe() {
    pickDay = ''; checkPage = prepPage = matPage = missPage = 0;
    pend = null; labNote = null; focusTo = null;
    cDay.value = '';
    [sumBox, checkList, checkPager, prepList, prepPager, missBox, missPager, matList, matPager, insBox].forEach((n) => n.replaceChildren());
    Object.values(parts).forEach((P) => {
      P.page = 0;
      [P.selA, P.selB].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
      [P.list, P.pager, P.msg].forEach((n) => n.replaceChildren());
      P.pre.textContent = ''; P.why.textContent = ''; P.why.hidden = true;
    });
  }
  function open() { return secClose.open || secLabels.open; }

  return { render, wipe, open };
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

  function createSlotDesk() {
    const BAD = '데이터 오류로 저장과 계산을 멈췄습니다 기존 장부는 유지됩니다';
    const NEED = '영업 시간과 최대 수량을 설정해 주세요';
    const MOVED = '내용이 바뀌었습니다 다시 시도해 주세요';
    const WEEK = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    const WHY = {
      closed: '휴무일',
      hours: '제작이나 픽업이 영업 밖',
      past: '제작 시작 경과',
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
    setBody.append(setGrid, note('이 PC 전용이며 백업과 타 계정에는 빠집니다'), acts(saveBtn, undoBtn));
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

  const priceDesk = createPriceDesk();
  const dayDesk = createDayDesk();
  const moneyDesk = createMoneyDesk();
  const closeDesk = createCloseDesk();
  const workDesk = createWorkDesk();
  const learnDesk = createLearnDesk();
  const growDesks = [createFollowDesk(),createIntakeDesk(),createWebDesk(),createVoiceDesk(),createSlotDesk(),createStockDesk(),createConfirmDesk()];
  // 자정을 넘기거나 창으로 돌아오면 기준 날짜와 시각을 확인하고, 작업 중이 아닐 때만 조용히 다시 읽는다.
  let autoAt = 0, autoDay = '', backTimer = 0;
  // 손으로 바꾼 칸은 같은 장부 기준에서 값이 남아 있는 동안 자동으로 다시 읽지 않는다.
  const typed = new Map();
  const onTyped = (e) => { const t = e.target; if (view && e.isTrusted && t && t.matches && t.matches('input:not([type="date"]):not([type="radio"]), textarea')) typed.set(t, view.revision); };
  on(root, 'input', onTyped); on(root, 'change', onTyped);
  const onBack = () => {
    if (document.visibilityState !== 'visible') return;
    clearTimeout(backTimer);
    backTimer = setTimeout(() => { backTimer = 0; tick(true); }, 450);
  };
  const clockTimer = setInterval(() => tick(false), 30000);
  document.addEventListener('visibilitychange', onBack);
  window.addEventListener('focus', onBack);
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
