'use strict';
// SYNK 통합 관리자 계기판 · 회원 계기판 · 통합 초대/이용권 코드 센터 (설계 관리자_통합계기판_설계_20261208.md 6~7절).
// 확정 UI 문구표(설계 7절)를 그대로 사용한다. 기존 admin-workspace.js · admin-grants.js · admin-community.js와 함께 동작한다.

const HUB_SECTIONS = [
  ['overview', '전체 계기판'],
  ['members', '회원 계기판'],
  ['invites', '초대 · 코드 센터'],
  ['org', '직원 · 반 관리'],
  ['ops', '운영 · 감사'],
];

const HUB_INVITE_TABS = [
  ['codes', '베타 · VIP 코드'],
  ['staff', 'Workspace 직원 초대'],
  ['pulse', 'PULSE 고객 초대'],
  ['books', '도서 주문 · 코드'],
  ['classroom', 'SYNK LAB 반 초대'],
];

const HUB_SERVICES = {
  world: { label: '나의 서울 드라마', short: '나의 서울 드라마', prefix: 'WRLD' },
  mongle: { label: '미리 서울', short: '미리 서울', prefix: 'MNGL' },
  solio: { label: 'SYNK SOLIO', short: 'SYNK SOLIO', prefix: 'SLIO' },
  path: { label: 'SYNK PATH', short: 'SYNK PATH', prefix: 'PATH' },
  lab: { label: 'SYNK LAB', short: 'SYNK LAB', prefix: 'LAB' },
};

const HUB_SUB_LABELS = {
  paid: '유료 구독',
  vip: 'VIP',
  beta: '베타',
  granted: '권한 보유',
  free: '무료',
};

const HUB_SOURCE_LABELS = {
  billing: '결제',
  'access-code': '베타 · VIP 코드',
  'workspace-admin': '관리자 부여',
  manual: '운영 지정',
  'learning-check': '학습 확인',
  other: '기타',
};

const HUB_CODE_STATUS_LABELS = {
  active: '활성',
  exhausted: '소진됨',
  expired: '만료됨',
  revoked: '취소됨',
};

const HUB_BOOK_STATUS_LABELS = {
  RESERVED: '예약 접수',
  PENDING_PAYMENT: '결제 대기',
  PAID: '결제 완료',
  REFUNDED: '환불 완료',
};

const HUB_CLASSROOM_INVITE_LABELS = {
  pending: '대기 중',
  claimed: '수락 완료',
  revoked: '취소됨',
  expired: '만료됨',
};

const HUB_PULSE_STAGE_LABELS = {
  received: '접수',
  planning: '기획',
  producing: '제작',
  review: '검토',
  delivered: '납품',
  archived: '보관',
};

function createInitialAdminHubState() {
  return {
    section: 'overview',
    overview: { data: null, loading: false, error: '', seq: 0 },
    members: {
      source: 'synk', // 'synk' | 'workspace'
      q: '',
      service: 'all',
      entitlement: 'all',
      status: 'all',
      period: 'all',
      page: 1,
      data: null,
      loading: false,
      error: '',
      seq: 0,
      drawerId: '',
      detail: null,
      detailLoading: false,
      detailError: '',
      detailSeq: 0,
    },
    invites: {
      tab: 'codes',
      codes: { service: 'all', tier: 'all', status: 'all', q: '', page: 1, data: null, loading: false, error: '', seq: 0, issuedBanner: null, lostBanner: null },
      pulse: { data: null, loading: false, error: '', seq: 0, issuedBanner: null },
      books: { status: 'all', data: null, loading: false, error: '', seq: 0 },
      classroom: { status: 'all', page: 1, data: null, loading: false, error: '', seq: 0 },
      pendingIssue: null,
    },
    reauthNeeded: false,
  };
}

let adminHub = createInitialAdminHubState();

function resetAdminHub() {
  adminHub = createInitialAdminHubState();
}

function hubStamp() {
  return typeof companyAuthSnapshot === 'function' ? companyAuthSnapshot() : { userId: state.user?.id || null };
}
function hubCurrent(stamp) {
  return typeof companyAuthCurrent === 'function' ? companyAuthCurrent(stamp) : state.user?.id === stamp.userId;
}
function hubUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function hubFormatDate(value) {
  if (!value) return '기록 없음';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function hubFormatMoney(amount, currency = 'KRW') {
  const n = Number(amount || 0);
  if (currency === 'USD') return `$${number(n)}`;
  if (currency === 'MNT') return `${number(n)}₮`;
  return `${number(n)}원`;
}
function hubCapLabel(cap) {
  const map = {
    'solio.beta': 'SYNK SOLIO 베타', 'solio.vip': 'SYNK SOLIO VIP',
    'practice.plus': '나의 서울 드라마 연습 더하기', 'world.vip': '나의 서울 드라마 VIP',
    'mongle.beta': '미리 서울 베타', 'mongle.vip': '미리 서울 VIP',
    'path.beta': 'SYNK PATH 베타', 'path.vip': 'SYNK PATH VIP',
    'library.world': '서재 WORLD', 'library.messenger': '서재 메신저', 'library.teacher': '서재 교사',
    'library.path': '서재 PATH', 'library.pulse': '서재 PULSE', 'library.care': '서재 케어', 'library.fortune': '서재 운세',
    'town.access.trial': '마을 체험', 'town.access.subscription': '마을 구독',
  };
  return map[cap] || cap;
}

const HUB_REAUTH_ISSUE_KEY = 'synk.adminHub.pendingIssue';

function hubSavePendingIssueFromModal() {
  try {
    const form = document.querySelector('#overlay form[data-hub-issue-form]');
    if (!form) return;
    const fd = new FormData(form);
    const payload = {
      accountId: state.synkUserId || '',
      requestId: form.dataset.requestId || '',
      service: String(fd.get('service') || 'solio'),
      tier: String(fd.get('tier') || 'beta'),
      label: String(fd.get('label') || '').trim(),
      maxUses: Number(fd.get('maxUses') || 1),
      expiresInDays: Number(fd.get('expiresInDays') || 30),
      grantDays: String(fd.get('grantDays') || '').trim() === '' ? null : Number(fd.get('grantDays')),
      at: Date.now(),
    };
    sessionStorage.setItem(HUB_REAUTH_ISSUE_KEY, JSON.stringify(payload));
  } catch {}
}

function hubTakePendingIssue() {
  try {
    const raw = sessionStorage.getItem(HUB_REAUTH_ISSUE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(HUB_REAUTH_ISSUE_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.accountId && state.synkUserId && parsed.accountId !== state.synkUserId) return null;
    if (!Number.isFinite(parsed.at) || Date.now() - parsed.at > 15 * 60 * 1000) return null;
    return parsed;
  } catch { return null; }
}

async function hubBookApi(path, body, method = 'GET') {
  const authStamp = companyAuthSnapshot();
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' && state.csrf ? { 'X-CSRF-Token': state.csrf } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const content = await res.json().catch(() => ({}));
  if (!companyAuthCurrent(authStamp)) throw companyAuthChanged();
  if (!res.ok) {
    const rawErr = content?.error;
    const isObjErr = rawErr && typeof rawErr === 'object';
    const baseMsg = isObjErr
      ? (rawErr.message || rawErr.code || '도서 주문 요청을 처리하지 못했습니다.')
      : (typeof rawErr === 'string' && rawErr ? rawErr : '도서 주문 요청을 처리하지 못했습니다.');
    const reasons = isObjErr && Array.isArray(rawErr.reasons) && rawErr.reasons.length
      ? ` (${rawErr.reasons.join(', ')})`
      : '';
    const err = new Error(`${baseMsg}${reasons}`);
    err.status = res.status;
    err.code = isObjErr ? (rawErr.code || null) : (typeof content?.code === 'string' ? content.code : null);
    if (res.status === 401 && state.user && typeof clearCompanySessionView === 'function') clearCompanySessionView();
    throw err;
  }
  return content;
}

async function hubCopyText(text, successMsg = '코드를 복사했습니다.') {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.className = 'hub-copy-probe';
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (typeof notify === 'function') notify(successMsg);
  } catch {
    if (typeof notify === 'function') notify('자동 복사에 실패했습니다. 텍스트를 직접 선택해 복사해 주세요.');
  }
}

async function hubStartReauth() {
  if (!state.synkUserId) return;
  if (typeof window !== 'undefined' && (window.synkDesktop || window.synkNative)) {
    if (typeof notify === 'function') notify('데스크톱 앱에서는 브라우저로 Workspace를 열어 다시 로그인해 주세요.');
    return;
  }
  try {
    hubSavePendingIssueFromModal();
    const res = await api('/api/synk-id/start', { action: 'login', expectedAccountId: state.synkUserId, returnTo: 'admin', reauth: true }, 'POST');
    if (res?.authorizationUrl) {
      let parsedUrl = null;
      try { parsedUrl = new URL(res.authorizationUrl); } catch {}
      if (!parsedUrl || parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
        if (typeof notify === 'function') notify('안전하지 않은 재인증 주소입니다. 다시 시도해 주세요.');
        return;
      }
      location.assign(parsedUrl.toString());
    }
  } catch (err) {
    if (typeof notify === 'function') notify(err?.message || 'SYNK ID 재인증을 시작하지 못했습니다.');
  }
}

async function hubCheckReauthStatus() {
  if (!state.synkUserId) { adminHub.reauthNeeded = false; return; }
  try {
    const res = await fetch('/api/synk-id/status', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      adminHub.reauthNeeded = Boolean(data?.reauthNeeded);
    }
  } catch {}
}

/* ── 데이터 로더 ── */
async function hubLoadOverview() {
  if (!adminCanUse() || state.tab !== 'admin') return;
  const o = adminHub.overview, seq = ++o.seq, stamp = hubStamp();
  o.loading = true; o.error = '';
  hubPaint();
  try {
    const data = await api('/api/admin/overview', undefined, 'GET');
    if (seq !== o.seq || !hubCurrent(stamp)) return;
    o.data = data;
    o.error = '';
  } catch (err) {
    if (seq !== o.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    o.error = err?.message || '통합 계기판 정보를 불러오지 못했습니다.';
  } finally {
    if (seq === o.seq) { o.loading = false; hubPaint(); }
  }
}

function hubNormalizeStatusForSource(source, status) {
  if (source === 'workspace') {
    if (status === 'inactive') return 'disabled';
    return ['all', 'active', 'disabled'].includes(status) ? status : 'all';
  }
  if (status === 'inactive') return 'disabled';
  return ['all', 'active', 'disabled', 'deletion-requested'].includes(status) ? status : 'all';
}

async function hubLoadMembers() {
  if (!adminCanUse() || state.tab !== 'admin') return;
  const m = adminHub.members, seq = ++m.seq, stamp = hubStamp();
  m.status = hubNormalizeStatusForSource(m.source, m.status);
  m.loading = true; m.error = '';
  hubPaint();
  try {
    const data = m.source === 'workspace'
      ? await api('/api/admin/member-directory/workspace', { q: m.q, type: 'all', company: 'all', status: m.status, page: m.page }, 'POST')
      : await api('/api/admin/members/search', { q: m.q, service: m.service, entitlement: m.entitlement, status: m.status, period: m.period, page: m.page }, 'POST');
    if (seq !== m.seq || !hubCurrent(stamp)) return;
    m.data = data;
    m.error = '';
  } catch (err) {
    if (seq !== m.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    m.data = null;
    m.error = err?.message || '회원 목록을 불러오지 못했습니다.';
  } finally {
    if (seq === m.seq) { m.loading = false; hubPaint(); }
  }
}

async function hubOpenMemberDetail(synkUserId) {
  if (!synkUserId) return;
  const m = adminHub.members, seq = ++m.detailSeq, stamp = hubStamp();
  m.drawerId = synkUserId;
  m.detail = null;
  m.detailLoading = true;
  m.detailError = '';
  hubPaint();
  const drawerHeading = document.querySelector('.admin-hub .hub-drawer h2');
  if (drawerHeading) {
    if (typeof drawerHeading.scrollIntoView === 'function') drawerHeading.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (typeof drawerHeading.focus === 'function') drawerHeading.focus({ preventScroll: true });
  }
  try {
    const data = await api('/api/admin/members/detail', { synkUserId }, 'POST');
    if (seq !== m.detailSeq || !hubCurrent(stamp)) return;
    m.detail = data;
  } catch (err) {
    if (seq !== m.detailSeq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    m.detailError = err?.message || '회원 상세 정보를 불러오지 못했습니다.';
  } finally {
    if (seq === m.detailSeq) {
      const wasInDrawer = Boolean(document.activeElement?.closest?.('.hub-drawer'));
      m.detailLoading = false;
      hubPaint();
      if (m.drawerId === synkUserId && (wasInDrawer || document.activeElement === document.body)) {
        const refreshedHeading = document.querySelector('.admin-hub .hub-drawer h2');
        if (refreshedHeading && typeof refreshedHeading.focus === 'function') refreshedHeading.focus({ preventScroll: true });
      }
    }
  }
}

async function hubLoadCodes() {
  const c = adminHub.invites.codes, seq = ++c.seq, stamp = hubStamp();
  c.loading = true; c.error = '';
  hubPaint();
  try {
    await hubCheckReauthStatus();
    const data = await api('/api/admin/access-codes', { op: 'codes.list', service: c.service, tier: c.tier, status: c.status, q: c.q, page: c.page }, 'POST');
    if (seq !== c.seq || !hubCurrent(stamp)) return;
    c.data = data;
  } catch (err) {
    if (seq !== c.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    c.data = null;
    c.error = err?.message || '이용권 코드 목록을 불러오지 못했습니다.';
  } finally {
    if (seq === c.seq) { c.loading = false; hubPaint(); }
  }
}

async function hubLoadPulseInvites() {
  const p = adminHub.invites.pulse, seq = ++p.seq, stamp = hubStamp();
  p.loading = true; p.error = '';
  hubPaint();
  try {
    const data = await api('/api/admin/invites/pulse', undefined, 'GET');
    if (seq !== p.seq || !hubCurrent(stamp)) return;
    p.data = data;
  } catch (err) {
    if (seq !== p.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    p.data = null;
    p.error = err?.message || 'PULSE 초대 목록을 불러오지 못했습니다.';
  } finally {
    if (seq === p.seq) { p.loading = false; hubPaint(); }
  }
}

async function hubLoadBooks() {
  const b = adminHub.invites.books, seq = ++b.seq, stamp = hubStamp();
  b.loading = true; b.error = '';
  hubPaint();
  try {
    const qs = b.status && b.status !== 'all' ? `?status=${encodeURIComponent(b.status)}` : '';
    const data = await hubBookApi(`/api/admin/book-orders${qs}`, undefined, 'GET');
    if (seq !== b.seq || !hubCurrent(stamp)) return;
    b.data = data;
  } catch (err) {
    if (seq !== b.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    b.data = null;
    b.error = err?.message || '도서 주문 목록을 불러오지 못했습니다.';
  } finally {
    if (seq === b.seq) { b.loading = false; hubPaint(); }
  }
}

async function hubLoadClassroomInvites() {
  const cl = adminHub.invites.classroom, seq = ++cl.seq, stamp = hubStamp();
  cl.loading = true; cl.error = '';
  hubPaint();
  try {
    const qs = `?status=${encodeURIComponent(cl.status)}&page=${encodeURIComponent(cl.page)}`;
    const data = await api(`/api/admin/invites/classroom${qs}`, undefined, 'GET');
    if (seq !== cl.seq || !hubCurrent(stamp)) return;
    cl.data = data;
  } catch (err) {
    if (seq !== cl.seq || !hubCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    cl.data = null;
    cl.error = err?.message || 'SYNK LAB 반 초대 현황을 불러오지 못했습니다.';
  } finally {
    if (seq === cl.seq) { cl.loading = false; hubPaint(); }
  }
}

function hubLoadCurrentInviteTab() {
  const tab = adminHub.invites.tab;
  if (tab === 'codes') void hubLoadCodes();
  else if (tab === 'staff') { if (!adminState.data && !adminState.loading) void loadAdminWorkspace({ reason: 'enter' }); else hubPaint(); }
  else if (tab === 'pulse') void hubLoadPulseInvites();
  else if (tab === 'books') void hubLoadBooks();
  else if (tab === 'classroom') void hubLoadClassroomInvites();
}

function hubSwitchSection(section, opts = {}) {
  if (!HUB_SECTIONS.some(([k]) => k === section)) return;
  adminHub.section = section;
  if (section === 'overview') {
    hubPaint();
    void hubLoadOverview();
  } else if (section === 'members') {
    if (opts.service || opts.entitlement) {
      const m = adminHub.members;
      m.source = 'synk';
      m.q = '';
      m.service = opts.service || 'all';
      m.entitlement = opts.entitlement || 'all';
      m.status = 'all';
      m.period = 'all';
      m.page = 1;
      m.drawerId = '';
      const qInput = document.querySelector('.admin-hub form[data-hub-member-form] input[name="q"]');
      if (qInput) qInput.value = '';
    }
    hubPaint();
    void hubLoadMembers();
  } else if (section === 'invites') {
    if (opts.inviteTab) adminHub.invites.tab = opts.inviteTab;
    hubPaint();
    hubLoadCurrentInviteTab();
  } else if (section === 'org') {
    hubPaint();
    const targetMode = opts.directoryMode || memberDirectory.mode || 'staff';
    if (typeof showDirectoryMode === 'function') {
      if (memberDirectory.mode !== targetMode) showDirectoryMode(targetMode);
      else if (targetMode === 'staff' && !adminState.data && !adminState.loading) void loadAdminWorkspace({ reason: 'enter' });
      else if (typeof directoryGrantsMode === 'function' && directoryGrantsMode(targetMode)) adminGrantsLoad(targetMode);
      else if (targetMode !== 'staff') void loadMemberDirectory();
    }
  } else if (section === 'ops') {
    hubPaint();
    if (typeof adminGrantsVisible === 'function' && adminGrantsVisible() && !adminGrants.audit.rows) void adminGrantsLoadAudit();
    if (opts.community !== false && typeof adminCommunityLoad === 'function') {
      void adminCommunityLoad();
    }
  }
}

function adminHubEnter() {
  void hubCheckReauthStatus();
  const pendingIssue = hubTakePendingIssue();
  if (pendingIssue) {
    adminHub.section = 'invites';
    adminHub.invites.tab = 'codes';
    hubPaint();
    hubLoadCurrentInviteTab();
    hubOpenIssueCodeModal(pendingIssue);
    return;
  }
  if (adminHub.section === 'overview') void hubLoadOverview();
  else if (adminHub.section === 'members') void hubLoadMembers();
  else if (adminHub.section === 'invites') hubLoadCurrentInviteTab();
  else if (adminHub.section === 'org') {
    const mode = typeof memberDirectory !== 'undefined' ? memberDirectory.mode : 'staff';
    if (typeof directoryGrantsMode === 'function' && directoryGrantsMode(mode)) adminGrantsLoad(mode);
    else if (mode !== 'staff' && typeof loadMemberDirectory === 'function') void loadMemberDirectory();
    else if (!adminState.data && !adminState.loading) void loadAdminWorkspace({ reason: 'enter' });
  } else if (adminHub.section === 'ops') {
    if (typeof adminGrantsVisible === 'function' && adminGrantsVisible() && !adminGrants.audit.rows) void adminGrantsLoadAudit();
    if (typeof adminCommunityLoad === 'function') void adminCommunityLoad();
  }
}

function adminHubRefresh() {
  if (adminHub.section === 'overview') return hubLoadOverview();
  if (adminHub.section === 'members') return hubLoadMembers();
  if (adminHub.section === 'invites') {
    if (adminHub.invites.tab === 'staff') return adminManualRefresh();
    return hubLoadCurrentInviteTab();
  }
  if (adminHub.section === 'org') return adminManualRefresh();
  if (adminHub.section === 'ops') {
    if (typeof adminGrantsVisible === 'function' && adminGrantsVisible()) void adminGrantsLoadAudit();
    if (typeof adminCommunityLoad === 'function') void adminCommunityLoad();
  }
}

/* ── SVG 30일 가입 추이 차트 (DESIGN.md 그래프 문법: 단일 잉크 + 3 수평선) ── */
function hubSignupChartMarkup(series) {
  if (!Array.isArray(series) || !series.length) {
    return '<div class="hub-chart-empty">최근 30일 가입 추이 데이터가 없습니다.</div>';
  }
  const W = 560, H = 168, padL = 32, padR = 12, padT = 14, padB = 26;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const maxVal = Math.max(4, ...series.map(d => Number(d.count || 0)));
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;
  const pts = series.map((d, i) => {
    const x = padL + i * stepX;
    const y = padT + innerH - (Number(d.count || 0) / maxVal) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), date: d.date, count: Number(d.count || 0) };
  });
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  const areaD = `${lineD} L${pts.at(-1).x},${padT + innerH} L${pts[0].x},${padT + innerH} Z`;
  const gridLevels = [0, Math.round(maxVal / 2), maxVal];
  const xTicks = [0, Math.floor((series.length - 1) / 2), series.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  const total30 = series.reduce((s, d) => s + Number(d.count || 0), 0);

  return `
    <div class="hub-chart-wrap">
      <svg class="hub-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 30일 신규 가입 추이 합계 ${total30}명">
        ${gridLevels.map(lv => {
          const y = Number((padT + innerH - (lv / maxVal) * innerH).toFixed(1));
          return `<line class="hub-chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" />
                  <text class="hub-chart-axis" x="${padL - 6}" y="${y + 3}" text-anchor="end">${lv}</text>`;
        }).join('')}
        <path class="hub-chart-area" d="${areaD}" />
        <path class="hub-chart-line" d="${lineD}" fill="none" />
        ${pts.map(p => `<circle class="hub-chart-dot" cx="${p.x}" cy="${p.y}" r="${p.count > 0 ? 3 : 2}"><title>${escape(p.date)}: ${number(p.count)}명</title></circle>`).join('')}
        ${xTicks.map(idx => {
          const p = pts[idx];
          const label = p.date.slice(5);
          return `<text class="hub-chart-axis" x="${p.x}" y="${H - 6}" text-anchor="${idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}">${escape(label)}</text>`;
        }).join('')}
      </svg>
    </div>`;
}

/* ── 탭 1: 전체 계기판 ── */
function hubOverviewMarkup() {
  const { data, loading, error } = adminHub.overview;
  if (loading && !data) {
    return '<div class="hub-loading" role="status">전체 계기판 데이터를 불러오고 있습니다.</div>';
  }
  if (error && !data) {
    return `<div class="hub-alert is-error" role="alert"><p>${escape(error)}</p><button type="button" class="btn small" data-hub-action="reload-overview">다시 불러오기</button></div>`;
  }
  const local = data?.local || null;
  const central = data?.central || null;
  const centralStatus = data?.centralStatus || 'synk-login-required';

  let centralBanner = '';
  if (centralStatus === 'synk-login-required') {
    centralBanner = `<div class="hub-notice-bar" role="status">
      <span>SYNK ID로 로그인하면 중앙 회원 수, 서비스별 이용 현황, 베타 · VIP 코드 관리가 함께 열립니다. 현재는 Workspace와 도서·사전예약 현황만 표시합니다.</span>
    </div>`;
  } else if (centralStatus === 'forbidden') {
    centralBanner = `<div class="hub-notice-bar is-warn" role="status">
      <span>현재 로그인한 SYNK ID에는 전사 회원 계기판 열람 권한이 없습니다. 로컬 Workspace와 도서·사전예약 현황만 표시합니다.</span>
    </div>`;
  } else if (centralStatus === 'unavailable') {
    centralBanner = `<div class="hub-notice-bar is-error" role="alert">
      <span>중앙 회원 서버와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.</span>
      <button type="button" class="btn small quiet" data-hub-action="reload-overview">새로고침</button>
    </div>`;
  }

  const totalMembers = central ? number(central.accounts.total) : '—';
  const new7d = central ? central.accounts.new7d : 0;
  const active30d = central ? central.accounts.active30d : 0;
  const activeEntUsers = central ? central.entitlements.activeUsers : 0;
  const paidBooks = local?.books?.paid ?? 0;
  const totalPrereg = local?.preregistrations?.totalUniqueEmails ?? 0;
  const staffPending = local?.staff?.pendingInvites ?? 0;
  const pulseActive = local?.pulse?.active ?? 0;
  const activeCodes = central?.accessCodes?.active ?? 0;
  const totalInvitesActive = staffPending + pulseActive + activeCodes;

  const bySource = central?.entitlements?.bySource || {};
  const totalSourceCount = Object.values(bySource).reduce((s, n) => s + Number(n || 0), 0);
  const sourceRows = Object.entries(HUB_SOURCE_LABELS).map(([key, label]) => {
    const count = Number(bySource[key] || 0);
    const pct = totalSourceCount > 0 ? Math.round((count / totalSourceCount) * 100) : 0;
    return `<div class="hub-bar-row">
      <div class="hub-bar-meta"><span>${escape(label)}</span><strong>${number(count)}건</strong></div>
      <div class="hub-bar-track"><svg class="hub-bar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="hub-bar-fill-rect" x="0" y="0" width="${pct}" height="6" rx="3"></rect></svg></div>
    </div>`;
  }).join('');

  const interests = local?.preregistrations?.byInterest || [];
  const aiManualCount = local?.preregistrations?.aiManualSeason1?.uniqueEmails ?? 0;
  const preregRows = [
    ...interests.map(i => ({ label: i.label, count: i.uniqueEmails })),
    { label: 'AI 매뉴얼 시즌 1', count: aiManualCount },
  ];
  const interestCountOf = key => interests.find(i => i.key === key)?.uniqueEmails ?? 0;

  const centralFallback = centralStatus === 'forbidden'
    ? { short: '열람 권한 없음', chart: '현재 SYNK ID에는 전사 가입 추이 열람 권한이 없습니다.', bars: '열람 권한이 없어 표시하지 않습니다.' }
    : centralStatus === 'unavailable'
      ? { short: '지금 불러오지 못함', chart: '중앙 회원 서버와 연결하지 못해 최근 30일 가입 추이를 불러오지 못했습니다.', bars: '중앙 서버와 연결하지 못했습니다.' }
      : { short: 'SYNK ID 로그인 시 집계', chart: 'SYNK ID로 로그인하면 최근 30일 신규 가입 추이를 확인할 수 있습니다.', bars: 'SYNK ID 로그인 후 표시됩니다.' };

  const serviceTiles = [
    {
      key: 'world', title: '나의 서울 드라마',
      primary: central ? `${number(central.services.world.users)}명` : '—',
      sub: central ? `활성 이용권 ${number(central.services.world.activeEntitlements)}명 · 사전예약 ${number(interestCountOf('world'))}명` : `사전예약 ${number(interestCountOf('world'))}명`,
      action: 'drill-service', param: 'world',
    },
    {
      key: 'mongle', title: '미리 서울',
      primary: central ? `${number(central.services.mongle.users)}명` : '—',
      sub: central ? `베타 · VIP ${number(central.services.mongle.activeEntitlements)}명 · 사전예약 ${number(interestCountOf('mongle'))}명` : `사전예약 ${number(interestCountOf('mongle'))}명`,
      action: 'drill-service', param: 'mongle',
    },
    {
      key: 'solio', title: 'SYNK SOLIO',
      primary: central ? `${number(central.services.solio.users)}명` : '—',
      sub: central ? `베타 · VIP ${number(central.services.solio.activeEntitlements)}명 · 사전예약 ${number(interestCountOf('solio'))}명` : `사전예약 ${number(interestCountOf('solio'))}명`,
      action: 'drill-service', param: 'solio',
    },
    {
      key: 'path', title: 'SYNK PATH',
      primary: central ? `${number(central.services.path.users)}명` : '—',
      sub: central ? `활성 이용권 ${number(central.services.path.activeEntitlements)}명 · 최근 7일 +${number(central.services.path.recent7d)}명` : centralFallback.short,
      action: 'drill-service', param: 'path',
    },
    {
      key: 'pulse', title: 'SYNK PULSE',
      primary: `${number(local?.pulse?.activeProjects ?? 0)}건`,
      sub: `활성 초대 링크 ${number(pulseActive)}건 · 만료 ${number(local?.pulse?.expired ?? 0)}건`,
      action: 'drill-invite', param: 'pulse',
    },
    {
      key: 'workspace', title: 'SYNK Workspace와 SYNK LAB',
      primary: `${number(local?.staff?.active ?? 0)}명`,
      sub: central ? `운영 반 ${number(central.services.lab.classesActive)}개 · 재학생 ${number(central.services.lab.learnersActive)}명` : `활성 직원 ${number(local?.staff?.active ?? 0)}명 · SYNK 연결 ${number(local?.staff?.synkLinked ?? 0)}명`,
      action: 'drill-org', param: 'staff',
    },
  ];

  return `
    ${centralBanner}
    <div class="hub-kpi-grid" aria-label="전사 핵심 지표">
      <button type="button" class="hub-kpi-card" data-hub-action="go-section" data-section="members">
        <span class="hub-kpi-label">전체 SYNK 회원</span>
        <strong class="hub-kpi-value">${totalMembers}</strong>
        <span class="hub-kpi-sub">${central ? `최근 7일 +${number(new7d)}명 · 30일 활성 ${number(active30d)}명` : centralFallback.short}</span>
      </button>
      <button type="button" class="hub-kpi-card" data-hub-action="drill-entitlement" data-param="subscribed">
        <span class="hub-kpi-label">활성 구독 · 이용권</span>
        <strong class="hub-kpi-value">${central ? number(activeEntUsers) : '—'}</strong>
        <span class="hub-kpi-sub">${central ? `이용권 보유 ${number(activeEntUsers)}명 · 도서 결제 ${number(paidBooks)}건` : `${centralFallback.short} · 도서 결제 ${number(paidBooks)}건`}</span>
      </button>
      <div class="hub-kpi-card is-static">
        <span class="hub-kpi-label">사전예약 신청</span>
        <strong class="hub-kpi-value">${number(totalPrereg)}</strong>
        <span class="hub-kpi-sub">고유 이메일 기준 · 전체 출시 제품 합계</span>
      </div>
      <button type="button" class="hub-kpi-card" data-hub-action="go-section" data-section="invites">
        <span class="hub-kpi-label">활성 초대 · 코드</span>
        <strong class="hub-kpi-value">${central ? number(totalInvitesActive) : number(staffPending + pulseActive)}</strong>
        <span class="hub-kpi-sub">직원 ${number(staffPending)} · PULSE ${number(pulseActive)} · 베타/VIP ${central ? number(activeCodes) : '미확인'}</span>
      </button>
    </div>

    <div class="hub-quick-bar">
      <button type="button" class="btn small" data-hub-action="open-issue-code">베타 · VIP 코드 발급</button>
      <button type="button" class="btn small" data-action="invite">직원 초대 발급</button>
      <button type="button" class="btn small quiet" data-hub-action="drill-invite" data-param="books">도서 주문 확인</button>
    </div>

    <div class="hub-analytics-grid">
      <section class="hub-card hub-chart-card">
        <div class="hub-card-head">
          <div>
            <h2>최근 30일 신규 가입 추이</h2>
            <p>한국 시간 기준 일별 SYNK ID 신규 가입자 수입니다.</p>
          </div>
          ${central ? `<span class="hub-pill-num">30일 신규 +${number(central.accounts.new30d)}명</span>` : ''}
        </div>
        ${central ? hubSignupChartMarkup(central.dailySignups) : `<div class="hub-chart-empty">${escape(centralFallback.chart)}</div>`}
      </section>

      <div class="hub-side-stack">
        <section class="hub-card">
          <div class="hub-card-head"><h2>구독 · 이용권 출처</h2></div>
          ${central ? `<div class="hub-bars">${sourceRows}</div>` : `<p class="hub-empty-inline">${escape(centralFallback.bars)}</p>`}
        </section>
        <section class="hub-card">
          <div class="hub-card-head"><h2>제품별 사전예약 현황</h2></div>
          <ul class="hub-mini-list">
            ${preregRows.map(r => `<li><span>${escape(r.label)}</span><strong>${number(r.count)}명</strong></li>`).join('')}
          </ul>
        </section>
      </div>
    </div>

    <section class="hub-section-block">
      <div class="hub-section-head"><h2>서비스별 현황</h2></div>
      <div class="hub-service-grid">
        ${serviceTiles.map(t => `
          <button type="button" class="hub-service-tile" data-hub-action="${t.action}" data-param="${escape(t.param)}">
            <div class="hub-service-top">
              <span class="hub-service-name">${escape(t.title)}</span>
              <span class="hub-service-arrow" aria-hidden="true">→</span>
            </div>
            <strong class="hub-service-val">${t.primary}</strong>
            <span class="hub-service-sub">${escape(t.sub)}</span>
          </button>`).join('')}
      </div>
    </section>
  `;
}

/* ── 탭 2: 회원 계기판 ── */
function hubMembersBodyMarkup() {
  const m = adminHub.members;
  const rows = m.data?.rows || [];
  const total = Number(m.data?.total || 0);
  const pageSize = Number(m.data?.pageSize || 25);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  let bodyHtml = '';
  if (m.loading && !m.data) {
    bodyHtml = '<div class="hub-loading" role="status">회원 목록을 불러오고 있습니다.</div>';
  } else if (m.error) {
    bodyHtml = `<div class="hub-alert is-error" role="alert"><p>${escape(m.error)}</p><button type="button" class="btn small quiet" data-hub-action="reload-members">다시 시도</button></div>`;
  } else if (!rows.length) {
    bodyHtml = '<div class="hub-empty">조건에 맞는 회원이 없습니다.</div>';
  } else if (m.source === 'synk') {
    bodyHtml = `
      <div class="hub-table-meta">총 <strong>${number(total)}</strong>명 (${m.page} / ${totalPages}쪽)</div>
      <div class="hub-table-wrap">
        <table class="hub-table">
          <thead>
            <tr>
              <th scope="col">회원</th>
              <th scope="col">이용 서비스</th>
              <th scope="col">구독 · 이용권</th>
              <th scope="col">가입일</th>
              <th scope="col">최근 활동</th>
              <th scope="col">상태</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => {
              const svcs = (row.services || []).map(s => `<span class="hub-tag">${escape(HUB_SERVICES[s]?.short || s)}</span>`).join('');
              const subClass = `is-sub-${row.subscriptionState || 'free'}`;
              const statusText = directoryStatuses[row.status] || row.status;
              return `<tr class="hub-row-clickable ${m.drawerId === row.id ? 'is-selected' : ''}" data-hub-member-row="${escape(row.id)}" tabindex="0">
                <td data-label="회원">
                  <div class="hub-person">
                    <strong>${escape(row.name || '이름 미지정')}${row.workspace ? ' <span class="hub-tag is-staff">직원</span>' : ''}</strong>
                    <span class="hub-mono-sub">${escape(row.loginId || row.id.slice(0, 8))}</span>
                  </div>
                </td>
                <td data-label="이용 서비스"><div class="hub-tag-list">${svcs || '<span class="hub-muted">—</span>'}</div></td>
                <td data-label="구독 · 이용권"><span class="hub-badge ${subClass}">${escape(HUB_SUB_LABELS[row.subscriptionState] || '무료')}</span></td>
                <td data-label="가입일" class="hub-num">${escape(hubFormatDate(row.createdAt))}</td>
                <td data-label="최근 활동" class="hub-num">${escape(hubFormatDate(row.lastSeenAt))}</td>
                <td data-label="상태"><span class="hub-status is-${escape(row.status)}">${escape(statusText)}</span></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${totalPages > 1 ? `<div class="hub-pager">
        <button type="button" class="btn small quiet" data-hub-member-page="-1" ${m.page <= 1 ? 'disabled' : ''}>이전</button>
        <span class="hub-num">${m.page} / ${totalPages}</span>
        <button type="button" class="btn small quiet" data-hub-member-page="1" ${m.page >= totalPages ? 'disabled' : ''}>다음</button>
      </div>` : ''}`;
  } else {
    bodyHtml = `
      <div class="hub-table-meta">총 <strong>${number(total)}</strong>명 (${m.page} / ${totalPages}쪽)</div>
      <div class="hub-table-wrap">
        <table class="hub-table">
          <thead>
            <tr>
              <th scope="col">회원</th>
              <th scope="col">구분</th>
              <th scope="col">소속과 역할</th>
              <th scope="col">상태</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => {
              const roles = [];
              if (row.staffId) roles.push(`직원 · ${(typeof roleLabel === 'function' ? roleLabel(row.role) : row.role) || '직원'}${row.staffActive === false ? ' (중지)' : ''}`);
              if (Array.isArray(row.brands) && row.brands.length) roles.push('PULSE 고객');
              const affs = [
                ...(row.staffId && row.role === 'admin' ? ['전체 접근 관리자'] : []),
                ...(Array.isArray(row.memberships) ? row.memberships.map(mb => `${typeof adminCompanyName === 'function' ? adminCompanyName(mb.company) : mb.company} · ${typeof adminCompanyRoleLabel === 'function' ? adminCompanyRoleLabel(mb.company, mb.role) : mb.role}`) : []),
                ...(Array.isArray(row.brands) ? row.brands.map(b => `${b.name} · ${b.role === 'admin' ? '브랜드 관리자' : '브랜드 회원'}${b.status === 'active' ? '' : ' (종료)'}`) : []),
              ];
              return `<tr>
                <td data-label="회원"><div class="hub-person"><strong>${escape(row.name || '이름 미지정')}</strong><span class="hub-mono-sub">${escape(row.loginId || row.staffId || row.id || '')}</span></div></td>
                <td data-label="구분"><div class="hub-cell-val">${roles.length ? roles.map(r => `<span class="hub-tag">${escape(r)}</span>`).join('') : '<span class="hub-muted">—</span>'}</div></td>
                <td data-label="소속과 역할"><div class="hub-cell-val">${affs.length ? escape(affs.join(', ')) : '<span class="hub-muted">소속 회사 없음</span>'}</div></td>
                <td data-label="상태"><span class="hub-status is-${escape(row.status)}">${escape((typeof directoryStatuses !== 'undefined' && directoryStatuses[row.status]) || (row.status === 'active' ? '이용 중' : '이용 중지'))}</span></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${totalPages > 1 ? `<div class="hub-pager">
        <button type="button" class="btn small quiet" data-hub-member-page="-1" ${m.page <= 1 ? 'disabled' : ''}>이전</button>
        <span class="hub-num">${m.page} / ${totalPages}</span>
        <button type="button" class="btn small quiet" data-hub-member-page="1" ${m.page >= totalPages ? 'disabled' : ''}>다음</button>
      </div>` : ''}`;
  }

  return `
    <div class="hub-members-layout ${m.drawerId ? 'has-drawer' : ''}">
      <div class="hub-members-main">${bodyHtml}</div>
      ${m.drawerId ? hubMemberDrawerMarkup() : ''}
    </div>`;
}

function hubMembersMarkup() {
  const m = adminHub.members;
  const filterBar = m.source === 'synk' ? `
    <form class="hub-filter-bar" data-hub-member-form data-source="synk">
      <input type="search" name="q" value="${escape(m.q)}" aria-label="회원 검색" placeholder="이름, 이메일 또는 SYNK ID로 검색" maxlength="160" autocomplete="off">
      <select name="service" aria-label="서비스 선택">
        <option value="all" ${m.service === 'all' ? 'selected' : ''}>전체 서비스</option>
        <option value="world" ${m.service === 'world' ? 'selected' : ''}>나의 서울 드라마</option>
        <option value="mongle" ${m.service === 'mongle' ? 'selected' : ''}>미리 서울</option>
        <option value="solio" ${m.service === 'solio' ? 'selected' : ''}>SYNK SOLIO</option>
        <option value="path" ${m.service === 'path' ? 'selected' : ''}>SYNK PATH</option>
        <option value="lab" ${m.service === 'lab' ? 'selected' : ''}>SYNK LAB</option>
      </select>
      <select name="entitlement" aria-label="구독 상태 선택">
        <option value="all" ${m.entitlement === 'all' ? 'selected' : ''}>전체 구독 상태</option>
        <option value="subscribed" ${m.entitlement === 'subscribed' ? 'selected' : ''}>구독 · 이용권 보유</option>
        <option value="paid" ${m.entitlement === 'paid' ? 'selected' : ''}>유료 구독</option>
        <option value="vip" ${m.entitlement === 'vip' ? 'selected' : ''}>VIP</option>
        <option value="beta" ${m.entitlement === 'beta' ? 'selected' : ''}>베타</option>
        <option value="granted" ${m.entitlement === 'granted' ? 'selected' : ''}>기타 권한</option>
        <option value="free" ${m.entitlement === 'free' ? 'selected' : ''}>무료 회원</option>
      </select>
      <select name="status" aria-label="계정 상태 선택">
        <option value="all" ${m.status === 'all' ? 'selected' : ''}>전체 상태</option>
        <option value="active" ${m.status === 'active' ? 'selected' : ''}>이용 중</option>
        <option value="disabled" ${m.status === 'disabled' ? 'selected' : ''}>이용 중지</option>
        <option value="deletion-requested" ${m.status === 'deletion-requested' ? 'selected' : ''}>탈퇴 요청</option>
      </select>
      <select name="period" aria-label="가입 기간 선택">
        <option value="all" ${m.period === 'all' ? 'selected' : ''}>전체 기간</option>
        <option value="7d" ${m.period === '7d' ? 'selected' : ''}>최근 7일</option>
        <option value="30d" ${m.period === '30d' ? 'selected' : ''}>최근 30일</option>
      </select>
      <button type="submit" class="btn small primary">검색</button>
    </form>` : `
    <form class="hub-filter-bar" data-hub-member-form data-source="workspace">
      <input type="search" name="q" value="${escape(m.q)}" aria-label="회원 검색" placeholder="이름, 이메일 또는 SYNK ID로 검색" maxlength="160" autocomplete="off">
      <select name="status" aria-label="계정 상태 선택">
        <option value="all" ${m.status === 'all' ? 'selected' : ''}>전체 상태</option>
        <option value="active" ${m.status === 'active' ? 'selected' : ''}>이용 중</option>
        <option value="disabled" ${m.status === 'disabled' ? 'selected' : ''}>이용 중지</option>
      </select>
      <button type="submit" class="btn small primary">검색</button>
    </form>`;

  return `
    <div class="hub-sub-switcher">
      <button type="button" class="hub-pill-tab ${m.source === 'synk' ? 'is-active' : ''}" data-hub-member-source="synk" aria-pressed="${m.source === 'synk'}">전체 SYNK 회원</button>
      <button type="button" class="hub-pill-tab ${m.source === 'workspace' ? 'is-active' : ''}" data-hub-member-source="workspace" aria-pressed="${m.source === 'workspace'}">Workspace 직원 명부</button>
    </div>
    ${filterBar}
    <div data-hub-members-body>${hubMembersBodyMarkup()}</div>
  `;
}

function hubMemberDrawerMarkup() {
  const m = adminHub.members;
  let content = '';
  if (m.detailLoading) {
    content = '<div class="hub-loading" role="status">회원 상세 정보를 불러오고 있습니다.</div>';
  } else if (m.detailError) {
    content = `<div class="hub-alert is-error" role="alert"><p>${escape(m.detailError)}</p></div>`;
  } else if (m.detail) {
    const d = m.detail;
    const acct = d.account || {};
    const svcs = d.services || {};
    const ents = d.entitlements || [];
    const reds = d.accessCodeRedemptions || [];
    const sessions = d.sessions || [];
    const local = d.local || {};
    content = `
      <section class="hub-drawer-sec">
        <h3>기본 정보</h3>
        <dl class="hub-kv">
          <div><dt>이름</dt><dd>${escape(acct.name || '이름 미지정')}</dd></div>
          <div><dt>이메일</dt><dd>${escape((d.logins || []).map(l => l.email).filter(Boolean).join(', ') || '없음')}</dd></div>
          <div><dt>SYNK ID</dt><dd class="hub-mono-sub">${escape(acct.id)}</dd></div>
          <div><dt>가입일</dt><dd class="hub-num">${escape(adminFormatDateTime(acct.createdAt))}</dd></div>
          <div><dt>상태</dt><dd>${escape(directoryStatuses[acct.status] || acct.status)}</dd></div>
          ${local.workspace ? `<div><dt>Workspace</dt><dd>${escape(roleLabel(local.workspace.role))} · ${escape((local.workspace.companies || []).map(id => typeof adminCompanyName === 'function' ? adminCompanyName(id) : id).join(', ') || '공통')}</dd></div>` : ''}
          ${local.bookOrdersUnavailable ? '<div><dt>도서 주문</dt><dd class="hub-muted">조회 실패</dd></div>' : local.bookOrdersCount ? `<div><dt>도서 주문</dt><dd>${number(local.bookOrdersCount)}건</dd></div>` : ''}
        </dl>
        <div class="hub-drawer-actions">
          <button type="button" class="btn small quiet" data-hub-action="copy-text" data-copy="${escape(acct.id)}" data-copy-msg="SYNK ID를 복사했습니다.">SYNK ID 복사</button>
          <button type="button" class="btn small primary" data-hub-action="manage-member-entitlements" data-id="${escape(acct.id)}" data-name="${escape(acct.name || '')}" data-email="${escape(d.logins?.[0]?.email || '')}">이용 권한 관리</button>
        </div>
      </section>

      <section class="hub-drawer-sec">
        <h3>서비스 이용 현황</h3>
        <ul class="hub-mini-list">
          <li><span>나의 서울 드라마</span><strong>${svcs.world?.active ? `이용 중 (플레이 ${number(svcs.world.runs || 0)}회${svcs.world.townEntered ? ' · 마을 입장' : ''})` : '미이용'}</strong></li>
          <li><span>미리 서울</span><strong>${svcs.mongle?.active ? `이용 중 (학습 기록 ${number(svcs.mongle.learningEvents || 0)}건)` : '미이용'}</strong></li>
          <li><span>SYNK SOLIO</span><strong>${svcs.solio?.active ? `이용 중 (글 ${number(svcs.solio.posts || 0)} · 댓글 ${number(svcs.solio.comments || 0)})` : '미이용'}</strong></li>
          <li><span>SYNK PATH</span><strong>${svcs.path?.active ? `이용 중 (${escape((svcs.path.resources || []).join(', ') || '권한 보유')})` : '미이용'}</strong></li>
          <li><span>SYNK LAB 반</span><strong>${(svcs.lab?.classes?.length || 0) > 0 ? `${number(svcs.lab.classes.length)}개 반` : '미소속'}</strong></li>
        </ul>
      </section>

      <section class="hub-drawer-sec">
        <h3>보유 구독 · 이용권</h3>
        ${ents.length ? `<ul class="hub-ent-list">${ents.map(e => `
          <li class="${e.active ? 'is-active' : 'is-ended'}">
            <div><strong>${escape(hubCapLabel(e.capability))}</strong><span>${escape(HUB_SOURCE_LABELS[e.source] || e.source)}</span></div>
            <span class="hub-num">${e.revokedAt ? '회수됨' : e.validUntil ? `${hubFormatDate(e.validUntil)}까지` : '기한 없음'}</span>
          </li>`).join('')}</ul>` : '<p class="hub-empty-inline">보유 중인 이용권이 없습니다.</p>'}
      </section>

      <section class="hub-drawer-sec">
        <h3>사용한 이용권 코드</h3>
        ${reds.length ? `<ul class="hub-ent-list">${reds.map(r => `
          <li>
            <div><strong class="hub-mono">${escape(r.codeMask)}</strong><span>${escape(HUB_SERVICES[r.service]?.short || r.service)} · ${r.tier === 'vip' ? 'VIP' : '베타'}</span></div>
            <span class="hub-num">${escape(hubFormatDate(r.redeemedAt))}</span>
          </li>`).join('')}</ul>` : '<p class="hub-empty-inline">등록한 이용권 코드가 없습니다.</p>'}
      </section>

      <section class="hub-drawer-sec">
        <h3>최근 로그인 세션</h3>
        ${sessions.length ? `<ul class="hub-mini-list">${sessions.slice(0, 6).map(s => `
          <li><span>${escape(s.product)} ${s.active ? '(활성)' : '(종료)'}</span><span class="hub-num">${escape(adminFormatDateTime(s.lastSeenAt))}</span></li>`).join('')}</ul>` : '<p class="hub-empty-inline">세션 기록이 없습니다.</p>'}
      </section>`;
  }

  return `
    <aside class="hub-drawer" aria-label="회원 상세 정보">
      <div class="hub-drawer-head">
        <h2 tabindex="-1">회원 상세 정보</h2>
        <button type="button" class="btn small quiet" data-hub-action="close-drawer">닫기</button>
      </div>
      <div class="hub-drawer-body">${content}</div>
    </aside>`;
}

/* ── 탭 3: 초대 · 코드 센터 ── */
function hubInvitesMarkup() {
  const inv = adminHub.invites;
  const subNav = `<div class="hub-sub-switcher" role="tablist" aria-label="초대 코드 분류">
    ${HUB_INVITE_TABS.map(([key, label]) => `
      <button type="button" role="tab" class="hub-pill-tab ${inv.tab === key ? 'is-active' : ''}" data-hub-invite-tab="${key}" aria-selected="${inv.tab === key}">${label}</button>
    `).join('')}
  </div>`;

  let body = '';
  if (inv.tab === 'codes') body = hubAccessCodesTabMarkup();
  else if (inv.tab === 'staff') body = hubStaffInvitesTabMarkup();
  else if (inv.tab === 'pulse') body = hubPulseInvitesTabMarkup();
  else if (inv.tab === 'books') body = hubBooksTabMarkup();
  else if (inv.tab === 'classroom') body = hubClassroomInvitesTabMarkup();

  return `${subNav}<div class="hub-invite-body">${body}</div>`;
}

function hubAccessCodesTabMarkup() {
  const c = adminHub.invites.codes;
  const rows = c.data?.rows || [];
  const counts = c.data?.counts || { active: 0, exhausted: 0, expired: 0, revoked: 0 };

  const reauthBar = (state.synkUserId && adminHub.reauthNeeded) ? `
    <div class="hub-notice-bar is-warn" role="status">
      <span>코드 발급과 취소, 권한 변경은 15분 안에 SYNK ID로 다시 로그인한 세션에서만 진행할 수 있습니다.</span>
      <button type="button" class="btn small primary" data-hub-action="start-reauth">SYNK ID로 다시 로그인</button>
    </div>` : '';

  const issuedBanner = c.issuedBanner ? `
    <div class="hub-secret-banner" role="status">
      <div class="hub-secret-copy">
        <p>새 이용권 코드가 발급되었습니다. 보안상 원문 코드는 지금 한 번만 표시되므로 바로 복사해 전달하세요. 회원은 synk.im/id 로그인 후 이용권 코드 등록에서 입력할 수 있습니다.</p>
        <div class="hub-secret-code-row">
          <code class="hub-secret-code">${escape(c.issuedBanner.code)}</code>
          <button type="button" class="btn small primary" data-hub-action="copy-text" data-copy="${escape(c.issuedBanner.code)}" data-copy-msg="코드를 복사했습니다.">코드 복사</button>
          <button type="button" class="btn small quiet" data-hub-action="dismiss-code-banner">닫기</button>
        </div>
      </div>
    </div>` : '';

  const lostBanner = c.lostBanner ? `
    <div class="hub-notice-bar is-warn" role="alert">
      <span>코드 발급은 이미 완료되었으나 응답이 지연되어 원문 코드를 다시 표시할 수 없습니다. 아래 버튼으로 해당 코드를 취소한 뒤 새 코드를 발급해 주세요. (${escape(c.lostBanner.codeMask)})</span>
      <button type="button" class="btn small primary" data-hub-action="open-revoke-code" data-id="${escape(c.lostBanner.codeId)}" data-mask="${escape(c.lostBanner.codeMask)}">이 코드 취소하기</button>
    </div>` : '';

  const toolbar = `
    <div class="hub-toolbar-split">
      <div class="hub-status-chips">
        ${[['all', '전체'], ['active', `활성 ${number(counts.active)}`], ['exhausted', `소진됨 ${number(counts.exhausted)}`], ['expired', `만료됨 ${number(counts.expired)}`], ['revoked', `취소됨 ${number(counts.revoked)}`]].map(([k, lbl]) => `
          <button type="button" class="hub-chip ${c.status === k ? 'is-active' : ''}" data-hub-code-status="${k}">${lbl}</button>
        `).join('')}
        <select class="hub-inline-select" data-hub-code-service aria-label="대상 서비스 필터">
          <option value="all" ${c.service === 'all' ? 'selected' : ''}>전체 서비스</option>
          <option value="solio" ${c.service === 'solio' ? 'selected' : ''}>SYNK SOLIO</option>
          <option value="world" ${c.service === 'world' ? 'selected' : ''}>나의 서울 드라마</option>
          <option value="mongle" ${c.service === 'mongle' ? 'selected' : ''}>미리 서울</option>
          <option value="path" ${c.service === 'path' ? 'selected' : ''}>SYNK PATH</option>
        </select>
      </div>
      <button type="button" class="btn small primary" data-hub-action="open-issue-code">새 코드 발급</button>
    </div>`;

  let tableHtml = '';
  if (c.loading && !c.data) tableHtml = '<div class="hub-loading" role="status">이용권 코드 목록을 불러오고 있습니다.</div>';
  else if (c.error) tableHtml = `<div class="hub-alert is-error" role="alert"><p>${escape(c.error)}</p><button type="button" class="btn small quiet" data-hub-action="reload-codes">다시 시도</button></div>`;
  else if (!rows.length) tableHtml = '<div class="hub-empty">발급된 이용권 코드가 없습니다.</div>';
  else {
    tableHtml = `
      <div class="hub-table-wrap">
        <table class="hub-table">
          <thead>
            <tr>
              <th scope="col">코드</th>
              <th scope="col">서비스 · 등급</th>
              <th scope="col">메모</th>
              <th scope="col">사용 현황</th>
              <th scope="col">만료일</th>
              <th scope="col">상태</th>
              <th scope="col">관리</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => {
              const canRevoke = row.status !== 'revoked';
              const canCascadeAfterRevoke = row.status === 'revoked' && Number(row.activeEntitlementCount || 0) > 0;
              return `<tr>
                <td data-label="코드"><code class="hub-mono">${escape(row.codeMask)}</code></td>
                <td data-label="서비스 · 등급"><span class="hub-cell-val"><strong>${escape(HUB_SERVICES[row.service]?.short || row.service)}</strong> <span class="hub-badge is-sub-${row.tier}">${row.tier === 'vip' ? 'VIP' : '베타'}</span></span></td>
                <td data-label="메모">${escape(row.label || '—')}</td>
                <td data-label="사용 현황" class="hub-num"><span class="hub-cell-val">${number(row.usedCount)} / ${number(row.maxUses)}${row.grantDays ? ` <span class="hub-muted">(${number(row.grantDays)}일)</span>` : ''}</span></td>
                <td data-label="만료일" class="hub-num">${escape(hubFormatDate(row.expiresAt))}</td>
                <td data-label="상태"><span class="hub-status is-${escape(row.status)}">${escape(HUB_CODE_STATUS_LABELS[row.status] || row.status)}</span></td>
                <td data-label="관리">
                  <div class="hub-row-actions">
                    <button type="button" class="btn small quiet" data-hub-action="view-redemptions" data-id="${escape(row.codeId)}" data-mask="${escape(row.codeMask)}">사용 내역</button>
                    ${canRevoke ? `<button type="button" class="btn small quiet danger" data-hub-action="open-revoke-code" data-id="${escape(row.codeId)}" data-mask="${escape(row.codeMask)}" data-used="${row.usedCount}">코드 취소</button>` : ''}
                    ${canCascadeAfterRevoke ? `<button type="button" class="btn small quiet danger" data-hub-action="open-revoke-code" data-id="${escape(row.codeId)}" data-mask="${escape(row.codeMask)}" data-used="${row.activeEntitlementCount}" data-cascade-only="1">부여 이용권 회수</button>` : ''}
                  </div>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${Math.ceil(Number(c.data?.total || 0) / Number(c.data?.pageSize || 25)) > 1 ? `<div class="hub-pager">
        <button type="button" class="btn small quiet" data-hub-code-page="-1" ${c.page <= 1 ? 'disabled' : ''}>이전</button>
        <span class="hub-num">${c.page} / ${Math.max(1, Math.ceil(Number(c.data?.total || 0) / Number(c.data?.pageSize || 25)))}</span>
        <button type="button" class="btn small quiet" data-hub-code-page="1" ${c.page >= Math.ceil(Number(c.data?.total || 0) / Number(c.data?.pageSize || 25)) ? 'disabled' : ''}>다음</button>
      </div>` : ''}`;
  }

  return `${reauthBar}${issuedBanner}${lostBanner}${toolbar}${tableHtml}`;
}

function hubStaffInvitesTabMarkup() {
  if (adminState.loading && !adminState.data) {
    return '<div class="hub-loading" role="status">직원 초대 목록을 불러오고 있습니다.</div>';
  }
  return typeof adminInvitationsPanelMarkup === 'function'
    ? adminInvitationsPanelMarkup(adminAllMembers())
    : '<div class="hub-empty">직원 초대 정보를 불러오지 못했습니다.</div>';
}

function hubPulseInvitesTabMarkup() {
  const p = adminHub.invites.pulse;
  const rows = p.data?.rows || [];
  const counts = p.data?.counts || { active: 0, expired: 0, closed: 0 };

  const banner = p.issuedBanner ? `
    <div class="hub-secret-banner" role="status">
      <div class="hub-secret-copy">
        <p>새 PULSE 초대 링크가 발급되었습니다. 이전 링크와 기존 고객 세션은 자동으로 종료됩니다.</p>
        <div class="hub-secret-code-row">
          <code class="hub-secret-code">${escape(p.issuedBanner.url)}</code>
          <button type="button" class="btn small primary" data-hub-action="copy-text" data-copy="${escape(p.issuedBanner.url)}" data-copy-msg="PULSE 초대 링크를 복사했습니다.">링크 복사</button>
          <button type="button" class="btn small quiet" data-hub-action="dismiss-pulse-banner">닫기</button>
        </div>
      </div>
    </div>` : '';

  if (p.loading && !p.data) return `${banner}<div class="hub-loading" role="status">PULSE 초대 현황을 불러오고 있습니다.</div>`;
  if (p.error) return `${banner}<div class="hub-alert is-error" role="alert"><p>${escape(p.error)}</p><button type="button" class="btn small quiet" data-hub-action="reload-pulse">다시 시도</button></div>`;
  if (!rows.length) return `${banner}<div class="hub-empty">등록된 PULSE 프로젝트가 없습니다.</div>`;

  return `${banner}
    <div class="hub-table-meta">활성 링크 <strong>${number(counts.active)}</strong>건 · 만료 <strong>${number(counts.expired)}</strong>건 · 닫힘 <strong>${number(counts.closed)}</strong>건</div>
    <div class="hub-table-wrap">
      <table class="hub-table">
        <thead>
          <tr>
            <th scope="col">프로젝트 · 고객</th>
            <th scope="col">단계 · 담당</th>
            <th scope="col">초대 상태</th>
            <th scope="col">만료일</th>
            <th scope="col">관리</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(row => {
            const stLabel = row.inviteStatus === 'active' ? '활성' : row.inviteStatus === 'expired' ? '만료됨' : '닫힘';
            const archived = row.stage === 'archived';
            return `<tr>
              <td data-label="프로젝트 · 고객"><div class="hub-person"><strong>${escape(row.title)}</strong><span class="hub-muted">${escape(row.clientName || '고객명 미입력')}</span></div></td>
              <td data-label="단계 · 담당">${escape(HUB_PULSE_STAGE_LABELS[row.stage] || row.stage)} · ${escape(row.ownerName || '미배정')}</td>
              <td data-label="초대 상태"><span class="hub-status is-${escape(row.inviteStatus)}">${stLabel}</span></td>
              <td data-label="만료일" class="hub-num">${escape(hubFormatDate(row.inviteExpiresAt))}</td>
              <td data-label="관리">
                <div class="hub-row-actions">
                  ${!archived ? `<button type="button" class="btn small quiet" data-hub-action="pulse-issue" data-id="${escape(row.id)}" data-rev="${row.revision}" data-status="${escape(row.inviteStatus)}" data-title="${escape(row.title)}">새 링크 발급</button>` : '<span class="hub-muted">보관됨</span>'}
                  ${row.inviteStatus === 'active' ? `<button type="button" class="btn small quiet danger" data-hub-action="pulse-revoke" data-id="${escape(row.id)}" data-rev="${row.revision}" data-title="${escape(row.title)}">링크 닫기</button>` : ''}
                </div>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

function hubBooksTabMarkup() {
  const b = adminHub.invites.books;
  const orders = b.data?.orders || [];
  const filters = [['all', '전체'], ['RESERVED', '예약 접수'], ['PENDING_PAYMENT', '결제 대기'], ['PAID', '결제 완료'], ['REFUNDED', '환불 완료']];
  const bar = `<div class="hub-status-chips">${filters.map(([k, lbl]) => `
    <button type="button" class="hub-chip ${b.status === k ? 'is-active' : ''}" data-hub-book-status="${k}">${lbl}</button>
  `).join('')}</div>`;

  if (b.loading && !b.data) return `${bar}<div class="hub-loading" role="status">도서 주문 목록을 불러오고 있습니다.</div>`;
  if (b.error) return `${bar}<div class="hub-alert is-error" role="alert"><p>${escape(b.error)}</p><button type="button" class="btn small quiet" data-hub-action="reload-books">다시 시도</button></div>`;
  if (!orders.length) return `${bar}<div class="hub-empty">표시할 도서 주문이 없습니다.</div>`;

  return `${bar}
    <div class="hub-table-wrap">
      <table class="hub-table">
        <thead>
          <tr>
            <th scope="col">주문 번호</th>
            <th scope="col">도서 · 플랜</th>
            <th scope="col">금액</th>
            <th scope="col">상태</th>
            <th scope="col">주문일</th>
            <th scope="col">관리</th>
          </tr>
        </thead>
        <tbody>
          ${orders.map(o => `<tr>
            <td data-label="주문 번호"><code class="hub-mono">${escape(o.orderId)}</code></td>
            <td data-label="도서 · 플랜"><div class="hub-person"><strong>${escape(o.title || o.bookTitle || o.bookId)}</strong><span class="hub-muted">${escape(o.planName || o.productId)} · ${escape((o.lang || 'ko').toUpperCase())}</span></div></td>
            <td data-label="금액" class="hub-num">${escape(hubFormatMoney(o.settledAmount ?? o.paidAmount ?? o.amount, o.settledCurrency || o.currency))}</td>
            <td data-label="상태"><span class="hub-status is-book-${escape(String(o.status || '').toLowerCase())}">${escape(HUB_BOOK_STATUS_LABELS[o.status] || o.status)}</span></td>
            <td data-label="주문일" class="hub-num">${escape(hubFormatDate(o.createdAt))}</td>
            <td data-label="관리">
              <div class="hub-row-actions">
                ${['RESERVED', 'PENDING_PAYMENT'].includes(o.status) ? `<button type="button" class="btn small quiet" data-hub-action="book-mark-paid" data-id="${escape(o.orderId)}" data-amount="${Number(o.amount || 0)}">입금 확인</button>` : ''}
                ${o.status === 'PAID' ? `<button type="button" class="btn small quiet" data-hub-action="book-reconcile" data-id="${escape(o.orderId)}">결제 대조</button>
                  <button type="button" class="btn small quiet danger" data-hub-action="book-refund" data-id="${escape(o.orderId)}">환불 처리</button>` : ''}
              </div>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function hubClassroomInvitesTabMarkup() {
  const cl = adminHub.invites.classroom;
  const rows = cl.data?.rows || [];
  const counts = cl.data?.counts || { pending: 0, claimed: 0, revoked: 0, expired: 0 };
  const bar = `<div class="hub-toolbar-split">
    <div class="hub-status-chips">
      ${[['all', '전체'], ['pending', `대기 중 ${number(counts.pending)}`], ['claimed', `수락 완료 ${number(counts.claimed)}`], ['revoked', `취소됨 ${number(counts.revoked)}`], ['expired', `만료됨 ${number(counts.expired)}`]].map(([k, lbl]) => `
        <button type="button" class="hub-chip ${cl.status === k ? 'is-active' : ''}" data-hub-classroom-status="${k}">${lbl}</button>
      `).join('')}
    </div>
    <button type="button" class="btn small quiet" data-hub-action="drill-org" data-param="classes">SYNK LAB 반 관리 열기</button>
  </div>`;

  if (cl.loading && !cl.data) return `${bar}<div class="hub-loading" role="status">SYNK LAB 반 초대 현황을 불러오고 있습니다.</div>`;
  if (cl.error) return `${bar}<div class="hub-alert is-error" role="alert"><p>${escape(cl.error)}</p><button type="button" class="btn small quiet" data-hub-action="reload-classroom">다시 시도</button></div>`;
  if (!rows.length) return `${bar}<div class="hub-empty">표시할 SYNK LAB 반 초대가 없습니다.</div>`;

  return `${bar}
    <div class="hub-table-wrap">
      <table class="hub-table">
        <thead>
          <tr>
            <th scope="col">반</th>
            <th scope="col">학생</th>
            <th scope="col">상태</th>
            <th scope="col">발급일</th>
            <th scope="col">만료일</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `<tr>
            <td data-label="반"><strong>${escape(r.className || r.classKey)}</strong></td>
            <td data-label="학생"><div class="hub-person"><strong>${escape(r.learnerName || (r.studentCode ? `학생 ${r.studentCode}` : '미지정'))}</strong>${r.learnerName && r.studentCode ? `<span class="hub-mono-sub">${escape(r.studentCode)}</span>` : ''}</div></td>
            <td data-label="상태"><span class="hub-status is-${escape(r.status)}">${escape(HUB_CLASSROOM_INVITE_LABELS[r.status] || r.status)}</span></td>
            <td data-label="발급일" class="hub-num">${escape(hubFormatDate(r.createdAt))}</td>
            <td data-label="만료일" class="hub-num">${escape(hubFormatDate(r.expiresAt))}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${Math.ceil(Number(cl.data?.total || 0) / Number(cl.data?.pageSize || 25)) > 1 ? `<div class="hub-pager">
      <button type="button" class="btn small quiet" data-hub-classroom-page="-1" ${cl.page <= 1 ? 'disabled' : ''}>이전</button>
      <span class="hub-num">${cl.page} / ${Math.max(1, Math.ceil(Number(cl.data?.total || 0) / Number(cl.data?.pageSize || 25)))}</span>
      <button type="button" class="btn small quiet" data-hub-classroom-page="1" ${cl.page >= Math.ceil(Number(cl.data?.total || 0) / Number(cl.data?.pageSize || 25)) ? 'disabled' : ''}>다음</button>
    </div>` : ''}`;
}

/* ── 모달 액션: 베타·VIP 코드 발급/취소/내역, 직원 초대 인라인 취소, PULSE, 도서 ── */
function hubOpenIssueCodeModal(pending = null) {
  const reqId = pending?.requestId || hubUuid();
  const body = `
    <form class="hub-modal-form" data-hub-issue-form data-request-id="${escape(reqId)}">
      <label class="hub-field"><span>대상 서비스</span>
        <select name="service" required>
          <option value="solio" ${pending?.service === 'solio' ? 'selected' : ''}>SYNK SOLIO</option>
          <option value="world" ${pending?.service === 'world' ? 'selected' : ''}>나의 서울 드라마</option>
          <option value="mongle" ${pending?.service === 'mongle' ? 'selected' : ''}>미리 서울</option>
          <option value="path" ${pending?.service === 'path' ? 'selected' : ''}>SYNK PATH</option>
        </select>
      </label>
      <label class="hub-field"><span>코드 등급</span>
        <select name="tier" required>
          <option value="beta" ${pending?.tier !== 'vip' ? 'selected' : ''}>베타</option>
          <option value="vip" ${pending?.tier === 'vip' ? 'selected' : ''}>VIP</option>
        </select>
      </label>
      <label class="hub-field"><span>배포 메모</span>
        <input type="text" name="label" maxlength="120" value="${escape(pending?.label || '')}" placeholder="예: 12월 초기 베타 테스터 1차">
      </label>
      <div class="hub-field-row">
        <label class="hub-field"><span>사용 가능 횟수</span>
          <input type="number" name="maxUses" min="1" max="500" value="${Number(pending?.maxUses || 1)}" required>
        </label>
        <label class="hub-field"><span>코드 만료 기간 (일)</span>
          <input type="number" name="expiresInDays" min="1" max="365" value="${Number(pending?.expiresInDays || 30)}" required>
        </label>
      </div>
      <label class="hub-field"><span>부여 이용권 기간 (일)</span>
        <input type="number" name="grantDays" min="1" max="365" value="${pending?.grantDays ?? ''}" placeholder="비워 두면 기한 없음">
        <small>비워 두면 기한 없이 부여됩니다. 나의 서울 드라마 베타(연습 더하기)는 1~180일 안에서 지정해야 합니다.</small>
      </label>
      <div class="hub-modal-error" data-hub-modal-error hidden></div>
      <div class="hub-modal-actions">
        <button type="button" class="btn small quiet" data-hub-action="close-modal">취소</button>
        <button type="submit" class="btn small primary">${pending ? '다시 확인' : '새 코드 발급'}</button>
      </div>
    </form>`;
  modal('베타 · VIP 이용권 코드 발급', '발급된 원문 코드는 최초 1회만 표시됩니다.', body);
}

async function hubSubmitIssueCode(form) {
  const errEl = form.querySelector('[data-hub-modal-error]');
  const btn = form.querySelector('button[type="submit"]');
  const fd = new FormData(form);
  const service = String(fd.get('service') || '');
  const tier = String(fd.get('tier') || '');
  const label = String(fd.get('label') || '').trim();
  const maxUses = Number(fd.get('maxUses'));
  const expiresInDays = Number(fd.get('expiresInDays'));
  const grantRaw = String(fd.get('grantDays') || '').trim();
  const grantDays = grantRaw === '' ? null : Number(grantRaw);
  const requestId = form.dataset.requestId || hubUuid();

  if (btn) btn.disabled = true;
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  try {
    const res = await api('/api/admin/access-codes', {
      op: 'code.issue', service, tier, label, maxUses, expiresInDays, grantDays, requestId, confirm: true,
    }, 'POST');
    closeModal();
    adminHub.invites.tab = 'codes';
    if (res?.code) {
      adminHub.invites.codes.issuedBanner = { code: res.code, codeMask: res.codeMask };
      adminHub.invites.codes.lostBanner = null;
    } else if (res?.outcome === 'duplicate') {
      adminHub.invites.codes.issuedBanner = null;
      adminHub.invites.codes.lostBanner = { codeId: res.item?.codeId || '', codeMask: res.codeMask || res.item?.codeMask || '' };
    }
    adminHub.section = 'invites';
    hubPaint();
    void hubLoadCodes();
    void hubLoadOverview();
  } catch (err) {
    if (err?.code === 'REAUTH_REQUIRED') {
      adminHub.reauthNeeded = true;
      if (errEl) {
        errEl.hidden = false;
        errEl.innerHTML = `${escape(err.message)} <button type="button" class="btn small primary" data-hub-action="start-reauth">SYNK ID로 다시 로그인</button>`;
      }
    } else if (errEl) {
      errEl.hidden = false;
      errEl.textContent = err?.message || '코드를 발급하지 못했습니다. 같은 요청으로 다시 확인할 수 있습니다.';
    }
    if (btn) { btn.disabled = false; btn.textContent = '다시 확인'; }
  }
}

function hubOpenRevokeCodeModal({ codeId, codeMask, used = 0, cascadeOnly = false }) {
  const reqId = hubUuid();
  const body = `
    <form class="hub-modal-form" data-hub-revoke-form data-code-id="${escape(codeId)}" data-request-id="${escape(reqId)}" data-cascade-only="${cascadeOnly ? '1' : '0'}">
      ${cascadeOnly
        ? `<p>이미 취소된 코드(<code class="hub-mono">${escape(codeMask)}</code>)로 부여된 활성 이용권 ${number(used)}건을 일괄 회수합니다. 결제나 관리자가 별도로 부여한 이용권은 유지됩니다.</p>
           <input type="hidden" name="revokeGrantedEntitlements" value="on">`
        : `<p>코드를 취소하면 더 이상 새 계정이 등록할 수 없습니다. (<code class="hub-mono">${escape(codeMask)}</code>)</p>
           <label class="hub-check-field">
             <input type="checkbox" name="revokeGrantedEntitlements">
             <span>이미 이 코드로 부여된 회원의 이용권도 함께 회수합니다.${Number(used) > 0 ? ` (대상 ${number(used)}건)` : ''}</span>
           </label>
           <label class="hub-field"><span>취소 사유 (선택)</span><input type="text" name="reason" maxlength="160" placeholder="예: 배포 기간 종료"></label>`}
      <div class="hub-modal-error" data-hub-modal-error hidden></div>
      <div class="hub-modal-actions">
        <button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button>
        <button type="submit" class="btn small primary danger">${cascadeOnly ? '부여 이용권 회수' : '코드 취소'}</button>
      </div>
    </form>`;
  modal(cascadeOnly ? '부여 이용권 일괄 회수' : '이용권 코드 취소', escape(codeMask || ''), body);
}

async function hubSubmitRevokeCode(form) {
  const errEl = form.querySelector('[data-hub-modal-error]');
  const btn = form.querySelector('button[type="submit"]');
  const fd = new FormData(form);
  const codeId = form.dataset.codeId;
  const cascadeOnly = form.dataset.cascadeOnly === '1';
  const requestId = form.dataset.requestId || hubUuid();
  const revokeGrantedEntitlements = cascadeOnly || fd.get('revokeGrantedEntitlements') === 'on';
  const reason = cascadeOnly ? null : (String(fd.get('reason') || '').trim() || null);

  if (btn) btn.disabled = true;
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  try {
    const res = await api('/api/admin/access-codes', {
      op: 'code.revoke', codeId, reason, revokeGrantedEntitlements, requestId, confirm: true,
    }, 'POST');
    closeModal();
    adminHub.invites.codes.lostBanner = null;
    if (typeof notify === 'function') {
      if (cascadeOnly) {
        notify(`부여된 이용권 ${number(res?.revokedEntitlementCount || 0)}건을 회수했습니다.`);
      } else {
        const extra = res?.revokedEntitlementCount ? ` (부여 이용권 ${number(res.revokedEntitlementCount)}건 회수)` : '';
        notify(`이용권 코드를 취소했습니다.${extra}`);
      }
    }
    void hubLoadCodes();
    void hubLoadOverview();
  } catch (err) {
    if (err?.code === 'REAUTH_REQUIRED') {
      adminHub.reauthNeeded = true;
      if (errEl) {
        errEl.hidden = false;
        errEl.innerHTML = `${escape(err.message)} <button type="button" class="btn small primary" data-hub-action="start-reauth">SYNK ID로 다시 로그인</button>`;
      }
    } else if (errEl) {
      errEl.hidden = false;
      errEl.textContent = err?.message || '코드를 취소하지 못했습니다.';
    }
    if (btn) btn.disabled = false;
  }
}

async function hubOpenRedemptionsModal(codeId, codeMask, page = 1) {
  const safeMask = escape(codeMask || '');
  modal('코드 사용 내역', safeMask, '<div class="admin-hub hub-modal-body"><div class="hub-loading" role="status">사용 내역을 불러오고 있습니다.</div></div>');
  try {
    const res = await api('/api/admin/access-codes', { op: 'code.redemptions', codeId, page }, 'POST');
    const rows = res?.rows || [];
    const total = Number(res?.total || 0);
    const pageSize = Number(res?.pageSize || 25);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const curPage = Number(res?.page || page);
    const html = rows.length
      ? `<div class="hub-table-wrap"><table class="hub-table"><thead><tr><th>회원</th><th>등록일</th><th>권한 상태</th></tr></thead><tbody>
          ${rows.map(r => `<tr>
            <td data-label="회원"><div class="hub-person"><strong>${escape(r.name || (r.synkUserId ? '미지정' : '비공개'))}</strong><div class="hub-mono-sub">${escape(r.loginId || (r.synkUserId ? r.synkUserId.slice(0, 8) : '권한 제한'))}</div></div></td>
            <td data-label="등록일" class="hub-num">${escape(hubFormatDate(r.redeemedAt))}</td>
            <td data-label="권한 상태">${r.entitlementRevokedAt ? '회수됨' : r.entitlementActive ? '활성' : '만료'}</td>
          </tr>`).join('')}
        </tbody></table></div>
        ${totalPages > 1 ? `<div class="hub-pager">
          <button type="button" class="btn small quiet" data-hub-redemptions-page="${curPage - 1}" data-id="${escape(codeId)}" data-mask="${escape(codeMask || '')}" ${curPage <= 1 ? 'disabled' : ''}>이전</button>
          <span class="hub-num">${curPage} / ${totalPages}</span>
          <button type="button" class="btn small quiet" data-hub-redemptions-page="${curPage + 1}" data-id="${escape(codeId)}" data-mask="${escape(codeMask || '')}" ${curPage >= totalPages ? 'disabled' : ''}>다음</button>
        </div>` : ''}`
      : '<p class="hub-empty-inline">아직 이 코드를 등록한 회원이 없습니다.</p>';
    modal('코드 사용 내역', `${safeMask} · 총 ${number(total)}건`, `<div class="admin-hub hub-modal-body">${html}<div class="hub-modal-actions"><button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button></div></div>`);
  } catch (err) {
    modal('코드 사용 내역', safeMask, `<div class="admin-hub hub-modal-body"><div class="hub-alert is-error">${escape(err?.message || '사용 내역을 불러오지 못했습니다.')}</div><div class="hub-modal-actions"><button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button></div></div>`);
  }
}

function hubConfirmStaffInviteRevoke(inviteId, name) {
  modal('초대 취소', escape(name || ''), `
    <p>이 직원의 대기 중인 초대를 취소할까요? 기존 초대 링크는 즉시 만료됩니다.</p>
    <div class="hub-modal-actions">
      <button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button>
      <button type="button" class="btn small primary danger" data-hub-confirm-staff-revoke="${escape(inviteId)}">초대 취소</button>
    </div>`);
}

function hubConfirmPulseAction(kind, { id, rev, status, title }) {
  if (kind === 'issue' && status !== 'active') {
    void hubRunPulseAction('issue', id, rev);
    return;
  }
  const msg = kind === 'issue'
    ? '이 프로젝트에 이미 활성 초대 링크가 있습니다. 새 링크를 발급하면 이전 링크가 만료되고 접속 중인 고객 세션이 즉시 종료됩니다. 계속할까요?'
    : '이 프로젝트의 고객 초대 링크를 닫을까요? 고객은 새 링크를 받기 전까지 방에 들어올 수 없습니다.';
  const btnText = kind === 'issue' ? '새 링크 발급' : '링크 닫기';
  modal(btnText, escape(title || ''), `
    <p>${msg}</p>
    <div class="hub-modal-actions">
      <button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button>
      <button type="button" class="btn small primary ${kind === 'revoke' ? 'danger' : ''}" data-hub-confirm-pulse="${kind}" data-id="${escape(id)}" data-rev="${Number(rev || 0)}">${btnText}</button>
    </div>`);
}

async function hubRunPulseAction(kind, id, rev, triggerBtn = null) {
  try {
    const res = await api(`/api/admin/invites/pulse/${encodeURIComponent(id)}/${kind}`, { revision: Number(rev || 0) }, 'POST');
    closeModal();
    if (kind === 'issue' && res?.inviteUrl) {
      adminHub.invites.pulse.issuedBanner = { url: res.inviteUrl };
    } else if (kind === 'revoke') {
      adminHub.invites.pulse.issuedBanner = null;
      if (typeof notify === 'function') notify('PULSE 고객 초대 링크를 닫았습니다.');
    }
    void hubLoadPulseInvites();
    void hubLoadOverview();
  } catch (err) {
    if (triggerBtn) triggerBtn.disabled = false;
    if (typeof notify === 'function') notify(err?.message || 'PULSE 초대 작업을 처리하지 못했습니다.');
  }
}

function hubConfirmBookAction(action, orderId, amount = 0) {
  const titles = { 'mark-paid': '입금 확인', reconcile: '결제 대조', refund: '환불 처리' };
  const body = action === 'mark-paid'
    ? `<p>주문 <code class="hub-mono">${escape(orderId)}</code>의 입금 완료를 확정할까요?</p>
       <label class="hub-field"><span>결제 금액</span><input type="number" name="paidAmount" value="${Number(amount || 0)}" min="0" required></label>`
    : action === 'refund'
      ? `<p>주문 <code class="hub-mono">${escape(orderId)}</code>을 환불 처리할까요?</p>
         <label class="hub-field"><span>환불 사유</span><input type="text" name="reason" maxlength="160" placeholder="예: 고객 요청 환불"></label>`
      : `<p>주문 <code class="hub-mono">${escape(orderId)}</code>의 결제사 상태를 대조할까요?</p>`;
  modal(titles[action] || '도서 주문 처리', escape(orderId || ''), `
    <form class="hub-modal-form" data-hub-book-form data-action="${escape(action)}" data-id="${escape(orderId)}">
      ${body}
      <div class="hub-modal-error" data-hub-modal-error hidden></div>
      <div class="hub-modal-actions">
        <button type="button" class="btn small quiet" data-hub-action="close-modal">닫기</button>
        <button type="submit" class="btn small primary ${action === 'refund' ? 'danger' : ''}">${titles[action]}</button>
      </div>
    </form>`);
}

async function hubSubmitBookForm(form) {
  const action = form.dataset.action, orderId = form.dataset.id;
  const errEl = form.querySelector('[data-hub-modal-error]');
  const btn = form.querySelector('button[type="submit"]');
  const fd = new FormData(form);
  const payload = action === 'mark-paid' ? { paidAmount: Number(fd.get('paidAmount')) }
    : action === 'refund' ? { reason: String(fd.get('reason') || '').trim() } : {};
  if (btn) btn.disabled = true;
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  try {
    const res = await hubBookApi(`/api/admin/book-orders/${encodeURIComponent(orderId)}/${action}`, payload, 'POST');
    closeModal();
    if (typeof notify === 'function') {
      if (action === 'mark-paid') {
        notify(res?.duplicate ? '이미 입금 확인된 주문입니다.' : '입금 확인을 완료했습니다.');
      } else if (action === 'reconcile') {
        notify(res?.reconciled ? '결제사 상태와 대조해 주문 상태를 반영했습니다.' : '결제사와 대조한 결과 변경할 내용이 없습니다.');
      } else if (action === 'refund') {
        if (res?.pending || res?.order?.status === 'PAID') {
          notify('환불 요청을 결제사에 접수했습니다. 결제사 취소 확정 전까지 주문은 결제 완료 상태입니다.');
        } else if (res?.duplicate) {
          notify('이미 환불 처리된 주문입니다.');
        } else {
          notify('환불 처리를 완료했습니다.');
        }
      } else {
        notify('도서 주문 상태를 반영했습니다.');
      }
    }
    void hubLoadBooks();
    void hubLoadOverview();
  } catch (err) {
    if (errEl) { errEl.hidden = false; errEl.textContent = err?.message || '도서 주문 처리에 실패했습니다.'; }
    if (btn) btn.disabled = false;
  }
}

/* ── 최상위 통합 계기판 렌더링 ── */
function adminHubPage() {
  if (!adminCanUse()) return '';
  const sec = adminHub.section;
  const legacyOrgHtml = typeof adminLegacyWorkspaceInnerMarkup === 'function' ? adminLegacyWorkspaceInnerMarkup() : '';

  return `
    <section class="admin-workspace admin-hub" aria-labelledby="admin-workspace-title">
      <header class="admin-head hub-head">
        <div class="admin-head-copy">
          <p class="admin-eyebrow">SYNK 통합 관리자</p>
          <h1 id="admin-workspace-title">회원 · 초대 · 운영 계기판</h1>
          <p class="admin-head-desc">SYNK 전체 회원 현황과 서비스별 구독, 초대 코드, 직원 운영을 한곳에서 관리합니다.</p>
        </div>
        <div class="admin-head-actions">
          <button type="button" class="btn small quiet" data-hub-action="refresh">${icon('refresh')}새로고침</button>
          <button type="button" class="btn small" data-action="invite">직원 초대 발급</button>
          <button type="button" class="btn small primary" data-hub-action="open-issue-code">베타 · VIP 코드 발급</button>
        </div>
      </header>

      <div data-community-alert>${typeof adminCommunityAlertMarkup === 'function' ? adminCommunityAlertMarkup() : ''}</div>

      <nav class="hub-top-nav" aria-label="관리자 상위 탭">
        ${HUB_SECTIONS.map(([key, label]) => `
          <button type="button" class="hub-top-tab ${sec === key ? 'is-active' : ''}" data-hub-section="${key}" aria-pressed="${sec === key}">${label}</button>
        `).join('')}
      </nav>

      <div data-hub-panel="overview" ${sec === 'overview' ? '' : 'hidden'}>${sec === 'overview' ? hubOverviewMarkup() : ''}</div>
      <div data-hub-panel="members" ${sec === 'members' ? '' : 'hidden'}>${sec === 'members' ? hubMembersMarkup() : ''}</div>
      <div data-hub-panel="invites" ${sec === 'invites' ? '' : 'hidden'}>${sec === 'invites' ? hubInvitesMarkup() : ''}</div>
      <div data-hub-panel="org" ${sec === 'org' ? '' : 'hidden'}>${legacyOrgHtml}</div>
      <div data-hub-panel="ops" ${sec === 'ops' ? '' : 'hidden'}>
        <div class="hub-ops-stack">
          <div class="hub-ops-community">
            <div class="hub-ops-head">
              <h2>커뮤니티 신고</h2>
              <button type="button" class="btn small quiet" data-hub-action="open-community">신고함 새로고침</button>
            </div>
            <div data-hub-community-body>${typeof adminCommunityPanelMarkup === 'function' ? adminCommunityPanelMarkup() : '<p class="hub-empty-inline">커뮤니티 신고 모듈이 연결되어 있지 않습니다.</p>'}</div>
          </div>
          <div data-grants-audit>${typeof adminGrantsAuditMarkup === 'function' ? adminGrantsAuditMarkup() : ''}</div>
        </div>
      </div>
    </section>
  `;
}

function hubPaint() {
  const root = document.querySelector('.admin-workspace.admin-hub');
  if (!root) return;
  const sec = adminHub.section;
  // 이 화면은 틀을 거치지 않고 제 칸만 다시 그린다. 좁은 화면에서 밀어 둔 줄과 방금 고른 칸을 화면 틀과 같은 규칙으로 지킨다
  const tabRows = typeof workspaceTabRowsKeep === 'function' ? workspaceTabRowsKeep(root) : [];
  root.querySelectorAll('[data-hub-section]').forEach(btn => {
    const active = btn.dataset.hubSection === sec;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  for (const [key] of HUB_SECTIONS) {
    const panel = root.querySelector(`[data-hub-panel="${key}"]`);
    if (!panel) continue;
    panel.hidden = sec !== key;
    if (sec === key) {
      if (key === 'overview') panel.innerHTML = hubOverviewMarkup();
      else if (key === 'members') {
        const existingForm = panel.querySelector('form[data-hub-member-form]');
        const bodyEl = panel.querySelector('[data-hub-members-body]');
        if (existingForm && bodyEl && existingForm.dataset.source === adminHub.members.source) {
          bodyEl.innerHTML = hubMembersBodyMarkup();
          const m = adminHub.members;
          const setSel = (name, val) => { const el = existingForm.querySelector(`select[name="${name}"]`); if (el && el.value !== val) el.value = val; };
          setSel('status', m.status);
          if (m.source === 'synk') { setSel('service', m.service); setSel('entitlement', m.entitlement); setSel('period', m.period); }
        } else {
          panel.innerHTML = hubMembersMarkup();
        }
      } else if (key === 'invites') panel.innerHTML = hubInvitesMarkup();
      else if (key === 'ops') {
        const cb = panel.querySelector('[data-hub-community-body]');
        if (cb && typeof adminCommunityPanelMarkup === 'function') cb.innerHTML = adminCommunityPanelMarkup();
        const ga = panel.querySelector('[data-grants-audit]');
        if (ga && typeof adminGrantsAuditMarkup === 'function') ga.innerHTML = adminGrantsAuditMarkup();
      }
    }
  }
  if (typeof workspaceTabRowsShow === 'function') workspaceTabRowsShow(root, tabRows);
}

/* ── 이벤트 리스너 ── */
document.addEventListener('submit', event => {
  const memberForm = event.target?.closest?.('form[data-hub-member-form]');
  if (memberForm) {
    event.preventDefault();
    const fd = new FormData(memberForm);
    const m = adminHub.members;
    m.q = String(fd.get('q') || '').trim();
    m.status = String(fd.get('status') || 'all');
    if (m.source === 'synk') {
      m.service = String(fd.get('service') || 'all');
      m.entitlement = String(fd.get('entitlement') || 'all');
      m.period = String(fd.get('period') || 'all');
    }
    m.page = 1;
    void hubLoadMembers();
    return;
  }
  const issueForm = event.target?.closest?.('form[data-hub-issue-form]');
  if (issueForm) { event.preventDefault(); void hubSubmitIssueCode(issueForm); return; }
  const revokeForm = event.target?.closest?.('form[data-hub-revoke-form]');
  if (revokeForm) { event.preventDefault(); void hubSubmitRevokeCode(revokeForm); return; }
  const bookForm = event.target?.closest?.('form[data-hub-book-form]');
  if (bookForm) { event.preventDefault(); void hubSubmitBookForm(bookForm); return; }
});

document.addEventListener('change', event => {
  const target = event.target;
  if (!target?.closest?.('.admin-hub')) return;
  if (target.closest('form[data-hub-member-form]') && target.matches('select')) {
    target.form.requestSubmit();
    return;
  }
  if (target.matches('[data-hub-code-service]')) {
    adminHub.invites.codes.service = target.value;
    adminHub.invites.codes.page = 1;
    void hubLoadCodes();
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const row = event.target?.closest?.('tr[data-hub-member-row]');
  if (!row) return;
  event.preventDefault();
  void hubOpenMemberDetail(row.dataset.hubMemberRow);
});

document.addEventListener('click', async event => {
  const target = event.target;
  if (!target) return;

  // 모달 내부 확인 버튼 처리 (#overlay 안에 렌더됨)
  const confirmStaffBtn = target.closest?.('[data-hub-confirm-staff-revoke]');
  if (confirmStaffBtn && !confirmStaffBtn.disabled) {
    const id = confirmStaffBtn.dataset.hubConfirmStaffRevoke;
    confirmStaffBtn.disabled = true;
    try {
      await api(`/api/workspace-invites/${encodeURIComponent(id)}/revoke`, {}, 'POST');
      closeModal();
      if (typeof notify === 'function') notify('직원 초대를 취소했습니다.');
      await loadAdminWorkspace({ reason: 'refresh' });
      void hubLoadOverview();
      hubPaint();
    } catch (err) {
      confirmStaffBtn.disabled = false;
      if (typeof notify === 'function') notify(err?.message || '초대를 취소하지 못했습니다.');
    }
    return;
  }
  const confirmPulseBtn = target.closest?.('[data-hub-confirm-pulse]');
  if (confirmPulseBtn && !confirmPulseBtn.disabled) {
    confirmPulseBtn.disabled = true;
    await hubRunPulseAction(confirmPulseBtn.dataset.hubConfirmPulse, confirmPulseBtn.dataset.id, confirmPulseBtn.dataset.rev, confirmPulseBtn);
    return;
  }
  const modalClose = target.closest?.('#overlay [data-hub-action="close-modal"]');
  if (modalClose) { if (typeof closeModal === 'function') closeModal(); return; }
  const modalReauth = target.closest?.('#overlay [data-hub-action="start-reauth"]');
  if (modalReauth) { void hubStartReauth(); return; }
  const modalRedPage = target.closest?.('#overlay [data-hub-redemptions-page]');
  if (modalRedPage && !modalRedPage.disabled) {
    const nextPage = Math.max(1, Number(modalRedPage.dataset.hubRedemptionsPage || 1));
    void hubOpenRedemptionsModal(modalRedPage.dataset.id, modalRedPage.dataset.mask, nextPage);
    return;
  }

  const root = target.closest?.('.admin-workspace.admin-hub');
  if (!root) return;

  const secBtn = target.closest('[data-hub-section]');
  if (secBtn && !secBtn.disabled) { hubSwitchSection(secBtn.dataset.hubSection); return; }

  const invTabBtn = target.closest('[data-hub-invite-tab]');
  if (invTabBtn && !invTabBtn.disabled) {
    adminHub.invites.tab = invTabBtn.dataset.hubInviteTab;
    hubPaint();
    hubLoadCurrentInviteTab();
    return;
  }

  const srcBtn = target.closest('[data-hub-member-source]');
  if (srcBtn && !srcBtn.disabled) {
    const nextSource = srcBtn.dataset.hubMemberSource;
    adminHub.members.source = nextSource;
    adminHub.members.status = hubNormalizeStatusForSource(nextSource, adminHub.members.status);
    adminHub.members.page = 1;
    adminHub.members.drawerId = '';
    hubPaint();
    void hubLoadMembers();
    return;
  }

  const pageBtn = target.closest('[data-hub-member-page]');
  if (pageBtn && !pageBtn.disabled) {
    adminHub.members.page = Math.max(1, adminHub.members.page + Number(pageBtn.dataset.hubMemberPage));
    void hubLoadMembers();
    return;
  }

  const codePageBtn = target.closest('[data-hub-code-page]');
  if (codePageBtn && !codePageBtn.disabled) {
    adminHub.invites.codes.page = Math.max(1, adminHub.invites.codes.page + Number(codePageBtn.dataset.hubCodePage));
    void hubLoadCodes();
    return;
  }

  const classroomPageBtn = target.closest('[data-hub-classroom-page]');
  if (classroomPageBtn && !classroomPageBtn.disabled) {
    adminHub.invites.classroom.page = Math.max(1, adminHub.invites.classroom.page + Number(classroomPageBtn.dataset.hubClassroomPage));
    void hubLoadClassroomInvites();
    return;
  }

  const codeStatusBtn = target.closest('[data-hub-code-status]');
  if (codeStatusBtn) {
    adminHub.invites.codes.status = codeStatusBtn.dataset.hubCodeStatus;
    adminHub.invites.codes.page = 1;
    void hubLoadCodes();
    return;
  }

  const bookStatusBtn = target.closest('[data-hub-book-status]');
  if (bookStatusBtn) {
    adminHub.invites.books.status = bookStatusBtn.dataset.hubBookStatus;
    void hubLoadBooks();
    return;
  }

  const clsStatusBtn = target.closest('[data-hub-classroom-status]');
  if (clsStatusBtn) {
    adminHub.invites.classroom.status = clsStatusBtn.dataset.hubClassroomStatus;
    adminHub.invites.classroom.page = 1;
    void hubLoadClassroomInvites();
    return;
  }

  const memberRow = target.closest('tr[data-hub-member-row]');
  if (memberRow) {
    void hubOpenMemberDetail(memberRow.dataset.hubMemberRow);
    return;
  }

  const actBtn = target.closest('[data-hub-action]');
  if (!actBtn || actBtn.disabled) return;
  const act = actBtn.dataset.hubAction;

  if (act === 'close-modal') { if (typeof closeModal === 'function') closeModal(); return; }
  if (act === 'refresh') { void adminHubRefresh(); return; }
  if (act === 'reload-overview') { void hubLoadOverview(); return; }
  if (act === 'reload-members') { void hubLoadMembers(); return; }
  if (act === 'reload-codes') { void hubLoadCodes(); return; }
  if (act === 'reload-pulse') { void hubLoadPulseInvites(); return; }
  if (act === 'reload-books') { void hubLoadBooks(); return; }
  if (act === 'reload-classroom') { void hubLoadClassroomInvites(); return; }
  if (act === 'go-section') { hubSwitchSection(actBtn.dataset.section); return; }
  if (act === 'drill-service') { hubSwitchSection('members', { service: actBtn.dataset.param }); return; }
  if (act === 'drill-entitlement') { hubSwitchSection('members', { entitlement: actBtn.dataset.param }); return; }
  if (act === 'drill-invite') { hubSwitchSection('invites', { inviteTab: actBtn.dataset.param }); return; }
  if (act === 'drill-org') { hubSwitchSection('org', { directoryMode: actBtn.dataset.param }); return; }
  if (act === 'close-drawer') {
    const prevId = adminHub.members.drawerId;
    adminHub.members.drawerId = '';
    hubPaint();
    if (prevId) {
      const rowEl = document.querySelector(`.admin-hub tr[data-hub-member-row="${CSS.escape ? CSS.escape(prevId) : prevId}"]`);
      if (rowEl && typeof rowEl.focus === 'function') rowEl.focus();
    }
    return;
  }
  if (act === 'copy-text') { void hubCopyText(actBtn.dataset.copy || '', actBtn.dataset.copyMsg || '복사했습니다.'); return; }
  if (act === 'start-reauth') { void hubStartReauth(); return; }
  if (act === 'open-issue-code') { hubOpenIssueCodeModal(); return; }
  if (act === 'dismiss-code-banner') { adminHub.invites.codes.issuedBanner = null; hubPaint(); return; }
  if (act === 'dismiss-pulse-banner') { adminHub.invites.pulse.issuedBanner = null; hubPaint(); return; }
  if (act === 'open-revoke-code') {
    hubOpenRevokeCodeModal({
      codeId: actBtn.dataset.id,
      codeMask: actBtn.dataset.mask,
      used: Number(actBtn.dataset.used || 0),
      cascadeOnly: actBtn.dataset.cascadeOnly === '1',
    });
    return;
  }
  if (act === 'view-redemptions') { void hubOpenRedemptionsModal(actBtn.dataset.id, actBtn.dataset.mask); return; }
  if (act === 'revoke-staff-invite') { hubConfirmStaffInviteRevoke(actBtn.dataset.id, actBtn.dataset.name); return; }
  if (act === 'pulse-issue') {
    hubConfirmPulseAction('issue', { id: actBtn.dataset.id, rev: actBtn.dataset.rev, status: actBtn.dataset.status, title: actBtn.dataset.title });
    return;
  }
  if (act === 'pulse-revoke') {
    hubConfirmPulseAction('revoke', { id: actBtn.dataset.id, rev: actBtn.dataset.rev, status: 'active', title: actBtn.dataset.title });
    return;
  }
  if (act === 'book-mark-paid') { hubConfirmBookAction('mark-paid', actBtn.dataset.id, actBtn.dataset.amount); return; }
  if (act === 'book-reconcile') { hubConfirmBookAction('reconcile', actBtn.dataset.id); return; }
  if (act === 'book-refund') { hubConfirmBookAction('refund', actBtn.dataset.id); return; }
  if (act === 'open-community') {
    if (typeof adminCommunityLoad === 'function') void adminCommunityLoad();
    return;
  }
  if (act === 'manage-member-entitlements') {
    const person = { id: actBtn.dataset.id, name: actBtn.dataset.name || '', loginId: actBtn.dataset.email || '' };
    if (typeof adminGrants !== 'undefined') {
      adminGrants.person = person;
      adminGrants.ents.data = null;
      adminGrants.ents.error = '';
    }
    const alreadyEnts = typeof memberDirectory !== 'undefined' && memberDirectory.mode === 'entitlements';
    hubSwitchSection('org', { directoryMode: 'entitlements' });
    if (alreadyEnts) {
      if (typeof grantsRepaintEnts === 'function') grantsRepaintEnts();
      if (typeof grantsLoadEnts === 'function') void grantsLoadEnts();
    }
  }
});
