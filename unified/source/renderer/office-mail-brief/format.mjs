const STATUS_ORDER = ['긴급', '답장 필요', '직접 처리', '회신 대기', '회신 선택', '확인', '참고', '처리', '판단 보류'];

export const PRESET_QUERIES = [
  '지난달 거래처별 문의 내용 정리해 줘',
  '견적을 보내고 아직 답변이 없는 업체 찾아줘'
];

const BRIEF_ERRORS = {
  MAIL_QUERY: '지원하지 않는 조회 요청입니다. 빠른 조회를 고르거나 "오늘 메일 정리해 줘"처럼 기간별 정리를 입력해 주세요.',
  MAIL_CONNECT: '사무실에서 메일함 연결을 먼저 켜 주세요.',
  MAIL_RECONNECT: '메일 읽기 권한이 만료되었습니다. 사무실에서 계정을 다시 연결해 주세요.',
  MAIL_NETWORK: '네트워크 연결이 불안정해 메일을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.',
  MAIL_CHANGED: '메일함 상태가 바뀌었습니다. 다시 정리해 최신 목록을 확인해 주세요.',
  MAIL_NOT_FOUND: '원본 메일을 찾을 수 없습니다. 메일함에서 삭제되었거나 이동되었을 수 있습니다.',
  MAIL_STORAGE: '메일 보고를 저장하거나 열 수 없습니다. 이 기기의 암호화 설정을 확인한 후 다시 시도해 주세요.',
  MAIL_CONFIG: '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 사무실에서 메일 설정을 확인해 주세요.',
  MAIL_LIMIT: '메일 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
  BUSY: '메일 비서가 이미 정리 중입니다. 잠시만 기다려 주세요.',
  DUPLICATE: '이미 같은 메일의 답장 초안이 초안 목록에 있습니다.',
  SECRET_DETECTED: '민감한 인증 정보나 비밀키가 포함되어 있어 초안을 만들지 않았습니다.'
};

export const BRIEF_ONLY_ERRORS = {
  MAIL_CONNECT: '위에서 Gmail이나 Outlook 메일함을 먼저 연결해 주세요.',
  MAIL_RECONNECT: '메일 읽기 권한이 만료되었습니다. 위에서 계정을 다시 연결해 주세요.',
  MAIL_CONFIG: '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.',
  SECRET_DETECTED: '민감한 인증 정보나 비밀키가 포함되어 있어 요청을 처리하지 않았습니다.'
};

export const PROVIDER_LABELS = {
  gmail: 'Gmail',
  outlook: 'Outlook'
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function fmtDateTime(v) {
  if (v == null || v === '') return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtShortDate(v) {
  if (v == null || v === '') return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function statusTone(status) {
  if (status === '긴급') return 'is-urgent';
  if (status === '답장 필요' || status === '직접 처리' || status === '견적 문의' || status === '협업 제안') return 'is-need';
  if (status === '회신 대기' || status === '회신 선택' || status === '후속 연락') return 'is-wait';
  return '';
}

export function providerName(p) {
  if (p === 'gmail') return 'Gmail';
  if (p === 'outlook') return 'Outlook';
  return p ? String(p) : '';
}

export function describeError(err) {
  if (!err) return '';
  const raw = String(err).trim();
  if (BRIEF_ERRORS[raw]) return BRIEF_ERRORS[raw];
  for (const [code, msg] of Object.entries(BRIEF_ERRORS)) {
    if (new RegExp('(?:^|[^A-Z0-9_])' + code + '(?:$|[^A-Z0-9_])').test(raw)) return msg;
  }
  if (/^[A-Z0-9_]+$/.test(raw)) return '메일 비서 작업 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.';
  return raw;
}

export function isTestMail(it) {
  return String(it?.status || '').trim() === '시험 메일';
}

export function isFollowupDone(it) {
  return it?.done === true || String(it?.status || '').trim() === '완료한 일';
}

export function normSales(v) {
  return v === '견적 문의' || v === '협업 제안' ? v : '';
}

export function normClient(v) {
  return typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : '';
}

export function isHoldItem(it) {
  if (String(it?.status || '').trim() === '판단 보류') return true;
  if (String(it?.kind || '').trim() === '판단 보류') return true;
  return Array.isArray(it?.tags) && it.tags.some(t => String(t || '').trim() === '판단 보류');
}

export function salesClientKey(it) {
  const placeholderRe = /^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/;
  const client = normClient(it?.client);
  if (client && !placeholderRe.test(client)) return client;
  const party = normClient(it?.party);
  return party && !placeholderRe.test(party) ? party : '';
}

export function sortSalesFollowups(list) {
  return list
    .map((it, idx) => ({ it, idx, key: salesClientKey(it) }))
    .sort((a, b) => {
      if (a.key && !b.key) return -1;
      if (!a.key && b.key) return 1;
      if (a.key !== b.key) {
        const cmp = a.key.localeCompare(b.key, 'ko');
        return cmp !== 0 ? cmp : (a.key < b.key ? -1 : 1);
      }
      return a.idx - b.idx;
    })
    .map(x => x.it);
}

function followupBadges(it) {
  const done = isFollowupDone(it);
  const list = [done ? '완료한 일' : '치프 할 일'];
  const sales = normSales(it?.sales);
  if (sales && !list.includes(sales)) list.push(sales);
  if (!done && it?.chase === true && !list.includes('후속 연락')) list.push('후속 연락');
  const kind = String(it?.kind || '').trim();
  if (kind && !list.includes(kind)) list.push(kind);
  if (it?.carried === true) list.push('이전 보고');
  return list;
}

export function displayBadges(it, inFollowup) {
  if (inFollowup) return followupBadges(it);
  const list = [...itemStatuses(it)];
  if (!isTestMail(it)) {
    const sales = normSales(it?.sales);
    if (sales && !list.includes(sales)) list.push(sales);
    if (it?.chase === true && !list.includes('후속 연락')) list.push('후속 연락');
  }
  return list;
}

export function itemStatuses(it) {
  const primary = String(it?.status || '참고').trim() || '참고';
  if (primary === '시험 메일') return ['시험 메일'];
  const list = [primary];
  if (Array.isArray(it?.tags)) {
    for (const raw of it.tags) {
      const tag = String(raw || '').trim();
      if (tag && !list.includes(tag)) list.push(tag);
    }
  }
  return list;
}

export function readOriginals(rep) {
  const orig = rep?.originals;
  if (!orig || typeof orig !== 'object' || Array.isArray(orig)) return null;
  const { read, total } = orig;
  if (typeof read !== 'number' || typeof total !== 'number') return null;
  if (!Number.isSafeInteger(read) || !Number.isSafeInteger(total)) return null;
  if (read < 0 || total < 0 || read > total) return null;
  return { read, total, missed: total - read };
}

export function normPreference(it, inFollowup = false) {
  if (inFollowup || !it || isTestMail(it) || isFollowupDone(it)) return '';
  const v = it.preference;
  return v === 'high' || v === 'low' || v === 'normal' ? v : '';
}

export function normCorrection(it, inFollowup = false) {
  if (inFollowup || !it || isTestMail(it) || isFollowupDone(it)) return '';
  const v = it.correction;
  return v === 'auto' || v === 'reply' || v === 'direct' || v === 'note' ? v : '';
}

export function readChanges(rep) {
  const c = rep?.changes;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const keys = ['since', 'added', 'completed', 'open', 'carried', 'reopened', 'reclassified'];
  for (const k of keys) {
    if (typeof c[k] !== 'number' || !Number.isSafeInteger(c[k]) || c[k] < 0) return null;
  }
  if (c.carried > c.open) return null;
  if (c.since > 0 && Number.isNaN(new Date(c.since).getTime())) return null;
  return {
    since: c.since,
    added: c.added,
    completed: c.completed,
    open: c.open,
    carried: c.carried,
    reopened: c.reopened,
    reclassified: c.reclassified
  };
}

export function readAttachments(rep) {
  const a = rep?.attachments;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const keys = ['read', 'total', 'review'];
  for (const k of keys) {
    if (typeof a[k] !== 'number' || !Number.isSafeInteger(a[k]) || a[k] < 0) return null;
  }
  if (a.read > a.total || a.review > a.total) return null;
  return { read: a.read, total: a.total, review: a.review };
}

export function readWeek(rep) {
  const w = rep?.week;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return null;
  const keys = ['inquiries', 'replies', 'quotes', 'overdue', 'chase'];
  for (const k of keys) {
    if (typeof w[k] !== 'number' || !Number.isSafeInteger(w[k]) || w[k] < 0) return null;
  }
  return {
    inquiries: w.inquiries,
    replies: w.replies,
    quotes: w.quotes,
    overdue: w.overdue,
    chase: w.chase
  };
}

export function tallyItems(items) {
  let urgent = 0;
  let need = 0;
  let direct = 0;
  let wait = 0;
  const byStatus = new Map();
  for (const s of STATUS_ORDER) byStatus.set(s, 0);
  for (const it of items) {
    for (const st of itemStatuses(it)) {
      byStatus.set(st, (byStatus.get(st) || 0) + 1);
      if (st === '긴급') urgent += 1;
      else if (st === '답장 필요') need += 1;
      else if (st === '직접 처리') direct += 1;
      else if (st === '회신 대기') wait += 1;
    }
  }
  return { urgent, need, direct, wait, byStatus };
}

export const isIsoDayStr = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
