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
    if (S.offered) note(why || T.srcGone);
    S.offered = false;
    R.book.invalidate();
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
    if (!canAdd()) return;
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
    if (S.ocrJob || S.orgJob) return;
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
    if (!keepDraft('reset')) return;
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
    busy: '이전 작업을 처리하는 중입니다. 끝난 뒤 다시 눌러 주세요.'
  };
  const ERR = {
    VALUE: '입력값이 잘못되었거나 범위를 벗어났습니다. 2000~2099년 날짜, 24시간 시각, 메뉴, 수량, 실측 1~86400초, 금지 정보를 확인해 주세요.',
    STALE: '다른 작업으로 기록이 먼저 바뀌었습니다. 최신 내용을 새로고침한 뒤 다시 진행해 주세요.',
    AUTH_CHANGED: '계정이 바뀌었습니다. 화면을 새로 불러와 로그인 계정을 확인해 주세요.',
    CONSENT: '손님 연결 동의와 확인이 빠져 연결할 수 없습니다. 직접 확인한 뒤 체크해 주세요.',
    NOT_FOUND: '요청한 제작 기록, 비교 기록, 연결 코드를 찾을 수 없습니다. 삭제 여부나 코드를 확인해 주세요.',
    FULL: '저장 한도 2000건에 도달했습니다. 필요 없는 기록을 개별 삭제한 뒤 다시 시도해 주세요.',
    STORE: '저장소 처리 중 오류가 났습니다. 기존 기록을 지키기 위해 덮어쓰지 않았으니 앱을 다시 열어 확인해 주세요.'
  };
  const F = { day: '픽업 날짜', time: '픽업 시각', flavor: '맛', size: '크기', count: '수량', minutes: '준비 시간', lettering: '레터링' };
  const KEYS = ['day', 'time', 'flavor', 'size', 'count', 'minutes', 'lettering'];
  const LINK = { none: '연결 안 함', new: '새 12자리 코드 만들기', existing: '기존 12자리 코드에 연결' };
  const PAGE = 20;
  const gid = 'sbo' + Math.random().toString(36).slice(2, 8);
  let cid = 0;
  let view = null, busy = false, autoTried = false, epoch = 0;
  let filter = { kind: 'day', day: '' }, sort = 'start', listPage = 0, lookPage = 0, samplePage = 0, month = '';
  let editing = null, preview = null, offered = false, wantFlavor = '', wantSize = '';
  let linkMode = 'none', lookup = '', pendDel = null, pendForget = null, pendSample = null, sameSig = '';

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
  function confirmBox(text, okText, ok, cancel) {
    const box = mk('div', 'sbo-confirm'), p = mk('p', 'sbo-confirm-text', text);
    p.id = `${gid}-c${++cid}`; box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', p.id);
    const yes = mkBtn(okText, 'sbo-danger'), no = mkBtn('취소');
    on(yes, 'click', ok); on(no, 'click', () => { dropCode(); cancel(); });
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
      on(b, 'click', () => pickPage(p));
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
  form.append(formHead, grid, letLab, note(T.letterNote), dupNote, acts(prevBtn, cancelEditBtn, newBtn), previewBox);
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

  root.append(status, codeNote, secBook, secLink, secCmp);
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
    return {
      revision: d.revision, today: d.today,
      flavors: arr(d.flavors, str), sizes: arr(d.sizes, str),
      orders: arr(d.orders, (o) => o && str(o.id) && str(o.day) && str(o.time) && str(o.startDay) && str(o.startTime)),
      samples: arr(d.samples, (s) => s && str(s.id) && str(s.day)),
      months: arr(d.months, (m) => m && str(m.month))
    };
  }
  function wipe() {
    view = null; clearForm(); clearLink();
    pendDel = pendForget = pendSample = null;
    sBefore.value = ''; sAfter.value = '';
    filter = { kind: 'day', day: '' }; listPage = 0; samplePage = 0; month = ''; dayIn.value = '';
    [fFlavor, fSize, monthSel].forEach((s) => { s.replaceChildren(); delete s.dataset.key; });
    [listBox, listPager, previewBox, lookBox, forgetBox, sampleList, samplePager].forEach((n) => n.replaceChildren());
  }
  function dispose() { epoch += 1; busy = false; root.removeAttribute('aria-busy'); wipe(); say(''); }
  function reload() { if (!disposed && [secBook, secLink, secCmp].some((d) => d.open)) ensureLoad(); }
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
    // 다른 화면이 먼저 바꾼 경우 편집 폼·미리보기·동의·조회값·목록 상세를 걷어 내고 수동 새로고침을 기다린다.
    if (code === 'STALE' || code === 'NOT_FOUND') {
      dropCode(); view = null; autoTried = true; preview = null; pendDel = pendForget = pendSample = null;
      if (editing) clearForm();
      resetChoice(); lookup = ''; lookPage = 0;
    }
    say(msg, true, !['VALUE', 'CONSENT', 'FULL'].includes(code));
  }
  async function run(input, done, auto) {
    if (disposed) { dispose(); return; }
    if (busy) { say(T.busy); return; }
    const ep = epoch;
    busy = input.op; root.setAttribute('aria-busy', 'true'); lockAll();
    let res = null;
    try { res = await call('shopBook', input); } catch (e) { res = null; }
    busy = false; root.removeAttribute('aria-busy');
    if (disposed) { dispose(); return; }
    const data = res && res.ok === true ? clean(res.data) : null;
    if (ep !== epoch) {
      // reset·invalidate 뒤 늦은 응답은 성공 안내·발급 코드·실패 처리를 모두 버린다. 계정이 바뀐 응답만은 epoch와 무관하게 개인 내용을 모두 비운다.
      if (res && res.ok === false && res.code === 'AUTH_CHANGED') { fail(res); renderAll(); return; }
      // 비워지지 않은 같은 회원 화면이면 최신 보기만 조용히 받고, 무효화된 첫 자동 조회는 자동 조회 기회를 한 번 되살려 다시 읽는다.
      if (view && data) { view = data; pendDel = pendForget = pendSample = null; if (preview && preview.rev !== view.revision) preview = null; dropStaleEdit(); }
      else if (auto && !view) autoTried = false;
      renderAll(); reload(); return;
    }
    if (!data) { fail(res && res.ok === false ? res : { code: 'STORE' }); renderAll(); focusStatus(); return; }
    view = data; pendDel = pendForget = pendSample = null;
    if (preview && preview.rev !== view.revision) preview = null;
    if (input.op !== 'read') dropCode();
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
    renderAll();
    const b = previewBox.querySelector('.sbo-primary');
    if (b && !b.disabled) b.focus();
  }
  function savePreview() {
    const p = preview;
    if (!p || !view) return;
    if (busy) { say(T.busy); return; }
    // 미리보기 뒤 사양·연결 설정·대상 기록이 바뀌었으면 저장하지 않고 다시 확인하게 한다.
    const s = readSpec();
    let ok = p.rev === view.revision && !!s && sameSpec(s, p.spec);
    if (ok && p.mode === 'edit') {
      const o = byId(p.id);
      ok = !!(editing && editing.id === p.id && o && !o.done && sameSpec(pick(o), p.before));
    } else if (ok) {
      ok = !editing && linkMode === p.link && (p.link === 'none' || consentChk.checked)
        && (p.link !== 'existing' || (codeOk(p.code) && looked() === p.code && sameChk.checked && pastOf(p.code).length > 0 && sigOf(p.code) === sameSig));
    }
    if (!ok) { preview = null; renderAll(); say(ERR.STALE, true, true); focusStatus(); return; }
    preview = null;
    if (p.mode === 'edit') {
      run({ op: 'edit', revision: view.revision, id: p.id, spec: p.spec }, () => {
        clearForm();
        say(`제작 번호 ${p.number} 기록을 저장했습니다.`);
      });
      return;
    }
    const known = new Set(view.orders.map((o) => o.id));
    run({ op: 'add', revision: view.revision, spec: p.spec, link: p.link, code: p.code, consent: p.consent }, () => {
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
    clearForm(); resetChoice();
    editing = { id: o.id, number: o.number, base: pick(o) };
    fDay.value = o.day; fTime.value = o.time; fFlavor.value = o.flavor; fSize.value = o.size;
    fCount.value = String(o.count); fMin.value = String(o.minutes); fLet.checked = !!o.lettering;
    renderAll(); fDay.focus();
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
    on(doneB, 'click', () => {
      if (!view) return;
      run({ op: 'done', revision: view.revision, id: o.id, done: !o.done }, () => { if (editing && editing.id === o.id) clearForm(); say(`제작 번호 ${o.number} 상태를 ${o.done ? '미완료' : '완료'}로 바꿨습니다.`); });
    });
    on(editB, 'click', () => startEdit(o));
    on(delB, 'click', () => { if (busy) { say(T.busy); return; } pendDel = o.id; renderAll(); focusConfirm(listBox); });
    li.append(head, meta, acts(doneB, editB, delB));
    if (pendDel === o.id) {
      li.append(confirmBox(`제작 번호 ${o.number} ${o.day} ${o.time} ${o.flavor} ${o.size} 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다.`, '삭제',
        () => run({ op: 'delete', revision: view.revision, id: o.id }, () => { if (editing && editing.id === o.id) clearForm(); say(`제작 번호 ${o.number} 기록을 삭제했습니다.`); }),
        () => { pendDel = null; renderAll(); }));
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
    save.disabled = p.mode === 'edit' && !p.changed.length;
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
    radios.forEach((r) => { r.checked = r.value === linkMode; r.disabled = !ready || !!editing; });
    consentChk.disabled = !ready || !!editing || linkMode === 'none';
    if (consentChk.disabled) consentChk.checked = false;
    const lk = looked();
    if (sameChk.checked && sigOf(lk) !== sameSig) { sameChk.checked = false; dropAdd(); }
    sameChk.disabled = consentChk.disabled || linkMode !== 'existing' || !pastOf(lk).length;
    if (sameChk.disabled) sameChk.checked = false;
    lookupBtn.disabled = !ready || !codeOk(normCode(codeIn.value));
    forgetBtn.disabled = !ready || !lk || !linkedOf(lk).length;
    renderList(); renderPreview(); renderLookup(); renderCompare(); updateDup();
    if (busy) lockAll();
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
    clearForm(); clearLink();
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
    if (disposed) { dispose(); return; }
    dropCode();
    if (!offered) return;
    epoch += 1;
    clearForm(); clearLink();
    say(T.invalid); renderAll();
  }
  function reset() {
    if (disposed) { dispose(); return; }
    epoch += 1;
    wipe(); autoTried = false;
    say(T.fresh); renderAll(); reload();
  }

  const onForm = () => { dropCode(); if (preview) { preview = null; renderPreview(); } updateDup(); };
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
  on(codeIn, 'input', () => { lookup = ''; pendForget = null; sameChk.checked = false; dropAdd(); renderAll(); });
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
