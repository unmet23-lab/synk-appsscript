var PROVIDERS = ['gmail', 'naver', 'outlook'];
var PROVIDER_LABELS = {
  gmail: 'Gmail',
  naver: '네이버',
  outlook: 'Outlook'
};
var HANDOFF_TARGETS = ['견적 담당', '디자인 담당', '고객지원 담당'];
var TAX_OPTIONS = [
  { value: 'undecided', label: '부가세 미정' },
  { value: 'add10', label: '부가세 10% 추가' },
  { value: 'none', label: '부가세 없음' }
];

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined && text !== null) {
    node.textContent = String(text);
  }
  return node;
}

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function normalizeThreadStatus(thread) {
  if (!thread) return 'excluded';
  var s = String(thread.status || '').trim().toLowerCase();
  if (s === 'reply' || s === 'promise' || s === 'draft') {
    return s;
  }
  if (s === 'review') {
    return 'review';
  }
  if (s === 'waiting') {
    return 'waiting';
  }
  if (
    s === 'done' ||
    s === 'marked' ||
    s === 'completed' ||
    s === 'closed' ||
    s === 'resolved' ||
    s === 'handled' ||
    thread.status === '완료'
  ) {
    return 'done';
  }
  if (s === 'excluded' || s === 'spam' || s === 'auto') {
    return 'excluded';
  }
  return 'review';
}

function getThreadBucket(thread) {
  var st = normalizeThreadStatus(thread);
  if (st === 'reply' || st === 'promise' || st === 'draft') {
    return 'action';
  }
  if (st === 'review') {
    return 'review';
  }
  if (st === 'waiting' || st === 'done') {
    return 'waiting_done';
  }
  return 'excluded';
}

function isActionableThread(thread) {
  return getThreadBucket(thread) === 'action';
}

function threadStatusLabel(thread) {
  var st = normalizeThreadStatus(thread);
  if (st === 'reply') return '답장 필요';
  if (st === 'promise') return '약속';
  if (st === 'draft') return '미발송';
  if (st === 'review') return '직접 확인';
  if (st === 'waiting') return '회신 대기';
  if (st === 'done') return '완료';
  return '자동 안내';
}

function isHandoffFinished(item) {
  if (!item) return false;
  var s = String(item.status || item.phase || '').toLowerCase();
  return (
    s === 'done' ||
    s === 'finished' ||
    s === 'completed' ||
    s === 'closed' ||
    Boolean(item.finishedAt) ||
    item.status === '완료'
  );
}

function isHandoffAccepted(item) {
  if (!item || isHandoffFinished(item)) return false;
  var s = String(item.status || item.phase || '').toLowerCase();
  return (
    s === 'accepted' ||
    s === 'in_progress' ||
    s === 'working' ||
    s === 'active' ||
    Boolean(item.acceptedAt) ||
    item.accepted === true ||
    item.status === '접수'
  );
}

function formatSubtotal(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return '미정';
  }
  return Number(val).toLocaleString('ko-KR') + '원';
}

function formatTax(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return '부가세 미정';
  }
  return Number(val).toLocaleString('ko-KR') + '원';
}

function formatTotal(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return '부가세 미정 (합계 보류)';
  }
  return Number(val).toLocaleString('ko-KR') + '원';
}

function parseOptionalInt(raw) {
  var trimmed = String(raw === null || raw === undefined ? '' : raw).trim();
  if (trimmed === '') {
    return { blank: true, valid: true, value: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { blank: false, valid: false, value: null };
  }
  return { blank: false, valid: true, value: parseInt(trimmed, 10) };
}

function phaseLabel(phase) {
  var p = String(phase || '').trim().toLowerCase();
  if (p === 'complete' || p === 'completed') {
    return '전체 확인 완료';
  }
  if (p === 'partial') {
    return '일부 확인됨';
  }
  if (p === 'scanning' || p === 'syncing' || p === 'checking' || p === 'running' || p === 'reading' || p === 'loading') {
    return '확인 중';
  }
  if (p === 'ready' || p === 'connected' || p === 'idle' || p === 'ok') {
    return '연결됨';
  }
  if (p === 'error' || p === 'failed') {
    return '점검 필요';
  }
  if (p === 'pending' || p === 'waiting' || p === 'queued' || p === '') {
    return '대기';
  }
  if (/[가-힣]/.test(String(phase))) {
    return String(phase);
  }
  return '상태 확인';
}

function formatKoreanTime(val) {
  if (val === null || val === undefined) return '';
  var s = String(val).trim();
  if (!s) return '';
  if (/[가-힣]/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    var dp = s.split('-');
    return Number(dp[0]) + '년 ' + Number(dp[1]) + '월 ' + Number(dp[2]) + '일';
  }
  var d = new Date(typeof val === 'number' ? val : s);
  if (!Number.isNaN(d.getTime())) {
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var hr = d.getHours();
    var min = d.getMinutes();
    var ampm = hr < 12 ? '오전' : '오후';
    var hr12 = hr % 12 || 12;
    var minStr = min < 10 ? '0' + min : String(min);
    return y + '년 ' + m + '월 ' + day + '일 ' + ampm + ' ' + hr12 + ':' + minStr;
  }
  return '확인 기록 있음';
}

function getThreadExcerpt(thread) {
  if (!thread) return '';
  if (thread.excerpt !== undefined && thread.excerpt !== null && String(thread.excerpt).trim() !== '') {
    return String(thread.excerpt).trim();
  }
  if (thread.evidence !== undefined && thread.evidence !== null && String(thread.evidence).trim() !== '') {
    return String(thread.evidence).trim();
  }
  return '';
}

function getThreadEvidenceKey(thread) {
  if (!thread) return '';
  var eid = thread.evidenceId !== undefined && thread.evidenceId !== null ? String(thread.evidenceId) : '';
  return eid + '::' + getThreadExcerpt(thread);
}

function isExactIsoDate(val) {
  if (val == null || typeof val === 'object') return false;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val).trim());
  if (!m) return false;
  var year = Number(m[1]);
  var month = Number(m[2]);
  var day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  var isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  var maxDay = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= maxDay;
}

function createEmptyQuoteForm(thread) {
  return {
    referenceId: '',
    title: '',
    scope: '',
    deadline: '',
    deadlineMode: 'exact',
    terms: '',
    quantity: '',
    buildMinutes: '',
    revisionMinutes: '',
    hourlyRate: '',
    directCost: '',
    subcontractCost: '',
    allocation: '',
    taxMode: 'undecided',
    replyFormat: 'paragraph',
    loadedEvidenceKey: thread ? getThreadEvidenceKey(thread) : null,
    loadedEvidenceId: thread && thread.evidenceId != null ? String(thread.evidenceId) : null,
    stale: false
  };
}

function createEmptyJobForm() {
  return {
    title: '',
    scope: '',
    deadline: '',
    deadlineMode: 'exact',
    terms: '',
    quantity: '',
    buildMinutes: '',
    revisionMinutes: '',
    directCost: '',
    subcontractCost: ''
  };
}

function createEmptyHandoffForm(thread) {
  return {
    to: HANDOFF_TARGETS[0],
    conditions: '',
    next: '',
    due: '',
    dueMode: 'exact',
    reference: '',
    loadedEvidenceKey: thread ? getThreadEvidenceKey(thread) : null,
    loadedEvidenceId: thread && thread.evidenceId != null ? String(thread.evidenceId) : null,
    confirmedEvidenceKey: null,
    confirmedEvidenceId: null,
    stale: false
  };
}

function hasQuoteUserEdits(qf) {
  if (!qf) return false;
  var keys = [
    'referenceId',
    'title',
    'scope',
    'deadline',
    'terms',
    'quantity',
    'buildMinutes',
    'revisionMinutes',
    'hourlyRate',
    'directCost',
    'subcontractCost',
    'allocation'
  ];
  for (var i = 0; i < keys.length; i++) {
    if (String(qf[keys[i]] || '').trim() !== '') return true;
  }
  return Boolean(
    (qf.taxMode && qf.taxMode !== 'undecided') ||
    (qf.deadlineMode && qf.deadlineMode !== 'exact') ||
    (qf.replyFormat && qf.replyFormat !== 'paragraph')
  );
}

// 저장한 뒤로 고친 견적 칸이 있는가. 저장하면 그때의 값을 savedAs에 적어 둔다. 칸은 위(hasQuoteUserEdits)와 같은 것을 모두 본다
function quoteFormKey(qf) {
  return JSON.stringify(['referenceId', 'title', 'scope', 'deadline', 'deadlineMode', 'terms', 'quantity', 'buildMinutes', 'revisionMinutes', 'hourlyRate', 'directCost', 'subcontractCost', 'allocation', 'taxMode', 'replyFormat'].map(function (key) {
    return String(qf[key] || '').trim();
  }));
}

function quoteUnsaved(qf) {
  return hasQuoteUserEdits(qf) && qf.savedAs !== quoteFormKey(qf);
}

function hasHandoffUserEdits(hf) {
  if (!hf) return false;
  var keys = ['conditions', 'next', 'due', 'reference'];
  for (var i = 0; i < keys.length; i++) {
    if (String(hf[keys[i]] || '').trim() !== '') return true;
  }
  return Boolean(hf.confirmedEvidenceKey) || Boolean(hf.to && hf.to !== HANDOFF_TARGETS[0]);
}
