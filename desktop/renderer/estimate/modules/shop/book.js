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
