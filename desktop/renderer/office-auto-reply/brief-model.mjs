export function normBriefLongWait(raw) {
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

export function normBriefCoach(raw) {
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

export function normBriefHandoff(raw) {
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

export function normBrief(raw) {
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

const BRIEF_LIFE_SYM = Symbol.for('solio.briefDraftLife');
export const tagBriefLife = (obj, life) => {
  if (obj && typeof obj === 'object') {
    Object.defineProperty(obj, BRIEF_LIFE_SYM, { value: life, configurable: true });
  }
};

export const briefConnSig = b => !b || typeof b !== 'object' ? '' : `${Boolean(b.only)}:${Boolean(b.connected)}:${Boolean(b.reconnect)}:${b.address || ''}:${Array.isArray(b.providers) ? b.providers.map(p => p && typeof p === 'object' ? `${p.id || ''}:${p.address || ''}:${Boolean(p.connected)}:${Boolean(p.reconnect)}` : '').join('|') : ''}`;
export const VALID_BRIEF_CORRECTIONS = new Set(['auto', 'reply', 'direct', 'note']);
export const VALID_BRIEF_STATUS_FILTERS = new Set(['긴급', '답장 필요', '직접 처리', '회신 대기', '회신 선택', '확인', '참고', '처리', '판단 보류']);
export const normBriefChanges = c => {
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
export const normBriefAttachments = a => {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const keys = ['read', 'total', 'review'];
  for (const k of keys) {
    if (typeof a[k] !== 'number' || !Number.isSafeInteger(a[k]) || a[k] < 0) return null;
  }
  if (a.read > a.total || a.review > a.total) return null;
  return { read: a.read, total: a.total, review: a.review };
};
export const BRIEF_RESTORE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BRIEF_RESTORE_CORRECTIONS = new Set(['reply', 'direct', 'note']);
export const normBriefRestorable = (list, curItems) => {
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
export const isBriefIsoDay = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
