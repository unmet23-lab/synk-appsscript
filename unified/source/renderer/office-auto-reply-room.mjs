/* 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작 이름과 값은 preload의 officeAutoReplyArgs와 같다.
   한 번에 한 동작만 보낸다. 방을 열고 닫을 때마다 세대(gen)가, 보낸 동작마다 요청 번호(reqSeq)가 올라 늦게 온 답이 지금 화면을 덮지 못한다.
   쓰던 글(초안 고치기 · 붙여 넣기 · 설정)은 누름마다 함께 온 칸 값을 이 방이 들고 있어, 다른 줄이나 탭에 다녀와도 남는다.
   메일 앱 · 보냄 · 확인함은 고친 글을 먼저 저장하고, 다시 읽은 초안이 그 글일 때만 이어 간다. 약속 경고(safetyWarning)가 새로 붙으면 거기서 멈춰 확인을 받는다.
   메일 앱은 본체가 저장된 초안으로 연다(draft-mailto). 화면은 초안 번호만 보낸다.
   공식 메일 발송(12-04 후속 1번): 본체가 발송 연결을 확인해 준 메일 탭에서만 연결 · 해제(channel-connect · channel-disconnect)와 보내기(draft-send)를 한다.
   보내기는 확인함 초안에서 한 번 누르고, 받는 사람을 다시 보인 뒤 「보내기 확인」을 눌러야 나간다. 보내는 동안 칸과 단추를 잠근다.
   확인 창을 열 때 {초안, 제공자, 보내는 주소, 받는 사람, 제목, 승인 판본}을 사진처럼 고정하고, 그 값 그대로 본체에 보낸다. 그사이 다른 방에서 연결이 바뀌거나
   글이 바뀌면 보내지 않는다. 보냈는지 모르는 답장(uncertain)은 보낸편지함을 확인한 손님이 「발송 완료 처리」나 「다시 확인함으로」를 골라 정리한다.
   본체가 보내는 중(sending)으로 알려 준 답장은 방을 닫았다 열어도 「보내는 중」으로 보이고, 보내는 중 · 보냈는지 모름 답장은 메일 앱으로 넘기거나 고치지 않는다.
   보내기에서 MAIL_RECONNECT가 오면 다시 읽기를 기다리기 전에, 본체가 실제로 표시한 그 연결(제공자 + 주소)을 바로 「다시 연결 필요」로 표시해 다시 연결 단추를 보인다.
   다시 읽기가 실패해도 그 표시는 남고, 옛 연결의 401은 새 정상 연결을 덮지 않는다 */
import { REPLY_FEATURE, REPLY_CHANNELS, REPLY_PLATFORMS, REPLY_LIMIT, REPLY_SECRET, REPLY_SEND_NAMES, looksSecret, replyAddressOK, replyCodeSay, replyDisconnectSay, replyCount, replyEveryOf, replyHeadline, replyItems, replyMailSend, replyOfficial, replyPages, replyPending, replyRefused, replySendBlock, replySendSetup, replySendSubject, replySendTo, replyStage, replySummary, replyTones, replyTooLong } from './office-auto-reply-model.mjs';
import { safeCall } from './office-feature-kit.mjs';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHANNELS = REPLY_CHANNELS.map(([k]) => k);
const FORM = ['sender', 'subject', 'page', 'incoming'];
async function copyDefault(text) { try { await globalThis.navigator.clipboard.writeText(text); return true; } catch { return false; } }
/* 본체가 저장하는 꼴(줄바꿈 하나로, 앞뒤 빈칸 없이) */
const norm = v => String(v ?? '').replace(/\r\n?/g, '\n').trim();

/* 다시 쓸 때의 보낸 사람. 답장 받을 주소가 따로 있으면 그 주소로 답하게 한다 */
function retrySender(it) {
  if (!it.replyTo) return it.sender;
  const name = it.sender.replace(/\s*<[^<>]*>\s*$/, '').trim(), full = `${name} <${it.replyTo}>`;
  return name && !name.includes('@') && replyCount(full) <= REPLY_LIMIT.sender ? full : it.replyTo;
}

const BRIEF_QUERY_MAX = 120;
/* 메일 비서 전용 오류 안내. 기존 발송 연결·SNS 페이지 문구와 섞이지 않게 분리한다 */
const BRIEF_CODE_SAY = Object.freeze({
  MAIL_QUERY: '조회 요청을 이해하지 못했습니다. 「지난달 거래처별 문의 내용 정리해 줘」처럼 적어 주세요.',
  MAIL_CONNECT: '메일 읽기 연결이 없습니다. 사무실에서 Gmail이나 Outlook을 먼저 연결해 주세요.',
  MAIL_NETWORK: '메일 서비스에 닿지 못했습니다. 잠시 뒤 다시 해 주세요.',
  MAIL_CHANGED: '연결한 메일 계정이 바뀌었습니다. 사무실에서 메일을 다시 연결해 주세요.',
  MAIL_NOT_FOUND: '그 메일을 찾지 못했습니다. 다시 조회한 뒤 시도해 주세요.',
  MAIL_RECONNECT: '메일 읽기 연결이 끊겼습니다. 사무실에서 Gmail이나 Outlook을 다시 연결해 주세요.',
  MAIL_STORAGE: '메일 보고를 저장하거나 열 수 없습니다. 이 기기의 암호화 설정을 확인한 후 다시 시도해 주세요.',
  BUSY: '이전 요청을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.',
  DUPLICATE: '이미 답장 초안이 있는 메일입니다. 초안 목록에서 확인해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 하지 않았습니다. 그 부분을 지운 뒤 다시 해 주세요.',
});
const BRIEF_ONLY_SAY = Object.freeze({
  MAIL_CONNECT: '메일 읽기 연결이 없습니다. 위에서 Gmail이나 Outlook을 먼저 연결해 주세요.',
  MAIL_CHANGED: '연결을 완료하지 못했습니다. 기존에 연결한 계정을 선택해 주세요.',
  MAIL_RECONNECT: '메일 읽기 연결이 끊겼습니다. 위에서 Gmail이나 Outlook을 다시 연결해 주세요.',
  MAIL_SCOPE: '메일 읽기 권한이 필요합니다. 다시 연결할 때 메일 읽기 권한을 허용해 주세요.',
  MAIL_CONFIG: '메일 연결 설정이 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.',
  CANCELLED: '메일 연결을 취소했습니다.',
  MAIL_CANCELLED: '메일 연결을 취소했습니다.',
  OAUTH_CANCELLED: '메일 연결을 취소했습니다.',
});
const briefSayCode = (code, action, only = false) => {
  if (only && BRIEF_ONLY_SAY[code]) return BRIEF_ONLY_SAY[code];
  if (action === 'ar-brief-connect') return BRIEF_ONLY_SAY[code] || BRIEF_CODE_SAY[code] || replyCodeSay(code, 'channel-connect');
  if (action === 'ar-brief-disconnect') return BRIEF_ONLY_SAY[code] || BRIEF_CODE_SAY[code] || replyCodeSay(code, 'channel-disconnect');
  return (String(action || '').startsWith('mail-brief') && BRIEF_CODE_SAY[code])
    || (['MAIL_QUERY', 'MAIL_CONNECT', 'MAIL_NOT_FOUND'].includes(code) ? BRIEF_CODE_SAY[code] : '')
    || replyCodeSay(code, action);
};

function normBriefLongWait(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const partial = raw.partial === true;
  if (!partial && !Array.isArray(raw.items)) return undefined;
  const items = partial || !Array.isArray(raw.items)
    ? []
    : raw.items.filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(x => ({
        id: String(x.id ?? ''),
        subject: String(x.subject ?? ''),
        party: String(x.party ?? ''),
        date: String(x.date ?? ''),
        canOpen: x.canOpen === true,
        suggestion: typeof x.suggestion === 'string' && x.suggestion.trim() ? x.suggestion : '',
      }));
  return { partial, items };
}

function normBriefCoach(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.on !== 'boolean') return undefined;
  const samples = typeof raw.samples === 'number' && Number.isFinite(raw.samples) && raw.samples >= 0
    ? Math.floor(raw.samples)
    : 0;
  return {
    on: raw.on,
    summary: typeof raw.summary === 'string' ? raw.summary.trim() : '',
    samples,
  };
}

function normBriefHandoff(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const target = raw.target === 'quote' || raw.target === 'order' ? raw.target : '';
  if (!target) return undefined;
  const facts = Array.isArray(raw.facts)
    ? raw.facts.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
    : [];
  const checks = Array.isArray(raw.checks)
    ? raw.checks.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
    : [];
  const draft = typeof raw.draft === 'string' ? raw.draft : '';
  return { target, facts, checks, draft };
}

function normBrief(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const only = raw.only === true;
  const providers = Array.isArray(raw.providers) ? raw.providers.filter(x => x && typeof x === 'object' && (x.id === 'gmail' || x.id === 'outlook')).map(x => ({
    id: x.id,
    configured: x.configured === true,
    connected: x.connected === true,
    address: typeof x.address === 'string' ? x.address.trim() : '',
    reconnect: x.reconnect === true,
  })) : [];
  const activeConnected = only && providers.length ? providers.some(x => x.connected && !x.reconnect) : raw.connected === true;
  const isWeekInt = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  const rawWeek = raw.report && typeof raw.report === 'object' && !Array.isArray(raw.report) ? raw.report.week : null;
  const validWeek = rawWeek && typeof rawWeek === 'object' && !Array.isArray(rawWeek)
    && isWeekInt(rawWeek.inquiries)
    && isWeekInt(rawWeek.replies)
    && isWeekInt(rawWeek.quotes)
    && isWeekInt(rawWeek.overdue)
    && isWeekInt(rawWeek.chase)
    ? {
        inquiries: rawWeek.inquiries,
        replies: rawWeek.replies,
        quotes: rawWeek.quotes,
        overdue: rawWeek.overdue,
        chase: rawWeek.chase,
      }
    : undefined;
  const { week: _dropWeek, longWait: rawLongWait, coach: rawCoach, ...restReport } = raw.report && typeof raw.report === 'object' ? raw.report : {};
  const validLongWait = normBriefLongWait(rawLongWait);
  const validCoach = normBriefCoach(rawCoach);
  const r = raw.report && typeof raw.report === 'object' ? {
    ...restReport,
    ...(validWeek ? { week: validWeek } : {}),
    ...(validLongWait ? { longWait: validLongWait } : {}),
    ...(validCoach ? { coach: validCoach } : {}),
    at: Number(raw.report.at) || 0,
    period: String(raw.report.period ?? ''),
    title: String(raw.report.title ?? ''),
    partial: raw.report.partial === true,
    issues: Array.isArray(raw.report.issues) ? raw.report.issues.map(x => String(x ?? '')).filter(Boolean) : [],
    received: Number(raw.report.received) || 0,
    sent: Number(raw.report.sent) || 0,
    grouped: raw.report.grouped === true,
    items: Array.isArray(raw.report.items) ? raw.report.items.filter(x => x && typeof x === 'object').map(x => {
      const { preference: rawPref, personal: rawPersonal, delegate: rawDelegate, targets: rawTargets, handoff: rawHandoff, ...restItem } = x;
      const status = String(x.status ?? '');
      const isTest = status.trim() === '시험 메일';
      const isDone = x.done === true || status.trim() === '완료한 일';
      const isSentWait = x.chase === true || status.trim() === '회신 대기';
      const canExtra = !isTest && !isDone && !isSentWait;
      const preference = !isTest && (rawPref === 'high' || rawPref === 'low' || rawPref === 'normal') ? rawPref : '';
      const personal = canExtra && typeof rawPersonal === 'string' && rawPersonal.trim() ? rawPersonal : '';
      const delegate = canExtra && rawDelegate === true;
      const targets = delegate && Array.isArray(rawTargets)
        ? [...new Set(rawTargets.filter(t => t === 'quote' || t === 'order'))]
        : undefined;
      const handoff = canExtra ? normBriefHandoff(rawHandoff) : undefined;
      return {
        ...restItem,
        ...(isTest ? { tags: [] } : {}),
        ...(preference ? { preference } : {}),
        ...(personal ? { personal } : {}),
        ...(delegate ? { delegate: true } : {}),
        ...(targets !== undefined ? { targets } : {}),
        ...(handoff ? { handoff } : {}),
        id: String(x.id ?? ''),
        party: String(x.party ?? ''),
        subject: String(x.subject ?? ''),
        summary: String(x.summary ?? ''),
        deadline: String(x.deadline ?? ''),
        reason: String(x.reason ?? ''),
        category: String(x.category ?? ''),
        status,
        date: String(x.date ?? ''),
        provider: x.provider === 'outlook' ? 'outlook' : 'gmail',
        canOpen: x.canOpen === true,
        canDraft: !isTest && x.canDraft === true,
        suggestion: typeof x.suggestion === 'string' && x.suggestion.trim() ? x.suggestion : '',
        sales: x.sales === '견적 문의' || x.sales === '협업 제안' ? x.sales : '',
        client: typeof x.client === 'string' ? x.client.replace(/[\r\n\t]+/g, ' ').trim() : '',
        chase: x.chase === true,
      };
    }) : [],
    followups: Array.isArray(raw.report.followups) ? raw.report.followups.filter(x => x && typeof x === 'object').map(x => {
      const { preference: _dropPref, personal: _dropPersonal, delegate: _dropDelegate, targets: _dropTargets, handoff: _dropHandoff, ...restFollowup } = x;
      const done = typeof x.done === 'boolean' ? x.done : String(x.status ?? '').trim() === '완료한 일';
      return {
        ...restFollowup,
        id: String(x.id ?? ''),
        party: String(x.party ?? ''),
        subject: String(x.subject ?? ''),
        summary: String(x.summary ?? ''),
        deadline: String(x.deadline ?? ''),
        reason: String(x.reason ?? ''),
        category: String(x.category ?? ''),
        status: done ? '완료한 일' : '치프 할 일',
        tags: Array.isArray(x.tags) && x.tags.some(t => typeof t === 'string' && t.trim() === '판단 보류') ? ['판단 보류'] : [],
        kind: x.kind === '직접 처리' ? '직접 처리' : x.kind === '답장 필요' ? '답장 필요' : String(x.kind ?? ''),
        done,
        carried: x.carried === true,
        date: String(x.date ?? ''),
        suggestion: typeof x.suggestion === 'string' && x.suggestion.trim() ? x.suggestion : '',
        sales: x.sales === '견적 문의' || x.sales === '협업 제안' ? x.sales : '',
        client: typeof x.client === 'string' ? x.client.replace(/[\r\n\t]+/g, ' ').trim() : '',
        chase: x.chase === true,
        provider: x.provider === 'outlook' ? 'outlook' : x.provider === 'gmail' ? 'gmail' : String(x.provider ?? ''),
        canOpen: x.canOpen === true,
        canDraft: false,
      };
    }) : undefined,
  } : null;
  return {
    ...raw,
    only,
    providers,
    on: raw.on === true,
    connected: activeConnected,
    error: raw.error == null || raw.error === '' ? null : String(raw.error),
    report: r,
  };
}

export function createAutoReplyRoom({ api = null, changed = () => {}, hidden = () => false, copy = copyDefault,
  setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const BRIEF_LIFE_SYM = Symbol.for('solio.briefDraftLife');
  const tagBriefLife = (obj, life) => {
    if (obj && typeof obj === 'object') {
      Object.defineProperty(obj, BRIEF_LIFE_SYM, { value: life, configurable: true });
    }
  };
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'mail', cur: { mail: null, sns: null }, showHidden: { mail: false, sns: false }, hidFrom: new Map(), settings: false, set: {}, unsure: {}, compose: { mail: null, sns: null },
    form: { mail: {}, sns: {} }, edits: new Map(), page: {}, fieldSeq: 0, clearSeq: 0, clearNames: [], focusCurrent: false, misses: 0, stale: false, send: new Map(), via: new Map(), confirm: null,
    briefOpen: null, briefId: null, briefFilter: '', briefQuery: '', briefClear: false, briefOnly: false, briefDisconnect: null, briefConnect: null, briefWeek: {}, briefWeekDept: null, briefHold: null, briefCoachConfirm: false, briefDraftLife: {}, briefDraftScope: '' });
  let st = fresh(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0, briefConnKey = '';
  const briefReportIds = new WeakMap();
  let briefReportSeq = 0, briefSceneRev = 0, briefSceneKey = '';
  const briefReportId = rep => {
    if (!rep || typeof rep !== 'object') return 0;
    let id = briefReportIds.get(rep);
    if (!id) {
      id = ++briefReportSeq;
      briefReportIds.set(rep, id);
    }
    return id;
  };
  const briefHasConn = b => Boolean(b && (b.connected || b.providers.some(p => p.connected || p.reconnect || p.address)));
  const briefUnreadable = () => st.misses > 0 || !st.snap || st.snap.ok === false || Boolean(st.snap?.brief?.reportError || st.snap?.brief?.reportLoadFailed || st.snap?.brief?.reportUnreadable || st.snap?.brief?.error || st.snap?.brief?.report?.error);
  const BRIEF_BLOCKING_ERRS = new Set(['MAIL_CONNECT', 'MAIL_RECONNECT', 'MAIL_CONFIG', 'MAIL_STORAGE']);
  const isBriefBlockingErr = e => BRIEF_BLOCKING_ERRS.has(typeof e === 'string' ? e.trim() : typeof e?.code === 'string' ? e.code.trim() : '');
  const briefFollowupUnreadable = () => st.misses > 0 || !st.snap || st.snap.ok === false || Boolean(st.snap?.brief?.reportError || st.snap?.brief?.reportLoadFailed || st.snap?.brief?.reportUnreadable || st.snap?.brief?.report?.error || isBriefBlockingErr(st.snap?.brief?.error));
  const briefConnSig = b => !b || typeof b !== 'object' ? '' : `${Boolean(b.only)}:${Boolean(b.connected)}:${Boolean(b.reconnect)}:${b.address || ''}:${Array.isArray(b.providers) ? b.providers.map(p => p && typeof p === 'object' ? `${p.id || ''}:${p.address || ''}:${Boolean(p.connected)}:${Boolean(p.reconnect)}` : '').join('|') : ''}`;
  const VALID_BRIEF_CORRECTIONS = new Set(['auto', 'reply', 'direct', 'note']);
  const VALID_BRIEF_STATUS_FILTERS = new Set(['긴급', '답장 필요', '직접 처리', '회신 대기', '회신 선택', '확인', '참고', '처리', '판단 보류']);
  const normBriefChanges = c => {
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
  };
  const normBriefAttachments = a => {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const keys = ['read', 'total', 'review'];
    for (const k of keys) {
      if (typeof a[k] !== 'number' || !Number.isSafeInteger(a[k]) || a[k] < 0) return null;
    }
    if (a.read > a.total || a.review > a.total) return null;
    return { read: a.read, total: a.total, review: a.review };
  };
  const BRIEF_RESTORE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const BRIEF_RESTORE_CORRECTIONS = new Set(['reply', 'direct', 'note']);
  const normBriefRestorable = (list, curItems) => {
    if (!Array.isArray(list)) return null;
    const activeIds = new Set(
      (Array.isArray(curItems) ? curItems : [])
        .filter(it => it && typeof it === 'object' && String(it.status || '').trim() !== '시험 메일')
        .map(it => (typeof it.id === 'string' ? it.id.trim() : ''))
        .filter(Boolean)
    );
    const seen = new Set();
    const out = [];
    for (const r of list) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const id = typeof r.id === 'string' ? r.id.trim() : '';
      if (!BRIEF_RESTORE_UUID_RE.test(id) || seen.has(id) || activeIds.has(id)) continue;
      if (typeof r.correction !== 'string' || !BRIEF_RESTORE_CORRECTIONS.has(r.correction)) continue;
      if (typeof r.subject !== 'string' || typeof r.date !== 'string') continue;
      seen.add(id);
      out.push({ id, subject: r.subject.trim(), date: r.date.trim(), correction: r.correction });
    }
    return out;
  };
  const isBriefIsoDay = v => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const keepBriefExtras = (b, raw) => {
    if (!b || typeof b !== 'object' || !b.report || typeof b.report !== 'object') return b;
    const rawRep = raw && typeof raw === 'object' && raw.report && typeof raw.report === 'object' ? raw.report : null;
    const rawItems = Array.isArray(rawRep?.items) ? rawRep.items : [];
    const rawFollowups = Array.isArray(rawRep?.followups) ? rawRep.followups : [];
    const findRaw = (list, it, idx) => {
      const atIdx = list[idx];
      if (atIdx && typeof atIdx === 'object' && String(atIdx.id ?? '') === String(it?.id ?? '')) return atIdx;
      const id = String(it?.id ?? '');
      return id ? list.find(r => r && typeof r === 'object' && String(r.id ?? '') === id) || null : null;
    };
    const nextRep = { ...b.report };
    delete nextRep.changes;
    delete nextRep.attachments;
    delete nextRep.restorable;
    delete nextRep.fileCheck;
    const chg = normBriefChanges(b.report.changes !== undefined ? b.report.changes : rawRep?.changes);
    if (chg) nextRep.changes = chg;
    const att = normBriefAttachments(b.report.attachments !== undefined ? b.report.attachments : rawRep?.attachments);
    if (att) nextRep.attachments = att;
    const rst = normBriefRestorable(rawRep?.restorable, b.report.items);
    if (rst) nextRep.restorable = rst;
    const fc = typeof rawRep?.fileCheck === 'boolean' ? rawRep.fileCheck : b.report.fileCheck;
    if (typeof fc === 'boolean') nextRep.fileCheck = fc;
    delete nextRep.longWait;
    delete nextRep.coach;
    const lw = normBriefLongWait(b.report.longWait !== undefined ? b.report.longWait : rawRep?.longWait);
    if (lw) nextRep.longWait = lw;
    const coach = normBriefCoach(b.report.coach !== undefined ? b.report.coach : rawRep?.coach);
    if (coach) nextRep.coach = coach;
    delete nextRep.localKey;
    delete nextRep.notes;
    const VALID_BRIEF_NOTE_KINDS = new Set(['suggestion', 'personal', 'longwait', 'handoff:quote', 'handoff:order']);
    const rawLocalKey = b.report.localKey !== undefined ? b.report.localKey : rawRep?.localKey;
    const rawNotes = b.report.notes !== undefined ? b.report.notes : rawRep?.notes;
    if (typeof rawLocalKey === 'string' && /^[0-9a-f]{64}$/i.test(rawLocalKey) && Array.isArray(rawNotes)) {
      const clampNote = raw => {
        let t = raw.replace(/\r\n?/g, '\n');
        if (t.length > 4000) {
          t = t.slice(0, 4000);
          const lastCode = t.charCodeAt(3999);
          if (lastCode >= 0xd800 && lastCode <= 0xdbff) t = t.slice(0, 3999);
        }
        return t;
      };
      const prevBrief = st.snap?.brief;
      const prevRep = prevBrief?.report;
      let sameDept = true;
      if (typeof st.briefDraftScope === 'string' && st.briefDraftScope) {
        try {
          const parsed = JSON.parse(st.briefDraftScope);
          if (Array.isArray(parsed) && parsed.length > 0) sameDept = parsed[0] === String(st.departmentId ?? '');
        } catch {}
      }
      const bestByToken = new Map();
      if (
        sameDept && prevBrief && prevRep && prevRep.localKey === rawLocalKey && Array.isArray(prevRep.notes)
        && briefConnSig(prevBrief) === briefConnSig(b)
        && (Number(prevRep.at) || 0) === (Number(b.report.at) || 0)
        && String(prevRep.period ?? '') === String(b.report.period ?? '')
        && String(prevRep.title ?? '') === String(b.report.title ?? '')
      ) {
        for (const pn of prevRep.notes) {
          if (!pn || typeof pn !== 'object' || !VALID_BRIEF_NOTE_KINDS.has(pn.kind)) continue;
          if (typeof pn.token !== 'string' || !/^[0-9a-f]{64}$/i.test(pn.token)) continue;
          if (typeof pn.version !== 'number' || !Number.isSafeInteger(pn.version) || pn.version < 0) continue;
          if (pn.text !== undefined && pn.text !== null && typeof pn.text !== 'string') continue;
          const tk = JSON.stringify([pn.kind, pn.token]);
          const cur = bestByToken.get(tk);
          if (!cur || pn.version > cur.version) {
            bestByToken.set(tk, { version: pn.version, hasText: typeof pn.text === 'string', text: typeof pn.text === 'string' ? clampNote(pn.text) : undefined, fromPrev: true });
          }
        }
      }
      const seenNotes = new Set();
      const rawList = [];
      for (const n of rawNotes) {
        if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
        if (typeof n.id !== 'string' || !n.id || !VALID_BRIEF_NOTE_KINDS.has(n.kind)) continue;
        if (typeof n.token !== 'string' || !/^[0-9a-f]{64}$/i.test(n.token)) continue;
        if (typeof n.version !== 'number' || !Number.isSafeInteger(n.version) || n.version < 0) continue;
        if (n.text !== undefined && n.text !== null && typeof n.text !== 'string') continue;
        const nk = JSON.stringify([n.kind, n.id]);
        if (seenNotes.has(nk)) continue;
        seenNotes.add(nk);
        const tk = JSON.stringify([n.kind, n.token]);
        const cur = bestByToken.get(tk);
        if (!cur || n.version > cur.version || (n.version === cur.version && (cur.fromPrev || (typeof n.text === 'string' && !cur.hasText)))) {
          bestByToken.set(tk, { version: n.version, hasText: typeof n.text === 'string', text: typeof n.text === 'string' ? clampNote(n.text) : undefined, fromPrev: false });
        }
        rawList.push({ id: n.id, kind: n.kind, token: n.token, tk });
      }
      nextRep.localKey = rawLocalKey;
      nextRep.notes = rawList.map(item => {
        const best = bestByToken.get(item.tk);
        const entry = { id: item.id, kind: item.kind, token: item.token, version: best.version };
        if (best.hasText) entry.text = best.text;
        return entry;
      });
    }
    const nextDraftScope = JSON.stringify([
      String(st.departmentId ?? ''),
      briefConnSig(b),
      Number(b.report.at) || 0,
      String(b.report.period ?? ''),
      String(b.report.title ?? ''),
      nextRep.localKey || '',
    ]);
    if ((st.briefDraftScope && st.briefDraftScope !== nextDraftScope) || (st.snap && !st.snap.brief?.report && st.briefDraftScope)) {
      st.briefDraftLife = {};
      st.briefCoachConfirm = false;
    }
    st.briefDraftScope = nextDraftScope;
    if (!coach || coach.on !== true) {
      st.briefCoachConfirm = false;
    }
    st.briefDraftLife.coachConfirm = st.briefCoachConfirm;
    if (nextRep.localKey && Array.isArray(nextRep.notes)) {
      const capGen = gen;
      const capDept = st.departmentId;
      const capScope = nextDraftScope;
      const capSession = nextRep.localKey;
      st.briefDraftLife.saveNote = async req => {
        if (!req || typeof req !== 'object') return { ok: false, code: 'INVALID_ARGS' };
        const { session, id, kind, token, version, text } = req;
        if (
          capGen !== gen
          || capDept !== st.departmentId
          || capScope !== st.briefDraftScope
          || session !== capSession
        ) {
          return { ok: false, code: 'STALE_SCOPE', stale: true };
        }
        if (
          typeof id !== 'string'
          || !id
          || !VALID_BRIEF_NOTE_KINDS.has(kind)
          || typeof token !== 'string'
          || !/^[0-9a-f]{64}$/i.test(token)
          || typeof version !== 'number'
          || !Number.isSafeInteger(version)
          || version < 0
          || (text !== null && (typeof text !== 'string' || text.length > 4000))
        ) {
          return { ok: false, code: 'INVALID_ARGS' };
        }
        const repBefore = st.snap?.brief?.report;
        if (repBefore) {
          if (repBefore.localKey !== capSession || !Array.isArray(repBefore.notes)) {
            return { ok: false, code: 'STALE_SCOPE', stale: true };
          }
          if (!repBefore.notes.some(n => n && n.id === id && n.kind === kind && n.token === token)) {
            return { ok: false, code: 'STALE_TOKEN', stale: true };
          }
        }
        let res;
        try {
          res = await call('featureAction', REPLY_FEATURE, capDept, 'mail-brief-note', {
            session: capSession,
            id,
            kind,
            token,
            version,
            text,
          });
        } catch {
          return { ok: false, code: 'CALL_FAILED' };
        }
        const repAfter = st.snap?.brief?.report;
        if (
          capGen !== gen
          || capDept !== st.departmentId
          || capScope !== st.briefDraftScope
          || !repAfter
          || repAfter.localKey !== capSession
          || !Array.isArray(repAfter.notes)
        ) {
          return { ok: false, code: 'STALE_SCOPE', stale: true };
        }
        const targetNote = repAfter.notes.find(n => n && n.id === id && n.kind === kind && n.token === token);
        if (!targetNote) {
          return { ok: false, code: 'STALE_TOKEN', stale: true };
        }
        if (
          !res
          || typeof res !== 'object'
          || res.ok !== true
          || typeof res.version !== 'number'
          || !Number.isSafeInteger(res.version)
          || res.version < 0
        ) {
          return {
            ok: false,
            code: typeof res?.code === 'string' && res.code ? res.code : 'SAVE_FAILED',
          };
        }
        const maxNoteVer = repAfter.notes.reduce((mx, n) => (n && n.kind === kind && n.token === token && typeof n.version === 'number' && n.version > mx ? n.version : mx), targetNote.version);
        if (res.version > maxNoteVer || (res.version === maxNoteVer && version === maxNoteVer)) {
          const syncedText = typeof text === 'string' ? text.replace(/\r\n?/g, '\n') : null;
          for (const peer of repAfter.notes) {
            if (!peer || peer.kind !== kind || peer.token !== token) continue;
            peer.version = res.version;
            if (syncedText === null) delete peer.text;
            else peer.text = syncedText;
          }
          targetNote.version = res.version;
          if (text === null) delete targetNote.text;
          else targetNote.text = text;
        }
        return { ok: true, version: res.version };
      };
    } else {
      delete st.briefDraftLife.saveNote;
    }
    if (Array.isArray(b.report.items)) {
      nextRep.items = b.report.items.map((it, idx) => {
        if (!it || typeof it !== 'object') return it;
        const src = findRaw(rawItems, it, idx);
        const copy = { ...it };
        delete copy.correction;
        delete copy.attachmentReview;
        delete copy.personal;
        delete copy.delegate;
        delete copy.targets;
        delete copy.handoff;
        const isTest = String(copy.status || '').trim() === '시험 메일';
        const isDone = copy.done === true || String(copy.status || '').trim() === '완료한 일';
        const isSentWait = copy.chase === true || String(copy.status || '').trim() === '회신 대기';
        if (!isTest && !isDone && !isSentWait) {
          const rawPersonal = it.personal !== undefined ? it.personal : src?.personal;
          if (typeof rawPersonal === 'string' && rawPersonal.trim()) copy.personal = rawPersonal;
          const rawDelegate = it.delegate !== undefined ? it.delegate : src?.delegate;
          if (rawDelegate === true) {
            copy.delegate = true;
            const rawTargets = it.targets !== undefined ? it.targets : src?.targets;
            if (Array.isArray(rawTargets)) {
              copy.targets = [...new Set(rawTargets.filter(t => t === 'quote' || t === 'order'))];
            }
          }
          const ho = normBriefHandoff(it.handoff !== undefined ? it.handoff : src?.handoff);
          if (ho) copy.handoff = ho;
        }
        delete copy.recommendation;
        const corr = it.correction !== undefined ? it.correction : src?.correction;
        if (!isTest && !isDone && typeof corr === 'string' && VALID_BRIEF_CORRECTIONS.has(corr)) copy.correction = corr;
        const rec = it.recommendation !== undefined ? it.recommendation : src?.recommendation;
        if (
          !isTest &&
          !isDone &&
          copy.correction === 'auto' &&
          rec &&
          typeof rec === 'object' &&
          !Array.isArray(rec) &&
          (rec.value === 'note' || rec.value === 'reply' || rec.value === 'direct') &&
          typeof rec.count === 'number' &&
          Number.isSafeInteger(rec.count) &&
          rec.count > 0
        ) {
          copy.recommendation = { value: rec.value, count: rec.count };
        }
        const rev = it.attachmentReview !== undefined ? it.attachmentReview : src?.attachmentReview;
        if (rev === true) copy.attachmentReview = true;
        return copy;
      });
    }
    {
      const calHex64Re = /^[0-9a-f]{64}$/i;
      const calUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const calDayRe = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
      const calTimeRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
      const calKindTitles = { meeting: '미팅', submit: '제출 마감', pay: '결제 예정' };
      const isCalDay = v => {
        if (typeof v !== 'string' || !calDayRe.test(v)) return false;
        const [y, m, d] = v.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
      };
      const normCalFromRep = (repSrc, fallbackSrc) => {
        const rawKey = repSrc?.localKey !== undefined ? repSrc.localKey : fallbackSrc?.localKey;
        const localKey = typeof rawKey === 'string' && calHex64Re.test(rawKey.trim()) ? rawKey.trim() : '';
        if (!localKey) return { localKey: '', calendar: null };
        const rawCal = repSrc?.calendar !== undefined ? repSrc.calendar : fallbackSrc?.calendar;
        if (!rawCal || typeof rawCal !== 'object' || Array.isArray(rawCal)) {
          return { localKey, calendar: null };
        }
        const zone = rawCal.zone === undefined ? 'Asia/Seoul' : (typeof rawCal.zone === 'string' ? rawCal.zone.trim() : '');
        if (zone !== 'Asia/Seoul' || (!Array.isArray(rawCal.proposals) && !Array.isArray(rawCal.events))) {
          return { localKey, calendar: null };
        }
        const events = [];
        const seenEv = new Set();
        if (Array.isArray(rawCal.events)) {
          for (const ev of rawCal.events) {
            if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
            const id = typeof ev.id === 'string' ? ev.id.trim() : '';
            const kind = typeof ev.kind === 'string' ? ev.kind.trim() : '';
            const day = typeof ev.day === 'string' ? ev.day.trim() : '';
            const rawTime = ev.time === undefined || ev.time === null ? '' : (typeof ev.time === 'string' ? ev.time.trim() : null);
            if (!calUuidRe.test(id) || seenEv.has(id) || !Object.hasOwn(calKindTitles, kind) || !isCalDay(day)) continue;
            if (rawTime === null || (rawTime !== '' && !calTimeRe.test(rawTime))) continue;
            if (typeof ev.subject !== 'string') continue;
            const evCopy = { id, kind, day, time: rawTime, subject: ev.subject.trim() };
            const mailId = typeof ev.mailId === 'string' ? ev.mailId.trim() : '';
            if (mailId) evCopy.mailId = mailId;
            seenEv.add(id);
            events.push(evCopy);
          }
        }
        const proposals = [];
        const seenProp = new Set();
        if (Array.isArray(rawCal.proposals)) {
          for (const p of rawCal.proposals) {
            if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
            const id = typeof p.id === 'string' ? p.id.trim() : '';
            const mailId = typeof p.mailId === 'string' ? p.mailId.trim() : '';
            const kind = typeof p.kind === 'string' ? p.kind.trim() : '';
            if (!calUuidRe.test(id) || seenProp.has(id) || !mailId || !Object.hasOwn(calKindTitles, kind)) continue;
            const rawDay = p.day === undefined || p.day === null ? '' : (typeof p.day === 'string' ? p.day.trim() : null);
            const rawTime = p.time === undefined || p.time === null ? '' : (typeof p.time === 'string' ? p.time.trim() : null);
            if (rawDay === null || rawTime === null) continue;
            if (typeof p.reason !== 'string' || !p.reason.trim()) continue;
            seenProp.add(id);
            proposals.push({
              id,
              mailId,
              kind,
              day: isCalDay(rawDay) ? rawDay : '',
              time: calTimeRe.test(rawTime) ? rawTime : '',
              reason: p.reason.trim(),
            });
          }
        }
        return {
          localKey,
          calendar: { zone: 'Asia/Seoul', proposals, events },
        };
      };

      const calErrMessage = (code, fallback) => {
        const c = typeof code === 'string' ? code.trim().toUpperCase() : '';
        if (c === 'DATE' || c === 'INVALID_DATE' || c === 'BAD_DATE') {
          return '날짜 또는 시각 형식이 올바르지 않습니다. 서울 기준 날짜(YYYY-MM-DD)와 시각(HH:mm)을 다시 확인해 주세요.';
        }
        if (c === 'MAIL_CHANGED' || c === 'REPORT_CHANGED' || c === 'STALE' || c === 'SESSION' || c === 'SESSION_MISMATCH') {
          return '메일 보고 내용이 바뀌었습니다. 최신 보고를 새로 조회한 뒤 다시 진행해 주세요.';
        }
        if (c === 'VALUE' || c === 'INVALID_VALUE' || c === 'BAD_VALUE' || c === 'NOT_FOUND') {
          return '일정 입력값 또는 대상 항목을 확인할 수 없습니다. 내용을 확인한 뒤 다시 시도해 주세요.';
        }
        if (c === 'DUPLICATE' || c === 'CONFLICT' || c === 'ALREADY_EXISTS') {
          return '이미 같은 일시에 등록된 일정이 있습니다.';
        }
        if (c === 'BUSY') {
          return '다른 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요.';
        }
        if (c === 'MAIL_CONNECT' || c === 'MAIL_RECONNECT' || c === 'MAIL_CONFIG' || c === 'MAIL_STORAGE') {
          return '메일 보고 상태를 확인할 수 없습니다. 연결 상태를 확인한 뒤 다시 조회해 주세요.';
        }
        return fallback || '일정 요청을 처리하지 못했습니다. 내용을 확인한 뒤 다시 시도해 주세요.';
      };

      const { localKey: curLocalKey, calendar: curCalendar } = normCalFromRep(b.report, rawRep);
      if (curLocalKey) {
        nextRep.localKey = curLocalKey;
      }
      if (curLocalKey && curCalendar) {
        nextRep.calendar = curCalendar;
        tagBriefLife(nextRep.calendar, st.briefDraftLife);

        const lifeRef = st.briefDraftLife;
        let calState = lifeRef.mailCalState;
        if (!calState || calState.localKey !== curLocalKey) {
          const carry = typeof lifeRef.mailCalCarryNotice === 'string' ? lifeRef.mailCalCarryNotice : '';
          lifeRef.mailCalCarryNotice = '';
          calState = {
            localKey: curLocalKey,
            inFlight: false,
            notice: carry,
            confirmCancelId: '',
            chiefPreview: null,
            chiefSaved: calState?.chiefSaved instanceof Set ? calState.chiefSaved : new Set(),
            propErrors: new Map(),
            eventNotices: new Map(),
            clearedProps: new Set(),
          };
          lifeRef.mailCalState = calState;
        } else if (typeof lifeRef.mailCalCarryNotice === 'string' && lifeRef.mailCalCarryNotice) {
          calState.notice = lifeRef.mailCalCarryNotice;
          lifeRef.mailCalCarryNotice = '';
        }

        const capturedSt = st;
        const capturedGen = gen;
        const capturedDept = st.departmentId;
        const capturedRole = st.snap?.role;
        const capturedKey = curLocalKey;
        const capturedLife = lifeRef;

        const readLiveSnapCal = () => normCalFromRep(capturedSt.snap?.brief?.report, null);
        const checkContext = reqSession => {
          if (
            st !== capturedSt ||
            gen !== capturedGen ||
            st.departmentId !== capturedDept ||
            st.snap?.role !== capturedRole ||
            st.briefDraftLife !== capturedLife
          ) {
            return 'SESSION';
          }
          if (briefUnreadable() || st.briefDisconnect || st.briefConnect) {
            return 'MAIL_CHANGED';
          }
          const { localKey: liveKey, calendar: liveCal } = readLiveSnapCal();
          if (!reqSession || reqSession !== capturedKey || liveKey !== capturedKey || !liveCal) {
            return 'MAIL_CHANGED';
          }
          return '';
        };
        const findLiveEvent = id => {
          const { calendar: liveCal } = readLiveSnapCal();
          if (!liveCal || !Array.isArray(liveCal.events)) return null;
          return liveCal.events.find(e => e && e.id === id) || null;
        };
        const sameLiveEvent = (id, kind, day, time) => {
          const ev = findLiveEvent(id);
          return Boolean(ev && ev.kind === kind && ev.day === day && ev.time === time);
        };
        const notifyUi = () => {
          if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept) {
            changed();
          }
        };

        lifeRef.mailCal = {
          setPropError(id, msg) {
            if (!id) return;
            if (msg) calState.propErrors.set(id, String(msg));
            else calState.propErrors.delete(id);
          },
          setCancelConfirm(id) {
            if (st.busy || calState.inFlight) return;
            calState.confirmCancelId = typeof id === 'string' ? id.trim() : '';
            notifyUi();
          },
          clearChiefPreview(id) {
            if (calState.chiefPreview && (!id || calState.chiefPreview.eventId === id)) {
              calState.chiefPreview = null;
              notifyUi();
            }
          },
          async registerEvent(payload) {
            if (st.busy || calState.inFlight) {
              const msg = calErrMessage('BUSY');
              return { ok: false, code: 'BUSY', message: msg };
            }
            const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
            const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
            const cleanDay = typeof payload?.day === 'string' ? payload.day.trim() : '';
            const cleanTime = typeof payload?.time === 'string' ? payload.time.trim() : '';
            const ctxErr = checkContext(reqSession);
            if (ctxErr) {
              const msg = calErrMessage(ctxErr);
              calState.notice = msg;
              if (id) calState.propErrors.set(id, msg);
              notifyUi();
              return { ok: false, code: ctxErr, message: msg };
            }
            if (!calUuidRe.test(id)) {
              const msg = calErrMessage('VALUE');
              calState.notice = msg;
              notifyUi();
              return { ok: false, code: 'VALUE', message: msg };
            }
            const { calendar: liveCal } = readLiveSnapCal();
            const prop = Array.isArray(liveCal?.proposals)
              ? liveCal.proposals.find(p => p && p.id === id)
              : null;
            if (!prop) {
              const msg = calErrMessage('MAIL_CHANGED');
              calState.propErrors.set(id, msg);
              calState.notice = msg;
              notifyUi();
              return { ok: false, code: 'MAIL_CHANGED', message: msg };
            }
            if (!isCalDay(cleanDay)) {
              const msg = calErrMessage('DATE');
              calState.propErrors.set(id, msg);
              notifyUi();
              return { ok: false, code: 'DATE', message: msg };
            }
            if (prop.kind === 'meeting' && !cleanTime) {
              const msg = '미팅 일정은 서울 기준 시작 시각(HH:mm)을 입력해 주세요.';
              calState.propErrors.set(id, msg);
              notifyUi();
              return { ok: false, code: 'DATE', message: msg };
            }
            if (cleanTime !== '' && !calTimeRe.test(cleanTime)) {
              const msg = calErrMessage('DATE');
              calState.propErrors.set(id, msg);
              notifyUi();
              return { ok: false, code: 'DATE', message: msg };
            }
            const liveEvents = Array.isArray(liveCal?.events) ? liveCal.events : [];
            const isDup = liveEvents.some(ev => {
              if (ev.id === id) return true;
              if (cleanTime !== '' && ev.day === cleanDay && ev.time === cleanTime) return true;
              if (cleanTime === '' && ev.time === '' && ev.day === cleanDay && ev.kind === prop.kind && (!ev.mailId || ev.mailId === prop.mailId)) return true;
              return false;
            });
            if (isDup) {
              const msg = calErrMessage('DUPLICATE');
              calState.propErrors.set(id, msg);
              notifyUi();
              return { ok: false, code: 'DUPLICATE', message: msg };
            }

            calState.inFlight = true;
            calState.propErrors.delete(id);
            calState.notice = '';
            st.briefCoachConfirm = false;
            if (st.briefDraftLife) st.briefDraftLife.coachConfirm = false;
            st.briefClear = false;
            st.briefDisconnect = null;
            st.briefConnect = null;
            let res = null;
            try {
              res = await act(
                'mail-brief-event',
                { session: capturedKey, id, day: cleanDay, time: cleanTime },
                '메일 일정에 등록했습니다.'
              );
            } finally {
              calState.inFlight = false;
            }
            if (st !== capturedSt || gen !== capturedGen || st.departmentId !== capturedDept) {
              return { ok: false, code: 'SESSION' };
            }
            if (!res || res.ok === false || refused(res)) {
              const msg = calErrMessage(res?.code);
              if (st.briefDraftLife?.mailCalState) {
                st.briefDraftLife.mailCalState.propErrors.set(id, msg);
                st.briefDraftLife.mailCalState.notice = msg;
              } else {
                calState.propErrors.set(id, msg);
                calState.notice = msg;
              }
              st.live = msg;
              changed();
              return { ok: false, code: res?.code || 'ERROR', message: msg };
            }
            const okNotice = '메일 일정에 등록했습니다.';
            calState.clearedProps.add(id);
            calState.confirmCancelId = '';
            calState.notice = okNotice;
            if (st.briefDraftLife && st.briefDraftLife !== capturedLife) {
              st.briefDraftLife.mailCalCarryNotice = okNotice;
            } else if (st.briefDraftLife?.mailCalState) {
              st.briefDraftLife.mailCalState.clearedProps.add(id);
              st.briefDraftLife.mailCalState.notice = okNotice;
            }
            changed();
            return { ok: true };
          },

          async cancelEvent(payload) {
            if (st.busy || calState.inFlight) {
              const msg = calErrMessage('BUSY');
              return { ok: false, code: 'BUSY', message: msg };
            }
            const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
            const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
            const ctxErr = checkContext(reqSession);
            if (ctxErr) {
              const msg = calErrMessage(ctxErr);
              if (id) calState.eventNotices.set(id, msg);
              calState.notice = msg;
              notifyUi();
              return { ok: false, code: ctxErr, message: msg };
            }
            if (!calUuidRe.test(id) || !findLiveEvent(id)) {
              const msg = calErrMessage('MAIL_CHANGED');
              if (id) calState.eventNotices.set(id, msg);
              calState.notice = msg;
              notifyUi();
              return { ok: false, code: 'MAIL_CHANGED', message: msg };
            }

            calState.inFlight = true;
            calState.eventNotices.delete(id);
            calState.notice = '';
            st.briefCoachConfirm = false;
            if (st.briefDraftLife) st.briefDraftLife.coachConfirm = false;
            st.briefClear = false;
            st.briefDisconnect = null;
            st.briefConnect = null;
            let res = null;
            try {
              res = await act(
                'mail-brief-cancel-event',
                { session: capturedKey, id },
                '메일 일정을 취소했습니다.'
              );
            } finally {
              calState.inFlight = false;
            }
            if (st !== capturedSt || gen !== capturedGen || st.departmentId !== capturedDept) {
              return { ok: false, code: 'SESSION' };
            }
            if (!res || res.ok === false || refused(res)) {
              const msg = calErrMessage(res?.code);
              if (st.briefDraftLife?.mailCalState) {
                st.briefDraftLife.mailCalState.eventNotices.set(id, msg);
                st.briefDraftLife.mailCalState.notice = msg;
              } else {
                calState.eventNotices.set(id, msg);
                calState.notice = msg;
              }
              st.live = msg;
              changed();
              return { ok: false, code: res?.code || 'ERROR', message: msg };
            }
            const okNotice = '메일 일정을 취소했습니다.';
            calState.confirmCancelId = '';
            if (calState.chiefPreview?.eventId === id) calState.chiefPreview = null;
            calState.eventNotices.delete(id);
            calState.notice = okNotice;
            if (st.briefDraftLife && st.briefDraftLife !== capturedLife) {
              st.briefDraftLife.mailCalCarryNotice = okNotice;
            } else if (st.briefDraftLife?.mailCalState) {
              st.briefDraftLife.mailCalState.confirmCancelId = '';
              if (st.briefDraftLife.mailCalState.chiefPreview?.eventId === id) {
                st.briefDraftLife.mailCalState.chiefPreview = null;
              }
              st.briefDraftLife.mailCalState.notice = okNotice;
            }
            changed();
            return { ok: true };
          },

          async previewChief(payload) {
            if (st.busy || calState.inFlight) {
              const msg = calErrMessage('BUSY');
              return { ok: false, code: 'BUSY', message: msg };
            }
            const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
            const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
            const ctxErr = checkContext(reqSession);
            if (ctxErr) {
              const msg = calErrMessage(ctxErr);
              if (id) calState.eventNotices.set(id, msg);
              calState.chiefPreview = null;
              notifyUi();
              return { ok: false, code: ctxErr, message: msg };
            }
            const chiefApi = globalThis.synkDesktop?.solioChief;
            if (!chiefApi || typeof chiefApi.agenda !== 'function') {
              const msg = '이 PC의 메일 일정에만 등록됩니다.';
              if (id) calState.eventNotices.set(id, msg);
              calState.chiefPreview = null;
              notifyUi();
              return { ok: false, code: 'NO_CHIEF', message: msg };
            }
            const ev = calUuidRe.test(id) ? findLiveEvent(id) : null;
            if (!ev) {
              const msg = calErrMessage('MAIL_CHANGED');
              if (id) calState.eventNotices.set(id, msg);
              calState.chiefPreview = null;
              notifyUi();
              return { ok: false, code: 'MAIL_CHANGED', message: msg };
            }
            if (!isCalDay(ev.day) || !calTimeRe.test(ev.time)) {
              const msg = '시각이 없는 일정은 이 PC의 메일 일정에만 등록됩니다.';
              calState.eventNotices.set(id, msg);
              calState.chiefPreview = null;
              notifyUi();
              return { ok: false, code: 'NO_TIME', message: msg };
            }
            const title = calKindTitles[ev.kind] || '';
            const start = Date.parse(`${ev.day}T${ev.time}:00+09:00`);
            if (!title || !Number.isFinite(start)) {
              const msg = calErrMessage('DATE');
              calState.eventNotices.set(id, msg);
              calState.chiefPreview = null;
              notifyUi();
              return { ok: false, code: 'DATE', message: msg };
            }

            const busyTok = 'mail-brief-chief-preview';
            calState.inFlight = true;
            calState.chiefPreview = null;
            calState.eventNotices.delete(id);
            st.busy = busyTok;
            changed();
            try {
              const listRes = await chiefApi.agenda({ action: 'list', compartment: 'company' });
              if (checkContext(reqSession) || !sameLiveEvent(id, ev.kind, ev.day, ev.time)) {
                calState.chiefPreview = null;
                const msg = '보고 세션이 변경되어 회사 일정 확인을 중단했습니다.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'SESSION', message: msg };
              }
              const validSess = listRes && typeof listRes.session === 'string' && listRes.session.trim().length > 0;
              const validRev = listRes && listRes.revision !== undefined && listRes.revision !== null &&
                (typeof listRes.revision === 'number' ? Number.isFinite(listRes.revision) : String(listRes.revision).trim().length > 0);
              if (!listRes || listRes.ok !== true || !validSess || !validRev || !Array.isArray(listRes.events)) {
                const msg = '회사 일정 비서 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'LIST_FAILED', message: msg };
              }
              const dupInChief = listRes.events.some(ce => {
                if (!ce || typeof ce !== 'object') return false;
                if (ce.cancelled === true || ce.canceled === true || ce.deleted === true || ce.active === false) return false;
                const stTxt = typeof ce.status === 'string' ? ce.status.trim().toLowerCase() : '';
                if (stTxt === 'cancelled' || stTxt === 'canceled' || stTxt === 'deleted') return false;
                const ceStart = typeof ce.start === 'number' ? ce.start : (typeof ce.start === 'string' ? Date.parse(ce.start) : NaN);
                return ceStart === start;
              });
              if (dupInChief) {
                const msg = '회사 일정 비서에 이미 같은 시각의 일정이 등록되어 있습니다.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'DUPLICATE', message: msg };
              }
              calState.chiefSaved.delete(`${id}:${start}`);

              const curChiefApi = globalThis.synkDesktop?.solioChief;
              if (!curChiefApi || typeof curChiefApi.agenda !== 'function') {
                const msg = '이 PC의 메일 일정에만 등록됩니다.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'NO_CHIEF', message: msg };
              }

              const previewRes = await curChiefApi.agenda({
                action: 'preview',
                compartment: 'company',
                session: listRes.session,
                revision: listRes.revision,
                title,
                start,
                minutes: 30,
                before: 0,
                after: 0,
                notes: '',
              });
              if (checkContext(reqSession) || !sameLiveEvent(id, ev.kind, ev.day, ev.time)) {
                calState.chiefPreview = null;
                const msg = '보고 세션이 변경되어 회사 일정 확인을 중단했습니다.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'SESSION', message: msg };
              }
              const previewData = (
                previewRes && previewRes.ok === true &&
                previewRes.session === listRes.session && previewRes.revision === listRes.revision &&
                previewRes.preview && typeof previewRes.preview === 'object' && !Array.isArray(previewRes.preview)
              ) ? previewRes.preview : null;
              if (!previewData || previewData.conflict || !Array.isArray(previewData.slots) || previewData.slots[0] !== start) {
                calState.chiefPreview = null;
                const msg = previewData?.conflict || (Array.isArray(previewData?.slots) && previewData.slots.length > 0 && previewData.slots[0] !== start)
                  ? '해당 시각에 다른 회사 일정이 있어 추가할 수 없습니다. 일정 비서에서 시간을 확인해 주세요.'
                  : '회사 일정 비서에서 일정 가능 여부를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: previewData?.conflict ? 'CONFLICT' : 'PREVIEW_FAILED', message: msg };
              }

              calState.chiefPreview = {
                eventId: id,
                localKey: capturedKey,
                chiefSession: listRes.session,
                chiefRevision: listRes.revision,
                title,
                start,
                day: ev.day,
                time: ev.time,
                kind: ev.kind,
              };
              calState.eventNotices.delete(id);
              return { ok: true };
            } catch {
              calState.chiefPreview = null;
              const msg = '회사 일정 비서 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
              if (st === capturedSt && gen === capturedGen) {
                calState.eventNotices.set(id, msg);
              }
              return { ok: false, code: 'ERROR', message: msg };
            } finally {
              calState.inFlight = false;
              if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept && st.busy === busyTok) {
                st.busy = null;
              }
              notifyUi();
            }
          },

          async saveChief(payload) {
            if (st.busy || calState.inFlight) {
              const msg = calErrMessage('BUSY');
              return { ok: false, code: 'BUSY', message: msg };
            }
            const reqSession = typeof payload?.session === 'string' ? payload.session.trim() : '';
            const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
            const pv = calState.chiefPreview;
            if (!pv || pv.eventId !== id || pv.localKey !== reqSession || pv.localKey !== capturedKey) {
              calState.chiefPreview = null;
              const msg = '일정 비서 확인 상태가 만료되었습니다. 일정 비서에서 다시 확인해 주세요.';
              if (id) calState.eventNotices.set(id, msg);
              notifyUi();
              return { ok: false, code: 'NO_PREVIEW', message: msg };
            }
            if (checkContext(reqSession) || !sameLiveEvent(id, pv.kind, pv.day, pv.time)) {
              calState.chiefPreview = null;
              const msg = '세션 또는 메일 일정이 변경되어 회사 일정에 저장하지 않았습니다.';
              calState.eventNotices.set(id, msg);
              notifyUi();
              return { ok: false, code: 'SESSION', message: msg };
            }
            if (calState.chiefSaved.has(`${id}:${pv.start}`)) {
              calState.chiefPreview = null;
              const msg = '이미 회사 일정 비서에 추가한 일정입니다.';
              calState.eventNotices.set(id, msg);
              notifyUi();
              return { ok: false, code: 'DUPLICATE', message: msg };
            }
            const chiefApi = globalThis.synkDesktop?.solioChief;
            if (!chiefApi || typeof chiefApi.agenda !== 'function') {
              calState.chiefPreview = null;
              const msg = '이 PC의 메일 일정에만 등록됩니다.';
              calState.eventNotices.set(id, msg);
              notifyUi();
              return { ok: false, code: 'NO_CHIEF', message: msg };
            }

            const busyTok = 'mail-brief-chief-save';
            calState.inFlight = true;
            st.busy = busyTok;
            changed();
            try {
              const checkRes = await call(
                'featureAction',
                REPLY_FEATURE,
                capturedDept,
                'mail-brief-event-check',
                { session: pv.localKey, id: pv.eventId }
              );
              if (
                st !== capturedSt ||
                gen !== capturedGen ||
                st.departmentId !== capturedDept ||
                st.snap?.role !== capturedRole ||
                st.briefDraftLife !== capturedLife
              ) {
                calState.chiefPreview = null;
                return { ok: false, code: 'SESSION' };
              }
              if (!checkRes || checkRes.ok !== true || refused(checkRes)) {
                calState.chiefPreview = null;
                const msg = calErrMessage(
                  checkRes?.code,
                  '현재 부서 권한 또는 메일 일정 상태를 확인할 수 없어 회사 일정에 저장하지 않았습니다.'
                );
                calState.eventNotices.set(id, msg);
                st.live = msg;
                return { ok: false, code: checkRes?.code || 'CHECK_FAILED', message: msg };
              }
              if (checkContext(reqSession) || !sameLiveEvent(id, pv.kind, pv.day, pv.time) || calState.chiefPreview !== pv) {
                calState.chiefPreview = null;
                const msg = '세션 또는 보고 상태가 변경되어 회사 일정 저장을 중단했습니다.';
                calState.eventNotices.set(id, msg);
                st.live = msg;
                return { ok: false, code: 'SESSION', message: msg };
              }
              const curChiefApi = globalThis.synkDesktop?.solioChief;
              if (!curChiefApi || typeof curChiefApi.agenda !== 'function') {
                calState.chiefPreview = null;
                const msg = '이 PC의 메일 일정에만 등록됩니다.';
                calState.eventNotices.set(id, msg);
                return { ok: false, code: 'NO_CHIEF', message: msg };
              }

              const saveRes = await curChiefApi.agenda({
                action: 'save',
                compartment: 'company',
                session: pv.chiefSession,
                revision: pv.chiefRevision,
                title: pv.title,
                start: pv.start,
                minutes: 30,
                before: 0,
                after: 0,
                notes: '',
              });
              calState.chiefPreview = null;
              if (!saveRes || saveRes.ok !== true || saveRes.conflict) {
                const msg = saveRes?.conflict
                  ? '그사이 같은 시간에 다른 회사 일정이 생겨 저장하지 못했습니다. 일정 비서에서 다시 확인해 주세요.'
                  : '회사 일정 비서에 저장하지 못했습니다. 일정 비서에서 다시 확인해 주세요.';
                if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept) {
                  calState.eventNotices.set(id, msg);
                  st.live = msg;
                }
                return { ok: false, code: saveRes?.conflict ? 'CONFLICT' : 'SAVE_FAILED', message: msg };
              }

              calState.chiefSaved.add(`${id}:${pv.start}`);
              const okMsg = '회사 일정 비서에 일정을 추가했습니다. 회사 일정은 따로 관리되며 구글 등 외부로 전송되지 않습니다.';
              if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept) {
                calState.eventNotices.set(id, okMsg);
                st.live = okMsg;
              }
              return { ok: true, message: okMsg };
            } catch {
              calState.chiefPreview = null;
              const msg = '회사 일정 비서에 저장하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
              if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept) {
                calState.eventNotices.set(id, msg);
                st.live = msg;
              }
              return { ok: false, code: 'ERROR', message: msg };
            } finally {
              calState.inFlight = false;
              if (st === capturedSt && gen === capturedGen && st.departmentId === capturedDept && st.busy === busyTok) {
                st.busy = null;
              }
              notifyUi();
            }
          },
        };
      } else {
        st.briefDraftLife.mailCal = null;
        st.briefDraftLife.mailCalState = null;
      }
    }
    tagBriefLife(b, st.briefDraftLife);
    tagBriefLife(nextRep, st.briefDraftLife);
    tagBriefLife(nextRep.coach, st.briefDraftLife);
    tagBriefLife(nextRep.longWait, st.briefDraftLife);
    if (Array.isArray(nextRep.items)) {
      tagBriefLife(nextRep.items, st.briefDraftLife);
      if (nextRep.items[0]) tagBriefLife(nextRep.items[0], st.briefDraftLife);
    }
    if (Array.isArray(b.report.followups)) {
      nextRep.followups = b.report.followups.map((it, idx) => {
        if (!it || typeof it !== 'object') return it;
        const src = findRaw(rawFollowups, it, idx);
        const copy = { ...it };
        delete copy.correction;
        delete copy.attachmentReview;
        delete copy.planning;
        delete copy.completion;
        const rev = it.attachmentReview !== undefined ? it.attachmentReview : src?.attachmentReview;
        if (rev === true) copy.attachmentReview = true;
        const isDone = copy.done === true || String(copy.status || '').trim() === '완료한 일';
        const fId = typeof copy.id === 'string' ? copy.id.trim() : '';
        if (!isDone && fId) {
          const rawPlan = it.planning !== undefined ? it.planning : src?.planning;
          const pToday = typeof rawPlan?.today === 'string' ? rawPlan.today.trim() : '';
          const pDueOk = rawPlan && (rawPlan.due === undefined || rawPlan.due === '' || (typeof rawPlan.due === 'string' && isBriefIsoDay(rawPlan.due.trim())));
          const pWakeOk = rawPlan && (rawPlan.wake === undefined || rawPlan.wake === '' || (typeof rawPlan.wake === 'string' && isBriefIsoDay(rawPlan.wake.trim())));
          const pManualOk = rawPlan && (rawPlan.manual === undefined || typeof rawPlan.manual === 'boolean');
          const pOrigOk = rawPlan && (rawPlan.original === undefined || typeof rawPlan.original === 'string');
          if (rawPlan && typeof rawPlan === 'object' && !Array.isArray(rawPlan) && isBriefIsoDay(pToday) && pDueOk && pWakeOk && pManualOk && pOrigOk) {
            copy.planning = {
              due: typeof rawPlan.due === 'string' && rawPlan.due.trim() ? rawPlan.due.trim() : '',
              manual: rawPlan.manual === true,
              original: typeof rawPlan.original === 'string' ? rawPlan.original.replace(/[\r\n\t]+/g, ' ').trim() : '',
              wake: typeof rawPlan.wake === 'string' && rawPlan.wake.trim() ? rawPlan.wake.trim() : '',
              today: pToday,
            };
          }
          const rawComp = it.completion !== undefined ? it.completion : src?.completion;
          const cReason = typeof rawComp?.reason === 'string' ? rawComp.reason.trim() : '';
          const cAt = typeof rawComp?.at === 'string' ? rawComp.at.trim() : '';
          const cToken = typeof rawComp?.token === 'string' ? rawComp.token.trim() : '';
          if (
            rawComp &&
            typeof rawComp === 'object' &&
            !Array.isArray(rawComp) &&
            cReason &&
            cAt &&
            /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|\b)/.test(cAt) &&
            !Number.isNaN(new Date(cAt).getTime()) &&
            BRIEF_RESTORE_UUID_RE.test(cToken)
          ) {
            copy.completion = { reason: cReason, at: cAt, token: cToken };
          }
        }
        return copy;
      });
    }
    delete nextRep.agenda;
    const rawAgenda = b.report.agenda !== undefined ? b.report.agenda : rawRep?.agenda;
    const agDay = rawAgenda && typeof rawAgenda === 'object' && !Array.isArray(rawAgenda) && typeof rawAgenda.day === 'string'
      ? rawAgenda.day.trim()
      : '';
    if (isBriefIsoDay(agDay) && Array.isArray(rawAgenda.ids)) {
      const fupList = Array.isArray(nextRep.followups) ? nextRep.followups : [];
      const openTodoIds = new Set(
        fupList
          .filter(f => f && typeof f === 'object' && f.done !== true && String(f.status || '').trim() !== '완료한 일')
          .map(f => (typeof f.id === 'string' ? f.id.trim() : ''))
          .filter(Boolean)
      );
      const seenAg = new Set();
      const cleanAgIds = [];
      for (const rawId of rawAgenda.ids) {
        const aid = typeof rawId === 'string' ? rawId.trim() : '';
        if (!aid || seenAg.has(aid) || !openTodoIds.has(aid)) continue;
        seenAg.add(aid);
        cleanAgIds.push(aid);
      }
      nextRep.agenda = { day: agDay, ids: cleanAgIds };
    }
    return { ...b, report: nextRep };
  };
  const classifySayFallback = (code, action, onlyMode) => {
    if (action === 'ar-brief-connect') {
      if (code === 'CANCELLED') return '메일 연결을 취소했습니다.';
      if (typeof code === 'string' && /MISMATCH|DIFFERENT|ACCOUNT|ADDRESS|BLOCK/.test(code)) {
        return '연결된 계정과 다른 주소여서 새 연결을 차단했습니다. 같은 계정으로 다시 연결하거나 먼저 연결을 해제해 주세요.';
      }
      return '메일함을 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (
      action !== 'mail-brief-classify'
      && action !== 'mail-brief-plan'
      && action !== 'mail-brief-skip'
      && action !== 'mail-brief-coach'
      && action !== 'mail-brief-delegate'
    ) return '';
    if (code === 'MAIL_CONNECT') return onlyMode ? '위에서 Gmail이나 Outlook 메일함을 먼저 연결해 주세요.' : '사무실에서 메일함 연결을 먼저 켜 주세요.';
    if (code === 'MAIL_RECONNECT') return onlyMode ? '메일 읽기 권한이 만료되었습니다. 위에서 계정을 다시 연결해 주세요.' : '메일 읽기 권한이 만료되었습니다. 사무실에서 계정을 다시 연결해 주세요.';
    if (code === 'MAIL_CONFIG') return onlyMode ? '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.' : '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 사무실에서 메일 설정을 확인해 주세요.';
    if (code === 'MAIL_NETWORK') return '네트워크 연결이 불안정해 메일을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.';
    if (code === 'MAIL_CHANGED') return '메일함 상태가 바뀌었습니다. 다시 정리해 최신 목록을 확인해 주세요.';
    if (code === 'MAIL_NOT_FOUND') return '원본 메일을 찾을 수 없습니다. 메일함에서 삭제되었거나 이동되었을 수 있습니다.';
    if (code === 'MAIL_STORAGE') return '메일 보고를 저장하거나 열 수 없습니다. 이 기기의 암호화 설정을 확인한 후 다시 시도해 주세요.';
    if (code === 'MAIL_LIMIT') return '메일 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.';
    if (code === 'BUSY') return '메일 비서가 이미 정리 중입니다. 잠시만 기다려 주세요.';
    if (action === 'mail-brief-plan') return '일정 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    if (action === 'mail-brief-skip') return '완료 제안을 닫지 못했습니다. 잠시 후 다시 시도해 주세요.';
    if (action === 'mail-brief-coach') return '내 답장 방식 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    if (action === 'mail-brief-delegate') return '비서 검토를 요청하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    return '메일 분류를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  };
  const briefNeedsConnAsk = b => Boolean((b?.report?.followups?.length > 0) || (briefHasConn(b) && (Boolean(b?.report) || briefUnreadable())));
  const makeBriefConnKey = b => !b || !b.only ? '' : JSON.stringify({
    dept: st.departmentId, tab: st.tab, settings: st.settings, filter: st.briefFilter, id: st.briefId,
    misses: st.misses > 0, ok: st.snap?.ok !== false, on: b.on, connected: b.connected,
    providers: b.providers.map(p => [p.id, p.configured, p.connected, p.reconnect, p.address]),
    report: keepBriefExtras(b, st.snap?.brief)?.report,
  });
  const call = (name, ...a) => safeCall(api, name, ...a);
  const refused = res => !!res && res.ok === false && replyRefused(res.code);
  /* 로그인이나 권한이 거절됐다. 남의 문의와 쓰던 글을 곧바로 비우고, 세대를 올려 먼저 떠난 조회, 복사, 메일 앱 열기의 뒷일을 모두 버린다 */
  function refuse(code) { gen += 1; loadSeq += 1; reqSeq += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId: st.departmentId, snap: { ok: false, code }, fieldSeq: st.fieldSeq + 1, briefOnly: st.briefOnly }; changed(); }

  /* 5차 P2-1: 결과를 셋으로 나눠 돌려준다. 'ok'는 새 판을 반영했다, 'failed'는 읽지 못해 옛 판이 남았다(또는 거절),
     'superseded'는 뒤에 시작한 조회나 세대 · 부서 변경이 이 조회를 앞질러 결과를 버렸다는 뜻이다. 앞질린 조회는 실패가 아니다 */
  async function load() {
    if (!st.departmentId) return 'failed';
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', REPLY_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept) return 'superseded';
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 거절은 조회 차례와 상관없이 먼저 본다
    if (refused(next)) { refuse(next.code); return 'failed'; }
    if (seq !== loadSeq) return 'superseded';
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(다른 조사관 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) {
      if (st.briefConnect && makeBriefConnKey(normBrief(st.snap?.brief)) !== briefConnKey) { st.briefConnect = null; briefConnKey = ''; }
      changed();
      return 'failed';
    }
    if (next.ok !== false) {
      st.misses = 0;
      st.stale = false;
      st.briefOnly = next.brief?.only === true;
      if (!next.brief || !normBrief(next.brief)?.report) st.briefWeek = {};
      if (!next.brief) { st.briefOpen = null; st.briefId = null; st.briefFilter = ''; st.briefClear = false; st.briefDisconnect = null; }
      else if (next.brief.only !== true) st.briefDisconnect = null;
      else if (st.briefDisconnect) {
        const prevP = normBrief(st.snap?.brief)?.providers.find(x => x.id === st.briefDisconnect);
        const nextP = normBrief(next.brief)?.providers.find(x => x.id === st.briefDisconnect);
        if (!prevP || !nextP || (!nextP.connected && !nextP.reconnect && !nextP.address) || prevP.address !== nextP.address) st.briefDisconnect = null;
      }
    }
    st.snap = next;
    if (st.briefConnect) {
      const nb = normBrief(st.snap?.brief);
      const nextP = nb?.providers.find(x => x.id === st.briefConnect);
      if (!nb || !nb.only || !nextP || !nextP.configured || !briefNeedsConnAsk(nb) || makeBriefConnKey(nb) !== briefConnKey) {
        st.briefConnect = null;
        briefConnKey = '';
      }
    }
    for (const c of Object.keys(st.unsure)) settle(c);
    changed();
    return next.ok !== false ? 'ok' : 'failed';
  }
  /* 저장한 설정이 다시 읽은 판에 그대로 있으면, 더 고치지 않은 편집본을 걷는다 */
  function settle(ch) {
    const args = st.unsure[ch], s = st.set[ch], c = st.snap?.list?.[ch] || {};
    if (!args || !sameSetting(args, c)) return;
    delete st.unsure[ch];
    if (s && JSON.stringify(s) === args.draft) delete st.set[ch];
  }
  const sameSetting = (a, c) => c.on === a.on && c.intervalMinutes === a.intervalMinutes && c.tone === a.tone && (a.signature === undefined || norm(c.signature) === norm(a.signature)) && JSON.stringify(c.rules ?? []) === JSON.stringify(a.rules);
  /* 여러 동작을 한 잠금으로 묶는다(held). 그 안에서는 잠금을 풀지 않고 이어 보낸다 */
  const unlock = (name, my) => { if (my === gen && st.busy === name) { st.busy = null; changed(); } };
  function applyBriefFallback(action, provider, res) {
    const b = st.snap?.brief;
    if (!b || typeof b !== 'object' || !Array.isArray(b.providers) || !res || res.ok !== true) return;
    if (action === 'ar-brief-disconnect') {
      st.snap = { ...st.snap, brief: { ...b, on: false, report: null, providers: b.providers.map(p => (p?.id === provider ? { ...p, connected: false, reconnect: false, address: '' } : p)) } };
    } else if (action === 'ar-brief-connect') {
      const prev = b.providers.find(p => p?.id === provider) || null;
      const wasConn = Boolean(prev && (prev.connected || prev.reconnect || prev.address));
      const keepState = res.reset !== true && (res.preserved === true || (wasConn && res.preserved !== false));
      const addr = typeof res.address === 'string' ? res.address.trim() : '';
      st.snap = { ...st.snap, brief: { ...b, on: keepState ? b.on : false, report: keepState ? b.report : null, providers: b.providers.map(p => (p?.id === provider ? { ...p, connected: true, reconnect: false, ...(addr ? { address: addr } : {}) } : p)) } };
    }
  }
  async function act(action, args = {}, okText = '', held = null) {
    if (st.busy && st.busy !== held) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = held ?? action;
    st.live = action === 'ar-brief-connect'
      ? '브라우저에서 메일 연결을 확인해 주세요.'
      : action === 'mail-brief-classify'
        ? '원문을 다시 읽고 분류를 적용하고 있습니다.'
        : action === 'mail-brief-plan'
          ? '일정 설정을 저장하고 있습니다.'
          : action === 'mail-brief-skip'
            ? '완료 제안을 닫고 있습니다.'
            : action === 'mail-brief-coach'
              ? '내 답장 방식 설정을 저장하고 있습니다.'
              : action === 'mail-brief-delegate'
                ? '부서 비서에게 검토를 요청하고 있습니다.'
                : '';
    if (action !== 'mail-brief-plan' && action !== 'mail-brief-skip') st.briefHold = null;
    changed();
    const isBriefConn = action === 'ar-brief-connect' || action === 'ar-brief-disconnect';
    const rawRes = action === 'ar-brief-connect' ? await call('connectMail', args.provider)
      : action === 'ar-brief-disconnect' ? await call('disconnectMail', args.provider)
      : await call('featureAction', REPLY_FEATURE, dept, action, args);
    const res = isBriefConn
      ? (!rawRes || typeof rawRes !== 'object' ? rawRes : rawRes.ok === false || rawRes.cancelled === true ? { ...rawRes, ok: false, code: rawRes.code || (rawRes.cancelled === true ? 'CANCELLED' : undefined) } : { ok: true, ...rawRes })
      : rawRes;
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    if (refused(res)) { if (st.briefHold) st.briefHold = { ...st.briefHold, snap: st.snap, busy: false }; refuse(res.code); return res; }
    // 초안이 바뀌었다. 새 판을 읽지 못하면 화면의 초안은 옛것이다
    if (res?.ok === true && ['draft-edit', 'draft-status'].includes(action)) st.stale = true;
    // 3차 P2-2: 보내기에서 연결이 끊겼다는 답은 다시 읽기를 기다리지 않고 곧바로 「다시 연결」 단추에 반영한다(다시 읽기가 늦어도 단추가 바로 보인다)
    if (action === 'draft-send' && res?.code === 'MAIL_RECONNECT') needsReconnect(Object.hasOwn(REPLY_SEND_NAMES, res.provider) ? res.provider : args.provider, res, args.fromAddress);
    // 새 판을 읽을 때까지 잠가 둔다. 그사이 새로 적은 글을 앞 동작의 뒷일이 지우지 않는다
    const loadResult = await load();
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    /* 4차 P2-1: 다시 읽기가 성공했으면 본체가 방금 준 최신 발송 연결 판을 그대로 믿는다(같은 주소로 막 다시 연결한 새 정상 연결을 옛 401로 덮지 않는다).
       읽지 못해 옛 판이 남았을 때만, 같은 연결(제공자 · 주소 · 연결 시각)에 다시 연결 표시를 다시 얹는다.
       5차 P2-1: 뒤에 시작한 조회가 새 판을 먼저 반영해 이 조회가 앞질렸으면('superseded') 실패가 아니므로 옛 응답을 얹지 않는다 */
    if (loadResult === 'failed' && action === 'draft-send' && res?.code === 'MAIL_RECONNECT') needsReconnect(Object.hasOwn(REPLY_SEND_NAMES, res.provider) ? res.provider : args.provider, res, args.fromAddress);
    if (loadResult === 'failed' && isBriefConn && res?.ok === true) applyBriefFallback(action, args.provider, res);
    if (loadResult === 'failed' && action === 'mail-brief-schedule' && res?.ok === true && st.snap?.brief && typeof st.snap.brief === 'object') {
      st.snap = { ...st.snap, brief: { ...st.snap.brief, on: typeof res.on === 'boolean' ? res.on : typeof res.brief?.on === 'boolean' ? res.brief.on : Boolean(args?.on) } };
    }
    const briefLoadFailed = loadResult === 'failed' && action === 'mail-brief' && res?.ok === true;
    const delegateReloadFailed = loadResult === 'failed' && action === 'mail-brief-delegate' && res?.ok === true;
    const followupReloadFailed = loadResult === 'failed' && (action === 'mail-brief-done' || action === 'mail-brief-reopen') && res?.ok === true;
    const priorityReloadFailed = loadResult === 'failed' && (action === 'mail-brief-priority' || action === 'mail-brief-classify' || action === 'mail-brief-coach') && res?.ok === true;
    const isNewFollowupAct = action === 'mail-brief-plan' || action === 'mail-brief-skip';
    const newFollowupActFailed = isNewFollowupAct && res?.ok !== true;
    const newFollowupReloadFailed = (loadResult === 'failed' || briefFollowupUnreadable()) && isNewFollowupAct && res?.ok === true;
    if (isNewFollowupAct) {
      st.briefHold = (newFollowupActFailed || newFollowupReloadFailed) && st.briefHold
        ? { ...st.briefHold, snap: st.snap, busy: false }
        : null;
    } else if (loadResult !== 'failed' && !briefFollowupUnreadable()) {
      st.briefHold = null;
    }
    if (res?.ok === true && ((action === 'mail-brief' && !briefLoadFailed) || action === 'mail-brief-clear' || (isBriefConn && !(action === 'ar-brief-connect' && st.snap?.brief?.report)))) st.briefWeek = {};
    const outRes = (briefLoadFailed || newFollowupActFailed || newFollowupReloadFailed)
      ? { ...(res && typeof res === 'object' ? res : {}), ok: false }
      : res;
    st.busy = held;
    const onlyMode = Boolean(st.snap?.brief?.only === true || st.briefOnly);
    if (newFollowupReloadFailed) st.live = action === 'mail-brief-plan'
      ? '일정 설정을 요청했지만 목록을 다시 불러오지 못했습니다. 다시 조회해 반영 여부를 확인해 주세요.'
      : '제안 닫기를 요청했지만 목록을 다시 불러오지 못했습니다. 다시 조회해 반영 여부를 확인해 주세요.';
    else if (!outRes || outRes.ok === false || ((action === 'mail-brief-classify' || action === 'mail-brief-coach' || action === 'mail-brief-delegate' || isNewFollowupAct) && outRes.ok !== true)) st.live = briefSayCode(outRes?.code, action, onlyMode) || classifySayFallback(outRes?.code, action, onlyMode) || (action === 'mail-brief-plan' ? '일정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' : action === 'mail-brief-skip' ? '완료 제안을 닫지 못했습니다. 잠시 후 다시 시도해 주세요.' : briefLoadFailed ? '메일 보고를 다시 불러오지 못했습니다.' : '');
    else if (delegateReloadFailed) st.live = '검토를 완료했지만 화면을 다시 불러오지 못했습니다. 다시 열어 결과를 확인해 주세요.';
    else if (followupReloadFailed) st.live = action === 'mail-brief-done'
      ? '완료 상태는 저장됐지만 목록을 다시 불러오지 못했습니다. 다시 불러와 확인해 주세요.'
      : '할 일 복구는 저장됐지만 목록을 다시 불러오지 못했습니다. 다시 불러와 확인해 주세요.';
    else if (priorityReloadFailed) st.live = '설정은 저장했지만 화면을 갱신하지 못했습니다. 다시 열어 확인해 주세요.';
    else if (okText) st.live = typeof okText === 'function' ? okText(outRes) : okText;
    else if (action === 'mail-brief-classify') st.live = '선택한 원문의 분류를 저장했습니다.';
    changed();
    return outRes || { ok: false };
  }
  const okNow = (res, my) => my === gen && !!res && res.ok === true;
  /* 발송 연결이 끊겼다(MAIL_RECONNECT). 본체가 준 연결 판(볼트에서 막 읽은 것)이 있으면 그것을 쓴다.
     본체가 그 연결을 실제로 다시 연결 필요로 적었을 때(reconnectMarked)만, 제공자 · 보내는 주소 · 연결 시각이 같은 연결에 다시 연결 표시를 더한다.
     다시 읽기 앞에 한 번 얹고, 다시 읽기가 실패해 옛 판이 남았을 때만 다시 얹는다. 성공한 다시 읽기의 판은 덮지 않는다(4차 P2-1).
     옛 동의의 401(reconnectMarked: false)이나 같은 주소로 새로 연결한 정상 연결(다른 연결 시각)은 덮지 않는다 */
  function needsReconnect(provider, res, fallbackAddress = '') {
    const snap = st.snap;
    if (!snap || snap.ok === false || !Object.hasOwn(REPLY_SEND_NAMES, provider)) return;
    const given = res?.mailSend && Array.isArray(res.mailSend.connections) ? res.mailSend : null;
    const marked = res?.reconnectMarked === true;
    if (!given && !marked) return;
    const base = given || snap.mailSend;
    if (!base || !Array.isArray(base.connections)) return;
    const from = String((typeof res?.fromAddress === 'string' && res.fromAddress) || fallbackAddress || '').toLowerCase();
    // 4차 P2-1: 연결 시각(connectedAt)까지 같은 연결에만 얹는다. 같은 주소로 다시 연결한 새 연결은 시각이 달라 덮지 않는다
    const at = Number.isSafeInteger(res?.connectedAt) ? res.connectedAt : null;
    const hit = c => marked && !!from && at !== null && c.provider === provider && typeof c.address === 'string' && c.address.toLowerCase() === from && c.connectedAt === at;
    const connections = base.connections.map(c => (c && hit(c) ? { ...c, reconnect: true } : c));
    const usable = connections.filter(c => c && !c.reconnect);
    const mail = { ...(snap.channels?.mail || {}), officialConsent: usable.length > 0, mode: usable.length ? 'official_send' : 'draft_only', providers: usable.map(c => c.provider) };
    st.snap = { ...snap, mailSend: { ...base, connections }, channels: { ...(snap.channels || {}), mail } };
    changed();
  }
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!(running || st.stale) || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  const tell = text => { st.live = text; changed(); };
  const items = () => replyItems(st.snap, st.tab, st.showHidden[st.tab]);
  const pickOf = list => list.find(i => i.id === st.cur[st.tab]) || list[0] || null;
  const textOf = it => st.edits.get(it.id) ?? it.reply;
  const dirty = it => norm(textOf(it)) !== norm(it.reply);

  /* 누름에 함께 온 칸 값을 방이 든다 */
  function stash(f) {
    const ch = st.tab;
    if (typeof f['ar-brief-query'] === 'string') st.briefQuery = f['ar-brief-query'];
    for (const k of FORM) if (typeof f[`ar-${k}-${ch}`] === 'string') st.form[ch][k] = f[`ar-${k}-${ch}`];
    for (const [k, v] of Object.entries(f)) if (k.startsWith('ar-reply:') && typeof v === 'string') {
      const id = k.slice(9), d = items().find(i => i.id === id);
      if (d && v !== d.reply) st.edits.set(id, v); else st.edits.delete(id);
    }
    const s = st.set[ch];
    if (s) {
      if (typeof f[`ar-minutes-${ch}`] === 'string') s.minutes = f[`ar-minutes-${ch}`];
      if (typeof f['ar-signature'] === 'string') s.signature = f['ar-signature'];
      if (typeof f[`ar-rule-${ch}`] === 'string') s.rule = f[`ar-rule-${ch}`];
    }
    for (const k of ['platform', 'label', 'handle']) if (typeof f['ar-page-' + k] === 'string') st.page[k] = f['ar-page-' + k];
    for (const [k, v] of Object.entries(f)) {
      const m = /^ar-send-(to|subject|via):(.+)$/.exec(k);
      if (!m || typeof v !== 'string') continue;
      // 확인 단계에서는 칸이 잠겨 있다. 확인을 받은 계정, 주소와 제목을 바꾸지 않는다
      if (st.confirm?.draftId === m[2]) continue;
      if (m[1] === 'via') { if (Object.hasOwn(REPLY_SEND_NAMES, v)) st.via.set(m[2], v); continue; }
      st.send.set(m[2], { ...st.send.get(m[2]), [m[1]]: v });
    }
  }
  /* 보낼 주소와 제목: 손님이 고친 값, 없으면 처음 값 */
  function sendValues(it) {
    const v = st.send.get(it.id) || {};
    return { to: String(v.to ?? replySendTo(it)).trim(), subject: String(v.subject ?? replySendSubject(it)).replace(/\s+/g, ' ').trim() };
  }
  /* 보낼 계정: 쓸 수 있는 연결 가운데 손님이 고른 것, 없으면 첫 연결 */
  function sendAccount(it) {
    const usable = replyMailSend(st.snap)?.usable || [];
    return usable.find(c => c.provider === st.via.get(it.id)) || usable[0] || null;
  }
  /* 공식 메일로 보낼 수 없는 까닭. 없으면 빈 글 */
  function sendProblem(it) {
    if (it.channel !== 'mail') return replyCodeSay('NOT_SUPPORTED');
    if (it.sending) return replyCodeSay('MAIL_SEND_IN_PROGRESS');
    if (it.uncertain) return replyCodeSay('MAIL_SEND_UNCERTAIN');
    if (!replyOfficial(st.snap) || !sendAccount(it)) return replyCodeSay('CONSENT_REQUIRED');
    if (it.delivered || it.wasSent) return replyCodeSay('ALREADY_SENT');
    if (it.status !== 'approved') return replyCodeSay('APPROVAL_REQUIRED');
    if (!it.approvalHash) return '이 답장을 다시 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
    const block = replySendBlock(it);
    if (block) return block;
    if (dirty(it)) return '고친 글이 있습니다. 초안을 저장하고 다시 확인함으로 표시한 뒤 보내 주세요.';
    if (looksSecret(it.reply)) return REPLY_SECRET;
    const v = sendValues(it);
    if (!replyAddressOK(v.to)) return '받는 사람 메일 주소 하나를 정확히 적어 주세요.';
    if (!v.subject) return '메일 제목을 적어 주세요.';
    if (replyCount(v.subject) > REPLY_LIMIT.subject) return `메일 제목은 ${REPLY_LIMIT.subject}자까지 쓸 수 있습니다.`;
    if (looksSecret(v.subject)) return replyCodeSay('SECRET_DETECTED');
    return '';
  }
  /* 고칠 설정의 사본. 저장 단추를 누를 때까지 보내지 않는다 */
  function setting(ch) {
    if (!st.set[ch]) {
      const c = st.snap?.list?.[ch] || {}, n = Number.isInteger(c.intervalMinutes) ? c.intervalMinutes : 60;
      st.set[ch] = { on: c.on === true, every: replyEveryOf(n), minutes: String(n), tone: replyTones(st.snap).some(t => t.id === c.tone) ? c.tone : 'polite_warm',
        signature: typeof c.signature === 'string' ? c.signature : '', rules: Array.isArray(c.rules) ? [...c.rules] : [], rule: '' };
    }
    return st.set[ch];
  }
  const clearFields = names => { st.clearSeq += 1; st.clearNames = names; };
  /* 옛 초안을 보고 있으면 최신 판을 먼저 읽는다. 화면의 글과 저장된 글이 같다고 확인한 초안을 주고, 다르거나 읽지 못하면 멈춘다(null) */
  async function verified(it, my) {
    if (!st.stale) return it;
    const shown = textOf(it);
    await load();
    if (my !== gen) return null;
    const now = st.stale ? null : replyItems(st.snap, it.channel, false).find(i => i.id === it.id) || null;
    if (!now) { tell('저장한 답장을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return null; }
    if (norm(now.reply) === norm(shown)) {
      st.edits.delete(it.id);
      // 새 판에서 처음 보는 약속 경고는 손님이 본 뒤에 이어 간다
      if (now.warning && !it.warning) { tell('저장했습니다. 확인할 약속이 있으니 붉은 안내를 본 뒤 다시 눌러 주세요.'); return null; }
      return now;
    }
    // 화면에 보이던 글은 버리지 않고 고치던 글로 남긴다
    st.edits.set(it.id, shown);
    tell('저장된 답장과 화면의 글이 다릅니다. 글을 확인한 뒤 다시 눌러 주세요.');
    return null;
  }
  /* 고친 글이 있으면 먼저 저장한다. 저장된 초안의 화면 줄을 주고, 멈춰야 하면 null */
  async function saved(it, my, okText = '', held = null) {
    const text = textOf(it);
    if (looksSecret(text)) { tell(REPLY_SECRET); return null; }
    if (!text.trim()) { tell('답장 글을 적어 주세요.'); return null; }
    if (!dirty(it)) return it;
    if (replyCount(text) > REPLY_LIMIT.reply) { tell('답장은 2000자까지 쓸 수 있습니다.'); return null; }
    const res = await act('draft-edit', { draftId: it.id, replyText: text }, okText, held);
    if (!okNow(res, my)) return null;
    const now = replyItems(st.snap, it.channel, false).find(i => i.id === it.id) || null;
    // 다시 읽은 초안이 방금 저장한 글이 아니면 옛 답장이 나갈 수 있다. 쓰던 글을 남기고 멈춘다
    if (!now || norm(now.reply) !== norm(text)) { tell('저장한 답장을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return null; }
    if (st.edits.get(it.id) === text) st.edits.delete(it.id);
    // 새로 저장한 글에 약속 경고가 있으면 다음 일(보냄 · 메일 앱)로 넘어가지 않는다
    if (now?.warning) { tell('저장했습니다. 확인할 약속이 있으니 붉은 안내를 본 뒤 다시 눌러 주세요.'); return null; }
    changed();
    return now;
  }
  async function create(input, my, done) {
    const long = replyTooLong([[input.sender, 'sender', '보낸 사람은'], [input.subject, 'subject', '제목은'], [input.incomingText, 'incoming', '받은 글은']]);
    if (long) { tell(long); return; }
    if ([input.sender, input.subject, input.incomingText].some(looksSecret)) { tell(replyCodeSay('SECRET_DETECTED')); return; }
    const res = await act('draft-create', input, r => (r.queued ? '답장 초안을 쓰고 있습니다. 다 쓰면 목록에 섭니다.' : '답장 초안을 썼습니다. 확인해 주세요.'));
    if (!okNow(res, my)) return;
    st.showHidden[input.channel] = false;
    if (UUID.test(res.draft?.id || '')) st.cur[input.channel] = res.draft.id;
    await done?.();
    if (my === gen) changed();
  }
  const close = () => { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); };

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { close(); st.departmentId = departmentId; void load(); changed(); },
    close, reset: close, dispose: close,
    reload: () => load(),
    /* 화면이 보내는 동작. p.act는 'ar-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.departmentId) return false;
      if (!st.snap?.brief?.report && st.briefDraftScope) { st.briefDraftLife = {}; st.briefDraftScope = ''; st.briefCoachConfirm = false; }
      const my = gen, ch = st.tab, onlyMode = Boolean(st.snap?.brief?.only === true || st.briefOnly);
      stash(f);
      if (!st.busy && a.startsWith('ar-') && a !== 'ar-brief-connect' && !a.startsWith('ar-brief-class-') && st.briefConnect) { st.briefConnect = null; briefConnKey = ''; changed(); }
      if (a === 'ar-brief-clear' && !st.busy) { st.briefDisconnect = null; st.briefCoachConfirm = false; st.briefDraftLife.coachConfirm = false; }
      const it = onlyMode ? null : items().find(i => i.id === arg) || null;
      switch (a) {
        case 'ar-tab': if (onlyMode) return true; if (CHANNELS.includes(arg) && arg !== st.tab) { st.tab = arg; st.live = ''; if (!st.busy) { st.confirm = null; st.briefClear = false; st.briefDisconnect = null; st.briefCoachConfirm = false; st.briefDraftLife.coachConfirm = false; } changed(); } return true;
        case 'ar-pick': if (onlyMode) return true; if (it) { st.cur[ch] = arg; st.live = ''; if (!st.busy) st.confirm = null; changed(); } return true;
        case 'ar-next': case 'ar-prev': {
          if (onlyMode) return true;
          const list = items(), cur = pickOf(list), n = list[Math.max(0, Math.min(list.length - 1, list.indexOf(cur) + (a === 'ar-next' ? 1 : -1)))];
          if (n && n.id !== cur?.id) { st.cur[ch] = n.id; st.live = ''; st.focusCurrent = true; changed(); }
          return true;
        }
        case 'ar-hidden': if (onlyMode) return true; st.showHidden[ch] = !st.showHidden[ch]; st.cur[ch] = null; st.live = ''; changed(); return true;
        case 'ar-compose': if (onlyMode) return true; st.compose[ch] = arg === 'open'; st.live = ''; changed(); return true;
        case 'ar-settings': if (onlyMode || st.busy) return true; st.settings = !st.settings; st.briefClear = false; st.briefDisconnect = null;
          // 저장했지만 다시 확인하지 못한 설정은 접었다 펴도 남긴다. 옛 설정이 되살아나 덮어쓰지 않게
          for (const c of CHANNELS) if (!st.unsure[c]) delete st.set[c];
          st.page = {}; st.fieldSeq += 1; st.live = ''; changed(); return true;
        case 'ar-check': if (onlyMode) return true; await act('check-now', { channel: ch }, r => String(r.notice || '확인했습니다.')); return true;
        // 메일 비서 보고 전환과 조회·예약·원문·초안·지우기
        case 'ar-brief-toggle': {
          if (!st.snap?.brief || onlyMode || st.misses > 0) return true;
          const open = st.briefOpen ?? Boolean(st.snap.brief.report);
          st.briefOpen = !open;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
          st.live = '';
          changed();
          return true;
        }
        case 'ar-brief-filter':
          st.briefFilter = arg;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
          st.live = '';
          changed();
          return true;
        case 'ar-brief-pick':
          if (arg) { st.briefId = arg; if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; } st.live = ''; changed(); }
          return true;
        case 'ar-brief-scan': {
          const raw = arg === 'input' ? st.briefQuery : arg;
          const q = String(raw || '').replace(/\s+/g, ' ').trim();
          if (q.length > BRIEF_QUERY_MAX) { tell(`조회 요청은 ${BRIEF_QUERY_MAX}자 안으로 적어 주세요.`); return true; }
          if (q && looksSecret(q)) { tell(briefSayCode('SECRET_DETECTED', 'mail-brief', onlyMode)); return true; }
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
          const res = await act('mail-brief', q ? { query: q } : {}, '메일 보고를 정리했습니다.');
          if (okNow(res, my)) { st.briefOpen = true; st.briefFilter = ''; st.briefId = null; changed(); }
          return true;
        }
        case 'ar-brief-schedule': {
          if (!st.snap?.brief) return true;
          const on = st.snap.brief.on !== true;
          if (onlyMode && on && !normBrief(st.snap.brief)?.connected) return true;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
          await act('mail-brief-schedule', { on }, on ? '솔리오 실행 중 오전 9시와 오후 5시에 정기 보고합니다.' : '정기 보고를 껐습니다.');
          return true;
        }
        case 'ar-brief-connect': {
          if (!onlyMode || st.busy) return true;
          if (arg === 'no') {
            st.briefConnect = null;
            briefConnKey = '';
            st.live = '';
            changed();
            return true;
          }
          const curBrief = normBrief(st.snap?.brief);
          if (arg.startsWith('yes:')) {
            const pid = arg.slice(4);
            if (!pid || pid !== st.briefConnect || !Object.hasOwn(REPLY_SEND_NAMES, pid) || !curBrief) return true;
            const prev = curBrief.providers.find(x => x.id === pid) || null;
            if ((prev && !prev.configured) || !briefNeedsConnAsk(curBrief) || makeBriefConnKey(curBrief) !== briefConnKey) {
              st.briefConnect = null;
              briefConnKey = '';
              changed();
              return true;
            }
            const name = REPLY_SEND_NAMES[pid];
            const isReconnect = Boolean(prev && (prev.connected || prev.reconnect || prev.address));
            await act('ar-brief-connect', { provider: pid }, res => {
              if (isReconnect && res?.preserved !== false && res?.reset !== true) {
                if (!st.snap?.brief?.report) {
                  st.briefId = null;
                  st.briefFilter = '';
                }
                return `${name} 메일함을 다시 연결했습니다. 보고와 일정, 분류, 완료와 발신자 설정을 유지했습니다.`;
              }
              st.briefId = null;
              st.briefFilter = '';
              return `${name} 메일함을 연결했습니다. 이전 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 초기화되었습니다. 새 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`;
            });
            if (my === gen) {
              st.briefConnect = null;
              briefConnKey = '';
              changed();
            }
            return true;
          }
          if (!Object.hasOwn(REPLY_SEND_NAMES, arg) || !curBrief) return true;
          const prev = curBrief.providers.find(x => x.id === arg) || null;
          const name = REPLY_SEND_NAMES[arg];
          if (prev && !prev.configured) {
            st.briefConnect = null;
            briefConnKey = '';
            tell(`${name} 연결 설정이 준비되지 않았습니다.`);
            return true;
          }
          st.briefClear = false;
          st.briefDisconnect = null;
          if (briefNeedsConnAsk(curBrief)) {
            st.briefConnect = arg;
            briefConnKey = makeBriefConnKey(curBrief);
            st.live = '';
            changed();
            return true;
          }
          st.briefConnect = null;
          briefConnKey = '';
          if (prev && (prev.connected || prev.reconnect || prev.address)) {
            await act('ar-brief-connect', { provider: arg }, res => {
              const info = res && typeof res === 'object' && !Array.isArray(res) ? res : null;
              if (info && (info.reset === true || info.preserved === false)) {
                st.briefId = null;
                st.briefFilter = '';
                return `${name} 메일함을 연결했습니다. 이전 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 초기화되었습니다. 새 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`;
              }
              if (info && info.preserved === true) {
                if (!st.snap?.brief?.report) {
                  st.briefId = null;
                  st.briefFilter = '';
                }
                return `${name} 메일함을 다시 연결했습니다. 보고와 일정, 분류, 완료와 발신자 설정을 유지합니다.`;
              }
              return `${name} 메일함을 다시 연결했습니다.`;
            });
            return true;
          }
          const hadSetup = Boolean(curBrief?.report || curBrief?.on);
          await act('ar-brief-connect', { provider: arg }, () => {
            st.briefId = null;
            st.briefFilter = '';
            return hadSetup
              ? '메일함을 연결했습니다. 보고를 다시 조회하고 정기 보고를 다시 설정해 주세요.'
              : `${name} 메일함을 연결했습니다.`;
          });
          return true;
        }
        case 'ar-brief-disconnect': {
          if (!onlyMode) return true;
          if (arg === 'no') {
            if (st.busy) return true;
            st.briefDisconnect = null;
            st.live = '';
            changed();
            return true;
          }
          if (arg.startsWith('ask:')) {
            const pid = arg.slice(4);
            if (st.busy || !Object.hasOwn(REPLY_SEND_NAMES, pid)) return true;
            const target = normBrief(st.snap?.brief)?.providers.find(x => x.id === pid);
            if (!target || (!target.connected && !target.reconnect && !target.address)) return true;
            st.briefClear = false;
            st.briefDisconnect = st.briefDisconnect === pid ? null : pid;
            st.live = '';
            changed();
            return true;
          }
          if (st.busy || !arg.startsWith('yes:')) return true;
          const pid = arg.slice(4);
          if (!pid || pid !== st.briefDisconnect || !Object.hasOwn(REPLY_SEND_NAMES, pid)) return true;
          const target = normBrief(st.snap?.brief)?.providers.find(x => x.id === pid);
          if (!target || (!target.connected && !target.reconnect && !target.address)) return true;
          const res = await act('ar-brief-disconnect', { provider: pid }, `${REPLY_SEND_NAMES[pid]} 연결을 해제했습니다. 저장된 보고서와 정기 보고 예약이 초기화되었습니다. 발신자 설정도 함께 지워졌습니다. 분류 수정도 함께 지워졌습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`);
          if (okNow(res, my)) {
            st.briefDisconnect = null;
            st.briefClear = false;
            st.briefId = null;
            st.briefFilter = '';
            changed();
          }
          return true;
        }
        case 'ar-brief-contact': {
          const targetId = typeof arg === 'string' ? arg.trim() : '';
          if (!targetId) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          const repItems = Array.isArray(curBrief?.report?.items) ? curBrief.report.items : (Array.isArray(st.snap?.brief?.report?.items) ? st.snap.brief.report.items : []);
          const hit = repItems.find(i => i && i.test !== true && String(i.id ?? '').trim() === targetId);
          if (!hit) return true;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; st.briefHold = null; }
          const rootNode = f?.getRootNode?.() || null, chain = [];
          for (let p = f; p; p = p.parentElement) chain.push(p);
          st.briefFilter = '';
          st.briefId = String(hit.id);
          st.live = '';
          changed();
          const fn = typeof focusBriefDetail === 'function' ? focusBriefDetail : typeof focusBriefItem === 'function' ? focusBriefItem : typeof focusBrief === 'function' ? focusBrief : typeof focusDetail === 'function' ? focusDetail : null;
          if (fn) { try { fn.length ? fn(st.briefId) : fn(); } catch { try { fn(f); } catch {} } }
          else {
            const scope = (rootNode && chain.find(p => p.getRootNode?.() === rootNode)) || f?.ownerDocument || globalThis.document || null;
            const det = scope?.querySelector?.('.ar-brief-detail');
            if (det) { if (!det.hasAttribute?.('tabindex')) det.tabIndex = -1; det.focus?.(); det.scrollIntoView?.({ block: 'nearest' }); }
          }
          return true;
        }
        case 'ar-brief-measure':
        case 'ar-brief-measure-clear': {
          if (st.busy) return true;
          const curRep = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief)?.report || st.snap?.brief?.report, rawRep = st.snap?.brief?.report;
          const rawKey = curRep?.localKey ?? rawRep?.localKey, curKey = typeof rawKey === 'string' && /^[0-9a-f]{64}$/.test(rawKey) ? rawKey : '';
          if (!curKey || curRep?.partial || rawRep?.partial || curRep?.evaluation?.partial || rawRep?.evaluation?.partial) return true;
          const rawArg = typeof arg === 'string' ? arg : '';
          if (a === 'ar-brief-measure-clear') {
            if (rawArg.trim() !== curKey) { tell('보고가 갱신되었습니다. 최신 보고에서 다시 시도해 주세요.'); return true; }
            st.briefClear = false; st.briefDisconnect = null;
            await act('mail-brief-measure', { session: curKey, manual: null, assisted: null }, '저장된 실측 시간을 지웠습니다.');
            return true;
          }
          const [reqKey = '', rawM = '', rawA = ''] = rawArg.split('|');
          if (reqKey.trim() !== curKey) { tell('보고가 갱신되었습니다. 최신 보고에서 다시 입력해 주세요.'); return true; }
          const toMin = v => { const s = String(v ?? '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim(), n = /^[0-9]+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 && n <= 1440 ? n : null; };
          const manual = toMin(rawM), assisted = toMin(rawA);
          if (manual === null || assisted === null) { tell('수동 시간과 솔리오 사용 시간을 모두 1분에서 1440분 사이의 정수로 입력해 주세요.'); return true; }
          st.briefClear = false; st.briefDisconnect = null;
          await act('mail-brief-measure', { session: curKey, manual, assisted }, '실측 시간을 저장했습니다.');
          return true;
        }
        case 'ar-brief-open':
          if (arg) { if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; } await act('mail-brief-open', { id: arg }, '메일 원문을 열었습니다.'); }
          return true;
        case 'ar-brief-done':
          if (arg) {
            if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
            const res = await act('mail-brief-done', { id: arg }, '완료로 표시했습니다.');
            if (okNow(res, my)) {
              const cleanId = String(arg).trim();
              if (st.briefDraftLife?.verifyMethods) {
                delete st.briefDraftLife.verifyMethods[arg];
                if (cleanId) delete st.briefDraftLife.verifyMethods[cleanId];
              }
              if (cleanId && typeof st.briefDraftLife?.verifyFocus === 'string' && st.briefDraftLife.verifyFocus.startsWith(`${cleanId}|`)) {
                delete st.briefDraftLife.verifyFocus;
              }
            }
          }
          return true;
        case 'ar-brief-reopen':
          if (arg) {
            if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
            const res = await act('mail-brief-reopen', { id: arg }, '다시 할 일에 넣었습니다.');
            if (okNow(res, my)) {
              const cleanId = String(arg).trim();
              let cleared = false;
              if (st.briefDraftLife?.verifyMethods) {
                if (Object.hasOwn(st.briefDraftLife.verifyMethods, arg)) {
                  delete st.briefDraftLife.verifyMethods[arg];
                  cleared = true;
                }
                if (cleanId && Object.hasOwn(st.briefDraftLife.verifyMethods, cleanId)) {
                  delete st.briefDraftLife.verifyMethods[cleanId];
                  cleared = true;
                }
              }
              if (cleanId && typeof st.briefDraftLife?.verifyFocus === 'string' && st.briefDraftLife.verifyFocus.startsWith(`${cleanId}|`)) {
                delete st.briefDraftLife.verifyFocus;
              }
              if (cleared) changed();
            }
          }
          return true;
        case 'ar-brief-verify-method': {
          if (st.busy) return true;
          const rawArg = typeof arg === 'string' ? arg : '';
          const sep = rawArg.lastIndexOf('|');
          const targetId = (sep >= 0 ? rawArg.slice(0, sep) : '').trim();
          const method = (sep >= 0 ? rawArg.slice(sep + 1) : '').trim();
          if (!targetId || (method !== 'site' && method !== 'app' && method !== 'phone' && method !== 'elsewhere')) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          const rawLocalKey = curBrief?.report?.localKey !== undefined ? curBrief.report.localKey : st.snap?.brief?.report?.localKey;
          const sessionKey = typeof rawLocalKey === 'string' ? rawLocalKey : '';
          if (!st.briefDraftLife || typeof st.briefDraftLife !== 'object') st.briefDraftLife = {};
          if (!st.briefDraftLife.verifyMethods || typeof st.briefDraftLife.verifyMethods !== 'object') st.briefDraftLife.verifyMethods = {};
          st.briefDraftLife.verifyMethods[targetId] = { session: sessionKey, method };
          st.briefDraftLife.verifyFocus = `${targetId}|${method}`;
          st.briefClear = false;
          st.briefDisconnect = null;
          st.live = '';
          changed();
          return true;
        }
        case 'ar-brief-verified': {
          if (st.busy) return true;
          const methodNames = { site: '사이트', app: '앱', phone: '전화', elsewhere: '기타' };
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          const rawLocalKey = curBrief?.report?.localKey !== undefined ? curBrief.report.localKey : st.snap?.brief?.report?.localKey;
          const sessionKey = typeof rawLocalKey === 'string' ? rawLocalKey : '';
          const rawArg = typeof arg === 'string' ? arg : '';
          const sep = rawArg.lastIndexOf('|');
          const targetId = (sep >= 0 ? rawArg.slice(0, sep) : rawArg).trim();
          let method = (sep >= 0 ? rawArg.slice(sep + 1) : '').trim();
          if (!method && targetId) {
            const saved = st.briefDraftLife?.verifyMethods?.[targetId];
            if (saved && typeof saved === 'object' && (!sessionKey || !saved.session || saved.session === sessionKey)) method = String(saved.method || '');
          }
          if (!targetId || !Object.hasOwn(methodNames, method)) {
            if (targetId) tell('외부에서 처리한 방법을 먼저 선택해 주세요.');
            return true;
          }
          st.briefClear = false;
          st.briefDisconnect = null;
          const res = await act(
            'mail-brief-verified',
            { session: rawLocalKey, id: targetId, method },
            r => r?.ok === true ? `${methodNames[method]} 처리 기록과 함께 완료로 표시했습니다.` : (briefSayCode(r?.code, 'mail-brief-verified', onlyMode) || '완료 기록을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.')
          );
          if (okNow(res, my)) {
            if (st.briefDraftLife?.verifyMethods) delete st.briefDraftLife.verifyMethods[targetId];
            if (typeof st.briefDraftLife?.verifyFocus === 'string' && st.briefDraftLife.verifyFocus.startsWith(`${targetId}|`)) {
              delete st.briefDraftLife.verifyFocus;
            }
          } else if (my === gen && res && res.ok !== true && !st.live) {
            tell('완료 기록을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
          }
          return true;
        }
        case 'ar-brief-coach': {
          if (st.busy || (arg !== 'on' && arg !== 'off' && arg !== 'confirm' && arg !== 'cancel')) return true;
          if (arg === 'off') {
            if (!st.briefCoachConfirm) {
              st.briefCoachConfirm = true;
              st.briefDraftLife.coachConfirm = true;
              st.briefClear = false;
              st.briefDisconnect = null;
              st.briefConnect = null;
              briefConnKey = '';
              changed();
            }
            return true;
          }
          if (arg === 'cancel') {
            if (st.briefCoachConfirm) {
              st.briefCoachConfirm = false;
              st.briefDraftLife.coachConfirm = false;
              changed();
            }
            return true;
          }
          if (arg === 'confirm' && !st.briefCoachConfirm) return true;
          const nextOn = arg === 'on';
          st.briefCoachConfirm = false;
          st.briefDraftLife.coachConfirm = false;
          st.briefClear = false;
          st.briefDisconnect = null;
          st.briefConnect = null;
          briefConnKey = '';
          await act(
            'mail-brief-coach',
            { on: nextOn },
            nextOn ? '내 답장 방식 배우기를 켰습니다.' : '내 답장 방식을 끄고 초기화했습니다.'
          );
          return true;
        }
        case 'ar-brief-delegate': {
          if (st.busy) return true;
          const rawTargetArg = typeof arg === 'string' ? arg : '';
          const sep = rawTargetArg.indexOf(':');
          if (sep <= 0) return true;
          const target = rawTargetArg.slice(0, sep);
          const id = rawTargetArg.slice(sep + 1);
          if ((target !== 'quote' && target !== 'order') || !id.trim()) return true;
          const repItems = st.snap?.brief?.report?.items;
          const briefItem = Array.isArray(repItems) ? repItems.find(x => x && String(x.id ?? '') === id) : null;
          if (briefItem && Array.isArray(briefItem.targets) && !briefItem.targets.includes(target)) return true;
          st.briefCoachConfirm = false;
          st.briefDraftLife.coachConfirm = false;
          st.briefClear = false;
          st.briefDisconnect = null;
          st.briefConnect = null;
          briefConnKey = '';
          const who = target === 'quote' ? '견적 비서' : '주문 비서';
          await act(
            'mail-brief-delegate',
            { id, target },
            `${who} 검토 결과를 표시했습니다. 생성 결과는 암호화된 보고에 남지만 화면에서 사용자가 편집한 글은 저장되지 않습니다. 자동 등록이나 발송은 하지 않습니다.`
          );
          return true;
        }
        case 'ar-brief-today': {
          const targetId = typeof arg === 'string' ? arg.trim() : '';
          if (!targetId) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          const fups = Array.isArray(curBrief?.report?.followups) ? curBrief.report.followups : [];
          if (!fups.some(f => f && !f.done && f.id === targetId)) return true;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; st.briefHold = null; }
          st.briefFilter = '치프 할 일';
          st.briefId = targetId;
          changed();
          return true;
        }
        case 'ar-brief-deadline':
        case 'ar-brief-remind':
        case 'ar-brief-reset-deadline':
        case 'ar-brief-cancel-remind': {
          if (st.busy || st.briefDisconnect || st.briefConnect || briefFollowupUnreadable()) return true;
          if (globalThis.navigator?.onLine === false) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          if (!curBrief || curBrief.offline === true || st.snap?.brief?.offline === true) return true;
          const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
          const hasReconnect = Boolean(curBrief.reconnect || st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
          const isDisconnected = onlyMode
            ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
            : (st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
          if (isDisconnected || hasReconnect) return true;
          const isClearAct = a === 'ar-brief-reset-deadline' || a === 'ar-brief-cancel-remind';
          const rawArg = typeof arg === 'string' ? arg : '';
          const sep = rawArg.lastIndexOf('|');
          const targetId = (sep >= 0 ? rawArg.slice(0, sep) : (isClearAct ? rawArg : '')).trim();
          const date = isClearAct ? '' : (sep >= 0 ? rawArg.slice(sep + 1).trim() : '');
          if (!targetId || (!isClearAct && !isBriefIsoDay(date))) return true;
          const fups = Array.isArray(curBrief.report?.followups) ? curBrief.report.followups : [];
          const matched = fups.filter(f => f && !f.done && f.id === targetId);
          if (matched.length !== 1) return true;
          const target = matched[0];
          if (!target.planning || typeof target.planning !== 'object') return true;
          if (a === 'ar-brief-reset-deadline' && target.planning.manual !== true) return true;
          if (a === 'ar-brief-cancel-remind' && !target.planning.wake) return true;
          const connSig = briefConnSig(st.snap?.brief);
          if (a === 'ar-brief-remind') {
            const today = isBriefIsoDay(target.planning.today) ? target.planning.today : '';
            if (!today || date <= today) {
              st.briefClear = false;
              st.briefId = targetId;
              st.briefHold = { dept: st.departmentId, conn: connSig, id: targetId, act: a, date, snap: st.snap, busy: false };
              tell('다시 알림은 내일부터 예약할 수 있습니다. 마감 알림은 유지됩니다.');
              return true;
            }
          }
          st.briefClear = false;
          st.briefId = targetId;
          st.briefHold = { dept: st.departmentId, conn: connSig, id: targetId, act: a, date: isClearAct ? '' : date, snap: st.snap, busy: true };
          const field = (a === 'ar-brief-deadline' || a === 'ar-brief-reset-deadline') ? 'due' : 'wake';
          await act('mail-brief-plan', { id: targetId, field, date }, () => {
            const isOn = normBrief(st.snap?.brief)?.on === true;
            const offNote = !isOn && date ? ' 정기 보고가 켜져야 알림이 표시됩니다.' : '';
            if (a === 'ar-brief-deadline') return '마감일을 변경했습니다.' + offNote;
            if (a === 'ar-brief-remind') return '다시 알림을 예약했습니다.' + offNote;
            if (a === 'ar-brief-reset-deadline') return '원래 마감으로 되돌렸습니다.';
            return '다시 알림을 해제했습니다.';
          });
          return true;
        }
        case 'ar-brief-skip': {
          const targetId = typeof arg === 'string' ? arg.trim() : '';
          if (!targetId || st.busy || st.briefDisconnect || st.briefConnect || briefFollowupUnreadable()) return true;
          if (globalThis.navigator?.onLine === false) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          if (!curBrief || curBrief.offline === true || st.snap?.brief?.offline === true) return true;
          const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
          const hasReconnect = Boolean(curBrief.reconnect || st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
          const isDisconnected = onlyMode
            ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
            : (st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
          if (isDisconnected || hasReconnect) return true;
          const fups = Array.isArray(curBrief.report?.followups) ? curBrief.report.followups : [];
          const matched = fups.filter(f => f && !f.done && f.id === targetId);
          if (matched.length !== 1) return true;
          const comp = matched[0].completion;
          if (!comp || typeof comp !== 'object' || !BRIEF_RESTORE_UUID_RE.test(String(comp.token || ''))) return true;
          st.briefClear = false;
          st.briefId = targetId;
          st.briefHold = { dept: st.departmentId, conn: briefConnSig(st.snap?.brief), id: targetId, act: 'ar-brief-skip', date: '', snap: st.snap, busy: true };
          await act('mail-brief-skip', { id: targetId, token: comp.token }, '완료 제안을 닫았습니다.');
          return true;
        }
        case 'ar-brief-high':
        case 'ar-brief-low':
        case 'ar-brief-normal': {
          if (st.busy) return true;
          if (!arg || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(st.briefFilter)) return true;
          const bRep = normBrief(st.snap?.brief)?.report;
          if (bRep?.items?.some(i => i.id === arg && i.status.trim() === '시험 메일')) return true;
          if (bRep?.items?.some(i => Boolean(i.preference)) && bRep?.items?.some(i => i.id === arg && !i.preference)) return true;
          if (bRep?.followups?.some(f => f.id === arg) && !bRep?.items?.some(i => i.id === arg && i.status.trim() !== '시험 메일')) return true;
          if (!st.busy) { st.briefClear = false; st.briefDisconnect = null; }
          const level = a === 'ar-brief-high' ? 'high' : a === 'ar-brief-low' ? 'low' : 'normal';
          if (!st.busy) st.briefId = arg;
          await act('mail-brief-priority', { id: arg, level }, '');
          return true;
        }
        case 'ar-brief-restore': {
          if (st.busy || st.briefDisconnect || st.briefConnect || briefUnreadable()) return true;
          if (typeof arg !== 'string' || !BRIEF_RESTORE_UUID_RE.test(arg)) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          if (!curBrief) return true;
          const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
          const hasReconnect = Boolean(curBrief.reconnect || st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
          const isDisconnected = onlyMode
            ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
            : (st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
          if (isDisconnected || hasReconnect) return true;
          const bRep = curBrief.report;
          if (!bRep || bRep.partial || bRep.grouped) return true;
          const restorable = Array.isArray(bRep.restorable) ? bRep.restorable : [];
          if (!restorable.some(r => r && r.id === arg)) return true;
          st.briefClear = false;
          const matchBriefFilter = (item, flt) => {
            if (!flt) return true;
            const primary = String(item?.status || '참고').trim() || '참고';
            return primary === flt || (Array.isArray(item?.tags) && item.tags.some(t => String(t || '').trim() === flt));
          };
          await act('mail-brief-classify', { id: arg, value: 'auto' }, () => {
            const nextRep = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief)?.report;
            const nextItems = Array.isArray(nextRep?.items)
              ? nextRep.items.filter(i => String(i?.status || '').trim() !== '시험 메일')
              : [];
            const sameId = nextItems.filter(i => i?.id === arg);
            const found = sameId.length === 1 ? sameId[0] : null;
            if (found) {
              st.briefId = found.id;
              if (
                ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(st.briefFilter) ||
                (st.briefFilter && !matchBriefFilter(found, st.briefFilter))
              ) {
                const nextPrimary = String(found.status || '참고').trim() || '참고';
                st.briefFilter = VALID_BRIEF_STATUS_FILTERS.has(nextPrimary) && nextItems.some(i => matchBriefFilter(i, nextPrimary))
                  ? nextPrimary
                  : '';
              }
              return '자동 판단으로 복원했습니다.';
            }
            st.briefId = null;
            if (
              st.briefFilter &&
              !['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(st.briefFilter) &&
              nextItems.length &&
              !nextItems.some(i => matchBriefFilter(i, st.briefFilter))
            ) {
              st.briefFilter = '';
            }
            return '자동 판단으로 복원했습니다. 같은 대화의 대표 메일이 바뀌어 현재 목록에는 표시되지 않습니다.';
          });
          return true;
        }
        case 'ar-brief-class-auto':
        case 'ar-brief-class-reply':
        case 'ar-brief-class-direct':
        case 'ar-brief-class-note': {
          if (st.busy || st.briefDisconnect || st.briefConnect || briefUnreadable()) return true;
          if (!arg || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(st.briefFilter)) return true;
          const curBrief = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief);
          if (!curBrief) return true;
          const providers = Array.isArray(curBrief.providers) ? curBrief.providers : [];
          const hasReconnect = Boolean(curBrief.reconnect || st.snap?.brief?.reconnect) || providers.some(p => p.reconnect);
          const isDisconnected = onlyMode
            ? !(providers.length ? providers.some(p => p.connected && !p.reconnect) : Boolean(curBrief.connected))
            : (st.snap?.brief?.connected === false || (providers.length > 0 && !providers.some(p => p.connected && !p.reconnect)));
          if (isDisconnected || hasReconnect) return true;
          const bRep = curBrief.report;
          const prevAll = Array.isArray(bRep?.items) ? bRep.items : [];
          const matchedTargets = prevAll.filter(i => i?.id === arg && String(i?.status || '').trim() !== '시험 메일');
          const target = matchedTargets.length === 1 ? matchedTargets[0] : null;
          if (!target || String(target.status || '').trim() === '시험 메일' || target.done === true || String(target.status || '').trim() === '완료한 일') return true;
          if (!VALID_BRIEF_CORRECTIONS.has(target.correction)) return true;
          if (bRep?.followups?.some(f => f.id === arg) && !prevAll.some(i => i.id === arg && String(i.status || '').trim() !== '시험 메일')) return true;
          st.briefClear = false;
          const matchBriefFilter = (item, flt) => {
            if (!flt) return true;
            const primary = String(item?.status || '참고').trim() || '참고';
            return primary === flt || (Array.isArray(item?.tags) && item.tags.some(t => String(t || '').trim() === flt));
          };
          st.briefId = arg;
          const value = a === 'ar-brief-class-reply' ? 'reply'
            : a === 'ar-brief-class-direct' ? 'direct'
            : a === 'ar-brief-class-note' ? 'note'
            : 'auto';
          await act('mail-brief-classify', { id: arg, value }, () => {
            const nextRep = keepBriefExtras(normBrief(st.snap?.brief), st.snap?.brief)?.report;
            const nextItems = Array.isArray(nextRep?.items)
              ? nextRep.items.filter(i => String(i?.status || '').trim() !== '시험 메일')
              : [];
            const sameId = nextItems.filter(i => i?.id === arg);
            const found = sameId.length === 1 ? sameId[0] : null;
            if (found) {
              st.briefId = found.id;
              if (st.briefFilter && !matchBriefFilter(found, st.briefFilter)) {
                const nextPrimary = String(found.status || '참고').trim() || '참고';
                st.briefFilter = VALID_BRIEF_STATUS_FILTERS.has(nextPrimary) && nextItems.some(i => matchBriefFilter(i, nextPrimary))
                  ? nextPrimary
                  : '';
              }
              return '선택한 원문의 분류를 저장했습니다.';
            }
            st.briefId = null;
            if (st.briefFilter && nextItems.length && !nextItems.some(i => matchBriefFilter(i, st.briefFilter))) {
              st.briefFilter = '';
            }
            const canRestore = Array.isArray(nextRep?.restorable) && nextRep.restorable.some(r => r && r.id === arg);
            return canRestore
              ? '선택한 원문의 분류를 저장했습니다. 같은 대화의 대표 원문이 바뀌어 이 메일은 현재 목록에서 빠졌습니다. 목록 위에서 자동 판단으로 되돌릴 수 있습니다.'
              : '선택한 원문의 분류를 저장했습니다. 같은 대화의 대표 원문이 바뀌어 이 메일은 현재 목록에서 빠졌습니다.';
          });
          return true;
        }
        case 'ar-brief-draft': {
          if (!arg || onlyMode || ['치프 할 일', '영업 비서', '후속 연락', '완료한 일', '시험 메일'].includes(st.briefFilter)) return true;
          const bRep = normBrief(st.snap?.brief)?.report;
          if (bRep?.items?.some(i => i.id === arg && i.status.trim() === '시험 메일')) return true;
          if (bRep?.followups?.some(f => f.id === arg) && !bRep?.items?.some(i => i.id === arg && i.status.trim() !== '시험 메일')) return true;
          const res = await act('mail-brief-draft', { id: arg }, r => (
            r.duplicate ? '이미 만든 답장 초안을 열었습니다. 내용을 확인해 주세요.'
            : r.queued ? '답장 초안 작성을 요청했습니다. 완료되면 초안 목록에 추가됩니다.'
            : '답장 초안을 작성했습니다. 내용을 확인해 주세요.'
          ));
          const draftId = res?.draft?.id ? String(res.draft.id) : '';
          if (my === gen && draftId && (res?.ok === true || res?.code === 'DUPLICATE')) {
            st.tab = 'mail';
            st.settings = false;
            st.showHidden.mail = false;
            st.cur.mail = draftId;
            st.briefOpen = false;
            st.briefClear = false;
            changed();
          }
          return true;
        }
        case 'ar-brief-clear': {
          if (arg === 'ask') { if (!st.busy) { st.briefClear = true; st.live = ''; changed(); } return true; }
          if (arg === 'no') { if (!st.busy) { st.briefClear = false; st.live = ''; changed(); } return true; }
          if (arg === 'yes') {
            const res = await act('mail-brief-clear', {}, '저장한 보고와 정기 보고 설정을 지웠습니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워졌습니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.');
            if (okNow(res, my)) { st.briefClear = false; st.briefOpen = null; st.briefId = null; st.briefFilter = ''; changed(); }
          }
          return true;
        }
        // 새 글 붙여 넣기
        case 'ar-create': {
          const v = st.form[ch], sender = String(v.sender || '').trim(), incoming = String(v.incoming || '').replace(/\r\n?/g, '\n').trim(), subject = ch === 'mail' ? String(v.subject || '').trim() : '';
          if (!sender) { tell(ch === 'mail' ? '보낸 사람을 적어 주세요.' : '댓글 작성자를 적어 주세요.'); return true; }
          if (!incoming) { tell('받은 글을 붙여 넣어 주세요.'); return true; }
          const input = { channel: ch, sender, incomingText: incoming, ...(subject ? { subject } : {}), ...(ch === 'sns' && UUID.test(v.page || '') ? { pageId: v.page } : {}) };
          // 보낸 때와 같은 칸만 비운다. 그사이 새로 적은 글이 있으면 펼친 채 둔다
          const was = { ...v };
          await create(input, my, () => {
            const done = FORM.filter(k => (st.form[ch][k] || '') === (was[k] || ''));
            for (const k of done) delete st.form[ch][k];
            if (done.length === FORM.length) st.compose[ch] = false;
            clearFields(done.map(k => `ar-${k}-${ch}`));
          });
          return true;
        }
        // 쓰지 못한 초안을 같은 글로 다시 쓰고 옛 줄은 뺀다
        case 'ar-retry':
          if (it?.status === 'failed') await create({ channel: ch, sender: retrySender(it), incomingText: it.incoming, ...(it.subject && ch === 'mail' ? { subject: it.subject } : {}), ...(UUID.test(it.pageId) ? { pageId: it.pageId } : {}) }, my,
            () => act('draft-remove', { draftId: it.id }, '답장 초안을 다시 씁니다.'));
          return true;
        // 초안
        case 'ar-save': if (it) { if (!dirty(it) && !looksSecret(textOf(it))) tell('바뀐 글이 없습니다.'); else await saved(it, my, '초안을 저장했습니다.'); } return true;
        case 'ar-copy': {
          if (!it) return true;
          if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
          const text = textOf(it);
          if (looksSecret(text)) { tell(REPLY_SECRET); return true; }
          if (!text.trim()) { tell('답장 글을 적어 주세요.'); return true; }
          st.busy = 'copy'; changed();
          const ok = await copy(text);
          unlock('copy', my);
          if (my === gen) tell(ok ? '답장을 복사했습니다. 붙여 넣어 보낸 뒤 보냄으로 표시해 주세요.' : '복사하지 못했습니다. 답장 글을 직접 골라 복사해 주세요.');
          return true;
        }
        case 'ar-mail': {
          // 공식 메일로 보내는 중이거나 보냈는지 모르는 답장은 메일 앱으로 넘기지 않는다(같은 답장이 두 번 나갈 수 있다)
          if (it?.sending || it?.uncertain) { tell(replyCodeSay(it.sending ? 'MAIL_SEND_IN_PROGRESS' : 'MAIL_SEND_UNCERTAIN')); return true; }
          if (!it?.mailto || st.busy) return true;
          // 저장, 복사, 메일 앱 열기를 한 잠금으로 묶는다. 사이에 같은 초안이 다시 저장되면 복사한 글과 메일 앱의 글이 어긋난다
          const lock = 'draft-mailto';
          st.busy = lock; changed();
          const fresh = await verified(it, my), now = fresh && !fresh.sending && !fresh.uncertain ? await saved(fresh, my, '', lock) : null;
          if (fresh && (fresh.sending || fresh.uncertain) && my === gen) { unlock(lock, my); tell(replyCodeSay(fresh.sending ? 'MAIL_SEND_IN_PROGRESS' : 'MAIL_SEND_UNCERTAIN')); return true; }
          if (!now?.mailto || my !== gen) { unlock(lock, my); return true; }
          // 본체가 지금 로그인을 확인하고 메일 앱을 연다. 거절되면(세대가 오른다) 고객에게 보낼 글을 복사하지 않는다
          const res = await act('draft-mailto', { draftId: now.id }, '', lock);
          if (my !== gen || !res || refused(res)) { unlock(lock, my); return true; }
          // 본체가 보내는 중 · 보냈는지 모름이라 열지 않았으면 복사도 하지 않고 까닭만 알린다
          if (['MAIL_SEND_IN_PROGRESS', 'MAIL_SEND_UNCERTAIN'].includes(res.code)) { unlock(lock, my); if (my === gen) tell(replyCodeSay(res.code)); return true; }
          // 메일 앱이 열리지 않거나 본문이 길어 빠져도 붙여 넣을 수 있게 복사해 둔다. 본체의 답을 받지 못했으면 로그인을 확인하지 못한 것이라 복사하지 않는다
          const ok = res.ok === true || !!res.code ? await copy(now.reply) : false;
          unlock(lock, my);
          if (my !== gen) return true;
          if (res.ok === true) {
            const first = res.body === false ? '답장이 길어 메일 앱에는 받는 사람과 제목만 넘겼습니다.' : '메일 앱에 답장을 넘겼습니다.';
            tell(`${first} ${ok ? '답장도 복사해 두었으니 메일 앱이 열리지 않거나 내용이 비어 있으면 붙여 넣어 주세요.' : '메일 앱이 열리지 않거나 내용이 비어 있으면 답장 글을 직접 골라 복사해 주세요.'}`);
          } else {
            const why = replyCodeSay(['NO_ADDRESS', 'NOT_FOUND', 'NOT_READY', 'BROKEN'].includes(res.code) ? res.code : 'OPEN_FAILED');
            tell(`${why} ${ok ? '답장은 복사해 두었으니 쓰시는 메일에 붙여 넣어 주세요.' : '답장 글을 직접 골라 복사해 주세요.'}`);
          }
          return true;
        }
        case 'ar-sent': case 'ar-ok': {
          if (!it || st.busy || !['pending', 'approved'].includes(it.status)) return true;
          if (it.uncertain || it.sending) { tell(replyCodeSay(it.sending ? 'MAIL_SEND_IN_PROGRESS' : 'MAIL_SEND_UNCERTAIN')); return true; }
          const lock = 'draft-status';
          st.busy = lock; changed();
          const fresh = await verified(it, my), now = fresh && ['pending', 'approved'].includes(fresh.status) ? await saved(fresh, my, '', lock) : null;
          if (now && my === gen) await act('draft-status', { draftId: it.id, status: a === 'ar-sent' ? 'sent' : 'approved' }, a === 'ar-sent' ? '보냄으로 표시했습니다.' : '확인함으로 표시했습니다.', lock);
          unlock(lock, my);
          return true;
        }
        // 공식 메일 발송 연결과 해제. 설정이 없는 PC에서는 본체에 묻지 않고 안내만 한다
        case 'ar-send-connect': {
          if (!Object.hasOwn(REPLY_SEND_NAMES, arg)) return true;
          if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
          const ms = replyMailSend(st.snap), name = REPLY_SEND_NAMES[arg];
          if (!ms) { tell(replyCodeSay('NOT_AVAILABLE')); return true; }
          if (!ms.configured[arg]) { tell(replySendSetup(name)); return true; }
          await act('channel-connect', { channelId: 'mail', provider: arg }, `${name} 공식 발송을 연결했습니다. 확인함으로 둔 메일 답장을 공식 메일로 보낼 수 있습니다.`);
          return true;
        }
        case 'ar-send-disconnect': {
          if (!Object.hasOwn(REPLY_SEND_NAMES, arg)) return true;
          if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
          // 해제하면 그 계정으로 고정한 확인 창은 닫는다(본체는 진행 중인 발송도 바로 멈춘다)
          if (st.confirm?.provider === arg) st.confirm = null;
          const res = await act('channel-disconnect', { channelId: 'mail', provider: arg }, r => replyDisconnectSay(arg, r.providerRevoked === true, r.readKept === true));
          if (okNow(res, my)) { st.confirm = null; changed(); }
          return true;
        }
        // 보내기: 처음 누르면 받는 사람을 다시 보이고 확인을 받는다
        case 'ar-send': {
          if (!it || st.busy) return true;
          const why = sendProblem(it);
          if (why) { tell(why); return true; }
          // 확인 창의 값을 고정한다. 이 뒤로는 다른 방에서 연결이 바뀌어도 이 계정 · 이 글로만 보내고, 다르면 보내지 않는다
          const v = sendValues(it), from = sendAccount(it);
          st.confirm = Object.freeze({ draftId: it.id, provider: from.provider, name: from.name, fromAddress: from.address, to: v.to, subject: v.subject, approvalHash: it.approvalHash,
            summary: [...it.reply.replace(/\s+/g, ' ').trim()].slice(0, 80).join('') });
          tell(`${from.name} (${from.address}) 계정에서 ${v.to} 주소로 공식 메일을 보냅니다. 보낸 뒤에는 되돌릴 수 없으니 내용을 확인하고 보내기 확인을 눌러 주세요.`);
          return true;
        }
        case 'ar-send-cancel': if (st.confirm && !st.busy) { st.confirm = null; tell('보내기를 멈췄습니다.'); } return true;
        case 'ar-send-confirm': {
          const pinned = st.confirm;
          if (!it || st.busy || pinned?.draftId !== it.id) return true;
          const lock = 'draft-send';
          st.busy = lock; changed();
          // 옛 판을 보고 있으면 저장된 글을 다시 읽고, 그 글로 다시 확인한다
          const fresh = await verified(it, my);
          if (my !== gen) return true;
          let why = fresh ? sendProblem(fresh) : 'stop';
          // 확인 창을 연 뒤 글이나 보내는 계정이 바뀌었으면 보내지 않는다
          if (!why && fresh.approvalHash !== pinned.approvalHash) why = replyCodeSay('MAIL_DRAFT_CHANGED');
          if (!why && !(replyMailSend(st.snap)?.usable || []).some(c => c.provider === pinned.provider && c.address.toLowerCase() === pinned.fromAddress.toLowerCase())) why = replyCodeSay('MAIL_SENDER_CHANGED');
          if (why) { st.confirm = null; unlock(lock, my); if (why !== 'stop') tell(why); return true; }
          const res = await act('draft-send', { draftId: fresh.id, to: pinned.to, subject: pinned.subject, provider: pinned.provider, fromAddress: pinned.fromAddress, approvalHash: pinned.approvalHash, confirm: true },
            `${pinned.name} (${pinned.fromAddress}) 계정에서 ${pinned.to} 주소로 공식 메일을 보냈습니다.`, lock);
          if (my !== gen) return true;
          st.confirm = null;
          // 연결이 끊긴 답(MAIL_RECONNECT)의 다시 연결 표시는 act가 다시 읽기 앞뒤로 맡는다(4차 P2-1: 성공한 다시 읽기 뒤에는 다시 얹지 않는다)
          if (okNow(res, my)) { st.send.delete(fresh.id); st.via.delete(fresh.id); }
          unlock(lock, my);
          return true;
        }
        // 보냈는지 모르는 답장의 정리. 손님이 보낸편지함을 확인한 뒤 고른다
        case 'ar-uncertain-sent': case 'ar-uncertain-reopen': {
          if (!it?.uncertain || st.busy) return true;
          const sent = a === 'ar-uncertain-sent';
          await act('draft-resolve-uncertain', { draftId: it.id, resolution: sent ? 'mark-sent' : 'reopen-approved' },
            sent ? '보낸 답장으로 기록했습니다.' : '보내지 않은 것으로 정리했습니다. 확인함 상태로 돌아왔으니 다시 보낼 수 있습니다.');
          return true;
        }
        case 'ar-hide':
          if (it && it.status !== 'dismissed') {
            const res = await act('draft-status', { draftId: it.id, status: 'dismissed' }, '숨겼습니다. 목록 아래 숨긴 글 보기에서 다시 꺼낼 수 있습니다.');
            if (okNow(res, my)) { st.hidFrom.set(it.id, it.status); if (st.cur[ch] === it.id) st.cur[ch] = null; changed(); }
          }
          return true;
        // 다시 꺼내기: 본체가 숨기기 전 상태(prevStatus)를 주면 그 상태로 돌린다. 주지 않거나 본체가 그 길을 거절하면
        // 보낸 글은 보냄으로, 이 화면에서 확인함이던 글은 확인함으로, 답장이 없는 글은 쓰지 못함으로, 나머지는 같은 글을 다시 저장해(draft-edit) 확인 대기로 돌린다
        case 'ar-unhide':
          if (it?.status === 'dismissed') {
            const lock = 'draft-status', say = { sent: '보냄으로 표시한 글을 다시 꺼냈습니다.', approved: '확인한 글을 다시 꺼냈습니다.', pending: '확인을 기다리는 글로 다시 꺼냈습니다.', failed: '쓰지 못한 글을 다시 꺼냈습니다. 다시 쓰기를 누르면 답장 초안을 씁니다.' };
            if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
            st.busy = lock; changed();
            const back = it.wasSent ? 'sent' : !it.reply ? 'failed' : st.hidFrom.get(it.id) === 'approved' ? 'approved' : 'pending';
            const move = to => act('draft-status', { draftId: it.id, status: to }, say[to], lock);
            const edit = () => act('draft-edit', { draftId: it.id, replyText: it.reply }, say.pending, lock);
            let res = it.prevStatus ? await move(it.prevStatus) : null;
            // 답이 끊긴 것은 이미 옮겨졌을 수 있다. 그 길을 모르거나 받지 않는다고 답했을 때만 다른 길을 쓴다
            const denied = res && res.ok === false && ['VALUE', 'INVALID_TRANSITION', 'NOT_READY'].includes(res.code);
            if (my === gen && (!it.prevStatus || denied)) {
              if (back === 'pending') res = await edit();
              else if (back !== it.prevStatus) res = await move(back);
            }
            unlock(lock, my);
            if (okNow(res, my)) { st.hidFrom.delete(it.id); st.showHidden[ch] = false; st.cur[ch] = it.id; changed(); }
          }
          return true;
        case 'ar-remove':
          if (it?.status === 'dismissed') { const res = await act('draft-remove', { draftId: it.id }, '지웠습니다.'); if (okNow(res, my)) { st.edits.delete(it.id); changed(); } }
          return true;
        // 설정
        case 'ar-on': setting(ch).on = arg === 'on'; changed(); return true;
        case 'ar-every': if (['60', '30', '180', 'custom'].includes(arg)) { setting(ch).every = arg; changed(); } return true;
        case 'ar-tone': if (replyTones(st.snap).some(t => t.id === arg)) { setting(ch).tone = arg; changed(); } return true;
        case 'ar-rule-add': {
          const s = setting(ch), r = s.rule.trim();
          if (!r) { tell('지킬 점을 적어 주세요.'); return true; }
          if (s.rules.length >= REPLY_LIMIT.rules) { tell('지킬 점은 열 줄까지 넣을 수 있습니다.'); return true; }
          if (replyCount(r) > REPLY_LIMIT.rule) { tell('지킬 점 한 줄은 160자까지 쓸 수 있습니다.'); return true; }
          if (looksSecret(r)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          if (!s.rules.includes(r)) s.rules.push(r);
          s.rule = ''; clearFields([`ar-rule-${ch}`]);
          tell('줄을 더했습니다. 저장을 누르면 적용됩니다.');
          return true;
        }
        case 'ar-rule-remove': { const s = setting(ch), i = Number(arg); if (Number.isInteger(i) && i >= 0 && i < s.rules.length) { s.rules.splice(i, 1); tell('줄을 뺐습니다. 저장을 누르면 적용됩니다.'); } return true; }
        case 'ar-set-save': {
          const s = setting(ch), n = s.every === 'custom' ? (/^\d{1,4}$/.test(s.minutes.trim()) ? Number(s.minutes) : 0) : Number(s.every);
          if (!(n >= REPLY_LIMIT.min && n <= REPLY_LIMIT.max)) { tell('확인 주기는 15분에서 1440분 사이로 적어 주세요.'); return true; }
          if (s.rule.trim()) { tell('적던 줄이 있습니다. 줄 더하기를 누르거나 지운 뒤 저장해 주세요.'); return true; }
          if ([s.signature, ...s.rules].some(looksSecret)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          const sent = JSON.stringify(s);
          const long = replyTooLong([...(ch === 'mail' ? [[s.signature.trim(), 'signature', '끝맺음 서명은']] : []), ...s.rules.map(r => [r, 'rule', '지킬 점 한 줄은'])]);
          if (long) { tell(long); return true; }
          const args = { on: s.on, intervalMinutes: n, tone: s.tone, ...(ch === 'mail' ? { signature: s.signature.trim() } : {}), rules: [...s.rules] };
          const res = await act(ch === 'mail' ? 'mail-settings' : 'sns-settings', args, '설정을 저장했습니다. 다음 초안부터 따릅니다.');
          if (!okNow(res, my)) return true;
          // 답을 기다리는 동안 바꾼 값이 있거나 저장한 값을 다시 읽지 못했으면 고른 값을 지킨다
          const stored = sameSetting(args, st.snap?.list?.[ch] || {});
          if (!stored) st.unsure[ch] = { ...args, draft: sent }; else delete st.unsure[ch];
          if (st.set[ch] === s && JSON.stringify(s) !== sent) tell('설정을 저장했습니다. 그사이 바꾼 값은 남겨 두었으니 다시 저장해 주세요.');
          else if (!stored) tell('설정을 저장했지만 다시 확인하지 못했습니다. 적은 값은 남겨 두었습니다.');
          else if (st.set[ch] === s) delete st.set[ch];
          changed();
          return true;
        }
        case 'ar-page-add': {
          const platform = st.page.platform || 'instagram', label = String(st.page.label || '').trim(), handle = String(st.page.handle || '').trim();
          if (!label || !handle) { tell('페이지 이름과 계정을 모두 적어 주세요.'); return true; }
          if (!REPLY_PLATFORMS.some(([k]) => k === platform)) return true;
          const long = replyTooLong([[label, 'label', '페이지 이름은'], [handle, 'handle', '계정은']]);
          if (long) { tell(long); return true; }
          if (looksSecret(label) || looksSecret(handle)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          const res = await act('sns-page-add', { platform, label, handle }, '페이지를 등록했습니다.');
          if (okNow(res, my)) {
            // 기다리는 동안 새로 적은 칸은 지우지 않는다
            const done = [['label', label], ['handle', handle]].filter(([k, v]) => String(st.page[k] || '').trim() === v).map(([k]) => k);
            for (const k of done) delete st.page[k];
            clearFields(done.map(k => 'ar-page-' + k)); changed();
          }
          return true;
        }
        case 'ar-page-toggle': { const pg = replyPages(st.snap).find(x => x.id === arg); if (pg) await act('sns-page-toggle', { pageId: arg, active: !pg.active }, pg.active ? '이 페이지를 껐습니다.' : '이 페이지를 켰습니다.'); return true; }
        case 'ar-page-remove': if (UUID.test(arg)) await act('sns-page-remove', { pageId: arg }, '페이지를 뺐습니다.'); return true;
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 답장 업무 */
    scene(task, { deptName = '', mailBriefOnly = false } = {}) {
      const s = st.snap, stage = replyStage(s);
      const briefOnly = stage === 'ready' ? s?.brief?.only === true : Boolean(st.briefOnly || mailBriefOnly);
      const ch = briefOnly ? 'mail' : st.tab;
      const say = briefOnly && (stage === 'loading' || !s) ? '메일 보고를 불러오고 있습니다.' : replyHeadline(s);
      const base = { kind: REPLY_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq, clear: { seq: st.clearSeq, names: st.clearNames }, stage, say, briefOnly };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      if (stage !== 'ready') { schedule(false); return base; }
      const list = briefOnly ? [] : items(), pick = briefOnly ? null : pickOf(list), shown = briefOnly ? 0 : replyItems(s, ch, false).length, pages = briefOnly ? [] : replyPages(s);
      const running = !briefOnly && (s.running === true || (!!task && ['queued', 'running'].includes(task.status)));
      schedule(running);
      // 초안이 하나도 없으면 붙여 넣기가 펼쳐져 있다
      const showHidden = briefOnly ? false : st.showHidden[ch], composeOpen = !briefOnly && !showHidden && (st.compose[ch] ?? shown === 0);
      const out = { ...base, focusCurrent, tab: ch, running, settingsOpen: briefOnly ? false : st.settings,
        tabs: briefOnly ? [] : REPLY_CHANNELS.map(([id, label]) => ({ id, label, count: replyPending(s, id) })), summary: briefOnly ? '' : replySummary(s, ch),
        showHidden, hiddenCount: briefOnly ? 0 : replyItems(s, ch, true).length,
        compose: { open: composeOpen, ...Object.fromEntries(FORM.map(k => [k, briefOnly ? '' : (st.form[ch][k] || '')])), pages: pages.filter(x => x.active).map(x => ({ id: x.id, label: `${x.platform} ${x.label}`.trim() })) },
        items: list.map(i => ({ id: i.id, sender: i.sender, where: i.where, line: i.subject || i.incoming.replace(/\s+/g, ' ').slice(0, 80), badge: i.badge, current: !!pick && pick.id === i.id })) };
      // 메일 탭의 공식 발송 연결 줄. 본체가 연결 판을 주지 않으면 없다(예전 화면 그대로)
      const ms = !briefOnly ? replyMailSend(s) : null;
      out.mailSend = !briefOnly && ch === 'mail' && ms ? { configured: ms.configured, connections: ms.connections.map(c => ({ ...c })) } : null;
      // 메일 탭의 메일 비서 보고. 스냅샷 실패로 옛 판이 남았을 때는 오래된 보고를 숨기되, 보고 전용 판에서는 일반 답장으로 풀리지 않게 유지한다
      out.briefConnect = null;
      const brief = ch === 'mail' && (briefOnly || st.misses === 0) ? normBrief(s.brief) : null;
      if (brief) {
        const allItems = brief.report?.items || [];
        const bItems = allItems.filter(i => String(i?.status || '').trim() !== '시험 메일');
        const fups = Array.isArray(brief.report?.followups) ? brief.report.followups : null;
        const bFilter = st.briefFilter ? String(st.briefFilter) : '';
        const salesKey = it => {
          const normClient = v => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : '');
          const placeholderRe = /^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/;
          const client = normClient(it?.client);
          if (client && !placeholderRe.test(client)) return client;
          const party = normClient(it?.party);
          return party && !placeholderRe.test(party) ? party : '';
        };
        const vis = bFilter === '치프 할 일'
          ? (fups ? fups.filter(i => !i.done) : [])
          : bFilter === '영업 비서'
            ? (fups
                ? fups
                    .filter(i => !i.done && (i.sales === '견적 문의' || i.sales === '협업 제안'))
                    .map((it, idx) => ({ it, idx, key: salesKey(it) }))
                    .sort((a, b) => {
                      if (a.key && !b.key) return -1;
                      if (!a.key && b.key) return 1;
                      if (a.key !== b.key) {
                        const cmp = a.key.localeCompare(b.key, 'ko');
                        return cmp !== 0 ? cmp : (a.key < b.key ? -1 : 1);
                      }
                      return a.idx - b.idx;
                    })
                    .map(x => x.it)
                : [])
            : bFilter === '후속 연락'
              ? (fups ? fups.filter(i => !i.done && i.chase === true) : [])
              : bFilter === '완료한 일'
                ? (fups ? fups.filter(i => i.done) : [])
                : bFilter === '시험 메일'
                  ? allItems.filter(i => String(i?.status || '').trim() === '시험 메일')
                  : bFilter
                    ? bItems.filter(i => {
                        const primary = String(i?.status || '참고').trim() || '참고';
                        return primary === bFilter || (Array.isArray(i?.tags) && i.tags.some(t => String(t || '').trim() === bFilter));
                      })
                    : bItems;
        const bPick = vis.find(i => i.id === st.briefId) || vis[0] || null;
        const discOk = briefOnly && st.briefDisconnect && brief.providers.some(p => p.id === st.briefDisconnect && (p.connected || p.reconnect || p.address));
        const safeBrief = keepBriefExtras(brief, st.snap?.brief);
        const connOk = briefOnly && st.briefConnect && Object.hasOwn(REPLY_SEND_NAMES, st.briefConnect)
          && !safeBrief.providers.some(p => p.id === st.briefConnect && !p.configured)
          && briefNeedsConnAsk(safeBrief) && makeBriefConnKey(safeBrief) === briefConnKey;
        if (safeBrief?.report && Object.hasOwn(safeBrief.report, 'notes')) {
          Object.defineProperty(safeBrief.report, 'notes', {
            value: safeBrief.report.notes,
            enumerable: false,
            configurable: true,
            writable: true,
          });
        }
        const nextBriefSceneKey = `${gen}:${briefReportId(st.snap?.brief?.report)}:${st.briefDraftScope || ''}:${safeBrief?.report?.localKey || ''}`;
        if (nextBriefSceneKey !== briefSceneKey) {
          briefSceneKey = nextBriefSceneKey;
          briefSceneRev += 1;
        }
        out.brief = safeBrief;
        out.briefSceneRev = briefSceneRev;
        out.briefOpen = briefOnly ? true : (st.briefOpen ?? Boolean(brief.report));
        out.briefId = bPick ? bPick.id : null;
        out.briefFilter = st.briefFilter;
        out.briefQuery = st.briefQuery;
        out.briefClear = st.briefClear;
        out.briefDisconnect = discOk ? st.briefDisconnect : null;
        out.briefConnect = connOk ? st.briefConnect : null;
        if (st.briefWeekDept !== st.departmentId) { st.briefWeek = {}; st.briefWeekDept = st.departmentId; }
        out.briefUnreadable = briefUnreadable();
        out.briefFollowupUnreadable = briefFollowupUnreadable();
        if (st.briefHold) {
          const sameScope = st.briefHold.dept === st.departmentId
            && st.briefFilter === '치프 할 일'
            && Boolean(bPick && !bPick.done && bPick.id === st.briefHold.id)
            && !out.briefDisconnect && !out.briefConnect
            && briefConnSig(st.snap?.brief) === st.briefHold.conn;
          const reloadedOk = !st.briefHold.busy && !st.busy && st.snap !== st.briefHold.snap && !out.briefFollowupUnreadable;
          if (!sameScope || reloadedOk) st.briefHold = null;
        }
        out.briefHold = st.briefHold
          ? { id: st.briefHold.id, act: st.briefHold.act, date: st.briefHold.date, busy: Boolean(st.busy && st.briefHold.busy) }
          : null;
        out.briefWeek = st.briefWeek;
        out.briefWeekScope = String(st.departmentId || '');
        out.briefNotice = st.live || '';
        out.briefCoachConfirm = Boolean(st.briefCoachConfirm);
        out.briefDraftLife = st.briefDraftLife;
      }
      if (!briefOnly && pick && !st.settings) {
        out.detail = { ...pick, text: textOf(pick), editable: ['pending', 'approved'].includes(pick.status) && !pick.uncertain && !pick.sending };
        if (pick.sending) out.detail.send = { state: 'sending', when: pick.tryWhen, provider: pick.tryProvider, from: pick.tryFrom, to: pick.tryTo };
        else if (pick.delivered) out.detail.send = { state: 'sent', when: pick.sentWhen, provider: pick.sentProvider, to: pick.sentTo };
        else if (pick.uncertain) out.detail.send = { state: 'uncertain', when: pick.tryWhen, provider: pick.tryProvider, from: pick.tryFrom, to: pick.tryTo };
        else if (st.confirm?.draftId === pick.id) {
          const c = st.confirm;
          out.detail.send = { state: 'confirm', to: c.to, subject: c.subject, block: '', via: c.name, from: c.fromAddress, summary: c.summary, accounts: [] };
        } else if (pick.channel === 'mail' && pick.status === 'approved' && replyOfficial(s)) {
          const v = sendValues(pick), from = sendAccount(pick), block = replySendBlock(pick) || (dirty(pick) ? '고친 글이 있습니다. 초안을 저장하고 다시 확인함으로 표시한 뒤 보내 주세요.' : '');
          out.detail.send = { state: 'form', to: v.to, subject: v.subject, block, via: from?.name || '', from: from?.address || '', provider: from?.provider || '',
            accounts: ms.usable.map(c => ({ provider: c.provider, label: `${c.name} (${c.address})` })) };
        }
      }
      if (st.settings) {
        const v = setting(ch), tones = replyTones(s);
        out.settings = { ...v, rules: [...v.rules], tones: tones.map(t => ({ id: t.id, name: t.name })), toneDesc: tones.find(t => t.id === v.tone)?.description || '',
          pages: ch === 'sns' ? pages : [], page: { platform: 'instagram', label: '', handle: '', ...st.page } };
      }
      return out;
    },
    busy: () => st.busy,
  };
}
