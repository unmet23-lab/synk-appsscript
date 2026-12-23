const BRIEF_LIFE_SYM = Symbol.for('solio.briefDraftLife');
const briefDraftStore = new WeakMap();
const BRIEF_PENDING_MAX = 20;
const BRIEF_PENDING_TTL_MS = 15 * 60 * 1000;
const briefPendingNotes = new Map();
export const isBriefHex64 = v => typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v);
export const clampBriefNoteText = v => {
  let s = String(v ?? '').replace(/\r\n?/g, '\n');
  if (s.length > 4000) {
    s = s.slice(0, 4000);
    const lastCode = s.charCodeAt(3999);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) s = s.slice(0, 3999);
  }
  return s;
};

function briefPendingKey(session, kind, token) {
  if (!isBriefHex64(session) || typeof kind !== 'string' || !kind || typeof token !== 'string' || !token) return '';
  return JSON.stringify([session, kind, token]);
}

function pruneBriefPending(now = Date.now()) {
  for (const [k, v] of briefPendingNotes) {
    if (!v || typeof v.at !== 'number' || !Number.isFinite(v.at) || now - v.at >= BRIEF_PENDING_TTL_MS) {
      briefPendingNotes.delete(k);
    }
  }
  while (briefPendingNotes.size > BRIEF_PENDING_MAX) {
    const oldest = briefPendingNotes.keys().next().value;
    if (oldest === undefined) break;
    briefPendingNotes.delete(oldest);
  }
}

export function readBriefPending(session, kind, token) {
  const key = briefPendingKey(session, kind, token);
  if (!key) return null;
  pruneBriefPending();
  return briefPendingNotes.get(key) || null;
}

export function clearBriefPending(session, kind, token) {
  const key = briefPendingKey(session, kind, token);
  if (key) briefPendingNotes.delete(key);
}

export function writeBriefPending(state, baseText, sent) {
  if (!state) return;
  const key = briefPendingKey(state.session, state.kind, state.token);
  if (!key) return;
  const now = Date.now();
  pruneBriefPending(now);
  const prev = briefPendingNotes.get(key);
  const targetText = state.composing
    ? clampBriefNoteText(state.curText)
    : (state.targetText === null ? null : String(state.targetText));
  const forceNull = state.composing ? false : Boolean(state.forceNull);
  if (!state.inFlight && !forceNull && (targetText === state.serverText || (state.serverText === null && targetText === baseText))) {
    briefPendingNotes.delete(key);
    return;
  }
  const keepSent = sent === undefined && state.inFlight && prev && prev.hasSent === true;
  const hasSent = Boolean(sent) || Boolean(keepSent);
  const sentVersion = sent ? Number(sent.version) : (keepSent ? prev.sentVersion : -1);
  const sentText = sent
    ? (sent.text === null ? null : String(sent.text))
    : (keepSent ? prev.sentText : null);
  briefPendingNotes.delete(key);
  briefPendingNotes.set(key, {
    curText: forceNull && targetText === null ? '' : clampBriefNoteText(state.curText),
    targetText,
    forceNull,
    baseVersion: Number(state.version),
    serverText: state.serverText === null ? null : String(state.serverText),
    hasSent,
    sentVersion,
    sentText,
    at: now,
  });
  pruneBriefPending(now);
}

function findBriefLife(sc, rep) {
  if (sc && typeof sc.briefDraftLife === 'object' && sc.briefDraftLife) return sc.briefDraftLife;
  if (sc && sc.brief && typeof sc.brief === 'object' && sc.brief[BRIEF_LIFE_SYM]) return sc.brief[BRIEF_LIFE_SYM];
  if (rep && typeof rep === 'object') {
    if (rep[BRIEF_LIFE_SYM]) return rep[BRIEF_LIFE_SYM];
    if (rep.coach && rep.coach[BRIEF_LIFE_SYM]) return rep.coach[BRIEF_LIFE_SYM];
    if (rep.longWait && rep.longWait[BRIEF_LIFE_SYM]) return rep.longWait[BRIEF_LIFE_SYM];
    if (Array.isArray(rep.items)) {
      if (rep.items[BRIEF_LIFE_SYM]) return rep.items[BRIEF_LIFE_SYM];
      if (rep.items[0] && rep.items[0][BRIEF_LIFE_SYM]) return rep.items[0][BRIEF_LIFE_SYM];
    }
  }
  return null;
}

export function getDraftState(K, { sc, rep, brief, only, providers }) {
  const attachedLife = findBriefLife(sc, rep);
  const rawFallbackKey = K && (typeof K === 'object' || typeof K === 'function') ? K : null;
  const fallbackKey = !attachedLife ? rawFallbackKey : null;
  const draftStoreKey = attachedLife || fallbackKey;
  let draftScope = '';
  let draftMap = null;
  if (!rep) {
    if (attachedLife) briefDraftStore.delete(attachedLife);
    if (rawFallbackKey) briefDraftStore.delete(rawFallbackKey);
  } else if (draftStoreKey) {
    if (attachedLife && rawFallbackKey && rawFallbackKey !== attachedLife) briefDraftStore.delete(rawFallbackKey);
    const connSig = `${Boolean(only)}:${Boolean(brief.connected)}:${Boolean(brief.reconnect)}:${brief.provider || ''}:${brief.accountId || ''}:${brief.address || ''}:${providers.map(p => p && typeof p === 'object' ? `${p.id || ''}:${p.address || ''}:${Boolean(p.connected)}:${Boolean(p.reconnect)}` : '').join('|')}`;
    draftScope = JSON.stringify([String(sc.departmentId ?? ''), connSig, String(rep.localKey ?? ''), Number(rep.at) || 0, String(rep.period ?? ''), String(rep.title ?? '')]);
    let rec = briefDraftStore.get(draftStoreKey);
    if (!rec || rec.scope !== draftScope) {
      rec = { scope: draftScope, map: new Map() };
      briefDraftStore.set(draftStoreKey, rec);
    }
    draftMap = rec.map;
  }
  return { attachedLife, draftScope, draftMap };
}
