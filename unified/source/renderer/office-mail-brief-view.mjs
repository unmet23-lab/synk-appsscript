/* 「자동 답장 비서」 안의 메일 비서 보고 패널.
   검정 방 1px 헤어라인 위계를 따르고 모든 데이터는 textContent로만 그린다.
   조회 아래에 liveSpot() 하나를 두고 상세 버튼 아래에는 aria-hidden 안내로 같은 글을 표시한다. */

const STATUS_ORDER = ['긴급', '답장 필요', '직접 처리', '회신 대기', '회신 선택', '확인', '참고', '처리', '판단 보류'];

const PRESET_QUERIES = [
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

const BRIEF_ONLY_ERRORS = {
  MAIL_CONNECT: '위에서 Gmail이나 Outlook 메일함을 먼저 연결해 주세요.',
  MAIL_RECONNECT: '메일 읽기 권한이 만료되었습니다. 위에서 계정을 다시 연결해 주세요.',
  MAIL_CONFIG: '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.',
  SECRET_DETECTED: '민감한 인증 정보나 비밀키가 포함되어 있어 요청을 처리하지 않았습니다.'
};

const PROVIDER_LABELS = {
  gmail: 'Gmail',
  outlook: 'Outlook'
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtDateTime(v) {
  if (v == null || v === '') return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fmtShortDate(v) {
  if (v == null || v === '') return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function statusTone(status) {
  if (status === '긴급') return 'is-urgent';
  if (status === '답장 필요' || status === '직접 처리' || status === '견적 문의' || status === '협업 제안') return 'is-need';
  if (status === '회신 대기' || status === '회신 선택' || status === '후속 연락') return 'is-wait';
  return '';
}

function providerName(p) {
  if (p === 'gmail') return 'Gmail';
  if (p === 'outlook') return 'Outlook';
  return p ? String(p) : '';
}

function describeError(err) {
  if (!err) return '';
  const raw = String(err).trim();
  if (BRIEF_ERRORS[raw]) return BRIEF_ERRORS[raw];
  for (const [code, msg] of Object.entries(BRIEF_ERRORS)) {
    if (new RegExp('(?:^|[^A-Z0-9_])' + code + '(?:$|[^A-Z0-9_])').test(raw)) return msg;
  }
  if (/^[A-Z0-9_]+$/.test(raw)) return '메일 비서 작업 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.';
  return raw;
}

function isTestMail(it) {
  return String(it?.status || '').trim() === '시험 메일';
}

function isFollowupDone(it) {
  return it?.done === true || String(it?.status || '').trim() === '완료한 일';
}

function normSales(v) {
  return v === '견적 문의' || v === '협업 제안' ? v : '';
}

function normClient(v) {
  return typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : '';
}

function isHoldItem(it) {
  if (String(it?.status || '').trim() === '판단 보류') return true;
  if (String(it?.kind || '').trim() === '판단 보류') return true;
  return Array.isArray(it?.tags) && it.tags.some(t => String(t || '').trim() === '판단 보류');
}

function salesClientKey(it) {
  const placeholderRe = /^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/;
  const client = normClient(it?.client);
  if (client && !placeholderRe.test(client)) return client;
  const party = normClient(it?.party);
  return party && !placeholderRe.test(party) ? party : '';
}

function sortSalesFollowups(list) {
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

function displayBadges(it, inFollowup) {
  if (inFollowup) return followupBadges(it);
  const list = [...itemStatuses(it)];
  if (!isTestMail(it)) {
    const sales = normSales(it?.sales);
    if (sales && !list.includes(sales)) list.push(sales);
    if (it?.chase === true && !list.includes('후속 연락')) list.push('후속 연락');
  }
  return list;
}

function itemStatuses(it) {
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

function readOriginals(rep) {
  const orig = rep?.originals;
  if (!orig || typeof orig !== 'object' || Array.isArray(orig)) return null;
  const { read, total } = orig;
  if (typeof read !== 'number' || typeof total !== 'number') return null;
  if (!Number.isSafeInteger(read) || !Number.isSafeInteger(total)) return null;
  if (read < 0 || total < 0 || read > total) return null;
  return { read, total, missed: total - read };
}

function normPreference(it, inFollowup = false) {
  if (inFollowup || !it || isTestMail(it) || isFollowupDone(it)) return '';
  const v = it.preference;
  return v === 'high' || v === 'low' || v === 'normal' ? v : '';
}

function normCorrection(it, inFollowup = false) {
  if (inFollowup || !it || isTestMail(it) || isFollowupDone(it)) return '';
  const v = it.correction;
  return v === 'auto' || v === 'reply' || v === 'direct' || v === 'note' ? v : '';
}

function readChanges(rep) {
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

function readAttachments(rep) {
  const a = rep?.attachments;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const keys = ['read', 'total', 'review'];
  for (const k of keys) {
    if (typeof a[k] !== 'number' || !Number.isSafeInteger(a[k]) || a[k] < 0) return null;
  }
  if (a.read > a.total || a.review > a.total) return null;
  return { read: a.read, total: a.total, review: a.review };
}

function readWeek(rep) {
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

function tallyItems(items) {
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

const BRIEF_LIFE_SYM = Symbol.for('solio.briefDraftLife');
const briefDraftStore = new WeakMap();
const BRIEF_PENDING_MAX = 20;
const BRIEF_PENDING_TTL_MS = 15 * 60 * 1000;
const briefPendingNotes = new Map();
const isBriefHex64 = v => typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v);
const clampBriefNoteText = v => {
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

function readBriefPending(session, kind, token) {
  const key = briefPendingKey(session, kind, token);
  if (!key) return null;
  pruneBriefPending();
  return briefPendingNotes.get(key) || null;
}

function clearBriefPending(session, kind, token) {
  const key = briefPendingKey(session, kind, token);
  if (key) briefPendingNotes.delete(key);
}

function writeBriefPending(state, baseText, sent) {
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

export function mailBriefParts(K, sc) {
  if (!sc || !sc.brief) return [];
  const { el, btn, num, jelly } = K;
  const brief = sc.brief;
  const only = brief.only === true || sc.briefOnly === true;
  const providers = Array.isArray(brief.providers) ? brief.providers : [];
  const activeConnected = only ? (providers.length ? providers.some(p => p.connected && !p.reconnect) : !!brief.connected) : !!brief.connected;
  const needsReconnect = only && !activeConnected && providers.some(p => p.reconnect);
  const rep = brief.report || null;
  const busy = !!sc.busy;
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

  /* 접힌 상태: 기존 답장 화면을 가리지 않는 한 줄 진입 바 */
  if (!only && !sc.briefOpen) {
    const bar = el('section', 'ar-brief ar-brief-closed');
    bar.setAttribute('aria-label', '메일 비서');
    const row = el('div', 'ar-brief-bar');
    const info = el('div', 'ar-brief-barinfo');
    info.append(el('strong', 'ar-brief-kicker', '메일 비서'));

    if (rep) {
      const items = (Array.isArray(rep.items) ? rep.items : []).filter(it => !isTestMail(it));
      const { urgent, need, direct, wait } = tallyItems(items);
      const summary = el('span', 'ar-brief-bartext');
      summary.append(el('span', '', rep.title || rep.period || '최근 보고'));
      for (const [lab, cnt, cls] of [['긴급', urgent, urgent > 0 ? 'is-urgent' : ''], ['답장 필요', need, need > 0 ? 'is-need' : ''], ['직접 처리', direct, direct > 0 ? 'is-need' : ''], ['회신 대기', wait, '']]) {
        if ((rep.partial || (rep.originals == null && lab === '직접 처리')) && cnt === 0) continue;
        const cell = el('span', 'ar-brief-barstat');
        cell.append(el('span', '', lab), num(cnt + '건', cls));
        summary.append(cell);
      }
      if (rep.partial) summary.append(el('span', 'ar-brief-stale', '일부 조회'));
      if (brief.error) summary.append(el('span', 'ar-brief-stale', '지난 결과'));
      info.append(summary);
    } else if (!brief.connected) {
      info.append(el('span', 'ar-brief-bartext', '사무실에서 메일함을 연결하면 중요 메일과 답장할 건을 정리합니다.'));
    } else {
      info.append(el('span', 'ar-brief-bartext', '최근 메일에서 긴급 문의와 답장할 건을 추려 봅니다.'));
    }

    const openBtn = btn('메일 비서 열기', 'ar-brief-toggle', '', 'oss-ghost ar-brief-accent');
    openBtn.setAttribute('aria-expanded', 'false');
    row.append(info, openBtn);
    bar.append(row);
    return [bar];
  }

  /* 펼친 상태: 상단 제목과 정기 보고 전환 줄, 조회 입력, 보고 본문 */
  const sec = el('section', 'ar-brief ar-brief-open');
  sec.setAttribute('aria-label', '메일 비서');

  const head = el('div', 'ar-brief-head');
  const titleBox = el('div', 'ar-brief-titlebox');
  const titleEl = el('h2', 'ar-brief-title', '메일 비서');
  titleEl.tabIndex = -1;
  titleEl.dataset.fxHead = '';
  titleBox.append(
    titleEl,
    el('span', (activeConnected ? 'ar-sendon' : 'ar-sendoff') + ' ar-brief-conn', activeConnected ? '메일함 연결됨' : needsReconnect ? '다시 연결 필요' : '메일함 미연결')
  );

  const headActs = el('div', 'ar-brief-headacts');
  const schedBtn = btn(
    brief.on ? '정기 보고 끄기' : '정기 보고 켜기',
    'ar-brief-schedule',
    '',
    'oss-ghost ar-brief-sched',
    busy || (only && !brief.on && !activeConnected)
  );
  schedBtn.setAttribute('aria-pressed', String(!!brief.on));

  const clearBtn = btn('기록 지우기', 'ar-brief-clear', 'ask', 'oss-ghost', busy);
  if (sc.briefClear) clearBtn.setAttribute('aria-expanded', 'true');

  headActs.append(schedBtn, clearBtn);
  if (!only) {
    const closeBtn = btn('기존 답장으로 전환', 'ar-brief-toggle', '', 'oss-ghost');
    closeBtn.setAttribute('aria-expanded', 'true');
    headActs.append(closeBtn);
  }
  head.append(titleBox, headActs);
  sec.append(head);

  /* 설치판 전용 상단 메일 계정별 연결 · 다시 연결 · 연결 해제 */
  if (only && providers.length) {
    const acctBox = el('div', 'ar-brief-clearbox ar-brief-accounts');
    acctBox.setAttribute('role', 'region');
    acctBox.setAttribute('aria-label', '메일 계정 연결');
    acctBox.style.display = 'grid';
    acctBox.style.gap = '8px';
    for (const p of providers) {
      const pLabel = PROVIDER_LABELS[p.id] || p.id;
      const hasConn = Boolean(p.connected || p.reconnect || p.address);
      const isReconn = p.reconnect === true;
      const isActive = p.connected === true && !isReconn;
      const acctRow = el('div', 'ar-brief-bar ar-brief-acct');
      acctRow.dataset.provider = p.id;
      acctRow.style.flexWrap = 'wrap';
      const info = el('div', 'ar-brief-barinfo');
      info.style.minWidth = '0';
      info.style.flex = '1 1 200px';
      info.append(
        el('strong', 'ar-brief-kicker', pLabel),
        el('span', (isActive ? 'ar-sendon' : 'ar-sendoff') + ' ar-brief-conn', isActive ? '연결됨' : isReconn ? '다시 연결 필요' : '미연결')
      );
      if (p.address) {
        const addrEl = el('span', 'ar-brief-bartext ar-brief-addr', p.address);
        addrEl.style.overflowWrap = 'anywhere';
        addrEl.style.wordBreak = 'break-all';
        addrEl.style.minWidth = '0';
        info.append(addrEl);
      }
      const acctActs = el('div', 'ar-brief-headacts');
      if (!p.configured) {
        acctActs.append(btn('설정 필요', 'ar-brief-connect', p.id, 'oss-ghost', true));
      } else if (hasConn) {
        acctActs.append(btn('다시 연결', 'ar-brief-connect', p.id, isReconn ? 'oss-ghost ar-brief-accent' : 'oss-ghost', busy));
      } else {
        acctActs.append(btn('연결', 'ar-brief-connect', p.id, 'oss-ghost ar-brief-accent', busy));
      }
      if (hasConn) {
        const discBtn = btn('연결 해제', 'ar-brief-disconnect', 'ask:' + p.id, 'oss-ghost', busy);
        discBtn.setAttribute('aria-expanded', String(sc.briefDisconnect === p.id));
        acctActs.append(discBtn);
      }
      acctRow.append(info, acctActs);
      acctBox.append(acctRow);
    }
    sec.append(acctBox);
  }

  /* 계정 연결 및 다시 연결 시 초기화 경고 확인 */
  const connTarget = only && sc.briefConnect
    ? providers.find(p => p.id === sc.briefConnect && p.configured !== false) || { id: sc.briefConnect, address: '', connected: false, reconnect: false }
    : null;
  if (connTarget) {
    const pLabel = PROVIDER_LABELS[connTarget.id] || connTarget.id;
    const hasTargetConn = Boolean(connTarget.connected || connTarget.reconnect || connTarget.address);
    const hasSavedFollowups = Array.isArray(rep?.followups) && rep.followups.length > 0;
    const connBox = el('div', 'ar-brief-clearbox ar-brief-discbox');
    connBox.setAttribute('role', 'region');
    connBox.setAttribute('aria-label', `${pLabel} ${hasTargetConn ? '다시 연결' : '연결'} 확인`);
    const leadSay = hasTargetConn
      ? `${pLabel}${connTarget.address ? ` (${connTarget.address})` : ''} 메일함을 다시 연결할까요?`
      : `${pLabel} 메일함을 새로 연결할까요?`;
    const stateSay = hasSavedFollowups || (Boolean(rep) && !sc.briefUnreadable)
      ? ''
      : ' 현재 메일 보고를 불러올 수 없어 저장된 업무 기록을 확인할 수 없습니다.';
    const connBodySay = hasTargetConn
      ? ' 같은 계정으로 다시 연결하면 저장된 보고서와 정기 보고 예약, 일정, 분류 수정, 치프 할 일과 완료한 일, 발신자 설정이 유지됩니다. 다른 주소의 계정이면 새 연결이 차단됩니다.'
      : ' 새 메일함을 추가하면 저장된 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 모두 초기화됩니다. 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.';
    const connText = el(
      'p',
      'ar-brief-cleartext',
      `${leadSay}${stateSay}${connBodySay}`
    );
    connText.style.overflowWrap = 'anywhere';
    connText.style.wordBreak = 'break-all';
    const connActs = el('div', 'ar-brief-clearacts');
    connActs.append(
      hasTargetConn
        ? btn('다시 연결', 'ar-brief-connect', 'yes:' + connTarget.id, 'oss-ghost ar-brief-accent', busy)
        : btn('초기화하고 연결', 'ar-brief-connect', 'yes:' + connTarget.id, 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-connect', 'no', 'oss-ghost', busy)
    );
    connBox.append(connText, connActs);
    sec.append(connBox);
  }

  /* 계정 연결 해제 실수 방지 별도 확인 */
  const discTarget = only && sc.briefDisconnect
    ? providers.find(p => p.id === sc.briefDisconnect && (p.connected || p.reconnect || p.address))
    : null;
  if (discTarget) {
    const pLabel = PROVIDER_LABELS[discTarget.id] || discTarget.id;
    const discBox = el('div', 'ar-brief-clearbox ar-brief-discbox');
    discBox.setAttribute('role', 'region');
    discBox.setAttribute('aria-label', `${pLabel} 연결 해제 확인`);
    const discText = el(
      'p',
      'ar-brief-cleartext',
      `${pLabel}${discTarget.address ? ` (${discTarget.address})` : ''} 연결을 해제할까요? 연결을 해제하면 저장된 보고서와 정기 보고 예약이 초기화됩니다. 치프 할 일과 완료 기록도 함께 지워집니다. 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`
    );
    discText.style.overflowWrap = 'anywhere';
    discText.style.wordBreak = 'break-all';
    const discActs = el('div', 'ar-brief-clearacts');
    discActs.append(
      btn('연결 해제 확인', 'ar-brief-disconnect', 'yes:' + discTarget.id, 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-disconnect', 'no', 'oss-ghost', busy)
    );
    discBox.append(discText, discActs);
    sec.append(discBox);
  }

  /* 저장 보고 및 예약 삭제 확인 (한 번 확인) */
  if (sc.briefClear) {
    const clearBox = el('div', 'ar-brief-clearbox');
    clearBox.setAttribute('role', 'region');
    clearBox.setAttribute('aria-label', '기록 지우기 확인');
    clearBox.append(el('p', 'ar-brief-cleartext', '저장된 보고서와 정기 보고 설정을 모두 지울까요? 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다.'));
    const clearActs = el('div', 'ar-brief-clearacts');
    clearActs.append(
      btn('지우기', 'ar-brief-clear', 'yes', 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-clear', 'no', 'oss-ghost', busy)
    );
    clearBox.append(clearActs);
    sec.append(clearBox);
  }

  /* 읽기 미연결 안내 (발송 연결과 구분) */
  if (!activeConnected) {
    const alertText = !only
      ? '사무실에서 메일함 연결을 켜 주세요. 답장 발송 연결과는 별개입니다.'
      : providers.length && providers.every(p => !p.configured)
        ? '메일 연결 설정이 준비되지 않았습니다. 설정을 확인한 뒤 위에서 메일함을 연결해 주세요.'
        : needsReconnect
          ? '메일 읽기 연결이 끊겼습니다. 위에서 계정을 다시 연결해 주세요.'
          : '위에서 Gmail이나 Outlook 메일함을 연결해 주세요. 메일은 읽기 전용으로만 조회합니다.';
    sec.append(el('p', 'ar-brief-alert', alertText));
  }

  /* 서버 오류 및 지난 결과 표시 */
  if (brief.error) {
    const errBox = el('div', 'ar-brief-alert is-err');
    errBox.setAttribute('role', 'alert');
    errBox.append(el('p', 'ar-brief-errline', (only && BRIEF_ONLY_ERRORS[brief.error]) || describeError(brief.error)));
    if (rep) {
      errBox.append(el('p', 'ar-brief-errsub', '새로 불러오지 못해 지난 보고 결과를 보여 드립니다.'));
    }
    sec.append(errBox);
  }

  /* 텍스트 질문 입력과 빠른 조회 예문 */
  const qBox = el('div', 'ar-brief-query');
  const qRow = el('div', 'ar-brief-qrow');
  const qIn = el('input', 'fx-in ar-brief-in');
  qIn.type = 'text';
  qIn.maxLength = 120;
  qIn.dataset.fxF = 'ar-brief-query';
  qIn.placeholder = '오늘 메일 정리해 줘';
  qIn.setAttribute('aria-label', '메일 조회 요청');
  qIn.value = sc.briefQuery != null ? String(sc.briefQuery) : '';

  const askBtn = btn('조회', 'ar-brief-scan', 'input', 'oss-ghost ar-brief-accent', busy);
  const weekBtn = btn('최근 7일 정리', 'ar-brief-scan', '', 'oss-ghost', busy);

  qIn.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      if (!askBtn.disabled) askBtn.click();
    }
  });

  qRow.append(qIn, askBtn, weekBtn);
  qBox.append(qRow, K.liveSpot());

  const preRow = el('div', 'ar-brief-presets');
  preRow.append(el('span', 'ar-brief-prelab', '빠른 조회'));
  for (const preset of PRESET_QUERIES) {
    preRow.append(btn(preset, 'ar-brief-scan', preset, 'oss-ghost ar-brief-chip', busy));
  }
  qBox.append(preRow);
  qBox.append(
    el(
      'p',
      'ar-brief-schedhint',
      (brief.on
        ? '솔리오 실행 중 오전 9시와 오후 5시에 보고합니다.'
        : '정기 보고를 켜면 솔리오 실행 중 오전 9시와 오후 5시에 보고합니다.') +
        (only
          ? ' 정기 보고를 켜고 솔리오에 로그인한 상태로 실행해 두면 약 4분마다 긴급 메일을 확인해 건수만 알려드립니다. 답장과 영업 초안은 해당 부서에서만 보이며 자동으로 보내지 않습니다.'
          : '') +
        ' 이 컴퓨터에 별도 등록된 Gmail만 받은 첨부 PDF, PNG, JPEG를 기기 안에서 확인하고 한글(HWP, HWPX), 워드(DOC, DOCX), 엑셀(XLS, XLSX) 판독도 시도하며, 정기 보고와 최근 7일 원문 보고 및 새 메일 긴급 점검에서만 가능합니다. 구형 문서와 복잡한 양식은 일부만 읽거나 사용자가 직접 확인해야 합니다. 일반 Gmail과 다른 계정은 이 컴퓨터에서 본문만 확인합니다. 검색과 지난 기간은 첨부 확인에서 제외되어 미리보기를 사용하며, 용량이나 형식에 따라 건너뛸 수 있습니다. 특정 거래처명이나 자유 검색은 지원하지 않습니다.'
    )
  );
  if (sc.briefClear) {
    for (const box of sec.querySelectorAll('.ar-brief-clearbox')) {
      if (!box.classList.contains('ar-brief-discbox')) {
        const p = box.querySelector('p');
        if (p) p.textContent = (p.textContent || '').trim() + ' 치프 할 일과 완료 기록도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.';
      }
    }
  }
  sec.append(qBox);

  if (!rep) {
    if (busy || activeConnected) {
      const empty = el('div', 'ar-brief-empty');
      empty.append(el('p', '', busy ? '요청을 처리하고 있습니다.' : '저장된 보고서가 없습니다. 최근 7일 정리나 빠른 조회로 시작해 보세요.'));
      sec.append(empty);
    }
    return [sec];
  }

  const VALID_BRIEF_NOTE_KINDS = new Set(['suggestion', 'personal', 'longwait', 'handoff:quote', 'handoff:order']);
  const briefNoteMap = (() => {
    if (!isBriefHex64(rep.localKey) || !Array.isArray(rep.notes)) return null;
    const map = new Map();
    for (const n of rep.notes) {
      if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
      if (typeof n.id !== 'string' || !n.id || !VALID_BRIEF_NOTE_KINDS.has(n.kind)) continue;
      if (!isBriefHex64(n.token)) continue;
      if (typeof n.version !== 'number' || !Number.isSafeInteger(n.version) || n.version < 0) continue;
      if (n.text !== undefined && n.text !== null && typeof n.text !== 'string') continue;
      const key = JSON.stringify([n.kind, n.id]);
      if (map.has(key)) continue;
      map.set(key, {
        id: n.id,
        kind: n.kind,
        token: n.token,
        version: n.version,
        hasText: typeof n.text === 'string',
        text: typeof n.text === 'string' ? clampBriefNoteText(n.text) : null,
      });
    }
    return map;
  })();
  const findBriefNote = (kind, id) => {
    if (!briefNoteMap || !kind || !id) return null;
    return briefNoteMap.get(JSON.stringify([String(kind), String(id)])) || null;
  };

  const resolveBriefDraftSession = curRep => {
    const lk = typeof curRep?.localKey === 'string' ? curRep.localKey.trim() : '';
    if (lk) return lk;
    const scope = typeof draftScope === 'string' ? draftScope.trim() : String(draftScope ?? '').trim();
    return scope || 'brief-local';
  };
  const setDraftDataAttr = (node, prop, attr, val) => {
    if (!node) return;
    if (node.dataset) node.dataset[prop] = val;
    if (typeof node.setAttribute === 'function') node.setAttribute(attr, val);
  };
  const getDraftDataAttr = (node, prop, attr) => {
    if (!node) return '';
    if (node.dataset && node.dataset[prop] !== undefined && node.dataset[prop] !== null) {
      return String(node.dataset[prop]);
    }
    if (typeof node.getAttribute === 'function') {
      const v = node.getAttribute(attr);
      return v === null || v === undefined ? '' : String(v);
    }
    return '';
  };
  const openDraftDetailsParents = node => {
    for (let p = node && (node.parentElement || node.parentNode); p; p = p.parentElement || p.parentNode) {
      if (String(p.tagName || p.nodeName || '').toUpperCase() === 'DETAILS') {
        if (!p.open) p.open = true;
        if (typeof p.setAttribute === 'function' && (typeof p.hasAttribute !== 'function' || !p.hasAttribute('open'))) {
          p.setAttribute('open', '');
        }
      }
    }
  };
  const readActiveBriefDraft = docRef => {
    const act = docRef && docRef.activeElement ? docRef.activeElement : null;
    if (!act || String(act.tagName || act.nodeName || '').toUpperCase() !== 'TEXTAREA') return null;
    const prevSession = getDraftDataAttr(act, 'briefSession', 'data-brief-session');
    const prevKind = getDraftDataAttr(act, 'briefKind', 'data-brief-kind');
    const prevId = getDraftDataAttr(act, 'briefId', 'data-brief-id');
    if (!prevSession || !prevKind || !prevId) return null;
    const prevFxKey = getDraftDataAttr(act, 'fxF', 'data-fx-f');
    if (act.__briefFocusSnap && typeof act.__briefFocusSnap === 'object') {
      return {
        session: prevSession,
        kind: prevKind,
        id: prevId,
        fxKey: prevFxKey,
        ...act.__briefFocusSnap,
      };
    }
    let selStart = null;
    let selEnd = null;
    let selDir = 'none';
    let scrollTop = null;
    try {
      if (typeof act.selectionStart === 'number' && Number.isFinite(act.selectionStart)) selStart = act.selectionStart;
      if (typeof act.selectionEnd === 'number' && Number.isFinite(act.selectionEnd)) selEnd = act.selectionEnd;
      if (act.selectionDirection === 'forward' || act.selectionDirection === 'backward' || act.selectionDirection === 'none') {
        selDir = act.selectionDirection;
      }
    } catch {}
    try {
      if (typeof act.scrollTop === 'number' && Number.isFinite(act.scrollTop)) scrollTop = act.scrollTop;
    } catch {}
    return {
      session: prevSession,
      kind: prevKind,
      id: prevId,
      fxKey: prevFxKey,
      selStart,
      selEnd,
      selDir,
      scrollTop,
    };
  };
  let checkedDraftDoc = typeof document !== 'undefined' && document ? document : null;
  let prevDraftFocus = checkedDraftDoc ? readActiveBriefDraft(checkedDraftDoc) : null;
  let prevDraftClaimed = false;
  const bindBriefDraftFocus = (area, draftKind, itemId) => {
    if (!area) return;
    if (!prevDraftFocus && area.ownerDocument && area.ownerDocument !== checkedDraftDoc) {
      checkedDraftDoc = area.ownerDocument;
      prevDraftFocus = readActiveBriefDraft(checkedDraftDoc);
    }
    const sessionStr = resolveBriefDraftSession(sc?.brief?.report || rep);
    const kindStr = draftKind === undefined || draftKind === null ? '' : String(draftKind);
    const idStr = itemId === undefined || itemId === null ? '' : String(itemId);
    if (!sessionStr || !kindStr || !idStr) return;
    const fxKey = `brief-draft:${encodeURIComponent(sessionStr)}:${encodeURIComponent(kindStr)}:${encodeURIComponent(idStr)}`;
    setDraftDataAttr(area, 'fxFresh', 'data-fx-fresh', '1');
    setDraftDataAttr(area, 'fxF', 'data-fx-f', fxKey);
    setDraftDataAttr(area, 'briefSession', 'data-brief-session', sessionStr);
    setDraftDataAttr(area, 'briefKind', 'data-brief-kind', kindStr);
    setDraftDataAttr(area, 'briefId', 'data-brief-id', idStr);
    if (
      prevDraftClaimed ||
      !prevDraftFocus ||
      prevDraftFocus.session !== sessionStr ||
      prevDraftFocus.kind !== kindStr ||
      prevDraftFocus.id !== idStr ||
      (prevDraftFocus.fxKey && prevDraftFocus.fxKey !== fxKey)
    ) {
      return;
    }
    prevDraftClaimed = true;
    const snap = {
      selStart: prevDraftFocus.selStart,
      selEnd: prevDraftFocus.selEnd,
      selDir: prevDraftFocus.selDir,
      scrollTop: prevDraftFocus.scrollTop,
    };
    try {
      Object.defineProperty(area, '__briefFocusSnap', {
        value: snap,
        configurable: true,
        writable: true,
      });
    } catch {}
    const hadOwnFocus = Object.prototype.hasOwnProperty.call(area, 'focus') && typeof area.focus === 'function';
    const ownFocusFn = hadOwnFocus ? area.focus : null;
    let wrappedFocus = false;
    try {
      Object.defineProperty(area, 'focus', {
        configurable: true,
        writable: true,
        value(...args) {
          openDraftDetailsParents(area);
          if (ownFocusFn) return ownFocusFn.apply(this, args);
          for (let p = Object.getPrototypeOf(area); p; p = Object.getPrototypeOf(p)) {
            const d = Object.getOwnPropertyDescriptor(p, 'focus');
            if (d && typeof d.value === 'function') return d.value.apply(this, args);
          }
          return undefined;
        },
      });
      wrappedFocus = true;
    } catch {}
    queueMicrotask(() => {
      try { delete area.__briefFocusSnap; } catch {}
      if (wrappedFocus) {
        try {
          if (hadOwnFocus && ownFocusFn) area.focus = ownFocusFn;
          else delete area.focus;
        } catch {}
      }
      if (area.isConnected === false) return;
      if (resolveBriefDraftSession(sc?.brief?.report || rep) !== sessionStr) return;
      const docRef = area.ownerDocument || (typeof document !== 'undefined' ? document : null);
      const curAct = docRef && docRef.activeElement ? docRef.activeElement : null;
      if (curAct && curAct !== area && curAct.isConnected !== false) {
        const isDocRoot = curAct === docRef.body || curAct === docRef.documentElement;
        const isHeadFallback = (curAct.dataset && curAct.dataset.fxHead != null) ||
          (typeof curAct.hasAttribute === 'function' && curAct.hasAttribute('data-fx-head'));
        const isSameKey = getDraftDataAttr(curAct, 'fxF', 'data-fx-f') === fxKey;
        if (!isDocRoot && !isHeadFallback && !isSameKey) return;
      }
      openDraftDetailsParents(area);
      if (typeof area.focus === 'function') {
        try {
          area.focus({ preventScroll: true });
        } catch {
          try { area.focus(); } catch {}
        }
      }
      const curVal = typeof area.value === 'string' ? area.value : '';
      const maxPos = curVal.length;
      if (snap.selStart !== null || snap.selEnd !== null) {
        const rawStart = typeof snap.selStart === 'number' && Number.isFinite(snap.selStart)
          ? snap.selStart
          : (typeof snap.selEnd === 'number' && Number.isFinite(snap.selEnd) ? snap.selEnd : maxPos);
        const rawEnd = typeof snap.selEnd === 'number' && Number.isFinite(snap.selEnd) ? snap.selEnd : rawStart;
        const start = Math.max(0, Math.min(maxPos, Math.trunc(rawStart)));
        const end = Math.max(start, Math.min(maxPos, Math.trunc(rawEnd)));
        const dir = snap.selDir === 'forward' || snap.selDir === 'backward' || snap.selDir === 'none'
          ? snap.selDir
          : 'none';
        if (typeof area.setSelectionRange === 'function') {
          try {
            area.setSelectionRange(start, end, dir);
          } catch {
            try { area.setSelectionRange(start, end); } catch {}
          }
        } else {
          try {
            area.selectionStart = start;
            area.selectionEnd = end;
            area.selectionDirection = dir;
          } catch {}
        }
      }
      if (typeof snap.scrollTop === 'number' && Number.isFinite(snap.scrollTop) && snap.scrollTop >= 0) {
        try { area.scrollTop = snap.scrollTop; } catch {}
      }
    });
  };

  const makeEditableDraft = (labelText, valText, draftKind = '', itemId = '') => {
    const baseText = String(valText ?? '');
    const noteSlot = findBriefNote(draftKind, itemId);
    const wrap = el('div', 'ar-brief-draft-wrap');
    wrap.style.width = '100%';
    wrap.style.maxWidth = '100%';
    wrap.style.minWidth = '0';
    wrap.style.boxSizing = 'border-box';

    const draftKey = draftMap
      ? JSON.stringify([draftScope, String(draftKind), String(itemId), baseText])
      : '';
    const savedVal = draftMap && draftKey && draftMap.has(draftKey) ? draftMap.get(draftKey) : baseText;
    const area = el('textarea', 'fx-in ar-brief-suggest-in');
    area.setAttribute('aria-label', labelText);
    bindBriefDraftFocus(area, draftKind, itemId);
    area.wrap = 'soft';
    area.style.display = 'block';
    area.style.width = '100%';
    area.style.maxWidth = '100%';
    area.style.height = 'auto';
    area.style.minHeight = '6.5rem';
    area.style.boxSizing = 'border-box';
    area.style.marginTop = '6px';
    area.style.whiteSpace = 'pre-wrap';
    area.style.overflowWrap = 'anywhere';
    area.style.font = 'inherit';
    area.style.lineHeight = '1.5';
    area.style.padding = '10px 12px';
    area.style.resize = 'vertical';
    let protoDesc = null;
    for (let p = Object.getPrototypeOf(area); p && !protoDesc; p = Object.getPrototypeOf(p)) {
      protoDesc = Object.getOwnPropertyDescriptor(p, 'value');
    }

    if (noteSlot) {
      let slotVer = noteSlot.version;
      let slotHasText = noteSlot.hasText;
      let slotText = noteSlot.text;
      if (Array.isArray(rep.notes)) {
        for (const peer of rep.notes) {
          if (!peer || typeof peer !== 'object' || Array.isArray(peer)) continue;
          if (peer.kind !== noteSlot.kind || peer.token !== noteSlot.token || typeof peer.id !== 'string' || !peer.id) continue;
          if (typeof peer.version !== 'number' || !Number.isSafeInteger(peer.version) || peer.version <= slotVer) continue;
          if (peer.text !== undefined && peer.text !== null && typeof peer.text !== 'string') continue;
          slotVer = peer.version;
          slotHasText = typeof peer.text === 'string';
          slotText = slotHasText ? clampBriefNoteText(peer.text) : null;
        }
      }
      const noteStateKey = JSON.stringify(['note', draftScope, String(rep.localKey), noteSlot.kind, noteSlot.token, baseText]);
      let state = draftMap ? draftMap.get(noteStateKey) : null;
      if (!state) {
        const sessionKey = String(rep.localKey);
        const initServerText = slotHasText ? slotText : null;
        let initVer = slotVer;
        let initTarget = initServerText;
        let initCur = slotHasText ? slotText : baseText;
        let initForceNull = false;
        let initError = false;
        const pending = readBriefPending(sessionKey, noteSlot.kind, noteSlot.token);
        if (pending) {
          const differs = pending.forceNull
            ? initServerText !== null
            : (pending.targetText !== null && pending.targetText !== initServerText && !(initServerText === null && pending.targetText === baseText));
          if (differs) {
            const canAdvance = (slotVer === pending.baseVersion && initServerText === pending.serverText)
              || (pending.hasSent && slotVer > pending.baseVersion && initServerText === pending.sentText);
            initVer = canAdvance ? slotVer : pending.baseVersion;
            initTarget = pending.forceNull ? null : pending.targetText;
            initCur = pending.forceNull && pending.targetText === null ? baseText : pending.curText;
            initForceNull = Boolean(pending.forceNull);
            initError = true;
          } else {
            clearBriefPending(sessionKey, noteSlot.kind, noteSlot.token);
          }
        }
        state = {
          session: sessionKey, id: noteSlot.id, kind: noteSlot.kind, token: noteSlot.token, version: initVer,
          serverText: initServerText, targetText: initTarget, curText: initCur,
          forceNull: initForceNull, inFlight: false, composing: false, error: initError, everSaved: slotHasText,
          ui: null, views: new Set(), saveFn: null, latestRep: rep,
        };
        if (draftMap) draftMap.set(noteStateKey, state);
      } else {
        state.id = noteSlot.id;
        state.latestRep = rep;
        const hasFocused = state.views && [...state.views].some(v => v.area && v.area.isConnected !== false && typeof document !== 'undefined' && document.activeElement === v.area);
        if (state.composing && !hasFocused) state.composing = false;
        if (slotVer > state.version && !state.inFlight && !state.forceNull && state.targetText === state.serverText) {
          const nextSrv = slotHasText ? slotText : null;
          state.version = slotVer;
          state.serverText = nextSrv;
          state.targetText = nextSrv;
          state.curText = slotHasText ? slotText : baseText;
          state.error = false;
          if (slotHasText) state.everSaved = true;
        } else if (!state.inFlight && !state.composing) {
          const pending = readBriefPending(state.session, state.kind, state.token);
          if (pending) {
            const nextSrv = slotHasText ? slotText : null;
            if (pending.hasSent && slotVer > state.version && nextSrv === pending.sentText) {
              state.version = slotVer;
              state.serverText = nextSrv;
              if (slotHasText) state.everSaved = true;
            }
            state.targetText = pending.forceNull ? null : pending.targetText;
            state.curText = pending.forceNull && pending.targetText === null ? baseText : pending.curText;
            state.forceNull = Boolean(pending.forceNull);
            if (state.forceNull ? nextSrv !== null : (state.targetText !== null && state.targetText !== nextSrv && !(nextSrv === null && state.targetText === baseText))) {
              state.error = true;
            } else {
              state.targetText = nextSrv;
              state.curText = slotHasText ? slotText : baseText;
              state.forceNull = false;
              state.error = false;
              clearBriefPending(state.session, state.kind, state.token);
            }
          }
        }
      }

      const displayVal = state.curText;
      area.maxLength = 4000;
      area.setAttribute('maxlength', '4000');
      area.rows = Math.min(10, Math.max(4, displayVal.split('\n').length));

      let internalWrite = false;
      let fallbackVal = displayVal;
      const rawGetVal = () => (
        protoDesc && typeof protoDesc.get === 'function'
          ? String(protoDesc.get.call(area) ?? '')
          : fallbackVal
      );
      const rawSetVal = v => {
        const s = String(v ?? '');
        fallbackVal = s;
        internalWrite = true;
        try {
          if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(area, s);
          else area.value = s;
        } finally {
          internalWrite = false;
        }
      };
      rawSetVal(displayVal);
      try {
        Object.defineProperty(area, 'value', {
          configurable: true,
          enumerable: true,
          get() { return rawGetVal(); },
          set(v) {
            const s = String(v ?? '');
            fallbackVal = s;
            if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(this, s);
            if (!internalWrite) {
              state.curText = state.composing ? s : clampBriefNoteText(s);
            }
          },
        });
      } catch {}

      const foot = el('div', 'ar-brief-note-bar');
      foot.style.display = 'flex';
      foot.style.flexWrap = 'wrap';
      foot.style.alignItems = 'center';
      foot.style.justifyContent = 'space-between';
      foot.style.gap = '6px 12px';
      foot.style.marginTop = '6px';
      foot.style.width = '100%';
      foot.style.maxWidth = '100%';
      foot.style.minWidth = '0';
      foot.style.boxSizing = 'border-box';

      const infoWrap = el('div', 'ar-brief-note-info');
      infoWrap.style.display = 'flex';
      infoWrap.style.flexWrap = 'wrap';
      infoWrap.style.alignItems = 'center';
      infoWrap.style.gap = '4px 10px';
      infoWrap.style.minWidth = '0';
      infoWrap.style.maxWidth = '100%';

      const hintEl = el('span', 'ar-brief-privacy ar-brief-draft-hint', '수정한 초안은 이 컴퓨터에 자동 임시저장됩니다.');
      hintEl.style.margin = '0';
      hintEl.style.maxWidth = '100%';
      hintEl.style.overflowWrap = 'anywhere';

      const statusEl = el('span', 'ar-brief-privacy ar-brief-note-status');
      statusEl.setAttribute('aria-live', 'polite');
      statusEl.setAttribute('aria-atomic', 'true');
      statusEl.style.margin = '0';
      statusEl.style.fontWeight = '600';
      statusEl.style.maxWidth = '100%';
      statusEl.style.overflowWrap = 'anywhere';

      infoWrap.append(hintEl, statusEl);

      const actWrap = el('div', 'ar-brief-note-actions');
      actWrap.style.display = 'flex';
      actWrap.style.flexWrap = 'wrap';
      actWrap.style.alignItems = 'center';
      actWrap.style.gap = '6px';
      actWrap.style.minWidth = '0';
      actWrap.style.maxWidth = '100%';

      const styleNoteBtn = b => {
        b.type = 'button';
        b.style.font = 'inherit';
        b.style.fontSize = '0.8125rem';
        b.style.lineHeight = '1.4';
        b.style.padding = '3px 8px';
        b.style.border = '1px solid currentColor';
        b.style.borderRadius = '0';
        b.style.background = 'transparent';
        b.style.color = 'inherit';
        b.style.maxWidth = '100%';
        b.style.overflowWrap = 'anywhere';
      };

      const retryBtn = el('button', 'oss-ghost ar-brief-note-retry', '다시 시도');
      styleNoteBtn(retryBtn);
      retryBtn.hidden = true;
      retryBtn.style.display = 'none';

      const clearBtn = el('button', 'oss-ghost ar-brief-note-clear', '수정한 초안 지우기');
      styleNoteBtn(clearBtn);

      actWrap.append(retryBtn, clearBtn);
      foot.append(infoWrap, actWrap);

      const hasPendingOrSaved = () => (
        state.serverText !== null
        || state.targetText !== null
        || state.forceNull
        || state.curText !== baseText
        || state.inFlight
        || state.error
      );

      const syncUI = () => {
        if (state.inFlight) {
          statusEl.textContent = '저장 중...';
        } else if (state.error) {
          statusEl.textContent = '자동 저장에 실패했습니다. 작성한 내용을 복사해 두고 다시 시도해 주세요.';
        } else if (state.everSaved || state.serverText !== null) {
          statusEl.textContent = '저장됨';
        } else {
          statusEl.textContent = '';
        }
        if (state.error && !state.inFlight) {
          retryBtn.hidden = false;
          retryBtn.style.display = 'inline-block';
          retryBtn.style.cursor = 'pointer';
        } else {
          retryBtn.hidden = true;
          retryBtn.style.display = 'none';
        }
        const canClear = hasPendingOrSaved();
        clearBtn.disabled = !canClear;
        if (!canClear) clearBtn.setAttribute('disabled', '');
        else clearBtn.removeAttribute('disabled');
        clearBtn.style.opacity = canClear ? '1' : '0.42';
        clearBtn.style.cursor = canClear ? 'pointer' : 'default';
      };
      if (attachedLife && typeof attachedLife.saveNote === 'function') state.saveFn = attachedLife.saveNote;
      const syncView = () => {
        if (!state.composing && rawGetVal() !== state.curText) {
          internalWrite = true;
          try {
            fallbackVal = state.curText;
            if (protoDesc && typeof protoDesc.set === 'function') protoDesc.set.call(area, state.curText);
            else area.value = state.curText;
          } finally {
            internalWrite = false;
          }
          area.rows = Math.min(10, Math.max(4, state.curText.split('\n').length));
        }
        syncUI();
      };
      if (state.views) {
        for (const v of [...state.views]) {
          if (v.area === area || v.area.isConnected === false) state.views.delete(v);
        }
        state.views.add({ area, sync: syncView });
      }
      state.ui = () => {
        if (!state.views) return syncUI();
        for (const v of [...state.views]) {
          if (v.area.isConnected === false) state.views.delete(v);
          else v.sync();
        }
      };
      syncUI();

      const needsWrite = () => state.forceNull || state.targetText !== state.serverText;

      const runSaveLoop = async () => {
        if (state.inFlight || state.composing || !needsWrite()) {
          if (state.ui) state.ui();
          return;
        }
        const saveFn = (attachedLife && typeof attachedLife.saveNote === 'function' ? attachedLife.saveNote : null) || state.saveFn;
        if (!saveFn) {
          state.error = true;
          if (state.ui) state.ui();
          return;
        }
        state.inFlight = true;
        state.error = false;
        if (state.ui) state.ui();
        try {
          while (!state.composing && needsWrite()) {
            const liveRep = sc?.brief?.report || state.latestRep || rep;
            if (liveRep && isBriefHex64(liveRep.localKey) && liveRep.localKey !== state.session) {
              state.inFlight = false;
              return;
            }
            let sendId = state.id;
            if (liveRep && liveRep.localKey === state.session && Array.isArray(liveRep.notes)) {
              if (!liveRep.notes.some(n => n && typeof n.id === 'string' && n.id === sendId && n.kind === state.kind && n.token === state.token)) {
                const alt = liveRep.notes.find(n => n && typeof n.id === 'string' && n.id && n.kind === state.kind && n.token === state.token);
                if (alt) sendId = state.id = alt.id;
              }
            }
            const sendingNull = state.forceNull && state.targetText === null;
            const sendText = sendingNull ? null : state.targetText;
            const sendVersion = state.version;
            writeBriefPending(state, baseText, { version: sendVersion, text: sendText });
            let res;
            try {
              res = await saveFn({ session: state.session, id: sendId, kind: state.kind, token: state.token, version: sendVersion, text: sendText });
            } catch {
              res = { ok: false, code: 'CALL_FAILED' };
            }
            const postRep = sc?.brief?.report;
            if ((res && res.stale === true) || (postRep && isBriefHex64(postRep.localKey) && postRep.localKey !== state.session)) {
              state.inFlight = false;
              return;
            }
            if (res && res.ok === true && typeof res.version === 'number' && Number.isSafeInteger(res.version) && res.version >= 0) {
              if (res.version < state.version) {
                writeBriefPending(state, baseText, false);
                break;
              }
              state.version = res.version;
              state.serverText = sendText;
              if (sendText === null && state.targetText === null) state.forceNull = false;
              state.everSaved = true;
              state.error = false;
              const settledText = state.serverText !== null ? state.serverText : baseText;
              if (!state.composing && !needsWrite() && state.curText === settledText) {
                clearBriefPending(state.session, state.kind, state.token);
              } else {
                writeBriefPending(state, baseText, false);
              }
            } else {
              writeBriefPending(state, baseText, false);
              state.error = true;
              break;
            }
          }
        } finally {
          state.inFlight = false;
          if (state.ui) state.ui();
        }
      };

      const applyUserEdit = (rawStr, isComp) => {
        state.composing = Boolean(isComp);
        if (state.composing) {
          state.curText = rawStr;
          writeBriefPending(state, baseText);
          if (state.ui) state.ui();
          return;
        }
        const nextStr = clampBriefNoteText(rawStr);
        if (rawStr !== nextStr) rawSetVal(nextStr);
        state.curText = nextStr;
        state.forceNull = false;
        if (state.serverText === null && !state.inFlight && nextStr === baseText) {
          state.targetText = null;
          state.error = false;
        } else {
          state.targetText = nextStr;
          if (state.targetText !== state.serverText || !state.inFlight) state.error = false;
        }
        writeBriefPending(state, baseText);
        area.rows = Math.min(10, Math.max(4, nextStr.split('\n').length));
        runSaveLoop();
      };

      if (typeof area.addEventListener === 'function') {
        area.addEventListener('compositionstart', () => {
          state.composing = true;
        });
        area.addEventListener('compositionend', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          applyUserEdit(String(v ?? ''), false);
        });
        area.addEventListener('input', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          const isComp = Boolean(
            state.composing
            || (e && (e.isComposing === true || e.inputType === 'insertCompositionText'))
          );
          applyUserEdit(String(v ?? ''), isComp);
        });
        area.addEventListener('change', e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : rawGetVal();
          applyUserEdit(String(v ?? ''), false);
        });
        area.addEventListener('blur', () => {
          if (state.composing) applyUserEdit(rawGetVal(), false);
        });
      }
      if (typeof retryBtn.addEventListener === 'function') {
        retryBtn.addEventListener('click', e => {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          state.error = false;
          if (typeof area.focus === 'function') area.focus();
          runSaveLoop();
        });
      }
      if (typeof clearBtn.addEventListener === 'function') {
        clearBtn.addEventListener('click', e => {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          if (!hasPendingOrSaved()) return;
          state.composing = false;
          state.error = false;
          state.curText = baseText;
          state.targetText = null;
          state.forceNull = true;
          writeBriefPending(state, baseText);
          rawSetVal(baseText);
          area.rows = Math.min(10, Math.max(4, baseText.split('\n').length));
          if (typeof area.focus === 'function') area.focus();
          runSaveLoop();
        });
      }

      wrap.append(area, foot);
      return wrap;
    }

    area.rows = Math.min(10, Math.max(4, savedVal.split('\n').length));
    area.value = savedVal;
    if (draftMap && draftKey) {
      const syncDraft = nextVal => {
        const str = String(nextVal ?? '');
        if (str === baseText) draftMap.delete(draftKey);
        else draftMap.set(draftKey, str);
      };
      let curVal = savedVal;
      try {
        if (protoDesc && typeof protoDesc.get === 'function' && typeof protoDesc.set === 'function') {
          Object.defineProperty(area, 'value', {
            configurable: true,
            enumerable: true,
            get() { return protoDesc.get.call(this); },
            set(v) {
              protoDesc.set.call(this, v);
              syncDraft(protoDesc.get.call(this));
            },
          });
        } else {
          Object.defineProperty(area, 'value', {
            configurable: true,
            enumerable: true,
            get() { return curVal; },
            set(v) {
              curVal = String(v ?? '');
              syncDraft(curVal);
            },
          });
        }
      } catch {}
      if (typeof area.addEventListener === 'function') {
        const onEdit = e => {
          const v = e && e.target && typeof e.target.value === 'string' ? e.target.value : area.value;
          curVal = String(v ?? '');
          syncDraft(curVal);
        };
        area.addEventListener('input', onEdit);
        area.addEventListener('change', onEdit);
      }
    }
    const keepHint = el(
      'p',
      'ar-brief-privacy ar-brief-draft-hint',
      '편집한 글은 이 보고를 보는 동안만 유지됩니다. 새로 조회하거나 나가기 전에 복사해 주세요.'
    );
    keepHint.style.margin = '6px 0 0';
    keepHint.style.maxWidth = '100%';
    keepHint.style.overflowWrap = 'anywhere';
    wrap.append(area, keepHint);
    return wrap;
  };

  let coachBlock = null;
  const rawCoach = rep.coach && typeof rep.coach === 'object' && !Array.isArray(rep.coach) && typeof rep.coach.on === 'boolean'
    ? rep.coach
    : null;
  if (rawCoach) {
    const coachOn = rawCoach.on === true;
    const coachConfirm = coachOn && Boolean(sc.briefCoachConfirm || attachedLife?.coachConfirm);
    const coachSummary = typeof rawCoach.summary === 'string' ? rawCoach.summary.trim() : '';
    const coachSamples = typeof rawCoach.samples === 'number' && Number.isFinite(rawCoach.samples) && rawCoach.samples >= 0
      ? Math.floor(rawCoach.samples)
      : 0;
    const coachBox = el('div', 'ar-brief-coach');
    coachBox.setAttribute('role', 'region');
    coachBox.setAttribute('aria-label', '내 답장 방식');
    coachBox.style.width = '100%';
    coachBox.style.maxWidth = '100%';
    coachBox.style.boxSizing = 'border-box';
    coachBox.style.padding = '10px 12px';
    coachBox.style.marginTop = '8px';
    coachBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

    const coachTop = el('div', 'ar-brief-coachhead');
    coachTop.style.display = 'flex';
    coachTop.style.flexWrap = 'wrap';
    coachTop.style.alignItems = 'center';
    coachTop.style.justifyContent = 'space-between';
    coachTop.style.gap = '6px 10px';

    const coachMeta = el('div', 'ar-brief-coachmeta');
    coachMeta.style.display = 'flex';
    coachMeta.style.flexWrap = 'wrap';
    coachMeta.style.alignItems = 'center';
    coachMeta.style.gap = '6px 8px';
    coachMeta.style.minWidth = '0';
    coachMeta.append(
      el('strong', 'ar-brief-kicker', '내 답장 방식'),
      el('span', coachOn ? 'ar-brief-mode' : 'ar-brief-stale', coachOn ? '켜짐' : '꺼짐')
    );
    const sampleStat = el('span', 'ar-brief-barstat');
    sampleStat.append(el('span', '', '표본 '), num(coachSamples + '건'));
    coachMeta.append(sampleStat);

    const coachBtn = btn(
      coachOn ? '끄고 초기화' : '배우기',
      'ar-brief-coach',
      coachOn ? 'off' : 'on',
      coachOn ? 'oss-ghost' : 'oss-ghost ar-brief-accent',
      busy || coachConfirm
    );
    coachTop.append(coachMeta, coachBtn);
    coachBox.append(coachTop);

    if (coachConfirm) {
      const confirmWrap = el('div', 'ar-brief-coach-confirm');
      confirmWrap.style.marginTop = '8px';
      confirmWrap.style.padding = '8px 10px';
      confirmWrap.style.border = '1px solid rgba(128, 128, 128, 0.25)';
      const confirmMsg = el('p', 'ar-brief-privacy', '내 답장 방식을 끄고 학습 내용을 초기화할까요?');
      confirmMsg.style.margin = '0 0 6px';
      confirmMsg.style.overflowWrap = 'anywhere';
      const confirmActs = el('div', 'ar-brief-clearacts');
      confirmActs.style.display = 'flex';
      confirmActs.style.flexWrap = 'wrap';
      confirmActs.style.gap = '6px 8px';
      confirmActs.append(
        btn('확인', 'ar-brief-coach', 'confirm', 'oss-ghost ar-brief-accent', busy),
        btn('취소', 'ar-brief-coach', 'cancel', 'oss-ghost', busy)
      );
      confirmWrap.append(confirmMsg, confirmActs);
      coachBox.append(confirmWrap);
    }

    const coachGuide = el(
      'p',
      'ar-brief-privacy',
      '켜면 이 PC의 다음 7일 보고부터 보낸 답장의 반복 어투와 순서만 참고하며, 끄면 학습 내용을 초기화합니다.'
    );
    coachGuide.style.margin = '6px 0 0';
    coachGuide.style.overflowWrap = 'anywhere';
    coachBox.append(coachGuide);

    if (coachSummary) {
      const coachSumEl = el('p', 'ar-brief-detsum', coachSummary);
      coachSumEl.style.margin = '6px 0 0';
      coachSumEl.style.overflowWrap = 'anywhere';
      coachSumEl.style.wordBreak = 'break-word';
      coachBox.append(coachSumEl);
    }
    if (coachSamples === 0) {
      const noSampleEl = el('p', 'ar-brief-privacy', '학습된 표본이 없습니다. 서로 다른 대화의 유효한 답장 3건부터 학습합니다.');
      noSampleEl.style.margin = '6px 0 0';
      noSampleEl.style.overflowWrap = 'anywhere';
      coachBox.append(noSampleEl);
    } else if (coachSamples < 3 && !coachSummary) {
      const moreSampleEl = el('p', 'ar-brief-privacy', '서로 다른 대화의 유효한 답장 3건부터 학습합니다.');
      moreSampleEl.style.margin = '6px 0 0';
      moreSampleEl.style.overflowWrap = 'anywhere';
      coachBox.append(moreSampleEl);
    }
    coachBlock = coachBox;
  }

  let lwBlock = null;
  const rawLw = rep.longWait && typeof rep.longWait === 'object' && !Array.isArray(rep.longWait)
    && (rep.longWait.partial === true || Array.isArray(rep.longWait.items))
    ? rep.longWait
    : null;
  if (rawLw) {
    const lwPartial = rawLw.partial === true;
    const lwItems = lwPartial || !Array.isArray(rawLw.items)
      ? []
      : rawLw.items.filter(x => x && typeof x === 'object' && !Array.isArray(x));
    const lwBox = el('details', 'ar-brief-longwait');
    if (typeof lwBox.setAttribute === 'function') lwBox.setAttribute('open', '');
    lwBox.open = true;
    lwBox.style.width = '100%';
    lwBox.style.maxWidth = '100%';
    lwBox.style.boxSizing = 'border-box';
    lwBox.style.padding = '10px 12px';
    lwBox.style.marginTop = '8px';
    lwBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

    const lwSum = el('summary', 'ar-brief-longwaitsum');
    lwSum.style.display = 'flex';
    lwSum.style.flexWrap = 'wrap';
    lwSum.style.alignItems = 'center';
    lwSum.style.gap = '6px 8px';
    lwSum.style.cursor = 'pointer';
    lwSum.append(el('strong', 'ar-brief-kicker', '장기 미회신'));
    if (!lwPartial) {
      lwSum.append(num(lwItems.length + '건', lwItems.length > 0 ? 'is-need' : ''));
    }
    if (typeof HTMLDetailsElement === 'undefined' || !(lwBox instanceof HTMLDetailsElement)) {
      lwSum.tabIndex = 0;
      const toggleLw = () => {
        const isOpen = lwBox.open === true || (typeof lwBox.hasAttribute === 'function' && lwBox.hasAttribute('open'));
        if (!isOpen) {
          if (typeof lwBox.setAttribute === 'function') lwBox.setAttribute('open', '');
          lwBox.open = true;
        } else {
          if (typeof lwBox.removeAttribute === 'function') lwBox.removeAttribute('open');
          lwBox.open = false;
        }
      };
      lwSum.addEventListener('click', e => {
        e.preventDefault();
        toggleLw();
      });
      lwSum.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleLw();
        }
      });
    }
    lwBox.append(lwSum);

    if (lwPartial) {
      const holdNote = el('p', 'ar-brief-privacy', '기록을 모두 읽지 못해 연락 추천을 보류했습니다.');
      holdNote.style.margin = '6px 0 0';
      holdNote.style.overflowWrap = 'anywhere';
      lwBox.append(holdNote);
    } else {
      const lwNote = el(
        'p',
        'ar-brief-privacy',
        lwItems.length === 0
          ? '최근 7일을 제외한 30일 내 견적과 제안입니다.'
          : '최근 7일을 제외한 30일 내 견적과 제안입니다. 이 대화에서 회신 미확인 상태이므로 다른 경로로 이미 답이 왔는지 먼저 확인해 주세요.'
      );
      lwNote.style.margin = '6px 0 0';
      lwNote.style.overflowWrap = 'anywhere';
      lwBox.append(lwNote);

      if (lwItems.length === 0) {
        const lwEmpty = el('p', 'ar-brief-privacy', '장기 미회신 항목이 없습니다.');
        lwEmpty.style.margin = '6px 0 0';
        lwBox.append(lwEmpty);
      } else {
        const lwList = el('ul', 'ar-brief-longwaitlist');
        lwList.style.listStyle = 'none';
        lwList.style.margin = '8px 0 0';
        lwList.style.padding = '0';
        lwList.style.maxWidth = '100%';
        for (const rawIt of lwItems) {
          const lwId = String(rawIt.id ?? '');
          const lwParty = String(rawIt.party ?? '').trim();
          const lwSubject = String(rawIt.subject ?? '').trim();
          const lwDate = String(rawIt.date ?? '').trim();
          const lwCanOpen = rawIt.canOpen === true;
          const lwSuggest = typeof rawIt.suggestion === 'string' && rawIt.suggestion.trim()
            ? rawIt.suggestion.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
            : '';

          const li = el('li', 'ar-brief-longwaititem');
          li.style.padding = '8px 0';
          li.style.borderTop = '1px solid rgba(128, 128, 128, 0.2)';
          li.style.maxWidth = '100%';
          li.style.boxSizing = 'border-box';

          const itemTop = el('div', 'ar-brief-longwaittop');
          itemTop.style.display = 'flex';
          itemTop.style.flexWrap = 'wrap';
          itemTop.style.alignItems = 'center';
          itemTop.style.justifyContent = 'space-between';
          itemTop.style.gap = '4px 8px';

          const itemMeta = el('div', 'ar-brief-longwaitmeta');
          itemMeta.style.display = 'flex';
          itemMeta.style.flexWrap = 'wrap';
          itemMeta.style.alignItems = 'center';
          itemMeta.style.gap = '4px 8px';
          itemMeta.style.minWidth = '0';
          itemMeta.append(el('span', 'ar-brief-st', '이 대화에서 회신 미확인'));
          const partyEl = el('strong', 'ar-brief-party', lwParty || '상대 미확인');
          partyEl.style.overflowWrap = 'anywhere';
          partyEl.style.wordBreak = 'break-word';
          itemMeta.append(partyEl);
          if (lwDate) itemMeta.append(num(fmtDateTime(lwDate), 'ar-brief-date'));
          itemTop.append(itemMeta);

          if (lwCanOpen && lwId) {
            itemTop.append(btn('원문 보기', 'ar-brief-open', lwId, 'oss-ghost', busy));
          }

          const subjEl = el('p', 'ar-brief-detsubj', lwSubject || '(제목 없음)');
          subjEl.style.margin = '4px 0 0';
          subjEl.style.overflowWrap = 'anywhere';
          subjEl.style.wordBreak = 'break-word';
          li.append(itemTop, subjEl);

          if (lwSuggest) {
            const draftTitle = `${lwParty || lwSubject || '장기 미회신'} 연락 초안`;
            const lwDraftId = String(lwId || JSON.stringify([lwDate, lwParty, lwSubject]));
            li.append(makeEditableDraft(draftTitle, lwSuggest, 'longwait', lwDraftId));
          }
          lwList.append(li);
        }
        lwBox.append(lwList);
      }
    }
    lwBlock = lwBox;
  }

  const allItems = Array.isArray(rep.items) ? rep.items : [];
  const items = allItems.filter(it => !isTestMail(it));
  const testItems = allItems.filter(isTestMail);
  const hasFollowups = Array.isArray(rep.followups);
  const followups = hasFollowups ? rep.followups.filter(it => it && typeof it === 'object') : [];
  const todoItems = followups.filter(it => !isFollowupDone(it));
  const doneItems = followups.filter(isFollowupDone);
  const { urgent, need, direct, wait, byStatus } = tallyItems(items);
  const originals = readOriginals(rep);

  /* 보고 시각, 범위, 긴급·답장 필요·직접 처리·회신 대기 집계 */
  const metaBox = el('div', 'ar-brief-reporthead');
  const titleLine = el('div', 'ar-brief-rtitleline');
  titleLine.append(el('h4', 'ar-brief-rtitle', rep.title || '메일 정리 보고'));
  if (brief.error) titleLine.append(el('span', 'ar-brief-stale', '지난 결과'));
  if (rep.grouped) titleLine.append(el('span', 'ar-brief-mode', '거래처별 묶음'));
  metaBox.append(titleLine);

  const sumDl = el('dl', 'ar-sumrow ar-brief-sumrow');
  const addStat = (label, valNode, tone = '') => {
    const cell = el('div', 'ar-brief-stat' + (tone ? ' ' + tone : ''));
    cell.append(el('dt', '', label));
    const dd = el('dd', '');
    if (typeof valNode === 'string') dd.textContent = valNode;
    else dd.append(valNode);
    cell.append(dd);
    sumDl.append(cell);
  };
  if (rep.period) addStat('범위', rep.period);
  if (rep.at != null) addStat('보고 시각', num(fmtDateTime(rep.at)));
  const fmtCnt = n => (rep.partial && n === 0 ? '확인분 없음' : n + '건');
  addStat('긴급', num(fmtCnt(urgent)), urgent > 0 ? 'is-urgent' : '');
  addStat('답장 필요', num(fmtCnt(need)), need > 0 ? 'is-need' : '');
  if (rep.originals != null || direct > 0) addStat('직접 처리', num(fmtCnt(direct)), direct > 0 ? 'is-need' : '');
  addStat('회신 대기', num(fmtCnt(wait)));
  const ioParts = [];
  if (rep.received != null && (!rep.partial || rep.received > 0)) ioParts.push(['받은 ', rep.received + '건']);
  if (rep.sent != null && (!rep.partial || rep.sent > 0)) ioParts.push(['보낸 ', rep.sent + '건']);
  if (ioParts.length) {
    const ioSpan = el('span', '');
    ioParts.forEach(([lab, val], i) => {
      if (i > 0) ioSpan.append(el('span', '', ', '));
      ioSpan.append(el('span', '', lab), num(val));
    });
    addStat('수발신', ioSpan);
  } else if (rep.partial) {
    addStat('수발신', '일부만 확인됨');
  }
  metaBox.append(sumDl);
  const isStaleReport = Boolean(
    brief.error || sc.briefUnreadable || brief.reportError || brief.reportLoadFailed || brief.reportUnreadable || rep.error
  );
  const invalidOrig = rep?.originals != null && originals === null;
  const attachments = readAttachments(rep);
  if (attachments) {
    const attLine = el('p', 'ar-brief-privacy ar-brief-attstat');
    attLine.style.margin = '8px 0 0';
    attLine.style.maxWidth = '100%';
    attLine.style.overflowWrap = 'anywhere';
    attLine.append(
      el('span', '', '첨부 '),
      num(attachments.total + '건'),
      el('span', '', ' 중 읽은 첨부 '),
      num(attachments.read + '건'),
      el('span', '', ', 직접 확인할 첨부 '),
      num(attachments.review + '건'),
      el('span', '', '입니다.')
    );
    metaBox.append(attLine);
  }
  if (typeof rep.fileCheck === 'boolean') {
    const fcLine = el(
      'p',
      'ar-brief-privacy',
      rep.fileCheck
        ? '이번 보고에서 이 컴퓨터에 별도 등록된 Gmail의 첨부 확인을 켰습니다.'
        : '이번 보고에서는 첨부를 확인하지 않았습니다.'
    );
    fcLine.style.margin = '4px 0 0';
    fcLine.style.maxWidth = '100%';
    fcLine.style.overflowWrap = 'anywhere';
    metaBox.append(fcLine);
  }
  sec.append(metaBox);

  const isIsoDayStr = v => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  {
    const calHex64Re = /^[0-9a-f]{64}$/i;
    const calUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const calDayRe = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
    const calTimeRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
    const calKindNames = { meeting: '미팅', submit: '제출 마감', pay: '결제 예정' };
    const isValidCalDay = v => {
      if (typeof v !== 'string' || !calDayRe.test(v)) return false;
      const [y, m, d] = v.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    };
    const readInpVal = node => {
      if (!node) return '';
      if (typeof node.value === 'string') return node.value.trim();
      if (typeof node.getAttribute === 'function') return String(node.getAttribute('value') || '').trim();
      return '';
    };
    const rawLocalKey = typeof rep.localKey === 'string' ? rep.localKey.trim() : '';
    const validLocalKey = calHex64Re.test(rawLocalKey) ? rawLocalKey : '';
    const rawCal = validLocalKey && rep.calendar && typeof rep.calendar === 'object' && !Array.isArray(rep.calendar)
      ? rep.calendar
      : null;
    const calZone = rawCal
      ? (rawCal.zone === undefined ? 'Asia/Seoul' : (typeof rawCal.zone === 'string' ? rawCal.zone.trim() : ''))
      : '';
    if (rawCal && calZone === 'Asia/Seoul' && (Array.isArray(rawCal.proposals) || Array.isArray(rawCal.events))) {
      const testIdSet = new Set(
        testItems
          .map(it => (typeof it?.id === 'string' ? it.id.trim() : ''))
          .filter(Boolean)
      );
      const itemById = new Map();
      for (const it of items) {
        const iid = typeof it?.id === 'string' ? it.id.trim() : '';
        if (iid && !itemById.has(iid)) itemById.set(iid, it);
      }
      const calEvents = [];
      const seenEventIds = new Set();
      if (Array.isArray(rawCal.events)) {
        for (const ev of rawCal.events) {
          if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
          const id = typeof ev.id === 'string' ? ev.id.trim() : '';
          const kind = typeof ev.kind === 'string' ? ev.kind.trim() : '';
          const day = typeof ev.day === 'string' ? ev.day.trim() : '';
          const rawTime = ev.time === undefined || ev.time === null ? '' : (typeof ev.time === 'string' ? ev.time.trim() : null);
          if (!calUuidRe.test(id) || seenEventIds.has(id) || !Object.hasOwn(calKindNames, kind) || !isValidCalDay(day)) continue;
          if (rawTime === null || (rawTime !== '' && !calTimeRe.test(rawTime))) continue;
          if (typeof ev.subject !== 'string') continue;
          const mailId = typeof ev.mailId === 'string' ? ev.mailId.trim() : '';
          if (mailId && testIdSet.has(mailId)) continue;
          seenEventIds.add(id);
          calEvents.push({ id, kind, day, time: rawTime, subject: ev.subject.trim(), mailId });
        }
      }
      const calProposals = [];
      const seenPropIds = new Set();
      if (Array.isArray(rawCal.proposals)) {
        for (const p of rawCal.proposals) {
          if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
          const id = typeof p.id === 'string' ? p.id.trim() : '';
          const mailId = typeof p.mailId === 'string' ? p.mailId.trim() : '';
          const kind = typeof p.kind === 'string' ? p.kind.trim() : '';
          if (!calUuidRe.test(id) || seenPropIds.has(id) || seenEventIds.has(id)) continue;
          if (!mailId || testIdSet.has(mailId) || !Object.hasOwn(calKindNames, kind)) continue;
          const rawDay = p.day === undefined || p.day === null ? '' : (typeof p.day === 'string' ? p.day.trim() : null);
          const rawTime = p.time === undefined || p.time === null ? '' : (typeof p.time === 'string' ? p.time.trim() : null);
          if (rawDay === null || rawTime === null) continue;
          const day = isValidCalDay(rawDay) ? rawDay : '';
          const time = calTimeRe.test(rawTime) ? rawTime : '';
          if (typeof p.reason !== 'string' || !p.reason.trim()) continue;
          seenPropIds.add(id);
          calProposals.push({ id, mailId, kind, day, time, reason: p.reason.trim() });
        }
      }

      const calOps = attachedLife && typeof attachedLife === 'object' ? (attachedLife.mailCal || null) : null;
      const calState = attachedLife && typeof attachedLife === 'object' && attachedLife.mailCalState && attachedLife.mailCalState.localKey === validLocalKey
        ? attachedLife.mailCalState
        : null;
      const calReportStale = Boolean(
        brief.error ||
        brief.reportError ||
        brief.reportLoadFailed ||
        brief.reportUnreadable ||
        rep.error ||
        sc.misses > 0
      );
      const calBlocked = Boolean(
        busy ||
        calState?.inFlight ||
        calReportStale ||
        sc.briefDisconnect ||
        sc.briefConnect
      );
      const hasChiefAgenda = typeof globalThis.synkDesktop?.solioChief?.agenda === 'function';

      const makeActionBtn = (label, variant, disabled, onClick) => {
        const node = btn(label, '', '', variant, disabled);
        if (node) {
          node.type = 'button';
          node.setAttribute?.('type', 'button');
          if (typeof node.addEventListener === 'function') {
            node.addEventListener('click', e => {
              e?.preventDefault?.();
              e?.stopPropagation?.();
              if (node.disabled || calBlocked) return;
              onClick();
            });
          }
        }
        return node;
      };

      const calBox = el('details', 'ar-brief-calendar');
      const savedOpen = draftMap ? draftMap.get('__cal_open__') : undefined;
      if (savedOpen !== false) {
        calBox.setAttribute?.('open', '');
        calBox.open = true;
      }
      calBox.style.boxSizing = 'border-box';
      calBox.style.width = '100%';
      calBox.style.maxWidth = '100%';
      calBox.style.margin = '10px 0';
      calBox.style.padding = '8px 12px';
      calBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
      if (typeof calBox.addEventListener === 'function') {
        calBox.addEventListener('toggle', () => {
          draftMap?.set('__cal_open__', Boolean(calBox.open));
        });
      }

      const calSum = el('summary', 'ar-brief-calsum');
      calSum.style.cursor = 'pointer';
      calSum.style.userSelect = 'none';
      calSum.style.display = 'flex';
      calSum.style.flexWrap = 'wrap';
      calSum.style.alignItems = 'center';
      calSum.style.gap = '4px 8px';
      if (typeof calSum.addEventListener === 'function') {
        calSum.addEventListener('focus', () => {
          calSum.style.outline = '2px solid CanvasText';
          calSum.style.outlineOffset = '2px';
        });
        calSum.addEventListener('blur', () => {
          calSum.style.outline = '';
          calSum.style.outlineOffset = '';
        });
        calSum.addEventListener('keydown', e => {
          if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (e.repeat) return;
            const isOpen = calBox.open === true || (typeof calBox.hasAttribute === 'function' && calBox.hasAttribute('open'));
            if (!isOpen) {
              calBox.setAttribute?.('open', '');
              calBox.open = true;
              draftMap?.set('__cal_open__', true);
            } else {
              calBox.removeAttribute?.('open');
              calBox.open = false;
              draftMap?.set('__cal_open__', false);
            }
          }
        });
      }
      const propCntSpan = el('span', 'ar-brief-privacy', '제안 ');
      propCntSpan.append(num(calProposals.length + '건'));
      const evCntSpan = el('span', 'ar-brief-privacy', '등록 ');
      evCntSpan.append(num(calEvents.length + '건'));
      calSum.append(
        el('strong', 'ar-brief-kicker', '메일 일정'),
        propCntSpan,
        evCntSpan,
        el('span', 'ar-brief-privacy', '서울 시간 (Asia/Seoul)')
      );
      calBox.append(calSum);

      const calBody = el('div', 'ar-brief-calbody');
      calBody.style.boxSizing = 'border-box';
      calBody.style.width = '100%';
      calBody.style.maxWidth = '100%';
      calBody.style.marginTop = '8px';

      if (!hasChiefAgenda) {
        const localOnlyLine = el('p', 'ar-brief-privacy ar-brief-cal-localonly', '이 PC의 메일 일정에만 등록됩니다.');
        localOnlyLine.style.margin = '0 0 4px';
        localOnlyLine.style.overflowWrap = 'anywhere';
        calBody.append(localOnlyLine);
      }
      const guideLine = el(
        'p',
        'ar-brief-privacy',
        hasChiefAgenda
          ? '일정은 서울 시간을 기준으로 사용자가 직접 확인해 등록하며 자동으로 등록하거나 메일 원문·개인정보를 외부로 보내지 않습니다. 시각이 있는 등록 일정만 일정 비서에서 확인해 회사 일정으로 따로 추가할 수 있습니다.'
          : '일정은 서울 시간을 기준으로 사용자가 직접 확인해 등록하며 자동으로 등록하거나 메일 원문·개인정보를 외부로 보내지 않습니다.'
      );
      guideLine.style.margin = '0 0 6px';
      guideLine.style.overflowWrap = 'anywhere';
      calBody.append(guideLine);

      if (calReportStale) {
        const staleLine = el('p', 'ar-brief-privacy ar-brief-cal-stale', '지난 결과에서는 일정을 등록하거나 취소할 수 없습니다. 메일 보고를 새로 조회한 뒤 진행해 주세요.');
        staleLine.style.margin = '0 0 6px';
        staleLine.style.overflowWrap = 'anywhere';
        calBody.append(staleLine);
      }

      const calNoticeEl = el('p', 'ar-brief-privacy ar-brief-cal-notice', calState?.notice || '');
      calNoticeEl.setAttribute?.('role', 'status');
      calNoticeEl.setAttribute?.('aria-live', 'polite');
      calNoticeEl.style.margin = calState?.notice ? '0 0 8px' : '0';
      calNoticeEl.style.overflowWrap = 'anywhere';
      if (!calState?.notice) calNoticeEl.style.display = 'none';
      const showCalNotice = text => {
        calNoticeEl.textContent = text || '';
        calNoticeEl.style.display = text ? 'block' : 'none';
        calNoticeEl.style.margin = text ? '0 0 8px' : '0';
      };
      calBody.append(calNoticeEl);

      const evSection = el('div', 'ar-brief-cal-events');
      evSection.setAttribute?.('role', 'region');
      evSection.setAttribute?.('aria-label', '등록한 메일 일정');
      evSection.style.boxSizing = 'border-box';
      evSection.style.width = '100%';
      evSection.style.maxWidth = '100%';
      const evHead = el('div', 'ar-brief-cal-subhead');
      evHead.style.display = 'flex';
      evHead.style.flexWrap = 'wrap';
      evHead.style.alignItems = 'center';
      evHead.style.gap = '4px 8px';
      evHead.style.marginBottom = '6px';
      const evHeadCnt = el('span', 'ar-brief-privacy');
      evHeadCnt.append(num(calEvents.length + '건'));
      evHead.append(el('strong', 'ar-brief-kicker', '등록한 메일 일정'), evHeadCnt);
      evSection.append(evHead);

      if (!calEvents.length) {
        const emptyEv = el('p', 'ar-brief-privacy', '등록한 메일 일정이 없습니다.');
        emptyEv.style.margin = '0 0 8px';
        evSection.append(emptyEv);
      } else {
        const evUl = el('ul', 'ar-brief-cal-list');
        evUl.style.listStyle = 'none';
        evUl.style.margin = '0 0 8px';
        evUl.style.padding = '0';
        for (const ev of calEvents) {
          const li = el('li', 'ar-brief-cal-item ar-brief-cal-event');
          li.style.boxSizing = 'border-box';
          li.style.width = '100%';
          li.style.maxWidth = '100%';
          li.style.padding = '8px 0';
          li.style.borderTop = '1px solid rgba(127, 127, 127, 0.22)';

          const kindTitle = calKindNames[ev.kind] || '일정';
          const durPart = ev.kind === 'meeting' ? ' · 30분' : '';
          const whenLabel = ev.time
            ? `${kindTitle}${durPart} · ${ev.day} ${ev.time} (서울 시간)`
            : `${kindTitle} · ${ev.day} (서울 기준 · 시각 없음)`;
          const metaLine = el('span', 'ar-brief-privacy', whenLabel);
          metaLine.style.display = 'block';
          metaLine.style.overflowWrap = 'anywhere';
          li.append(metaLine);

          const subjLine = el('strong', 'ar-brief-cal-subj', ev.subject || kindTitle);
          subjLine.style.display = 'block';
          subjLine.style.maxWidth = '100%';
          subjLine.style.overflowWrap = 'anywhere';
          subjLine.style.wordBreak = 'break-word';
          subjLine.style.margin = '2px 0 4px';
          li.append(subjLine);

          if (!ev.time) {
            const noTimeLine = el('span', 'ar-brief-privacy ar-brief-cal-notime', '시각이 없는 일정은 이 PC의 메일 일정에만 등록됩니다.');
            noTimeLine.style.display = 'block';
            noTimeLine.style.margin = '0 0 4px';
            noTimeLine.style.overflowWrap = 'anywhere';
            li.append(noTimeLine);
          }

          const evStartMs = ev.time ? Date.parse(`${ev.day}T${ev.time}:00+09:00`) : NaN;
          const chiefSavedKey = Number.isFinite(evStartMs) ? `${ev.id}:${evStartMs}` : '';
          const alreadyChiefSaved = Boolean(chiefSavedKey && calState?.chiefSaved?.has(chiefSavedKey));

          const actRow = el('div', 'ar-brief-cal-actions');
          actRow.style.display = 'flex';
          actRow.style.flexWrap = 'wrap';
          actRow.style.alignItems = 'center';
          actRow.style.gap = '6px';
          actRow.style.marginTop = '4px';

          if (ev.mailId) {
            const openMailBtn = btn('원문 보기', 'ar-brief-open', ev.mailId, 'oss-ghost', calBlocked);
            if (openMailBtn) actRow.append(openMailBtn);
          }

          const evNoticeText = calState?.eventNotices?.get(ev.id) || '';
          const evMsgEl = el('p', 'ar-brief-privacy ar-brief-cal-evmsg', evNoticeText);
          evMsgEl.setAttribute?.('role', 'status');
          evMsgEl.setAttribute?.('aria-live', 'polite');
          evMsgEl.style.margin = evNoticeText ? '6px 0 0' : '0';
          evMsgEl.style.overflowWrap = 'anywhere';
          if (!evNoticeText) evMsgEl.style.display = 'none';
          const setEvMsg = text => {
            evMsgEl.textContent = text || '';
            evMsgEl.style.display = text ? 'block' : 'none';
            evMsgEl.style.margin = text ? '6px 0 0' : '0';
          };

          if (ev.time && hasChiefAgenda) {
            if (alreadyChiefSaved) {
              actRow.append(el('span', 'ar-brief-privacy', '회사 일정 비서에 추가됨'));
            }
            const chiefBtn = makeActionBtn(
              alreadyChiefSaved ? '일정 비서에서 다시 확인' : '일정 비서에서 확인',
              'oss-ghost',
              calBlocked,
              async () => {
                if (!calOps || typeof calOps.previewChief !== 'function') {
                  setEvMsg('현재 화면에서 일정 비서 연결을 확인할 수 없습니다. 다시 조회해 주세요.');
                  return;
                }
                const r = await calOps.previewChief({ session: validLocalKey, id: ev.id });
                if (r && r.ok === false && r.message) setEvMsg(r.message);
              }
            );
            if (chiefBtn) actRow.append(chiefBtn);
          }

          const confirmWrap = el('div', 'ar-brief-cal-confirm');
          confirmWrap.style.boxSizing = 'border-box';
          confirmWrap.style.width = '100%';
          confirmWrap.style.maxWidth = '100%';
          confirmWrap.style.marginTop = '6px';
          confirmWrap.style.padding = '6px 8px';
          confirmWrap.style.border = '1px solid rgba(127, 127, 127, 0.28)';
          const isConfirmOpen = calState?.confirmCancelId === ev.id;
          confirmWrap.style.display = isConfirmOpen ? 'block' : 'none';

          const confirmTxt = el(
            'p',
            'ar-brief-privacy',
            hasChiefAgenda
              ? '이 메일 일정을 취소할까요? 회사 일정 비서에 추가한 일정은 따로 관리되며 메일 일정 취소와 별개입니다.'
              : '이 메일 일정을 취소할까요?'
          );
          confirmTxt.style.margin = '0 0 6px';
          confirmTxt.style.overflowWrap = 'anywhere';
          const confirmBtns = el('div', 'ar-brief-cal-confirmbtns');
          confirmBtns.style.display = 'flex';
          confirmBtns.style.flexWrap = 'wrap';
          confirmBtns.style.gap = '6px';

          const cancelTrigBtn = makeActionBtn('일정 취소', 'oss-ghost', calBlocked, () => {
            confirmWrap.style.display = 'block';
            calOps?.setCancelConfirm?.(ev.id);
          });
          if (cancelTrigBtn) actRow.append(cancelTrigBtn);

          const doCancelBtn = makeActionBtn('일정 취소 확인', 'oss-ghost ar-brief-danger', calBlocked, async () => {
            if (!calOps || typeof calOps.cancelEvent !== 'function') {
              setEvMsg('일정 취소 요청을 처리할 수 없습니다. 보고를 다시 조회해 주세요.');
              return;
            }
            const r = await calOps.cancelEvent({ session: validLocalKey, id: ev.id });
            if (r && r.ok === false && r.message) setEvMsg(r.message);
          });
          const keepEvBtn = makeActionBtn('유지', 'oss-ghost', calBlocked, () => {
            confirmWrap.style.display = 'none';
            calOps?.setCancelConfirm?.('');
          });
          if (doCancelBtn) confirmBtns.append(doCancelBtn);
          if (keepEvBtn) confirmBtns.append(keepEvBtn);
          confirmWrap.append(confirmTxt, confirmBtns);

          li.append(actRow, confirmWrap);

          const activePv = hasChiefAgenda && ev.time && calState?.chiefPreview &&
            calState.chiefPreview.eventId === ev.id &&
            calState.chiefPreview.localKey === validLocalKey &&
            calState.chiefPreview.day === ev.day &&
            calState.chiefPreview.time === ev.time &&
            calState.chiefPreview.kind === ev.kind
            ? calState.chiefPreview
            : null;
          if (activePv) {
            const pvBox = el('div', 'ar-brief-cal-chiefpreview');
            pvBox.setAttribute?.('role', 'region');
            pvBox.setAttribute?.('aria-label', '회사 일정 비서 추가 확인');
            pvBox.style.boxSizing = 'border-box';
            pvBox.style.width = '100%';
            pvBox.style.maxWidth = '100%';
            pvBox.style.marginTop = '6px';
            pvBox.style.padding = '8px 10px';
            pvBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';

            const pvTitleLine = el(
              'p',
              'ar-brief-privacy',
              `전달 제목: ${activePv.title} (메일 제목·본문·주소는 보내지 않고 종류 제목만 전달합니다)`
            );
            pvTitleLine.style.margin = '0 0 4px';
            pvTitleLine.style.overflowWrap = 'anywhere';

            const pvTimeLine = el(
              'p',
              'ar-brief-privacy',
              `서울 일시 및 길이: ${activePv.day} ${activePv.time} (서울 시간 · 30분)`
            );
            pvTimeLine.style.margin = '0 0 4px';
            pvTimeLine.style.overflowWrap = 'anywhere';

            const pvPolicyLine = el(
              'p',
              'ar-brief-privacy',
              '회사 일정은 일정 비서에서 따로 관리되며 메일 일정 취소와 별개입니다. 구글 등 외부 캘린더로 전송하지 않습니다.'
            );
            pvPolicyLine.style.margin = '0 0 6px';
            pvPolicyLine.style.overflowWrap = 'anywhere';

            const pvBtnRow = el('div', 'ar-brief-cal-pvbtns');
            pvBtnRow.style.display = 'flex';
            pvBtnRow.style.flexWrap = 'wrap';
            pvBtnRow.style.gap = '6px';
            const confirmChiefBtn = makeActionBtn('회사 일정에 추가 확정', 'oss-ghost ar-brief-accent', calBlocked, async () => {
              if (!calOps || typeof calOps.saveChief !== 'function') {
                setEvMsg('회사 일정 저장을 진행할 수 없습니다. 다시 확인해 주세요.');
                return;
              }
              const r = await calOps.saveChief({ session: validLocalKey, id: ev.id });
              if (r && r.message) setEvMsg(r.message);
            });
            const closePvBtn = makeActionBtn('닫기', 'oss-ghost', calBlocked, () => {
              pvBox.style.display = 'none';
              calOps?.clearChiefPreview?.(ev.id);
            });
            if (confirmChiefBtn) pvBtnRow.append(confirmChiefBtn);
            if (closePvBtn) pvBtnRow.append(closePvBtn);

            pvBox.append(pvTitleLine, pvTimeLine, pvPolicyLine, pvBtnRow);
            li.append(pvBox);
          }

          li.append(evMsgEl);
          evUl.append(li);
        }
        evSection.append(evUl);
      }
      calBody.append(evSection);

      const propSection = el('div', 'ar-brief-cal-proposals');
      propSection.setAttribute?.('role', 'region');
      propSection.setAttribute?.('aria-label', '일정 제안');
      propSection.style.boxSizing = 'border-box';
      propSection.style.width = '100%';
      propSection.style.maxWidth = '100%';
      propSection.style.paddingTop = '8px';
      propSection.style.borderTop = '1px solid rgba(127, 127, 127, 0.28)';
      const propHead = el('div', 'ar-brief-cal-subhead');
      propHead.style.display = 'flex';
      propHead.style.flexWrap = 'wrap';
      propHead.style.alignItems = 'center';
      propHead.style.gap = '4px 8px';
      propHead.style.marginBottom = '6px';
      const propHeadCnt = el('span', 'ar-brief-privacy');
      propHeadCnt.append(num(calProposals.length + '건'));
      propHead.append(el('strong', 'ar-brief-kicker', '일정 제안'), propHeadCnt);
      propSection.append(propHead);

      if (!calProposals.length) {
        const emptyProp = el('p', 'ar-brief-privacy', '확인할 메일 일정 제안이 없습니다.');
        emptyProp.style.margin = '0';
        propSection.append(emptyProp);
      } else {
        const propUl = el('ul', 'ar-brief-cal-list');
        propUl.style.listStyle = 'none';
        propUl.style.margin = '0';
        propUl.style.padding = '0';
        for (const prop of calProposals) {
          const li = el('li', 'ar-brief-cal-item ar-brief-cal-proposal');
          li.style.boxSizing = 'border-box';
          li.style.width = '100%';
          li.style.maxWidth = '100%';
          li.style.padding = '8px 0';
          li.style.borderTop = '1px solid rgba(127, 127, 127, 0.22)';

          const draftKey = `__cal_prop__:${validLocalKey}:${prop.id}`;
          if (calState?.clearedProps?.has(prop.id)) {
            draftMap?.delete(draftKey);
            calState.clearedProps.delete(prop.id);
          }
          const savedEdit = draftMap?.get(draftKey);
          const initDay = savedEdit && typeof savedEdit.day === 'string' ? savedEdit.day : prop.day;
          const initTime = savedEdit && typeof savedEdit.time === 'string' ? savedEdit.time : prop.time;

          const kindTitle = calKindNames[prop.kind] || '일정';
          const kindBadgeText = prop.kind === 'meeting'
            ? '미팅 · 30분 · 서울 시간'
            : `${kindTitle} · 서울 시간`;
          const sugWhen = prop.day
            ? (prop.time
              ? `제안 일시 ${prop.day} ${prop.time}`
              : (prop.kind === 'meeting' ? `제안 날짜 ${prop.day} (시작 시각 입력 필요)` : `제안 날짜 ${prop.day} (시각 생략 가능)`))
            : (prop.kind === 'meeting' ? '날짜·시각 입력 필요' : '날짜 입력 필요 (시각 생략 가능)');
          const topMeta = el('span', 'ar-brief-privacy', `${kindBadgeText} · ${sugWhen}`);
          topMeta.style.display = 'block';
          topMeta.style.overflowWrap = 'anywhere';
          li.append(topMeta);

          const matchedItem = itemById.get(prop.mailId);
          const mailTitle = matchedItem && typeof (matchedItem.subject ?? matchedItem.title) === 'string'
            ? String(matchedItem.subject ?? matchedItem.title).trim()
            : '';
          if (mailTitle) {
            const mailSubjEl = el('strong', 'ar-brief-cal-mailsubj', mailTitle);
            mailSubjEl.style.display = 'block';
            mailSubjEl.style.maxWidth = '100%';
            mailSubjEl.style.overflowWrap = 'anywhere';
            mailSubjEl.style.wordBreak = 'break-word';
            mailSubjEl.style.margin = '2px 0';
            li.append(mailSubjEl);
          }

          const reasonLine = el('p', 'ar-brief-privacy ar-brief-cal-reason');
          reasonLine.style.margin = '2px 0 6px';
          reasonLine.style.maxWidth = '100%';
          reasonLine.style.overflowWrap = 'anywhere';
          reasonLine.style.wordBreak = 'break-word';
          reasonLine.append(
            el('span', 'ar-brief-kicker', '근거 '),
            el('span', 'ar-brief-cal-reasontext', prop.reason)
          );
          li.append(reasonLine);

          const fieldRow = el('div', 'ar-brief-cal-fields');
          fieldRow.style.display = 'flex';
          fieldRow.style.flexWrap = 'wrap';
          fieldRow.style.alignItems = 'flex-end';
          fieldRow.style.gap = '6px 10px';
          fieldRow.style.maxWidth = '100%';

          const dayId = `ar-cal-day-${prop.id}`;
          const dayLabel = el('label', 'ar-brief-cal-label');
          dayLabel.htmlFor = dayId;
          dayLabel.setAttribute?.('for', dayId);
          dayLabel.style.display = 'flex';
          dayLabel.style.flexDirection = 'column';
          dayLabel.style.gap = '2px';
          dayLabel.style.minWidth = '0';
          dayLabel.style.maxWidth = '100%';
          dayLabel.append(el('span', 'ar-brief-privacy', '날짜 (서울 기준)'));

          const dayInput = el('input', 'oss-input ar-brief-cal-day');
          dayInput.type = 'date';
          dayInput.setAttribute?.('type', 'date');
          dayInput.id = dayId;
          dayInput.setAttribute?.('id', dayId);
          dayInput.value = initDay;
          if (initDay) dayInput.setAttribute?.('value', initDay);
          dayInput.setAttribute?.('aria-label', `${kindTitle} 날짜`);
          dayInput.style.boxSizing = 'border-box';
          dayInput.style.maxWidth = '100%';
          dayInput.style.minWidth = '0';
          if (calBlocked) {
            dayInput.disabled = true;
            dayInput.setAttribute?.('disabled', '');
          }
          dayLabel.append(dayInput);

          const timeId = `ar-cal-time-${prop.id}`;
          const timeLabel = el('label', 'ar-brief-cal-label');
          timeLabel.htmlFor = timeId;
          timeLabel.setAttribute?.('for', timeId);
          timeLabel.style.display = 'flex';
          timeLabel.style.flexDirection = 'column';
          timeLabel.style.gap = '2px';
          timeLabel.style.minWidth = '0';
          timeLabel.style.maxWidth = '100%';
          timeLabel.append(
            el(
              'span',
              'ar-brief-privacy',
              prop.kind === 'meeting' ? '시각 (서울 시간 · 30분)' : '시각 (서울 시간 · 생략 가능)'
            )
          );

          const timeInput = el('input', 'oss-input ar-brief-cal-time');
          timeInput.type = 'time';
          timeInput.setAttribute?.('type', 'time');
          timeInput.id = timeId;
          timeInput.setAttribute?.('id', timeId);
          timeInput.value = initTime;
          if (initTime) timeInput.setAttribute?.('value', initTime);
          timeInput.setAttribute?.('aria-label', prop.kind === 'meeting' ? `${kindTitle} 시각` : `${kindTitle} 시각 (선택)`);
          timeInput.style.boxSizing = 'border-box';
          timeInput.style.maxWidth = '100%';
          timeInput.style.minWidth = '0';
          if (calBlocked) {
            timeInput.disabled = true;
            timeInput.setAttribute?.('disabled', '');
          }
          timeLabel.append(timeInput);

          const savedPropErr = calState?.propErrors?.get(prop.id) || '';
          const propErrEl = el('p', 'ar-brief-privacy ar-brief-cal-properr', savedPropErr);
          propErrEl.setAttribute?.('role', 'status');
          propErrEl.setAttribute?.('aria-live', 'polite');
          propErrEl.style.margin = savedPropErr ? '6px 0 0' : '0';
          propErrEl.style.overflowWrap = 'anywhere';
          if (!savedPropErr) propErrEl.style.display = 'none';
          const setPropErr = text => {
            propErrEl.textContent = text || '';
            propErrEl.style.display = text ? 'block' : 'none';
            propErrEl.style.margin = text ? '6px 0 0' : '0';
          };

          const syncDraftInputs = e => {
            if (e && (e.isComposing || e.keyCode === 229)) return;
            const prevDraft = draftMap?.get(draftKey);
            const keepTime = prevDraft && typeof prevDraft.time === 'string' ? prevDraft.time : initTime;
            draftMap?.set(draftKey, {
              day: readInpVal(dayInput),
              time: timeInput?.validity?.badInput ? keepTime : readInpVal(timeInput),
            });
          };
          const preventAutoEnter = e => {
            if (!e || e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') e.preventDefault?.();
          };
          dayInput.addEventListener?.('input', syncDraftInputs);
          dayInput.addEventListener?.('change', syncDraftInputs);
          dayInput.addEventListener?.('keydown', preventAutoEnter);
          timeInput.addEventListener?.('input', syncDraftInputs);
          timeInput.addEventListener?.('change', syncDraftInputs);
          timeInput.addEventListener?.('keydown', preventAutoEnter);

          fieldRow.append(dayLabel, timeLabel);
          if (prop.kind !== 'meeting' && !calBlocked) {
            const clearTimeBtn = makeActionBtn('시각 비우기', 'oss-ghost', false, () => {
              timeInput.value = '';
              timeInput.setAttribute?.('value', '');
              if (timeInput.validity && typeof timeInput.validity === 'object' && timeInput.validity.badInput) {
                try { timeInput.validity.badInput = false; } catch {}
              }
              draftMap?.set(draftKey, { day: readInpVal(dayInput), time: '' });
              setPropErr('');
              calOps?.setPropError?.(prop.id, '');
              calState?.propErrors?.delete?.(prop.id);
            });
            if (clearTimeBtn) fieldRow.append(clearTimeBtn);
          }
          li.append(fieldRow);

          const btnRow = el('div', 'ar-brief-cal-actions');
          btnRow.style.display = 'flex';
          btnRow.style.flexWrap = 'wrap';
          btnRow.style.alignItems = 'center';
          btnRow.style.gap = '6px';
          btnRow.style.marginTop = '6px';

          const openOrigBtn = btn('원문 보기', 'ar-brief-open', prop.mailId, 'oss-ghost', calBlocked);
          if (openOrigBtn) btnRow.append(openOrigBtn);

          const regBtn = makeActionBtn('메일 일정에 등록', 'oss-ghost ar-brief-accent', calBlocked, async () => {
            const curDay = readInpVal(dayInput);
            const badTimeInput = Boolean(timeInput?.validity?.badInput);
            const curTime = readInpVal(timeInput);
            const prevDraft = draftMap?.get(draftKey);
            const keepTime = prevDraft && typeof prevDraft.time === 'string' ? prevDraft.time : initTime;
            draftMap?.set(draftKey, { day: curDay, time: badTimeInput ? keepTime : curTime });
            if (dayInput?.validity?.badInput || !isValidCalDay(curDay)) {
              const msg = '유효한 날짜(YYYY-MM-DD)를 입력해 주세요.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            if (badTimeInput) {
              const msg = prop.kind === 'meeting'
                ? '시각 형식이 올바르지 않습니다. 서울 기준 시각(HH:mm)을 입력해 주세요.'
                : '시각은 HH:mm 형식으로 입력하거나 비워 두세요.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            if (prop.kind === 'meeting' && !curTime) {
              const msg = '미팅 일정은 서울 기준 시작 시각(HH:mm)을 입력해 주세요.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            if (curTime !== '' && !calTimeRe.test(curTime)) {
              const msg = prop.kind === 'meeting'
                ? '시각 형식이 올바르지 않습니다. 서울 기준 시각(HH:mm)을 입력해 주세요.'
                : '시각은 HH:mm 형식으로 입력하거나 비워 두세요.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            const dupExisting = calEvents.some(ev => {
              if (ev.id === prop.id) return true;
              if (curTime !== '' && ev.day === curDay && ev.time === curTime) return true;
              if (curTime === '' && ev.time === '' && ev.day === curDay && ev.kind === prop.kind && (!ev.mailId || ev.mailId === prop.mailId)) return true;
              return false;
            });
            if (dupExisting) {
              const msg = '이미 같은 조건으로 등록된 메일 일정이 있습니다.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            const seoulOffsetMs = 9 * 60 * 60 * 1000;
            const toSeoulStartMs = (dayStr, timeStr) => {
              const [y, m, d] = dayStr.split('-').map(Number);
              const [hh, mm] = timeStr.split(':').map(Number);
              return Date.UTC(y, m - 1, d, hh, mm) - seoulOffsetMs;
            };
            const nowMs = Date.now();
            const seoulToday = new Date(nowMs + seoulOffsetMs).toISOString().slice(0, 10);
            if (curDay < seoulToday) {
              const msg = '서울 기준 오늘보다 이전 날짜는 등록할 수 없습니다. 오늘 이후 날짜를 입력해 주세요.';
              setPropErr(msg);
              calOps?.setPropError?.(prop.id, msg);
              return;
            }
            if (curTime !== '') {
              const targetStartMs = toSeoulStartMs(curDay, curTime);
              if (targetStartMs <= nowMs) {
                const msg = '서울 기준 이미 지난 시각은 등록할 수 없습니다. 현재 시각 이후로 입력해 주세요.';
                setPropErr(msg);
                calOps?.setPropError?.(prop.id, msg);
                return;
              }
              const minGapMs = 30 * 60 * 1000;
              const conflictEv = calEvents.find(ev => {
                if (!ev || ev.id === prop.id) return false;
                const evDay = typeof ev.day === 'string' ? ev.day.trim() : '';
                const evTime = typeof ev.time === 'string' ? ev.time.trim() : '';
                if (!isValidCalDay(evDay) || !calTimeRe.test(evTime)) return false;
                return Math.abs(targetStartMs - toSeoulStartMs(evDay, evTime)) < minGapMs;
              });
              if (conflictEv) {
                const evDay = conflictEv.day.trim();
                const evTime = conflictEv.time.trim();
                const conflictAt = evDay === curDay ? evTime : `${evDay} ${evTime}`;
                const msg = targetStartMs === toSeoulStartMs(evDay, evTime)
                  ? '이미 같은 조건으로 등록된 메일 일정이 있습니다.'
                  : `기존 일정(${conflictAt})과 시작 시각 차이가 30분 미만이라 시간이 겹칩니다. 30분 이상 간격을 두고 입력해 주세요.`;
                setPropErr(msg);
                calOps?.setPropError?.(prop.id, msg);
                return;
              }
            }
            setPropErr('');
            calOps?.setPropError?.(prop.id, '');
            if (!calOps || typeof calOps.registerEvent !== 'function') {
              const msg = '일정 등록 기능을 연결할 수 없습니다. 메일 보고를 다시 조회해 주세요.';
              setPropErr(msg);
              showCalNotice(msg);
              return;
            }
            const r = await calOps.registerEvent({
              session: validLocalKey,
              id: prop.id,
              day: curDay,
              time: curTime,
            });
            if (r && r.ok === false && r.message) {
              setPropErr(r.message);
            }
          });
          if (regBtn) btnRow.append(regBtn);

          li.append(btnRow, propErrEl);
          propUl.append(li);
        }
        propSection.append(propUl);
      }
      calBody.append(propSection);
      calBox.append(calBody);
      sec.append(calBox);
    }
  }
  const rawAgenda = rep.agenda;
  const agendaDay = rawAgenda && typeof rawAgenda === 'object' && !Array.isArray(rawAgenda) && typeof rawAgenda.day === 'string'
    ? rawAgenda.day.trim()
    : '';
  if (isIsoDayStr(agendaDay) && Array.isArray(rawAgenda.ids)) {
    const todoById = new Map();
    for (const it of todoItems) {
      const tid = typeof it?.id === 'string' ? it.id.trim() : '';
      if (tid && !todoById.has(tid)) todoById.set(tid, it);
    }
    const seenAgendaIds = new Set();
    const agendaList = [];
    for (const rawId of rawAgenda.ids) {
      const aid = typeof rawId === 'string' ? rawId.trim() : '';
      if (!aid || seenAgendaIds.has(aid)) continue;
      const matchedTodo = todoById.get(aid);
      if (!matchedTodo) continue;
      seenAgendaIds.add(aid);
      agendaList.push(matchedTodo);
    }
    const agendaBox = el('details', 'ar-brief-agenda');
    agendaBox.setAttribute('open', '');
    agendaBox.open = true;
    agendaBox.style.boxSizing = 'border-box';
    agendaBox.style.width = '100%';
    agendaBox.style.maxWidth = '100%';
    agendaBox.style.margin = '10px 0';
    agendaBox.style.padding = '8px 12px';
    agendaBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const agendaSum = el('summary', 'ar-brief-agendasum');
    agendaSum.style.cursor = 'pointer';
    agendaSum.style.userSelect = 'none';
    agendaSum.style.display = 'flex';
    agendaSum.style.flexWrap = 'wrap';
    agendaSum.style.alignItems = 'center';
    agendaSum.style.gap = '4px 8px';
    const agendaCountWrap = el('span', 'ar-brief-privacy');
    agendaCountWrap.append(num(agendaList.length + '건'));
    agendaSum.append(
      el('strong', 'ar-brief-kicker', '오늘 할 일'),
      el('span', 'ar-brief-privacy', agendaDay),
      agendaCountWrap
    );
    if (typeof agendaSum.addEventListener === 'function') {
      agendaSum.addEventListener('focus', () => {
        agendaSum.style.outline = '2px solid CanvasText';
        agendaSum.style.outlineOffset = '2px';
      });
      agendaSum.addEventListener('blur', () => {
        agendaSum.style.outline = '';
        agendaSum.style.outlineOffset = '';
      });
      agendaSum.addEventListener('keydown', e => {
        if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (e.repeat) return;
          const isOpen = agendaBox.open === true || (typeof agendaBox.hasAttribute === 'function' && agendaBox.hasAttribute('open'));
          if (!isOpen) {
            agendaBox.setAttribute('open', '');
            agendaBox.open = true;
          } else {
            if (typeof agendaBox.removeAttribute === 'function') agendaBox.removeAttribute('open');
            agendaBox.open = false;
          }
        }
      });
    }
    agendaBox.append(agendaSum);
    const agendaNote = el('p', 'ar-brief-privacy ar-brief-agendanote', '내일 이후로 다시 알림을 예약한 일은 그날까지 오늘 목록에서 빠지고 마감 알림은 유지됩니다.');
    agendaNote.style.margin = '4px 0 0';
    agendaBox.append(agendaNote);
    if (agendaList.length === 0) {
      const emptyLine = el('p', 'ar-brief-privacy ar-brief-agendaempty', '오늘 할 일이 없습니다.');
      emptyLine.style.margin = '6px 0 0';
      agendaBox.append(emptyLine);
    } else {
      const agendaBody = el('div', 'ar-brief-agendabody');
      agendaBody.style.marginTop = '6px';
      agendaBody.style.maxWidth = '100%';
      const topUl = el('ul', 'ar-brief-agendalist');
      topUl.style.listStyle = 'none';
      topUl.style.margin = '0';
      topUl.style.padding = '0';
      topUl.style.maxWidth = '100%';
      const moreUl = agendaList.length > 3 ? el('ul', 'ar-brief-agendalist') : null;
      if (moreUl) {
        moreUl.style.listStyle = 'none';
        moreUl.style.margin = '4px 0 0';
        moreUl.style.padding = '0';
        moreUl.style.maxWidth = '100%';
      }
      for (let idx = 0; idx < agendaList.length; idx += 1) {
        const item = agendaList[idx];
        const li = el('li', 'ar-brief-agendaitem');
        li.style.display = 'flex';
        li.style.flexWrap = 'wrap';
        li.style.alignItems = 'center';
        li.style.justifyContent = 'space-between';
        li.style.gap = '4px 8px';
        li.style.padding = '5px 0';
        li.style.borderTop = '1px solid rgba(127, 127, 127, 0.18)';
        li.style.boxSizing = 'border-box';
        li.style.maxWidth = '100%';
        const info = el('div', 'ar-brief-agendainfo');
        info.style.minWidth = '0';
        info.style.maxWidth = '100%';
        info.style.flex = '1 1 200px';
        info.style.overflowWrap = 'anywhere';
        const lineEl = el('div', 'ar-brief-agendaline');
        lineEl.style.overflowWrap = 'anywhere';
        const partyText = String(item.party || '').trim();
        const subjText = String(item.subject || '').trim() || '(제목 없음)';
        if (partyText) lineEl.append(el('span', 'ar-brief-agendaparty', partyText + ' · '));
        lineEl.append(el('strong', 'ar-brief-agendasubj', subjText));
        info.append(lineEl);
        const pObj = item.planning && typeof item.planning === 'object' && !Array.isArray(item.planning) ? item.planning : null;
        const refDay = pObj && typeof pObj.today === 'string' && isIsoDayStr(pObj.today.trim()) ? pObj.today.trim() : agendaDay;
        const pDue = pObj && typeof pObj.due === 'string' && isIsoDayStr(pObj.due.trim()) ? pObj.due.trim() : '';
        const pWake = pObj && typeof pObj.wake === 'string' && isIsoDayStr(pObj.wake.trim()) ? pObj.wake.trim() : '';
        const rawDead = String(item.deadline || '').trim();
        const dueLabel = pDue
          ? (pDue < refDay ? (pObj?.manual === true ? `기한 지남 ${pDue} (수동 마감)` : `기한 지남 ${pDue}`) : (pObj?.manual === true ? `수동 마감 ${pDue}` : `마감 ${pDue}`))
          : rawDead
            ? (isIsoDayStr(rawDead) ? (rawDead < refDay ? `기한 지남 ${rawDead}` : `마감 ${rawDead}`) : rawDead)
            : '';
        const wakeLabel = pWake ? `다시 알림 ${pWake}` : '';
        const kindLabel = String(item.kind || '').trim();
        const metaParts = [kindLabel, dueLabel, wakeLabel].filter(Boolean);
        if (metaParts.length) {
          const metaLine = el('span', 'ar-brief-privacy ar-brief-agendameta', metaParts.join(' · '));
          metaLine.style.display = 'block';
          metaLine.style.overflowWrap = 'anywhere';
          info.append(metaLine);
        }
        const jumpBtn = btn('상세 보기', 'ar-brief-today', String(item.id || '').trim(), 'oss-ghost', false);
        jumpBtn?.addEventListener?.('click', () => {
          const oss = jumpBtn.closest?.('.oss');
          if (oss) globalThis.setTimeout?.(() => {
            const ok = n => n?.isConnected ?? n?.parentNode, d = oss.querySelector?.('.ar-brief-detail');
            if (ok(d)) { d.setAttribute?.('tabindex', '-1'); d.focus?.({ preventScroll: true }); d.scrollIntoView?.({ block: 'start' }); }
          }, 30);
        });
        li.append(info, jumpBtn);
        if (idx < 3 || !moreUl) topUl.append(li);
        else moreUl.append(li);
      }
      agendaBody.append(topUl);
      if (moreUl) {
        const moreCount = agendaList.length - 3;
        const moreBox = el('details', 'ar-brief-agendamore');
        moreBox.style.marginTop = '4px';
        const moreSum = el('summary', 'ar-brief-privacy ar-brief-agendamoresum', `더 보기 (${moreCount}건)`);
        moreSum.style.cursor = 'pointer';
        moreSum.style.userSelect = 'none';
        if (typeof moreSum.addEventListener === 'function') {
          moreSum.addEventListener('focus', () => {
            moreSum.style.outline = '2px solid CanvasText';
            moreSum.style.outlineOffset = '2px';
          });
          moreSum.addEventListener('blur', () => {
            moreSum.style.outline = '';
            moreSum.style.outlineOffset = '';
          });
          moreSum.addEventListener('keydown', e => {
            if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
              if (typeof e.preventDefault === 'function') e.preventDefault();
              if (e.repeat) return;
              const isOpen = moreBox.open === true || (typeof moreBox.hasAttribute === 'function' && moreBox.hasAttribute('open'));
              if (!isOpen) {
                moreBox.setAttribute('open', '');
                moreBox.open = true;
              } else {
                if (typeof moreBox.removeAttribute === 'function') moreBox.removeAttribute('open');
                moreBox.open = false;
              }
            }
          });
        }
        moreBox.append(moreSum, moreUl);
        agendaBody.append(moreBox);
      }
      agendaBox.append(agendaBody);
    }
    sec.append(agendaBox);
  }

  if (coachBlock) sec.append(coachBlock);
  if (lwBlock) sec.append(lwBlock);

  const changes = (!rep.partial && !rep.grouped && !isStaleReport && !invalidOrig) ? readChanges(rep) : null;
  if (changes) {
    const changeTitle = changes.since === 0 ? '현재 남은 일' : '지난 보고 이후';
    const changeBox = el('div', 'ar-brief-changes');
    changeBox.setAttribute('role', 'region');
    changeBox.setAttribute('aria-label', changeTitle);
    changeBox.style.boxSizing = 'border-box';
    changeBox.style.width = '100%';
    changeBox.style.maxWidth = '100%';
    changeBox.style.margin = '10px 0';
    changeBox.style.padding = '10px 12px';
    changeBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const changeLead = el('p', 'ar-brief-changeline');
    changeLead.style.margin = '0';
    changeLead.style.maxWidth = '100%';
    changeLead.style.overflowWrap = 'anywhere';
    changeLead.append(el('strong', 'ar-brief-kicker', changeTitle), el('br'), el('span', '', '\n'));
    if (changes.since === 0) {
      changeLead.append(
        el('span', '', '현재 남은 업무는 '),
        num(changes.open + '건'),
        el('span', '', '(그중 이월 '),
        num(changes.carried + '건'),
        el('span', '', ')입니다. 다음 보고부터 이 컴퓨터에서 만든 지난 7일 보고와 비교합니다.')
      );
    } else {
      changeLead.append(
        el('span', '', '이 컴퓨터에서 '),
        num(fmtDateTime(changes.since)),
        el('span', '', '에 만든 지난 7일 보고와 비교했습니다. 직전 보고 시각부터 현재까지 새 업무(재분류 제외) '),
        num(changes.added + '건'),
        el('span', '', ', 완료한 업무 '),
        num(changes.completed + '건')
      );
      if (changes.reopened > 0) {
        changeLead.append(el('span', '', ', 다시 연 업무 '), num(changes.reopened + '건'));
      }
      changeLead.append(
        el('span', '', '이고, 현재 남은 업무는 '),
        num(changes.open + '건'),
        el('span', '', '(그중 이월 '),
        num(changes.carried + '건'),
        el('span', '', ')')
      );
      if (changes.reclassified > 0) {
        changeLead.append(el('span', '', ', 재분류된 원문 메일은 '), num(changes.reclassified + '통'));
      }
      changeLead.append(el('span', '', '입니다.'));
    }
    const changeNote = el(
      'p',
      'ar-brief-privacy',
      '업무는 건수로 셉니다. 분류를 바꾼 메일은 새 업무에서 빼고 메일 수로 따로 셉니다. 자동 판단으로 되돌려 지난 보고 때와 분류가 같으면 재분류 수에서 빠집니다. 남은 업무는 재분류로 새로 생긴 일까지 포함한 현재 미완료 수입니다. 이월은 이번 조회에 나오지 않은 일입니다.'
    );
    changeNote.style.margin = '4px 0 0';
    changeNote.style.maxWidth = '100%';
    changeNote.style.overflowWrap = 'anywhere';
    changeBox.append(changeLead, changeNote);
    sec.append(changeBox);
  }

  const RESTORE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RESTORE_CORR_LABELS = { reply: '답장 필요', direct: '직접 처리', note: '참고' };
  const activeRepIds = new Set(
    (Array.isArray(rep.items) ? rep.items : [])
      .filter(it => it && typeof it === 'object' && String(it.status || '').trim() !== '시험 메일')
      .map(it => (typeof it.id === 'string' ? it.id.trim() : ''))
      .filter(Boolean)
  );
  const restorableList = [];
  if (!rep.partial && !rep.grouped && !invalidOrig && Array.isArray(rep.restorable)) {
    const seenRestore = new Set();
    for (const r of rep.restorable) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const id = typeof r.id === 'string' ? r.id.trim() : '';
      if (!RESTORE_UUID_RE.test(id) || seenRestore.has(id) || activeRepIds.has(id)) continue;
      if (!Object.hasOwn(RESTORE_CORR_LABELS, r.correction)) continue;
      if (typeof r.subject !== 'string' || typeof r.date !== 'string') continue;
      seenRestore.add(id);
      restorableList.push({ id, subject: r.subject.trim(), date: r.date.trim(), correction: r.correction });
    }
  }
  if (restorableList.length > 0) {
    const rProvList = Array.isArray(providers) ? providers : [];
    const rRawConnFalse = brief.connected === false;
    const rProvDisconnected = rProvList.length > 0 && !rProvList.some(p => p.connected && !p.reconnect);
    const rIsDisconnected = only ? !activeConnected : (rRawConnFalse || rProvDisconnected);
    const rHasReconnect = needsReconnect || brief.reconnect === true || rProvList.some(p => p.reconnect);
    const rConnPending = Boolean(sc.briefDisconnect || sc.briefConnect);
    const rNonBusyBlocked = rIsDisconnected || rHasReconnect || rConnPending || isStaleReport;
    const rBlocked = busy || rNonBusyBlocked;
    const rBlockReason = busy
      ? '요청을 처리하는 중에는 자동 판단으로 복원할 수 없습니다.'
      : rHasReconnect
        ? '메일 연결이 끊겨 다시 연결한 뒤에 복원할 수 있습니다.'
        : rIsDisconnected
          ? '메일함이 연결되어 있지 않아 복원할 수 없습니다.'
          : rConnPending
            ? '메일 연결 설정을 확인하는 중에는 복원할 수 없습니다.'
            : isStaleReport
              ? '최신 보고를 불러오지 못한 상태에서는 복원할 수 없습니다. 다시 조회한 뒤 시도해 주세요.'
              : '';
    const restoreBox = el('div', 'ar-brief-restorable');
    restoreBox.setAttribute('role', 'region');
    restoreBox.setAttribute('aria-label', '목록에서 빠진 직접 분류 메일');
    restoreBox.style.boxSizing = 'border-box';
    restoreBox.style.width = '100%';
    restoreBox.style.maxWidth = '100%';
    restoreBox.style.margin = '10px 0';
    restoreBox.style.padding = '10px 12px';
    restoreBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const restoreHead = el('p', 'ar-brief-changeline');
    restoreHead.style.margin = '0';
    restoreHead.style.maxWidth = '100%';
    restoreHead.style.overflowWrap = 'anywhere';
    restoreHead.append(
      el('strong', 'ar-brief-kicker', '목록에서 빠진 직접 분류 메일'),
      el('br'),
      el('span', '', '\n'),
      el('span', '', '같은 대화의 대표 메일이 바뀌어 현재 목록에서 빠진 메일입니다.')
    );
    restoreBox.append(restoreHead);
    if (rBlockReason) {
      const rReasonEl = el('p', 'ar-brief-privacy ar-brief-blockreason', rBlockReason);
      rReasonEl.style.margin = '4px 0 0';
      rReasonEl.style.maxWidth = '100%';
      rReasonEl.style.overflowWrap = 'anywhere';
      restoreBox.append(rReasonEl);
    }
    const restoreUl = el('ul', 'ar-brief-restorelist');
    restoreUl.style.listStyle = 'none';
    restoreUl.style.margin = '8px 0 0';
    restoreUl.style.padding = '0';
    restoreUl.style.maxWidth = '100%';
    for (const item of restorableList) {
      const li = el('li', 'ar-brief-restoreitem');
      li.style.display = 'flex';
      li.style.flexWrap = 'wrap';
      li.style.alignItems = 'center';
      li.style.justifyContent = 'space-between';
      li.style.gap = '6px 10px';
      li.style.padding = '6px 0';
      li.style.borderTop = '1px solid rgba(127, 127, 127, 0.18)';
      li.style.boxSizing = 'border-box';
      li.style.maxWidth = '100%';
      const info = el('div', 'ar-brief-restoreinfo');
      info.style.minWidth = '0';
      info.style.maxWidth = '100%';
      info.style.flex = '1 1 200px';
      info.style.overflowWrap = 'anywhere';
      const subjEl = el('strong', 'ar-brief-restoresubj', item.subject || '(제목 없음)');
      subjEl.style.display = 'block';
      subjEl.style.overflowWrap = 'anywhere';
      const metaEl = el(
        'span',
        'ar-brief-privacy ar-brief-restoremeta',
        (item.date ? `${fmtDateTime(item.date)} · ` : '') + `분류: ${RESTORE_CORR_LABELS[item.correction]}`
      );
      metaEl.style.display = 'block';
      metaEl.style.overflowWrap = 'anywhere';
      info.append(subjEl, metaEl);
      const rBtn = btn(
        '자동 판단으로 복원',
        'ar-brief-restore',
        item.id,
        'oss-ghost' + (rBlocked ? ' is-disabled' : ''),
        rNonBusyBlocked
      );
      if (rBlocked) {
        rBtn.setAttribute('aria-disabled', 'true');
        if (rBlockReason) rBtn.title = rBlockReason;
        rBtn.style.opacity = '0.48';
        rBtn.style.cursor = 'not-allowed';
      }
      if (typeof rBtn.addEventListener === 'function') {
        rBtn.addEventListener('click', e => {
          if (rBtn.disabled || rBtn.getAttribute?.('aria-disabled') === 'true') {
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          }
        });
      }
      rBtn.style.boxSizing = 'border-box';
      rBtn.style.maxWidth = '100%';
      li.append(info, rBtn);
      restoreUl.append(li);
    }
    restoreBox.append(restoreUl);
    sec.append(restoreBox);
  }

  const week = readWeek(rep);
  const weekHolder = sc && typeof sc.briefWeek === 'object' && sc.briefWeek ? sc.briefWeek : readWeek;
  let weekMem = weekHolder._weekMem;
  if (!weekMem) {
    weekMem = { key: '', open: false, el: null };
    try { Object.defineProperty(weekHolder, '_weekMem', { value: weekMem, configurable: true }); } catch {}
  }
  if (week) {
    const isWeekOpen = d => Boolean(d && (typeof d.open === 'boolean' ? d.open : (typeof d.hasAttribute === 'function' && d.hasAttribute('open'))));
    const stamp = [
      rep.id, rep.reportId, rep.generatedAt, rep.createdAt,
      rep.scannedAt, rep.checkedAt, rep.ranAt, rep.at, rep.when, rep.time, rep.timestamp
    ].map(v => (v == null ? '' : String(v).trim())).filter(Boolean).join('|');
    const ids = Array.isArray(rep.items)
      ? rep.items.map(i => String(i?.id ?? '')).sort().join('\x1f')
      : '';
    const wk = !stamp && !ids ? [week.inquiries, week.replies, week.quotes, week.overdue, week.chase].join(',') : '';
    const scope = String(sc?.briefWeekScope ?? sc?.departmentId ?? '');
    const rKey = [scope, stamp, String(rep.query ?? ''), String(rep.summary ?? ''), ids, wk].join('\x1e');
    if (weekMem.key === rKey) {
      if (weekMem.el) weekMem.open = isWeekOpen(weekMem.el);
    } else {
      weekMem.key = rKey;
      weekMem.open = false;
    }
    const weekBox = el('details', 'ar-brief-week');
    if (weekMem.open) {
      weekBox.setAttribute('open', '');
      weekBox.open = true;
    }
    weekMem.el = weekBox;
    if (typeof weekBox.addEventListener === 'function') {
      weekBox.addEventListener('toggle', () => {
        if (weekMem.el === weekBox && weekMem.key === rKey) weekMem.open = isWeekOpen(weekBox);
      });
    }
    const prevSumFocused = Boolean(weekMem.sumEl && globalThis.document?.activeElement === weekMem.sumEl);
    const weekSum = el('summary', 'ar-brief-weeksum', '주간 결산');
    weekSum.dataset.fxF = 'ar-brief-weeksum';
    weekSum.setAttribute('data-fx-f', 'ar-brief-weeksum');
    weekSum.tabIndex = 0;
    weekSum.setAttribute('tabindex', '0');
    weekSum.style.display = 'list-item';
    weekSum.style.cursor = 'pointer';
    weekSum.style.width = '100%';
    weekSum.style.maxWidth = '100%';
    weekSum.style.minHeight = '44px';
    weekSum.style.padding = '10px 12px';
    weekSum.style.boxSizing = 'border-box';
    weekSum.style.lineHeight = '1.4';
    weekSum.style.userSelect = 'none';
    weekMem.sumEl = weekSum;
    if (typeof weekSum.addEventListener === 'function') {
      weekSum.addEventListener('focus', () => {
        weekSum.style.outline = '2px solid CanvasText';
        weekSum.style.outlineOffset = '2px';
      });
      weekSum.addEventListener('blur', () => {
        weekSum.style.outline = '';
        weekSum.style.outlineOffset = '';
      });
      weekSum.addEventListener('keydown', e => {
        if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (e.repeat) return;
          const nextOpen = !isWeekOpen(weekBox);
          if (nextOpen) {
            weekBox.setAttribute('open', '');
            weekBox.open = true;
          } else {
            if (typeof weekBox.removeAttribute === 'function') weekBox.removeAttribute('open');
            weekBox.open = false;
          }
          if (weekMem.el === weekBox && weekMem.key === rKey) weekMem.open = nextOpen;
          if (typeof weekSum.focus === 'function') weekSum.focus();
        }
      });
    }
    if (prevSumFocused && typeof globalThis.queueMicrotask === 'function') {
      globalThis.queueMicrotask(() => {
        if (weekMem.sumEl === weekSum && globalThis.document?.activeElement === globalThis.document?.body && typeof weekSum.focus === 'function') {
          weekSum.focus();
        }
      });
    }
    const weekDl = el('dl', 'ar-sumrow ar-brief-sumrow');
    weekDl.style.marginTop = '8px';
    const weekEntries = [
      ['문의 대화', week.inquiries, ''],
      ['답장 필요', week.replies, week.replies > 0 ? 'is-need' : ''],
      ['진행 중인 견적', week.quotes, week.quotes > 0 ? 'is-need' : ''],
      ['기한 지난 대화', week.overdue, week.overdue > 0 ? 'is-urgent' : ''],
      ['후속 연락', week.chase, week.chase > 0 ? 'is-wait' : '']
    ];
    for (const [label, cnt, tone] of weekEntries) {
      const cell = el('div', 'ar-brief-stat' + (tone ? ' ' + tone : ''));
      cell.append(el('dt', '', label));
      const dd = el('dd', '');
      dd.append(num(cnt + '건'));
      cell.append(dd);
      weekDl.append(cell);
    }
    const weekNote = el(
      'p',
      'ar-brief-privacy',
      '다섯 항목 모두 대화 단위입니다. 최근 7일 동안 받은 문의와 남은 일을 대화별로 세며, 한 대화에 같은 항목의 일이 두 건이어도 한 번만 셉니다. 대화 하나가 여러 항목에 들어갈 수 있습니다. 현재 보고에 나온 최근 7일의 대화만 세며 옛 보고에서 넘어온 치프 할 일은 제외합니다.'
    );
    weekNote.style.margin = '6px 0 0';
    weekBox.append(weekSum, weekDl, weekNote);
    const rawEval = rep && typeof rep.evaluation === 'object' && rep.evaluation && !Array.isArray(rep.evaluation) ? rep.evaluation : null;
    if (rawEval) {
      const toCnt = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
      const validMin = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 1440;
      const evalBox = el('div', 'ar-brief-eval'), evalDl = el('dl', 'ar-brief-eval-stats');
      if (evalBox.style) Object.assign(evalBox.style, { marginTop: '10px', paddingTop: '10px', borderTop: '1px solid rgba(128,128,128,0.25)' });
      if (evalDl.style) Object.assign(evalDl.style, { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(108px, 1fr))', gap: '8px', margin: '6px 0 0' });
      const addStat = (label, cnt) => {
        const cell = el('div', 'ar-brief-eval-stat'), dd = el('dd', '');
        dd.append(num(cnt + '건'));
        cell.append(el('dt', '', label), dd);
        evalDl.append(cell);
      };
      if (rep.partial || rawEval.partial) {
        const pMsg = el('p', 'ar-brief-privacy', '일부 메일만 확인된 불완전한 보고이므로 보완·교정 집계와 소요 시간 비교는 표시하지 않습니다.');
        if (pMsg.style) pMsg.style.margin = '0';
        addStat('읽기 누락', toCnt(rawEval.unread));
        evalBox.append(pMsg, evalDl);
      } else {
        for (const [lbl, cnt] of [['보완한 누락', toCnt(rawEval.missed)], ['그 밖의 교정', toCnt(rawEval.corrected)], ['읽기 누락', toCnt(rawEval.unread)]]) addStat(lbl, cnt);
        evalBox.append(evalDl);
        const advice = typeof rawEval.advice === 'string' ? rawEval.advice.trim() : '';
        if (advice) {
          const advP = el('p', 'ar-brief-privacy', `추천: ${advice}`);
          if (advP.style) Object.assign(advP.style, { margin: '6px 0 0', overflowWrap: 'anywhere' });
          evalBox.append(advP);
        }
        const savedM = validMin(rawEval.manual) ? rawEval.manual : null, savedA = validMin(rawEval.assisted) ? rawEval.assisted : null;
        const cmpText = savedM !== null && savedA !== null
          ? (savedM > savedA ? `실측 비교: 수동 ${savedM}분 → 솔리오 사용 ${savedA}분 (${savedM - savedA}분 단축)`
            : savedA > savedM ? `실측 비교: 수동 ${savedM}분 → 솔리오 사용 ${savedA}분 (${savedA - savedM}분 늘어남)`
            : `실측 비교: 수동 ${savedM}분 · 솔리오 사용 ${savedA}분 (차이 0분)`)
          : '같은 범위(최근 7일 대화, 치프 할 일 제외)의 수동 및 솔리오 사용 실측 시간을 1~1440분 정수로 입력해 비교할 수 있습니다.';
        const cmpP = el('p', 'ar-brief-privacy', cmpText);
        if (cmpP.style) Object.assign(cmpP.style, { margin: '6px 0 0', overflowWrap: 'anywhere' });
        const localKey = typeof rep.localKey === 'string' && /^[0-9a-f]{64}$/.test(rep.localKey) ? rep.localKey : '';
        const mSig = `${localKey}:${savedM ?? ''}:${savedA ?? ''}`;
        let mMem = weekHolder._measureMem;
        if (!mMem || mMem.sig !== mSig) {
          mMem = { sig: mSig, m: savedM !== null ? String(savedM) : '', a: savedA !== null ? String(savedA) : '' };
          try { Object.defineProperty(weekHolder, '_measureMem', { value: mMem, configurable: true, writable: true }); } catch {}
        }
        const idSuf = localKey ? localKey.slice(0, 10) : 'none';
        const mkIn = (lbl, fid, val) => {
          const w = el('label', ''), inp = el('input', 'oss-input');
          w.htmlFor = fid; w.setAttribute?.('for', fid);
          if (w.style) Object.assign(w.style, { display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' });
          Object.assign(inp, { id: fid, type: 'number', inputMode: 'numeric', min: '1', max: '1440', step: '1', value: val, disabled: busy || !localKey });
          if (inp.style) inp.style.width = '84px';
          w.append(el('span', '', lbl), inp);
          return [w, inp];
        };
        const [mWrap, mIn] = mkIn('수동 실측 (분)', `ar-brief-man-${idSuf}`, mMem.m);
        const [aWrap, aIn] = mkIn('솔리오 사용 실측 (분)', `ar-brief-ast-${idSuf}`, mMem.a);
        let curMark = '__ar_m_arg__';
        const saveBtn = btn('실측 저장', 'ar-brief-measure', curMark, 'oss-ghost ar-brief-accent', busy || !localKey);
        const argAttr = (saveBtn.attributes && Array.from(saveBtn.attributes).find(a => a.value === curMark)?.name) || '';
        const sync = () => {
          mMem.m = mIn.value; mMem.a = aIn.value;
          const next = `${localKey}|${mIn.validity?.badInput ? '!' : String(mIn.value ?? '').trim()}|${aIn.validity?.badInput ? '!' : String(aIn.value ?? '').trim()}`;
          if (argAttr) saveBtn.setAttribute?.(argAttr, next);
          else {
            if (saveBtn.dataset) for (const k of Object.keys(saveBtn.dataset)) if (saveBtn.dataset[k] === curMark) saveBtn.dataset[k] = next;
            saveBtn.setAttribute?.('data-arg', next);
          }
          curMark = next;
        };
        sync();
        for (const inp of [mIn, aIn]) {
          inp.addEventListener?.('input', e => { if (!e?.isComposing) sync(); });
          inp.addEventListener?.('compositionend', sync);
          inp.addEventListener?.('change', sync);
          inp.addEventListener?.('keydown', e => { if (!e?.isComposing && e?.keyCode !== 229 && e?.key === 'Enter') { e.preventDefault?.(); sync(); if (!saveBtn.disabled) saveBtn.click?.(); } });
        }
        saveBtn.addEventListener?.('click', sync, true);
        const clrBtn = btn('실측 지우기', 'ar-brief-measure-clear', localKey, 'oss-ghost', busy || !localKey || (rawEval.manual == null && rawEval.assisted == null));
        const formRow = el('div', 'ar-brief-measure-row');
        if (formRow.style) Object.assign(formRow.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '8px' });
        formRow.append(mWrap, aWrap, saveBtn, clrBtn);
        evalBox.append(cmpP, formRow);
      }
      weekBox.append(evalBox);
    }
    sec.append(weekBox);
  } else {
    weekMem.key = '';
    weekMem.open = false;
    weekMem.el = null;
    const rawEval = rep && typeof rep.evaluation === 'object' && rep.evaluation && !Array.isArray(rep.evaluation) ? rep.evaluation : null;
    if (rawEval && (rep.partial || rawEval.partial)) {
      const unread = typeof rawEval.unread === 'number' && Number.isSafeInteger(rawEval.unread) && rawEval.unread >= 0 ? rawEval.unread : 0;
      const pBox = el('div', 'ar-brief-eval is-partial'), pDl = el('dl', 'ar-brief-eval-stats'), cell = el('div', 'ar-brief-eval-stat'), dd = el('dd', '');
      if (pBox.style) Object.assign(pBox.style, { marginTop: '8px', padding: '10px 12px', border: '1px solid rgba(128,128,128,0.25)' });
      if (pDl.style) pDl.style.margin = '6px 0 0';
      dd.append(num(unread + '건'));
      cell.append(el('dt', '', '읽기 누락'), dd);
      pDl.append(cell);
      pBox.append(el('p', 'ar-brief-estline', '일부 메일만 확인된 불완전한 보고이므로 보완·교정 집계와 소요 시간 비교는 표시하지 않습니다.'), pDl);
      sec.append(pBox);
    }
  }

  const rawContacts = Array.isArray(rep?.contacts) ? rep.contacts : [];
  if (rawContacts.length) {
    const itemById = new Map();
    for (const it of (Array.isArray(items) ? items : (Array.isArray(rep?.items) ? rep.items : []))) {
      const id = it && typeof it === 'object' && !isTestMail(it) ? String(it.id ?? '').trim() : '';
      if (id && !itemById.has(id)) itemById.set(id, it);
    }
    const contactGroups = [], usedIds = new Set(), usedParties = new Set();
    for (const entry of rawContacts) {
      const party = entry && typeof entry === 'object' && typeof entry.party === 'string' ? entry.party.trim() : '';
      if (!party || usedParties.has(party) || !Array.isArray(entry.ids)) continue;
      const rows = [], localIds = new Set();
      for (const rawId of entry.ids) {
        const id = String(rawId ?? '').trim();
        if (!id || localIds.has(id) || usedIds.has(id) || !itemById.has(id)) continue;
        localIds.add(id);
        rows.push(itemById.get(id));
      }
      if (rows.length >= 2) {
        usedParties.add(party);
        for (const id of localIds) usedIds.add(id);
        contactGroups.push([party, rows]);
      }
    }
    if (contactGroups.length) {
      const cKey = contactGroups.map(([p, rs]) => `${p}:${rs.map(r => String(r.id)).join(',')}`).join('|');
      let cMem = weekHolder._contactMem;
      if (!cMem) { cMem = { key: '', open: false }; try { Object.defineProperty(weekHolder, '_contactMem', { value: cMem, configurable: true }); } catch {} }
      if (cMem.key !== cKey) { cMem.key = cKey; cMem.open = false; }
      const cBox = el('details', 'ar-brief-contacts'), cSum = el('summary', 'ar-brief-week-sum');
      if (cBox.style) Object.assign(cBox.style, { marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(128,128,128,0.25)' });
      if (cMem.open) { cBox.open = true; cBox.setAttribute?.('open', ''); }
      cBox.addEventListener?.('toggle', () => { cMem.open = Boolean(typeof cBox.open === 'boolean' ? cBox.open : cBox.hasAttribute?.('open')); });
      cSum.append(el('span', '', '고객별 대화'));
      cBox.append(cSum);
      for (const [party, rows] of contactGroups) {
        const grp = el('div', 'ar-brief-contact-group'), head = el('strong', 'ar-brief-gname', party), ul = el('ul', 'ar-brief-contact-list');
        if (grp.style) Object.assign(grp.style, { marginTop: '8px', paddingTop: '6px', borderTop: '1px solid rgba(128,128,128,0.18)' });
        if (head.style) Object.assign(head.style, { display: 'block', overflowWrap: 'anywhere' });
        if (ul.style) Object.assign(ul.style, { listStyle: 'none', margin: '6px 0 0', padding: '0' });
        for (const it of rows) {
          const itemId = String(it.id).trim(), rawD = it.date ?? it.receivedAt ?? it.sentAt ?? it.at ?? it.when ?? it.time ?? '';
          const fmtYmd = dt => Number.isFinite(dt.getTime()) ? `${String(dt.getFullYear()).padStart(4, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` : '';
          const ds = rawD instanceof Date ? fmtYmd(rawD) : typeof rawD === 'number' ? (Number.isFinite(rawD) ? fmtYmd(new Date(rawD)) : '') : String(rawD).trim();
          const dm = /^([0-9]{4})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12][0-9]|3[01])[.]?$/.exec(ds);
          const dateTxt = (dm ? `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` : /[0-9]{4}/.test(ds) && /[0-9]{1,2}:[0-9]{2}/.test(ds) ? (fmtYmd(new Date(ds)) || ds) : ds) || '날짜 미상';
          const subj = String(it.subject ?? it.title ?? '').replace(/[ \t\r\n]+/g, ' ').trim() || '(제목 없음)';
          const stat = String(it.status ?? it.state ?? '').replace(/[ \t\r\n]+/g, ' ').trim() || '확인';
          const isCur = !sc.briefFilter && String(sc.briefId ?? '') === itemId, li = el('li', '');
          if (li.style) li.style.marginTop = '4px';
          const jBtn = btn(`${dateTxt} · ${subj} · ${stat}`, 'ar-brief-contact', itemId, 'oss-ghost' + (isCur ? ' ar-brief-accent' : ''), busy);
          if (isCur) jBtn.setAttribute?.('aria-current', 'true');
          if (jBtn.style) Object.assign(jBtn.style, { display: 'block', width: '100%', maxWidth: '100%', height: 'auto', minHeight: '34px', paddingTop: '6px', paddingBottom: '6px', lineHeight: '1.4', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' });
          li.append(jBtn);
          ul.append(li);
        }
        grp.append(head, ul);
        cBox.append(grp);
      }
      sec.append(cBox);
    }
  }

  /* 원문 확인 또는 구버전 미리보기 기반 요약 및 일부 조회 안내 */
  const issues = Array.isArray(rep.issues) ? rep.issues.map(s => String(s || '').trim()).filter(Boolean) : [];
  const invalidOriginals = rep?.originals != null && originals === null;
  const hasWarn = !!rep.partial || issues.length > 0 || invalidOriginals || (originals !== null && originals.missed > 0);
  const issueBox = el('div', 'ar-brief-issues' + (hasWarn ? ' is-warn' : ''));
  if (originals) {
    if (originals.total === 0 && originals.read === 0) {
      if (rep.partial) {
        issueBox.append(el('p', 'ar-brief-estline', '일부 메일만 확인된 결과입니다.'));
      }
    } else {
      const origLead = originals.missed > 0
        ? (rep.partial
            ? `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`
            : `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했으며 ${originals.missed}건은 본문을 확인하지 못했습니다.`)
        : (rep.partial
            ? `일부 메일만 확인된 결과로 메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`
            : `메일 본문 ${originals.total}건 중 ${originals.read}건을 확인했습니다.`);
      issueBox.append(
        el(
          'p',
          'ar-brief-estline',
          `${origLead} 한 대화에 답장과 직접 할 일이 함께 있을 수 있습니다. 원문 대신 짧은 분류 이유만 표시하므로 일정과 금액은 원문 보기로 확인해 주세요.`
        ),
        el(
          'p',
          'ar-brief-estline',
          '받은편지함과 보낸편지함을 확인합니다. Gmail은 같은 대화의 보관 메일도 포함합니다.'
        )
      );
    }
  } else if (invalidOriginals) {
    issueBox.append(
      el(
        'p',
        'ar-brief-estline',
        rep.partial
          ? '일부 메일만 확인된 결과입니다. 원문 확인 건수를 확인할 수 없습니다. 다시 조회해 주세요.'
          : '원문 확인 건수를 확인할 수 없습니다. 다시 조회해 주세요.'
      )
    );
  } else {
    issueBox.append(
      el(
        'p',
        'ar-brief-estline',
        rep.partial
          ? '일부 메일만 확인된 결과입니다. 일정과 금액은 원문 보기로 확인해 주세요.'
          : '미리보기 기반 요약이므로 일정과 금액은 원문 보기로 확인해 주세요.'
      )
    );
  }
  if (issues.length) {
    const issueUl = el('ul', 'ar-brief-issuelist');
    for (const line of issues) issueUl.append(el('li', '', line));
    issueBox.append(issueUl);
  }
  if (!(originals && originals.total === 0 && originals.read === 0) || rep.partial || issues.length) {
    sec.append(issueBox);
  }

  /* 전체(빈 문자열 arg) 및 상태별 필터 */
  const salesItems = sortSalesFollowups(todoItems.filter(it => Boolean(normSales(it?.sales))));
  const chaseItems = todoItems.filter(it => it?.chase === true);
  const curFilter = sc.briefFilter ? String(sc.briefFilter) : '';
  const isFollowupFilter = curFilter === '치프 할 일' || curFilter === '영업 비서' || curFilter === '후속 연락' || curFilter === '완료한 일';
  const isSpecialFilter = (hasFollowups && isFollowupFilter) || curFilter === '시험 메일';
  if (curFilter && !isSpecialFilter && !byStatus.has(curFilter)) byStatus.set(curFilter, 0);
  const filterItems = [['전체', '', rep.partial && !items.length ? null : items.length, false]];
  if (hasFollowups) {
    filterItems.push(
      ['치프 할 일', '치프 할 일', todoItems.length, false],
      ['영업 비서', '영업 비서', salesItems.length, false],
      ['후속 연락', '후속 연락', chaseItems.length, false],
      ['완료한 일', '완료한 일', doneItems.length, false]
    );
  }
  for (const [st, cnt] of byStatus.entries()) {
    if (rep.originals == null && cnt === 0 && st !== curFilter && (st === '직접 처리' || st === '회신 선택')) continue;
    filterItems.push([st, st, rep.partial && cnt === 0 ? null : cnt, false]);
  }
  if (testItems.length > 0 || curFilter === '시험 메일') {
    filterItems.push(['시험 메일', '시험 메일', rep.partial && !testItems.length ? null : testItems.length, false]);
  }
  const filterTrack = jelly('상태별 필터', filterItems, curFilter, 'ar-brief-filter');
  filterTrack.classList.add('ar-brief-filters');
  sec.append(filterTrack);
  if (hasFollowups) {
    const dueSay = brief.on
      ? '기한이 명시된 업무는 3일 전, 하루 전, 당일에 알려드립니다.'
      : '정기 보고를 켜면 마감 3일 전과 하루 전, 당일에 알려드립니다.';
    sec.append(el('p', 'ar-brief-privacy', '같은 메일함을 연결해 두면 7일이 지나도 할 일이 남습니다. 메일을 참고로 바꾸면 그 메일의 요청은 완료로 세지 않고 목록에서 뺍니다. ' + dueSay));
  }

  const filtered = curFilter === '치프 할 일'
    ? (hasFollowups ? todoItems : [])
    : curFilter === '영업 비서'
      ? (hasFollowups ? salesItems : [])
      : curFilter === '후속 연락'
        ? (hasFollowups ? chaseItems : [])
        : curFilter === '완료한 일'
          ? (hasFollowups ? doneItems : [])
          : curFilter === '시험 메일'
            ? testItems
            : curFilter
              ? items.filter(it => itemStatuses(it).includes(curFilter))
              : items;

  if (!filtered.length) {
    const emptyBox = el('div', 'ar-brief-empty');
    if (curFilter === '치프 할 일') {
      emptyBox.append(el('p', '', '남아 있는 치프 할 일이 없습니다.'));
      if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '영업 비서') {
      emptyBox.append(el('p', '', '남아 있는 영업 비서 할 일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
      else if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '후속 연락') {
      emptyBox.append(el('p', '', '3일 이상 기다리는 후속 연락 할 일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
      else if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (curFilter === '완료한 일') {
      emptyBox.append(el('p', '', '완료한 일이 없습니다.'));
      if (items.length) emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    } else if (!curFilter || (!items.length && curFilter !== '시험 메일')) {
      emptyBox.append(el('p', '', rep.partial ? '일부 메일만 확인되어 표시할 항목이 없습니다. 다시 조회해 주세요.' : '조회된 기간에 정리할 메일이 없습니다.'));
      if (todoItems.length) emptyBox.append(btn('치프 할 일 보기', 'ar-brief-filter', '치프 할 일', 'oss-ghost'));
    } else {
      emptyBox.append(el('p', '', rep.partial ? `확인된 메일 중 '${curFilter}' 상태가 없습니다.` : `'${curFilter}' 상태의 메일이 없습니다.`));
      emptyBox.append(btn('전체 목록 보기', 'ar-brief-filter', '', 'oss-ghost'));
    }
    sec.append(emptyBox);
    return [sec];
  }

  const active = (sc.briefId != null && sc.briefId !== '' && filtered.find(it => String(it?.id) === String(sc.briefId))) || filtered[0];

  /* 좌측 목록(독립 스크롤) + 우측 선택 상세(독립 스크롤) */
  const grid = el('div', 'ar-brief-grid');
  const listWrap = el('div', 'ar-brief-listwrap');
  listWrap.setAttribute('role', 'region');
  listWrap.setAttribute('aria-label', '정리된 메일 목록');

  listWrap.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(listWrap.querySelectorAll('.ar-brief-row'));
    const idx = rows.indexOf(e.target);
    if (idx < 0) return;
    e.preventDefault();
    const next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1)];
    if (next) next.focus();
  });

  const makeRow = (it, hideParty) => {
    const li = el('li', 'ar-brief-li');
    const isSel = active && String(it?.id) === String(active.id);
    const rowBtn = btn('', 'ar-brief-pick', it?.id ?? '', 'ar-brief-row' + (isSel ? ' is-active' : ''));
    if (isSel) rowBtn.setAttribute('aria-current', 'true');

    const topLine = el('span', 'ar-brief-rowtop');
    const rowBadges = displayBadges(it, isFollowupFilter);
    for (const stText of rowBadges) {
      const tone = isFollowupFilter && isFollowupDone(it) ? '' : statusTone(stText);
      topLine.append(el('span', ('ar-brief-st ' + tone).trim(), stText));
    }
    const rowPref = normPreference(it, isFollowupFilter);
    if (rowPref === 'high' || rowPref === 'low') {
      topLine.append(el('span', 'ar-brief-cat ar-brief-prefbadge', rowPref === 'high' ? '중요' : '덜 중요'));
    }
    const clientText = !isTestMail(it) ? normClient(it?.client) : '';
    const partyText = String(it?.party || '').trim();
    if (clientText && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(clientText)) {
      if (!hideParty && partyText && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(partyText) && partyText !== clientText) {
        topLine.append(el('span', 'ar-brief-party', partyText));
      }
      topLine.append(el('span', 'ar-brief-party', clientText));
    } else if (!hideParty) {
      topLine.append(el('span', 'ar-brief-party', partyText || (isFollowupFilter ? '원문에서 확인' : '거래처 미확인')));
    }
    if (it?.deadline) topLine.append(el('span', 'ar-brief-due', '기한 ' + it.deadline));
    if (it?.date) topLine.append(num(fmtShortDate(it.date), 'ar-brief-date'));

    const subjLine = el('span', 'ar-brief-subj', it?.subject || '(제목 없음)');
    const sumLine = el('span', 'ar-brief-sumline', it?.summary || '요약 없음');
    rowBtn.append(topLine, subjLine, sumLine);
    rowBtn.addEventListener('click', () => {
      const doc = sec.ownerDocument;
      const win = doc?.defaultView;
      if (win && win.innerWidth <= 820) {
        win.setTimeout(() => (doc.querySelector('#portal-entry .ar .ar-brief-detail') || doc.querySelector('.ar-brief-detail'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
      }
    });
    li.append(rowBtn);
    return li;
  };

  if (rep.grouped && !isFollowupFilter) {
    const groups = new Map();
    for (const it of filtered) {
      const partyName = String(it?.party || '').trim() || '기타 거래처';
      if (!groups.has(partyName)) groups.set(partyName, []);
      groups.get(partyName).push(it);
    }
    for (const [partyName, groupItems] of groups.entries()) {
      const grp = el('div', 'ar-brief-group');
      const gHead = el('div', 'ar-brief-ghead');
      gHead.append(el('strong', 'ar-brief-gname', partyName), num(groupItems.length + '건', 'ar-brief-gcnt'));
      const ul = el('ul', 'ar-brief-list');
      for (const it of groupItems) ul.append(makeRow(it, true));
      grp.append(gHead, ul);
      listWrap.append(grp);
    }
  } else if (curFilter === '영업 비서') {
    const groups = new Map();
    for (const it of filtered) {
      const clientName = salesClientKey(it) || '고객 미확인';
      if (!groups.has(clientName)) groups.set(clientName, []);
      groups.get(clientName).push(it);
    }
    if (groups.size > 1) {
      for (const [clientName, groupItems] of groups.entries()) {
        const grp = el('div', 'ar-brief-group');
        const gHead = el('div', 'ar-brief-ghead');
        gHead.append(el('strong', 'ar-brief-gname', clientName), num(groupItems.length + '건', 'ar-brief-gcnt'));
        const ul = el('ul', 'ar-brief-list');
        for (const it of groupItems) ul.append(makeRow(it, false));
        grp.append(gHead, ul);
        listWrap.append(grp);
      }
    } else {
      const ul = el('ul', 'ar-brief-list');
      for (const it of filtered) ul.append(makeRow(it, false));
      listWrap.append(ul);
    }
  } else {
    const ul = el('ul', 'ar-brief-list');
    for (const it of filtered) ul.append(makeRow(it, false));
    listWrap.append(ul);
  }

  const detail = el('div', 'ar-brief-detail');
  detail.setAttribute('role', 'region');
  detail.setAttribute('aria-label', '선택한 메일 상세');

  if (active) {
    const dTop = el('div', 'ar-brief-dettop');
    const detBadges = displayBadges(active, isFollowupFilter);
    for (const stText of detBadges) {
      const tone = isFollowupFilter && isFollowupDone(active) ? '' : statusTone(stText);
      dTop.append(el('span', ('ar-brief-st ' + tone).trim(), stText));
    }
    const catText = typeof active.category === 'string' ? active.category.trim() : '';
    if (catText && !detBadges.some(st => String(st).trim() === catText)) {
      dTop.append(el('span', 'ar-brief-cat', active.category));
    }
    if (active.provider) dTop.append(el('span', 'ar-brief-prov', providerName(active.provider)));
    if (active.date) dTop.append(num(fmtDateTime(active.date), 'ar-brief-date'));
    detail.append(dTop);

    detail.append(el('h4', 'ar-brief-detsubj', active.subject || '(제목 없음)'));
    detail.append(el('p', 'ar-brief-detsum', active.summary || '핵심 문장이 없습니다.'));

    const dl = el('dl', 'ar-brief-dl');
    const addDetail = (dtText, ddText, cls = '') => {
      const row = el('div', 'ar-brief-dlrow');
      const dd = el('dd', cls, ddText);
      dd.style.overflowWrap = 'anywhere';
      row.append(el('dt', '', dtText), dd);
      dl.append(row);
    };
    const activeTest = isTestMail(active);
    const activeDone = isFollowupDone(active);
    const activeClient = !activeTest ? normClient(active.client) : '';
    const activeSales = !activeTest ? normSales(active.sales) : '';
    if ((activeClient && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(activeClient)) || activeSales || curFilter === '영업 비서') {
      const clientVal = (!/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(activeClient) ? activeClient : '')
        || (!/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(String(active.party || '').trim()) ? String(active.party || '').trim() : '');
      if (String(active.party || '').trim() && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(String(active.party || '').trim()) && clientVal && String(active.party || '').trim() !== clientVal) {
        addDetail('거래처', String(active.party || '').trim());
      }
      addDetail('고객', clientVal || (isFollowupFilter ? '원문에서 확인' : '미확인'), clientVal ? '' : 'is-muted');
    } else {
      addDetail('거래처', active.party || (isFollowupFilter ? '원문에서 확인' : '미확인'));
    }
    if (activeSales) {
      addDetail('영업 구분', activeSales);
    }
    addDetail('기한', active.deadline || (isFollowupFilter ? '원문에서 확인하세요.' : (originals || invalidOriginals ? '확인되지 않습니다. 원문을 확인하세요.' : '미리보기에서 확인되지 않습니다. 원문을 확인하세요.')), active.deadline ? 'is-due' : 'is-muted');
    const confirmText = isFollowupFilter && activeDone ? '다시 처리하려면 완료를 취소하세요.' : (active.reason || '근거 정보 없음');
    addDetail('확인 사항', confirmText);
    detail.append(dl);

    if (!activeTest && !activeDone && (curFilter === '후속 연락' || (!isHoldItem(active) && active.chase === true))) {
      detail.append(el('p', 'ar-brief-privacy', '발신 후 3일이 지났습니다. 다른 대화로 답을 받았는지 확인하세요.'));
    }
    const hasAttReviewInReason = typeof confirmText === 'string'
      && confirmText.includes('첨부')
      && (
        /직접\s*(?:열어(?:서)?\s*)?확인/.test(confirmText)
        || /직접[^\n.!?]*첨부[^\n.!?]*확인/.test(confirmText)
      );
    if (!activeTest && active.attachmentReview === true && !hasAttReviewInReason) {
      const attReviewNote = el('p', 'ar-brief-privacy ar-brief-attreview', '첨부 내용을 직접 확인해 주세요.');
      attReviewNote.style.overflowWrap = 'anywhere';
      detail.append(attReviewNote);
    }

    const suggestionText = typeof active.suggestion === 'string' && active.suggestion.trim()
      ? active.suggestion.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
      : '';
    if (
      suggestionText
      && curFilter !== '완료한 일'
      && curFilter !== '시험 메일'
      && curFilter !== '판단 보류'
      && !activeDone
      && !activeTest
      && !isHoldItem(active)
    ) {
      const draftLabel = active.chase === true || curFilter === '후속 연락' ? '후속 연락 초안' : '답장 초안';
      const suggestionDraftId = String(active.id || JSON.stringify([active.date ?? '', active.party ?? '', active.subject ?? '']));
      const draftBox = el('div', 'ar-brief-suggest');
      draftBox.style.width = '100%';
      draftBox.style.maxWidth = '42rem';
      draftBox.style.boxSizing = 'border-box';
      draftBox.append(el('strong', 'ar-brief-kicker', draftLabel));
      if (findBriefNote('suggestion', suggestionDraftId)) {
        draftBox.append(
          makeEditableDraft(draftLabel, suggestionText, 'suggestion', suggestionDraftId),
          el('p', 'ar-brief-privacy', '이 컴퓨터에서 작성한 초안입니다. 원문을 확인한 뒤 직접 보내세요.')
        );
      } else {
        const draftArea = el('textarea', 'fx-in ar-brief-suggest-in');
        draftArea.readOnly = true;
        draftArea.setAttribute('readonly', '');
        draftArea.setAttribute('aria-label', draftLabel);
        draftArea.rows = Math.min(10, Math.max(4, suggestionText.split('\n').length));
        draftArea.wrap = 'soft';
        draftArea.style.display = 'block';
        draftArea.style.width = '100%';
        draftArea.style.maxWidth = '100%';
        draftArea.style.height = 'auto';
        draftArea.style.minHeight = '6.5rem';
        draftArea.style.boxSizing = 'border-box';
        draftArea.style.marginTop = '6px';
        draftArea.style.whiteSpace = 'pre-wrap';
        draftArea.style.overflowWrap = 'anywhere';
        draftArea.style.font = 'inherit';
        draftArea.style.lineHeight = '1.5';
        draftArea.style.padding = '10px 12px';
        draftArea.style.resize = 'vertical';
        draftArea.value = suggestionText;
        draftArea.addEventListener('focus', () => {
          if (typeof draftArea.select === 'function') draftArea.select();
        });
        draftBox.append(
          draftArea,
          el('p', 'ar-brief-privacy', '이 컴퓨터에서 작성한 초안입니다. 원문을 확인한 뒤 직접 보내세요.')
        );
      }
      detail.append(draftBox);
    }

    const isGeneralReceivedMail = !isFollowupFilter
      && !activeTest
      && !activeDone
      && !isHoldItem(active)
      && active.chase !== true
      && String(active.status || '').trim() !== '회신 대기'
      && curFilter !== '후속 연락'
      && curFilter !== '완료한 일'
      && curFilter !== '시험 메일'
      && curFilter !== '판단 보류';

    const activeDraftId = String(active.id || JSON.stringify([active.date ?? '', active.party ?? '', active.subject ?? '']));
    const personalText = isGeneralReceivedMail && typeof active.personal === 'string' && active.personal.trim()
      ? active.personal.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
      : '';
    if (personalText) {
      const personalLabel = '내 답장 방식 대안 초안';
      const personalBox = el('div', 'ar-brief-suggest ar-brief-personal');
      personalBox.style.width = '100%';
      personalBox.style.maxWidth = '42rem';
      personalBox.style.boxSizing = 'border-box';
      personalBox.append(
        el('strong', 'ar-brief-kicker', personalLabel),
        makeEditableDraft(personalLabel, personalText, 'personal', activeDraftId),
        el('p', 'ar-brief-privacy', '내 답장 방식으로 작성한 대안 초안입니다. 내용을 수정하고 원문을 확인한 뒤 직접 보내세요.')
      );
      detail.append(personalBox);
    }

    const rawHandoff = isGeneralReceivedMail
      && active.handoff
      && typeof active.handoff === 'object'
      && !Array.isArray(active.handoff)
      && (active.handoff.target === 'quote' || active.handoff.target === 'order')
      ? active.handoff
      : null;

    const hasDelegateTargets = Array.isArray(active.targets);
    const allowQuoteTarget = !hasDelegateTargets || active.targets.includes('quote');
    const allowOrderTarget = !hasDelegateTargets || active.targets.includes('order');

    if (isGeneralReceivedMail && active.delegate === true && (allowQuoteTarget || allowOrderTarget)) {
      const delBox = el('div', 'ar-brief-delegate');
      delBox.setAttribute('role', 'region');
      delBox.setAttribute('aria-label', '부서 비서 검토 맡기기');
      delBox.style.width = '100%';
      delBox.style.maxWidth = '42rem';
      delBox.style.boxSizing = 'border-box';
      delBox.style.marginTop = '10px';
      delBox.style.padding = '10px 12px';
      delBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';
      const delActs = el('div', 'ar-brief-clearacts');
      delActs.style.display = 'flex';
      delActs.style.flexWrap = 'wrap';
      delActs.style.gap = '6px 8px';
      const actId = String(active.id ?? '');
      if (allowQuoteTarget) {
        delActs.append(btn(
          '견적 비서에게 검토 맡기기',
          'ar-brief-delegate',
          'quote:' + actId,
          rawHandoff?.target === 'quote' ? 'oss-ghost ar-brief-accent' : 'oss-ghost',
          busy || !actId
        ));
      }
      if (allowOrderTarget) {
        delActs.append(btn(
          '주문 비서에게 검토 맡기기',
          'ar-brief-delegate',
          'order:' + actId,
          rawHandoff?.target === 'order' ? 'oss-ghost ar-brief-accent' : 'oss-ghost',
          busy || !actId
        ));
      }
      const delNote = el('p', 'ar-brief-privacy', '이 부서에서만 검토하며 등록하거나 보내지 않습니다.');
      delNote.style.margin = '6px 0 0';
      delNote.style.overflowWrap = 'anywhere';
      delBox.append(delActs, delNote);
      detail.append(delBox);
    }

    if (rawHandoff) {
      const handoffWho = rawHandoff.target === 'quote' ? '견적 비서' : '주문 비서';
      const handoffFacts = Array.isArray(rawHandoff.facts)
        ? rawHandoff.facts.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
        : [];
      const handoffChecks = Array.isArray(rawHandoff.checks)
        ? rawHandoff.checks.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
        : [];
      const handoffDraft = typeof rawHandoff.draft === 'string'
        ? rawHandoff.draft.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
        : '';

      const hoBox = el('div', 'ar-brief-handoff');
      hoBox.setAttribute('role', 'region');
      hoBox.setAttribute('aria-label', `${handoffWho} 검토 결과`);
      hoBox.style.width = '100%';
      hoBox.style.maxWidth = '42rem';
      hoBox.style.boxSizing = 'border-box';
      hoBox.style.marginTop = '8px';
      hoBox.style.padding = '10px 12px';
      hoBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

      hoBox.append(el('strong', 'ar-brief-kicker', `${handoffWho} 검토 결과`));
      const hoSafeNote = el('p', 'ar-brief-privacy', '비서가 만든 검토 결과는 이 부서의 암호화된 보고에 남습니다. 주문 등록이나 메일 발송은 하지 않습니다.');
      hoSafeNote.style.margin = '4px 0 0';
      hoSafeNote.style.overflowWrap = 'anywhere';
      hoBox.append(hoSafeNote);

      const addHoSection = (heading, entries, emptySay) => {
        const secWrap = el('div', 'ar-brief-handoff-sec');
        secWrap.style.marginTop = '8px';
        secWrap.append(el('strong', 'ar-brief-kicker', heading));
        if (entries.length === 0) {
          const emptyP = el('p', 'ar-brief-privacy', emptySay);
          emptyP.style.margin = '4px 0 0';
          secWrap.append(emptyP);
        } else {
          const ul = el('ul', 'ar-brief-handoff-list');
          ul.style.margin = '4px 0 0';
          ul.style.paddingLeft = '18px';
          ul.style.maxWidth = '100%';
          for (const entry of entries) {
            const li = el('li', '', entry);
            li.style.overflowWrap = 'anywhere';
            li.style.wordBreak = 'break-word';
            ul.append(li);
          }
          secWrap.append(ul);
        }
        hoBox.append(secWrap);
      };
      addHoSection('확인된 내용', handoffFacts, '확인된 내용이 없습니다.');
      addHoSection('확인할 사항', handoffChecks, '추가로 확인할 사항이 없습니다.');

      const hoDraftWrap = el('div', 'ar-brief-suggest ar-brief-handoff-draft');
      hoDraftWrap.style.width = '100%';
      hoDraftWrap.style.maxWidth = '100%';
      hoDraftWrap.style.boxSizing = 'border-box';
      hoDraftWrap.style.marginTop = '8px';
      const hoDraftLabel = `${handoffWho} 회신 초안`;
      hoDraftWrap.append(
        el('strong', 'ar-brief-kicker', hoDraftLabel),
        makeEditableDraft(hoDraftLabel, handoffDraft, `handoff:${rawHandoff.target}`, activeDraftId)
      );
      hoBox.append(hoDraftWrap);
      detail.append(hoBox);
    }

    const activeCorr = normCorrection(active, isFollowupFilter);
    if (activeCorr) {
      const rawConnFalse = brief.connected === false;
      const provDisconnected = providers.length > 0 && !providers.some(p => p.connected && !p.reconnect);
      const isDisconnected = only ? !activeConnected : (rawConnFalse || provDisconnected);
      const hasReconnect = needsReconnect || brief.reconnect === true || providers.some(p => p.reconnect);
      const connPending = Boolean(sc.briefDisconnect || sc.briefConnect);
      const nonBusyBlocked = !active.id || isDisconnected || hasReconnect || connPending || isStaleReport;
      const classifyBlocked = busy || nonBusyBlocked;
      const classifyBlockReason = busy
        ? '요청을 처리하는 중에는 분류를 바꿀 수 없습니다.'
        : hasReconnect
          ? '메일 연결이 끊겨 다시 연결한 뒤에 분류를 바꿀 수 있습니다.'
          : isDisconnected
            ? '메일함이 연결되어 있지 않아 분류를 바꿀 수 없습니다.'
            : connPending
              ? '메일 연결 설정을 확인하는 중에는 분류를 바꿀 수 없습니다.'
              : isStaleReport
                ? '최신 보고를 불러오지 못한 상태에서는 분류를 바꿀 수 없습니다. 다시 조회한 뒤 시도해 주세요.'
                : !active.id
                  ? '이 메일은 원문 식별 정보가 없어 분류를 바꿀 수 없습니다.'
                  : '';
      const corrBox = el('div', 'ar-brief-pref ar-brief-classify');
      corrBox.setAttribute('role', 'group');
      corrBox.setAttribute('aria-label', '이 메일 분류');
      corrBox.style.marginTop = '12px';
      corrBox.style.maxWidth = '100%';
      corrBox.append(el('strong', 'ar-brief-kicker', '이 메일 분류'));
      const rawRec = activeCorr === 'auto' && active.recommendation && typeof active.recommendation === 'object' && !Array.isArray(active.recommendation)
        ? active.recommendation
        : null;
      if (
        rawRec &&
        (rawRec.value === 'note' || rawRec.value === 'reply' || rawRec.value === 'direct') &&
        typeof rawRec.count === 'number' &&
        Number.isSafeInteger(rawRec.count) &&
        rawRec.count > 0
      ) {
        const recLabel = { reply: '답장 필요', direct: '직접 처리', note: '참고' }[rawRec.value];
        const recLine = el(
          'p',
          'ar-brief-privacy ar-brief-recommend',
          `같은 발신자의 비슷한 메일을 ${rawRec.count}번 ${recLabel}로 분류하셨습니다. 아래에서 선택하면 이 메일에만 적용됩니다.`
        );
        recLine.style.margin = '4px 0 0';
        recLine.style.maxWidth = '100%';
        recLine.style.overflowWrap = 'anywhere';
        corrBox.append(recLine);
      }
      const corrSwapNote = el('p', 'ar-brief-privacy', '분류가 바뀌는 순간 같은 대화의 대표 원문이 바뀔 수 있습니다.');
      corrSwapNote.style.margin = '4px 0 0';
      corrSwapNote.style.maxWidth = '100%';
      corrSwapNote.style.overflowWrap = 'anywhere';
      corrBox.append(corrSwapNote);
      if (classifyBlockReason) {
        const corrReason = el('p', 'ar-brief-privacy ar-brief-blockreason', classifyBlockReason);
        corrReason.style.margin = '4px 0 0';
        corrReason.style.maxWidth = '100%';
        corrReason.style.overflowWrap = 'anywhere';
        corrBox.append(corrReason);
      }
      const corrLabel = activeCorr === 'reply' ? '답장 필요'
        : activeCorr === 'direct' ? '직접 처리'
        : activeCorr === 'note' ? '참고'
        : '자동 판단';
      const corrState = el('p', 'ar-brief-prefstate', `현재 분류는 ${corrLabel}입니다.`);
      corrState.setAttribute('role', 'status');
      corrState.style.margin = '4px 0 0';
      corrState.style.overflowWrap = 'break-word';
      const corrActs = el('div', 'ar-brief-prefacts');
      corrActs.style.display = 'flex';
      corrActs.style.flexWrap = 'wrap';
      corrActs.style.gap = '6px';
      corrActs.style.marginTop = '6px';
      corrActs.style.maxWidth = '100%';
      const corrOpts = [
        ['자동 판단', 'ar-brief-class-auto', 'auto'],
        ['답장 필요', 'ar-brief-class-reply', 'reply'],
        ['직접 처리', 'ar-brief-class-direct', 'direct'],
        ['참고', 'ar-brief-class-note', 'note']
      ];
      const activeFocusId = String(active.id ?? '');
      const prevClassAct =
        activeFocusId &&
        weekHolder._classFocusAct &&
        weekHolder._classFocusId === activeFocusId &&
        weekHolder._classFocusEl &&
        globalThis.document?.activeElement === weekHolder._classFocusEl
          ? weekHolder._classFocusAct
          : '';
      for (const [label, actName, val] of corrOpts) {
        const isOn = activeCorr === val;
        const cBtn = btn(
          label,
          actName,
          active.id ?? '',
          'oss-ghost' + (isOn ? ' is-active' : '') + (classifyBlocked ? ' is-disabled' : ''),
          nonBusyBlocked
        );
        if (classifyBlocked) {
          cBtn.setAttribute('aria-disabled', 'true');
          if (classifyBlockReason) cBtn.title = classifyBlockReason;
        }
        cBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        cBtn.style.boxSizing = 'border-box';
        cBtn.style.maxWidth = '100%';
        if (isOn) {
          cBtn.style.backgroundImage = 'none';
          cBtn.style.backgroundColor = '#111827';
          cBtn.style.backgroundColor = 'CanvasText';
          cBtn.style.color = '#ffffff';
          cBtn.style.color = 'Canvas';
          cBtn.style.borderColor = '#111827';
          cBtn.style.borderColor = 'CanvasText';
          cBtn.style.fontWeight = '700';
          cBtn.style.boxShadow = 'none';
        }
        if (classifyBlocked) {
          cBtn.style.opacity = '0.48';
          cBtn.style.cursor = 'not-allowed';
        }
        const rememberClassFocus = () => {
          try {
            Object.defineProperty(weekHolder, '_classFocusAct', { value: actName, configurable: true, writable: true });
            Object.defineProperty(weekHolder, '_classFocusId', { value: activeFocusId, configurable: true, writable: true });
            Object.defineProperty(weekHolder, '_classFocusEl', { value: cBtn, configurable: true, writable: true });
          } catch {}
        };
        if (typeof cBtn.addEventListener === 'function') {
          cBtn.addEventListener('focus', rememberClassFocus);
          cBtn.addEventListener('click', e => {
            if (cBtn.disabled || cBtn.getAttribute?.('aria-disabled') === 'true') {
              if (e && typeof e.preventDefault === 'function') e.preventDefault();
              if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
              return;
            }
            if (globalThis.document?.activeElement !== cBtn && typeof cBtn.focus === 'function') {
              try { cBtn.focus({ preventScroll: true }); } catch { cBtn.focus(); }
            }
            rememberClassFocus();
          });
        }
        if (!nonBusyBlocked && prevClassAct === actName && typeof globalThis.queueMicrotask === 'function') {
          globalThis.queueMicrotask(() => {
            const activeEl = globalThis.document?.activeElement;
            if ((!activeEl || activeEl === globalThis.document?.body || activeEl === globalThis.document?.documentElement) && typeof cBtn.focus === 'function') {
              try { cBtn.focus({ preventScroll: true }); } catch { cBtn.focus(); }
              try {
                if (globalThis.document?.activeElement === cBtn && typeof cBtn.scrollIntoView === 'function') {
                  cBtn.scrollIntoView({ block: 'nearest' });
                }
              } catch {}
            }
          });
        }
        corrActs.append(cBtn);
      }
      const corrNote = el(
        'p',
        'ar-brief-privacy',
        '같은 메일에만 적용됩니다. 새로 온 메일은 따로 판단합니다.'
      );
      corrNote.style.margin = '6px 0 0';
      corrBox.append(corrState, corrActs, corrNote);
      detail.append(corrBox);
    }

    const activePref = normPreference(active, isFollowupFilter);
    if (activePref) {
      const prefBox = el('div', 'ar-brief-pref');
      prefBox.setAttribute('role', 'group');
      prefBox.setAttribute('aria-label', '이 발신자의 메일');
      prefBox.style.marginTop = '12px';
      prefBox.style.maxWidth = '100%';
      prefBox.append(el('strong', 'ar-brief-kicker', '이 발신자의 메일'));
      const prefLabel = activePref === 'high' ? '중요' : activePref === 'low' ? '덜 중요' : '기본값';
      const prefState = el('p', 'ar-brief-prefstate', `현재 설정은 ${prefLabel}입니다.`);
      prefState.setAttribute('role', 'status');
      prefState.style.margin = '4px 0 0';
      prefState.style.overflowWrap = 'break-word';
      const prefActs = el('div', 'ar-brief-prefacts');
      prefActs.style.display = 'flex';
      prefActs.style.flexWrap = 'wrap';
      prefActs.style.gap = '6px';
      prefActs.style.marginTop = '6px';
      prefActs.style.maxWidth = '100%';
      const prefOpts = [
        ['중요', 'ar-brief-high', 'high'],
        ['덜 중요', 'ar-brief-low', 'low'],
        ['기본값', 'ar-brief-normal', 'normal']
      ];
      for (const [label, actName, level] of prefOpts) {
        const isOn = activePref === level;
        const pBtn = btn(
          label,
          actName,
          active.id ?? '',
          'oss-ghost' + (isOn ? ' is-active' : ''),
          false
        );
        if (!active.id || busy) pBtn.setAttribute('aria-disabled', 'true');
        pBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        pBtn.style.boxSizing = 'border-box';
        pBtn.style.maxWidth = '100%';
        if (isOn) {
          pBtn.style.backgroundImage = 'none';
          pBtn.style.backgroundColor = '#111827';
          pBtn.style.backgroundColor = 'CanvasText';
          pBtn.style.color = '#ffffff';
          pBtn.style.color = 'Canvas';
          pBtn.style.borderColor = '#111827';
          pBtn.style.borderColor = 'CanvasText';
          pBtn.style.fontWeight = '700';
          pBtn.style.boxShadow = 'none';
        }
        prefActs.append(pBtn);
      }
      const prefNote = el(
        'p',
        'ar-brief-privacy',
        '같은 발신자의 메일 순서에 반영합니다. 긴급한 일이나 답장할 일은 그대로 표시합니다.'
      );
      prefNote.style.margin = '6px 0 0';
      prefBox.append(prefState, prefActs, prefNote);
      detail.append(prefBox);
    }

    const canDraft = !only && !isFollowupFilter && !isTestMail(active) && !!active.canDraft;
    const canOpen = !!active.canOpen;
    if (!only && canDraft) {
      detail.append(el('p', 'ar-brief-privacy', '답장 초안을 만들면 선택한 메일 내용이 외부 AI에 전달될 수 있습니다. 초안은 자동으로 발송되지 않습니다.'));
    }
    const activeFollowupId = typeof active?.id === 'string' ? active.id.trim() : '';
    if (isFollowupFilter && activeFollowupId && !isFollowupDone(active)) {
      const rawConnFalse = brief.connected === false;
      const provDisconnected = providers.length > 0 && !providers.some(p => p.connected && !p.reconnect);
      const isDisconnected = only ? !activeConnected : (rawConnFalse || provDisconnected);
      const hasReconnect = needsReconnect || brief.reconnect === true || providers.some(p => p.reconnect);
      const isOffline = sc.offline === true || brief.offline === true || globalThis.navigator?.onLine === false;
      const connPending = Boolean(sc.briefDisconnect || sc.briefConnect);
      const followupNonBusyBlocked = isDisconnected || hasReconnect || isOffline || connPending || Boolean(sc.briefFollowupUnreadable);
      const followupBlocked = busy || followupNonBusyBlocked;

      const rawComp = active.completion && typeof active.completion === 'object' && !Array.isArray(active.completion)
        ? active.completion
        : null;
      const compReason = typeof rawComp?.reason === 'string' ? rawComp.reason.trim() : '';
      const compAt = typeof rawComp?.at === 'string' ? rawComp.at.trim() : '';
      const compToken = typeof rawComp?.token === 'string' ? rawComp.token.trim() : '';
      if (
        compReason &&
        compAt &&
        /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|\b)/.test(compAt) &&
        !Number.isNaN(new Date(compAt).getTime()) &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(compToken)
      ) {
        const compBox = el('div', 'ar-brief-completion');
        compBox.setAttribute('role', 'region');
        compBox.setAttribute('aria-label', '완료 제안');
        compBox.style.boxSizing = 'border-box';
        compBox.style.width = '100%';
        compBox.style.maxWidth = '100%';
        compBox.style.marginTop = '10px';
        compBox.style.padding = '8px 10px';
        compBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
        const compHead = el('div', 'ar-brief-comphead');
        compHead.style.display = 'flex';
        compHead.style.flexWrap = 'wrap';
        compHead.style.alignItems = 'center';
        compHead.style.justifyContent = 'space-between';
        compHead.style.gap = '4px 8px';
        compHead.append(
          el('strong', 'ar-brief-kicker', '완료 제안'),
          el('span', 'ar-brief-privacy', fmtDateTime(compAt))
        );
        const compReasonEl = el('p', 'ar-brief-compreason', compReason);
        compReasonEl.style.margin = '4px 0 0';
        compReasonEl.style.overflowWrap = 'anywhere';
        const compFoot = el('div', 'ar-brief-compacts');
        compFoot.style.display = 'flex';
        compFoot.style.flexWrap = 'wrap';
        compFoot.style.alignItems = 'center';
        compFoot.style.justifyContent = 'space-between';
        compFoot.style.gap = '6px 8px';
        compFoot.style.marginTop = '6px';
        compFoot.append(
          el('span', 'ar-brief-privacy', '자동으로 완료되지 않습니다. 아래 완료로 표시를 누르거나 제안을 닫아 주세요.'),
          btn('제안 닫기', 'ar-brief-skip', activeFollowupId, 'oss-ghost', followupBlocked)
        );
        compBox.append(compHead, compReasonEl, compFoot);
        detail.append(compBox);
      }

      const rawPlan = active.planning && typeof active.planning === 'object' && !Array.isArray(active.planning)
        ? active.planning
        : null;
      const planToday = typeof rawPlan?.today === 'string' ? rawPlan.today.trim() : '';
      const planDueOk = rawPlan && (rawPlan.due === undefined || rawPlan.due === '' || (typeof rawPlan.due === 'string' && isIsoDayStr(rawPlan.due.trim())));
      const planWakeOk = rawPlan && (rawPlan.wake === undefined || rawPlan.wake === '' || (typeof rawPlan.wake === 'string' && isIsoDayStr(rawPlan.wake.trim())));
      const planManualOk = rawPlan && (rawPlan.manual === undefined || typeof rawPlan.manual === 'boolean');
      const planOrigOk = rawPlan && (rawPlan.original === undefined || typeof rawPlan.original === 'string');
      if (rawPlan && isIsoDayStr(planToday) && planDueOk && planWakeOk && planManualOk && planOrigOk) {
        const planDue = typeof rawPlan.due === 'string' && rawPlan.due.trim() ? rawPlan.due.trim() : '';
        const planWake = typeof rawPlan.wake === 'string' && rawPlan.wake.trim() ? rawPlan.wake.trim() : '';
        const isManual = rawPlan.manual === true;
        const planOrig = typeof rawPlan.original === 'string' ? rawPlan.original.replace(/[\r\n\t]+/g, ' ').trim() : '';
        const planBox = el('div', 'ar-brief-planning');
        planBox.setAttribute('role', 'group');
        planBox.setAttribute('aria-label', '마감일 및 다시 알림');
        planBox.style.boxSizing = 'border-box';
        planBox.style.width = '100%';
        planBox.style.maxWidth = '100%';
        planBox.style.marginTop = '10px';
        planBox.style.padding = '8px 10px';
        planBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
        const dueState = planDue
          ? (isManual ? `수동 마감 ${planDue}` : `마감일 ${planDue}`)
            + (planDue < planToday ? ' (기한 지남)' : '')
            + (isManual && planOrig ? ` · 원래 기한 ${planOrig}` : '')
          : isManual
            ? '수동 마감 설정됨' + (planOrig ? ` · 원래 기한 ${planOrig}` : '')
            : '설정된 마감일 없음';
        const wakeState = planWake ? `다시 알림 ${planWake}` : '예약된 다시 알림 없음';
        const planState = el('p', 'ar-brief-privacy ar-brief-planstate', `${dueState} · ${wakeState}`);
        planState.style.margin = '0 0 6px';
        planState.style.overflowWrap = 'anywhere';
        const planRow = el('div', 'ar-brief-planrow');
        planRow.style.display = 'flex';
        planRow.style.flexWrap = 'wrap';
        planRow.style.alignItems = 'center';
        planRow.style.gap = '6px 8px';
        const dateInputId = 'ar-brief-plandate-' + activeFollowupId.replace(/[^a-zA-Z0-9_-]/g, '_');
        const dateLab = el('label', 'ar-brief-planlabel', '날짜 선택');
        dateLab.htmlFor = dateInputId;
        dateLab.setAttribute('for', dateInputId);
        dateLab.style.fontSize = '12px';
        const hold = typeof sc.briefHold === 'object' && sc.briefHold, hid = String(hold?.id ?? '').trim();
        const hd = hid === activeFollowupId ? String(hold?.date || '').trim() : '';
        const initPlanDate = (isIsoDayStr(hd) ? hd : '') || planDue || planWake || '';
        const dateIn = el('input', 'fx-in ar-brief-datein');
        dateIn.type = 'date';
        dateIn.id = dateInputId;
        dateIn.setAttribute('aria-label', '마감일 또는 다시 알림 날짜 선택');
        dateIn.value = initPlanDate;
        dateIn.disabled = followupBlocked;
        dateIn.style.boxSizing = 'border-box';
        dateIn.style.minWidth = '136px';
        dateIn.style.maxWidth = '100%';
        dateIn.style.padding = '4px 8px';
        const initHasDate = isIsoDayStr(initPlanDate);
        const initPairArg = `${activeFollowupId}|${initHasDate ? initPlanDate : ''}`;
        const initDateBtnOff = followupBlocked || !initHasDate;
        const deadlineBtn = btn('마감일 변경', 'ar-brief-deadline', initPairArg, 'oss-ghost', initDateBtnOff);
        const remindBtn = btn('다시 알림', 'ar-brief-remind', initPairArg, 'oss-ghost', initDateBtnOff);
        const syncPlanBtns = () => {
          const curVal = typeof dateIn.value === 'string' ? dateIn.value.trim() : '';
          const hasDate = isIsoDayStr(curVal);
          const nextArg = `${activeFollowupId}|${hasDate ? curVal : ''}`;
          if (deadlineBtn.dataset) deadlineBtn.dataset.fxArg = nextArg;
          deadlineBtn.setAttribute('data-fx-arg', nextArg);
          if (remindBtn.dataset) remindBtn.dataset.fxArg = nextArg;
          remindBtn.setAttribute('data-fx-arg', nextArg);
          const disableDateBtns = followupBlocked || !hasDate;
          deadlineBtn.disabled = disableDateBtns;
          remindBtn.disabled = disableDateBtns;
        };
        syncPlanBtns();
        if (typeof dateIn.addEventListener === 'function') {
          dateIn.addEventListener('input', syncPlanBtns);
          dateIn.addEventListener('change', syncPlanBtns);
          dateIn.addEventListener('keyup', syncPlanBtns);
          dateIn.addEventListener('blur', syncPlanBtns);
        }
        for (const dBtn of [deadlineBtn, remindBtn]) {
          if (typeof dBtn.addEventListener === 'function') {
            dBtn.addEventListener('focus', syncPlanBtns);
            dBtn.addEventListener('pointerdown', syncPlanBtns);
            dBtn.addEventListener('click', e => {
              syncPlanBtns();
              if (dBtn.disabled) {
                if (e && typeof e.preventDefault === 'function') e.preventDefault();
                if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
              }
            });
          }
        }
        planRow.append(dateLab, dateIn, deadlineBtn, remindBtn);
        if (isManual) {
          planRow.append(btn('원래 마감으로', 'ar-brief-reset-deadline', activeFollowupId, 'oss-ghost', followupBlocked));
        }
        if (planWake) {
          planRow.append(btn('다시 알림 해제', 'ar-brief-cancel-remind', activeFollowupId, 'oss-ghost', followupBlocked));
        }
        let planHelpText = '다시 알림은 내일부터 예약할 수 있습니다. 마감 알림은 유지됩니다.';
        if (brief.on !== true) {
          planHelpText += ' 정기 보고가 꺼져 있어 정기 보고를 켜야 알림이 표시됩니다.';
        }
        if (!busy && followupNonBusyBlocked) {
          planHelpText += hasReconnect
            ? ' 메일 계정을 다시 연결한 뒤 변경할 수 있습니다.'
            : isOffline
              ? ' 오프라인 상태에서는 일정을 변경할 수 없습니다.'
              : isDisconnected || connPending
                ? ' 메일함이 연결된 상태에서 변경할 수 있습니다.'
                : ' 치프 할 일 조회에 실패해 다시 불러온 뒤 변경할 수 있습니다.';
        }
        const planHelp = el('p', 'ar-brief-privacy ar-brief-planhelp', planHelpText);
        planHelp.style.margin = '6px 0 0';
        planHelp.style.overflowWrap = 'anywhere';
        planBox.append(planState, planRow, planHelp);
        detail.append(planBox);
        if (hold?.busy && (!hid || hid === activeFollowupId)) globalThis.setTimeout?.(() => {
          const ok = n => n?.isConnected ?? n?.parentNode;
          !dateIn.disabled ? ok(dateIn) && dateIn.focus?.() : ok(planBox) && planBox.scrollIntoView?.({ block: 'nearest' });
        }, 0);
      }
    }
    const verifyTaskId = typeof active?.id === 'string' ? active.id.trim() : '';
    const verifyDone = isFollowupDone(active);
    let activeCheck = null;
    if (isFollowupFilter && verifyTaskId && Array.isArray(rep?.checks)) {
      for (const c of rep.checks) {
        if (c && typeof c === 'object' && !Array.isArray(c) && String(c.id ?? '').trim() === verifyTaskId) activeCheck = c;
      }
    }
    const verifyMethodEntries = [['site', '사이트'], ['app', '앱'], ['phone', '전화'], ['elsewhere', '기타']];
    const verifyMethodNames = { site: '사이트', app: '앱', phone: '전화', elsewhere: '기타' };
    const fmtVerifyTime = rawAt => {
      if (typeof rawAt === 'number' && Number.isFinite(rawAt) && rawAt > 0) {
        const d = new Date(rawAt < 1e11 ? rawAt * 1000 : rawAt);
        if (!Number.isNaN(d.getTime())) {
          const s = String(fmtDateTime(d.toISOString()) || '').trim();
          if (s) return s;
          const p = n => String(n).padStart(2, '0');
          return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
        }
      } else if (typeof rawAt === 'string' && rawAt.trim()) {
        return String(fmtDateTime(rawAt.trim()) || '').trim() || rawAt.trim();
      }
      return '';
    };
    if (verifyDone && verifyTaskId && attachedLife && typeof attachedLife === 'object') {
      if (attachedLife.verifyMethods && typeof attachedLife.verifyMethods === 'object') {
        delete attachedLife.verifyMethods[verifyTaskId];
      }
      if (typeof attachedLife.verifyFocus === 'string' && attachedLife.verifyFocus.startsWith(`${verifyTaskId}|`)) {
        delete attachedLife.verifyFocus;
      }
    }
    if (isFollowupFilter && !verifyDone && active.kind === '직접 처리') {
      const verifyBox = el('div', 'ar-brief-verify');
      verifyBox.setAttribute('role', 'region');
      verifyBox.setAttribute('aria-label', '직접 처리 확인');
      verifyBox.style.margin = '10px 0 0';
      const rawProof = activeCheck?.proof && typeof activeCheck.proof === 'object' && !Array.isArray(activeCheck.proof) ? activeCheck.proof : null;
      const proofId = typeof rawProof?.id === 'string' ? rawProof.id.trim() : '';
      const proofAtText = fmtVerifyTime(rawProof?.at);
      const proofReasonText = typeof rawProof?.reason === 'string' ? rawProof.reason.trim() : '';
      if (rawProof && (proofId || proofAtText || proofReasonText)) {
        const proofBox = el('div', 'ar-brief-proof');
        proofBox.style.margin = '0 0 10px';
        const proofTop = el('div', 'ar-brief-dettop');
        proofTop.append(el('span', 'ar-brief-st', '아직 확인 필요'), el('span', 'ar-brief-cat', '후속 확인 메일 후보'));
        if (proofAtText) proofTop.append(num(proofAtText, 'ar-brief-date'));
        const proofReasonEl = el('p', 'ar-brief-privacy', proofReasonText || '관련 확인 메일 후보가 있으나 아직 완료로 확정되지 않았습니다.');
        proofReasonEl.style.margin = '6px 0 0';
        proofReasonEl.style.overflowWrap = 'anywhere';
        const proofActs = el('div', 'ar-brief-detacts');
        proofActs.style.margin = '6px 0 0';
        proofActs.append(btn('확인 메일 원문 보기', 'ar-brief-open', proofId, 'oss-ghost', !proofId || busy));
        proofBox.append(proofTop, proofReasonEl, proofActs);
        verifyBox.append(proofBox);
      }
      const sessionKey = typeof rep?.localKey === 'string' ? rep.localKey : '';
      const savedLife = attachedLife && typeof attachedLife === 'object' && attachedLife.verifyMethods && typeof attachedLife.verifyMethods === 'object' ? attachedLife.verifyMethods[verifyTaskId] : null;
      const fromLife = savedLife && typeof savedLife === 'object' && (!sessionKey || !savedLife.session || savedLife.session === sessionKey) ? savedLife.method : '';
      const candMethod = String(fromLife || '');
      let selectedMethod = verifyTaskId && Object.hasOwn(verifyMethodNames, candMethod) ? candMethod : '';
      const makeVerifyBtn = m => btn('확인한 방법과 함께 완료', 'ar-brief-verified', verifyTaskId && m ? `${verifyTaskId}|${m}` : '', 'oss-ghost ar-brief-accent', !verifyTaskId || !m || busy);
      const submitBtn = makeVerifyBtn(selectedMethod);
      const methodGuide = el('p', 'ar-brief-privacy', '외부에서 처리한 방법을 선택한 뒤 완료해 주세요.');
      methodGuide.style.margin = '0 0 6px';
      methodGuide.style.overflowWrap = 'anywhere';
      const methodRow = el('div', 'ar-brief-detacts');
      methodRow.setAttribute('role', 'group');
      methodRow.setAttribute('aria-label', '외부에서 처리한 방법 선택');
      const methodBtns = [];
      const syncVerifyUi = nextMethod => {
        selectedMethod = nextMethod;
        if (attachedLife && typeof attachedLife === 'object') {
          if (!attachedLife.verifyMethods || typeof attachedLife.verifyMethods !== 'object') attachedLife.verifyMethods = {};
          attachedLife.verifyMethods[verifyTaskId] = { session: sessionKey, method: nextMethod };
        }
        for (const [mKey, mNode] of methodBtns) {
          const on = mKey === nextMethod;
          mNode.className = on ? 'oss-ghost ar-brief-accent is-selected' : 'oss-ghost';
          mNode.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        const probe = makeVerifyBtn(nextMethod);
        submitBtn.disabled = Boolean(probe.disabled);
        if (probe.attributes && typeof submitBtn.setAttribute === 'function') {
          for (const attr of probe.attributes) submitBtn.setAttribute(attr.name, attr.value);
        }
        if (probe.dataset && submitBtn.dataset) {
          for (const k of Object.keys(probe.dataset)) submitBtn.dataset[k] = probe.dataset[k];
        }
        for (const k of Object.keys(probe)) {
          if (!['parentNode', 'children', 'childNodes', 'style', 'dataset', 'attributes', 'listeners', '_listeners', 'events', '_events'].includes(k)) {
            try { submitBtn[k] = probe[k]; } catch {}
          }
        }
      };
      for (const [mKey, mLabel] of verifyMethodEntries) {
        const on = selectedMethod === mKey;
        const mBtn = btn(mLabel, 'ar-brief-verify-method', verifyTaskId ? `${verifyTaskId}|${mKey}` : '', on ? 'oss-ghost ar-brief-accent is-selected' : 'oss-ghost', !verifyTaskId || busy);
        mBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        mBtn.addEventListener?.('click', () => { if (verifyTaskId && !busy) syncVerifyUi(mKey); });
        if (attachedLife && typeof attachedLife === 'object' && attachedLife.verifyFocus === `${verifyTaskId}|${mKey}`) {
          delete attachedLife.verifyFocus;
          globalThis.setTimeout?.(() => { const ok = n => n?.isConnected ?? n?.parentNode; if (ok(mBtn)) mBtn.focus?.(); }, 0);
        }
        methodBtns.push([mKey, mBtn]);
        methodRow.append(mBtn);
      }
      const verifyActs = el('div', 'ar-brief-detacts');
      verifyActs.style.margin = '6px 0 0';
      verifyActs.append(submitBtn);
      verifyBox.append(methodGuide, methodRow, verifyActs);
      detail.append(verifyBox);
    } else if (isFollowupFilter && verifyDone && (active.kind === '직접 처리' || activeCheck)) {
      const doneMethodKey = typeof activeCheck?.method === 'string' && Object.hasOwn(verifyMethodNames, activeCheck.method) ? activeCheck.method : '';
      const doneMethodText = doneMethodKey ? verifyMethodNames[doneMethodKey] : '';
      const doneAtText = fmtVerifyTime(activeCheck?.at ?? active?.doneAt ?? active?.completedAt);
      const doneBox = el('div', 'ar-brief-verify is-done');
      doneBox.style.margin = '10px 0 0';
      const doneDl = el('dl', 'ar-brief-dl');
      const addVerifyRow = (dtLabel, ddValue, muted = false) => {
        const r = el('div', 'ar-brief-dlrow');
        const ddEl = el('dd', muted ? 'is-muted' : '', ddValue);
        ddEl.style.overflowWrap = 'anywhere';
        r.append(el('dt', '', dtLabel), ddEl);
        doneDl.append(r);
      };
      addVerifyRow('처리 방법', doneMethodText || '완료로 표시 (방법 미선택)', !doneMethodText);
      addVerifyRow('완료 일시', doneAtText || '일시 기록 없음', !doneAtText);
      const doneNote = el('p', 'ar-brief-privacy', doneMethodText ? '사용자가 선택한 처리 방법과 함께 기록된 완료 내역입니다.' : '처리 방법 선택 없이 완료로 표시된 항목입니다.');
      doneNote.style.margin = '6px 0 0';
      doneNote.style.overflowWrap = 'anywhere';
      doneBox.append(doneDl, doneNote);
      detail.append(doneBox);
    }
    const acts = el('div', 'ar-brief-detacts');
    if (isFollowupFilter) {
      const done = isFollowupDone(active);
      acts.append(
        done
          ? btn('완료 취소', 'ar-brief-reopen', active.id ?? '', 'oss-ghost ar-brief-accent', !active.id || busy)
          : btn('완료로 표시', 'ar-brief-done', active.id ?? '', 'oss-ghost ar-brief-accent', !active.id || busy)
      );
    } else if (!only && curFilter !== '시험 메일' && !isTestMail(active)) {
      acts.append(btn('답장 초안 만들기', 'ar-brief-draft', active.id ?? '', 'oss-ghost ar-brief-accent', !canDraft || busy));
    }
    acts.append(btn('원문 보기', 'ar-brief-open', active.id ?? '', 'oss-ghost', !canOpen || busy));
    const rawNotice = String(sc?.briefNotice || '');
    const hideDetailTell =
      rawNotice.startsWith('마감일을 변경했습니다.') ||
      rawNotice.startsWith('다시 알림을 예약했습니다.') ||
      rawNotice.startsWith('다시 알림을 해제했습니다.') ||
      rawNotice.startsWith('원래 마감') ||
      rawNotice.startsWith('완료 제안을 닫았습니다.');
    const notice = hideDetailTell ? '' : rawNotice;
    const tell = el('p', 'oss-tell', notice);
    tell.setAttribute('aria-hidden', 'true');
    tell.hidden = !notice;
    detail.append(acts, tell);

    if (only || isFollowupFilter || curFilter === '시험 메일' || isTestMail(active)) {
      if (!canOpen) {
        detail.append(el('p', 'ar-brief-unavail', '이 메일은 원문 바로가기를 지원하지 않습니다.'));
      }
    } else if (!canDraft || !canOpen) {
      const note = !canDraft && !canOpen
        ? '이 메일은 원문 보기와 답장 초안 작성을 사용할 수 없습니다.'
        : !canDraft
          ? '이 메일은 이미 처리했거나 초안이 있거나, 지금 답장 초안을 만들 수 없는 상태일 수 있습니다.'
          : '이 메일은 원문 바로가기를 지원하지 않습니다.';
      detail.append(el('p', 'ar-brief-unavail', note));
    }

  }

  const makeJump = (label, getTarget) => {
    const b = el('button', 'ar-brief-jump', label);
    b.type = 'button';
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      const target = getTarget();
      if (!target) return;
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return b;
  };
  if (active) {
    listWrap.setAttribute('tabindex', '-1');
    detail.setAttribute('tabindex', '-1');
    const jumpBar = el('div', 'ar-brief-jumpbar');
    jumpBar.append(el('span', 'ar-brief-jumplab', '선택: ' + (active.subject || '(제목 없음)')), makeJump('상세로 이동', () => detail));
    listWrap.prepend(jumpBar);
    detail.prepend(makeJump('목록으로 이동', () => listWrap));
  }

  grid.append(listWrap, detail);
  sec.append(grid);
  return [sec];
}
