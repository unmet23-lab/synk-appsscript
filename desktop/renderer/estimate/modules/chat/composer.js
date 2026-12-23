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
