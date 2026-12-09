// SYNK Shield「PC 보안」방 화면.
// - 화면 문구는 copy.mjs에서만 가져온다. DOM은 createElement + textContent로만 만든다(HTML 문자열 주입 0).
// - 데이터와 동작은 preload 조각이 주는 window.synkShield.invoke(채널, 인자)로만 오간다.
//   preload가 없으면 주소에 ?mock=이 있을 때(QA · 미리보기)만 이 파일 안의 모의 데이터로 그리고,
//   그 밖에는 모의 데이터 대신 닫힌 실패(무결성 경고, 초록 금지)를 보여 준다.
// - 첫 스냅숏을 받기 전, 스냅숏 실패, 무결성 실패 때는 상단 신호등이 절대 초록이 되지 않는다.
// - 알림으로 다시 그릴 때 입력창(#pii-input)에 쓰는 중이거나 한글 조합 중이면 입력창이 든 칸은 갈아 끼우지 않는다.
import { FIXED, SUPPORT } from './copy.mjs';

// 마스터 G1 요청 IPC 10개와 알림 2개(설계 5.2절)
export const REQUEST_CHANNELS = Object.freeze([
  'synk:shield-snapshot',
  'synk:shield-scan-host',
  'synk:shield-scan-path',
  'synk:shield-scan-mcp',
  'synk:shield-approve-mcp-pin',
  'synk:shield-pii-mask',
  'synk:shield-pii-unmask',
  'synk:shield-pii-clear',
  'synk:shield-quarantine-act',
  'synk:shield-config-and-bundles',
]);
export const ALERT_CHANNELS = Object.freeze(['synk:shield-progress', 'synk:shield-alert']);
// 10개 계약 밖의 보조 채널: OS 보안 화면 열기(데이터 변경 없음)
export const AUX_CHANNELS = Object.freeze(['synk:shield-open-windows-security']);

const STATUSES = new Set(['ok', 'caution', 'danger', 'unknown']);
const SIGNALS = ['safe', 'unknown', 'caution', 'danger'];
const ROW_TABS = ['pc', 'apps', 'vault'];

/**
 * 상단 신호등 4상태 집계(설계 5.3절). Rust shield-core와 같은 규칙이다.
 * 즉시 중단 권장 1건 이상 → danger, 확인 필요 1건 이상 또는 규칙 노후 → caution,
 * 닫히지 않은 확인하지 못함 1건 이상 → unknown(절대 safe가 아니다), 그 밖에는 safe.
 * 알 수 없는 상태 문자열은 확인하지 못함으로 본다.
 */
export function aggregateSignal(items, { bundleStale = false } = {}) {
  let danger = 0, caution = 0, unknown = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const status = STATUSES.has(it?.status) ? it.status : 'unknown';
    if (status === 'danger') danger++;
    else if (status === 'caution') caution++;
    else if (status === 'unknown' && it?.dismissed !== true) unknown++;
  }
  if (danger > 0) return 'danger';
  if (caution > 0 || bundleStale === true) return 'caution';
  if (unknown > 0) return 'unknown';
  return 'safe';
}

/** 두 신호 중 더 나쁜 쪽(danger > caution > unknown > safe). 모르는 값은 unknown. */
export function worstSignal(a, b) {
  const ia = SIGNALS.indexOf(a), ib = SIGNALS.indexOf(b);
  return SIGNALS[Math.max(ia < 0 ? 1 : ia, ib < 0 ? (b == null ? 0 : 1) : ib)];
}

/**
 * 화면에 실제로 보여 줄 신호(CA1 · A1).
 * 무결성 실패 → danger, 스냅숏을 아직 못 받았거나 실패 → unknown. 호스트가 준 신호가 더 나쁘면 그쪽을 따른다.
 */
export function displaySignal(m) {
  if (!m || m.integrityFailed === true) return 'danger';
  if (m.loaded !== true) return 'unknown';
  const local = aggregateSignal(signalItems(m), { bundleStale: m.bundleStale });
  return worstSignal(local, m.hostSignal || null);
}

export function badgeForSignal(signal) {
  return signal === 'danger' ? FIXED.badges.danger
    : signal === 'caution' ? FIXED.badges.caution
      : signal === 'unknown' ? FIXED.badges.unknown
        : FIXED.badges.ok;
}
export function badgeForStatus(status) {
  return FIXED.badges[STATUSES.has(status) ? status : 'unknown'];
}

// 확정 문구표 밖 오류 코드 → 기존 확정 안전 문구(FIXED는 바꾸지 않는다)
const ACCESS_LIKE = new Set([
  'RESTORE_IN_PROGRESS', 'JOURNAL_UNREADABLE', 'PENDING_CONFLICT', 'QUARANTINE_LOCKED', 'ENGINE_BUSY', 'TIMEOUT',
  'MCP_STATE_UNAVAILABLE', 'MCP_CONFIG_CHANGED', 'MCP_CONFIG_UNREADABLE', 'VAULT_WRITE_FAILED', 'VAULT_INTEGRITY_FAILED',
  'OPERATION_UNCONFIRMED', 'BUNDLE_LOCK_TIMEOUT', 'BUNDLE_STATE_UNREADABLE', 'UPDATE_UNAVAILABLE', 'PICK_EXPIRED',
]);
/** 오류 코드의 사람 안내. 문구표에 없는 코드 · 이상한 값도 빈 문자열 대신 안전 안내를 돌려준다(CA7 · CA8). */
export function messageFor(code) {
  if (typeof code === 'string' && Object.hasOwn(FIXED.errors, code)) return FIXED.errors[code];
  if (typeof code === 'string' && ACCESS_LIKE.has(code)) return FIXED.errors.ACCESS_UNAVAILABLE;
  return FIXED.summaryUnknown;
}
/** 문구표에 있는 코드만(행 설명, 성공 알림). 없으면 빈 문자열. */
export function knownMessage(code) {
  return typeof code === 'string' && Object.hasOwn(FIXED.errors, code) ? FIXED.errors[code] : '';
}

// ------------------------------------------------------------------ 모의 데이터(QA 전용)
export function mockSnapshot(kind = 'unknown') {
  const S = SUPPORT.sections;
  const pc = [
    { id: 'pc-av', status: 'ok', title: S.pc.antivirus, detail: 'Microsoft Defender Antivirus', kindKey: 'antivirus' },
    { id: 'pc-fw', status: 'ok', title: S.pc.firewall, detail: '' },
    { id: 'pc-ext', status: 'ok', title: S.pc.extension, detail: '', kindKey: 'extension', extra: ['Grammar Helper', 'tabs', 'cookies'] },
    { id: 'f-onedrive', status: 'unknown', title: S.pc.download, detail: '', code: 'ONEDRIVE_PLACEHOLDER', name: '2026 사업계획 최종본.pdf' },
    { id: 'f-large', status: 'unknown', title: S.pc.large, detail: '', code: 'SIZE_LIMIT', name: 'setup_x64_full.exe' },
  ];
  const apps = [
    { id: 'mcp-1', status: 'ok', title: S.apps.mcp, detail: 'Claude, Cursor' },
    { id: 'sec-1', status: 'ok', title: S.apps.secret, detail: '' },
    { id: 'cve-1', status: 'ok', title: S.apps.cve, detail: '' },
  ];
  const vault = [
    { id: 'q-1', status: 'danger', title: 'invoice_viewer.js', detail: 'SYNK_Script_Dropper', kindKey: 'vault' },
  ];
  if (kind === 'caution' || kind === 'danger') {
    apps[0] = { id: 'mcp-1', status: 'caution', title: S.apps.mcp, code: 'MCP_RUG_PULL', name: 'filesystem', pendingId: 'p-1', extra: [] };
    apps.push({ id: 'py-1', status: 'caution', title: S.apps.python, code: 'UNPINNED_DEPENDENCY', name: 'requirements.txt' });
    apps.push({ id: 'cve-2', status: 'caution', title: S.apps.cve, code: 'SEVERITY_UNSPECIFIED', name: 'golang.org/x/net' });
  }
  if (kind === 'danger') {
    apps[1] = { id: 'sec-1', status: 'danger', title: S.apps.secret, name: '.env', kindKey: 'secret', extra: ['.env 3행', 'sk-pr••••9a'] };
    pc.push({ id: 'f-bad', status: 'danger', title: S.pc.download, name: 'free_coupon.hta', kindKey: 'threat', detail: 'SYNK_HTA_Downloader' });
    pc[0] = { ...pc[0], status: 'caution' };
  }
  if (kind === 'safe') {
    for (const r of pc) if (r.status === 'unknown') r.dismissed = true;
  }
  return {
    tray: 'on',
    fallback: false,
    integrityFailed: false,
    bundleStale: false,
    rulesDate: '2026-12-09',
    dbDate: '2026-12-08',
    rows: { pc, apps, vault },
    clipboard: { ttlMinutes: 15 },
    quarantine: { count: vault.length, otherCount: 0 },
  };
}

/** 모의 invoke: QA 화면에서 단추가 실제로 동작하는 모양만 보여 준다(외부 연결 없음). */
export function createMockApi(kind) {
  let snap = mockSnapshot(kind);
  let seq = 0;
  const pool = new Map();
  const listeners = new Map();
  return {
    mock: true,
    /* QA 전용: 알림을 흉내 낸다 */
    emit(channel, payload) { for (const fn of listeners.get(channel) || []) fn(payload); },
    async invoke(channel, args = {}) {
      if (!REQUEST_CHANNELS.includes(channel) && !AUX_CHANNELS.includes(channel)) return { ok: false, error: 'UNKNOWN_CHANNEL' };
      switch (channel) {
        case 'synk:shield-snapshot': return { ok: true, ...structuredClone(snap) };
        case 'synk:shield-pii-mask': {
          const nonce = 'qa' + (++seq);
          let n = 0;
          const masked = String(args.text ?? '').replace(/0\d{1,2}-\d{3,4}-\d{4}|[\w.+-]+@[\w-]+\.[\w.]+|\d{6}-[1-8]\d{6}/g, (m) => {
            const token = `⟪PII_${nonce}:가림:${++n}⟫`;
            pool.set(token, m);
            return token;
          });
          return { ok: true, masked, handle: nonce, found: n };
        }
        case 'synk:shield-pii-unmask': {
          if (args.extendTtl) { snap.clipboard.ttlMinutes = 30; return { ok: true, extended: true }; }
          let restoredCount = 0;
          const text = String(args.text ?? '').replace(/⟪PII_[a-z0-9]+:[^:⟫]+:\d+⟫/g, (t) => (pool.has(t) ? (restoredCount++, pool.get(t)) : t));
          return { ok: true, text, restoredCount };
        }
        case 'synk:shield-pii-clear': pool.clear(); return { ok: true };
        case 'synk:shield-config-and-bundles':
          if (args.action === 'update-bundles') return { ok: true, code: 'ALREADY_UP_TO_DATE' };
          if (args.action === 'dismiss-finding') {
            for (const r of snap.rows.pc.concat(snap.rows.apps)) if (r.id === args.findingId) r.dismissed = true;
          }
          return { ok: true };
        case 'synk:shield-quarantine-act':
          if (args.action === 'restore' || args.action === 'delete') {
            snap.rows.vault = snap.rows.vault.filter((r) => r.id !== args.targetId);
            snap.quarantine.count = snap.rows.vault.length;
          }
          return { ok: true };
        case 'synk:shield-scan-path':
          return args.action === 'pick' ? { ok: true, pickId: 'pick-' + (++seq) } : { ok: true, scanId: 'scan-' + (++seq) };
        case 'synk:shield-open-windows-security':
          return { ok: false, error: 'UNSUPPORTED_ON_PLATFORM' };
        default:
          return { ok: true };
      }
    },
    on(channel, fn) {
      if (!ALERT_CHANNELS.includes(channel) || typeof fn !== 'function') return () => {};
      listeners.set(channel, [...(listeners.get(channel) || []), fn]);
      return () => listeners.set(channel, (listeners.get(channel) || []).filter((x) => x !== fn));
    },
  };
}

/** preload가 없고 ?mock=도 없을 때: 모든 호출이 닫힌 실패한다. */
export function createClosedApi() {
  return {
    closed: true,
    async invoke() { return { ok: false, error: 'EGRESS_GUARD_DOWN' }; },
    on() { return () => {}; },
  };
}

const str = (v) => (typeof v === 'string' ? v : '');
const HOST_TITLES = () => ({ antivirus: SUPPORT.sections.pc.antivirus, 'browser-extension': SUPPORT.sections.pc.extension, firewall: SUPPORT.sections.pc.firewall });

/** 골라 검사 결과에 제목이 없을 때 쓰는 이름표(종류 먼저, 없으면 탭). 호스트 점검 행은 제 이름이 있으므로 쓰지 않는다. */
function defaultTitle(r, tab) {
  const S = SUPPORT.sections;
  if (r.kindKey === 'secret') return S.apps.secret;
  if (r.kindKey === 'threat') return S.pc.download;
  if (r.findingId == null) return '';
  if (r.code === 'UNPINNED_DEPENDENCY') return S.apps.python;
  return tab === 'apps' ? S.apps.cve : tab === 'pc' ? S.pc.download : '';
}
/** 펼칠 내용: 목록이 없으면 비밀키 결과의 줄 번호와 가린 미리보기를 한 줄로 옮긴다. */
function extraOf(r) {
  // 몇 개만 남기고 자르지 않는다. 승인 전에 바뀐 도구를 빠짐없이 보여야 한다(UI-CA2)
  const extra = Array.isArray(r.extra) ? r.extra.filter((x) => typeof x === 'string') : [];
  if (extra.length) return extra;
  const where = Number.isFinite(r.line) ? `${r.line}${SUPPORT.lineUnit} ${str(r.preview)}`.trim() : str(r.preview);
  return where ? [where] : [];
}

/** preload가 준 스냅숏(모의 rows 모양 또는 브리지 모양)을 화면 모양으로 고른다. 모르는 칸은 버린다. */
export function normalizeSnapshot(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  // 원본에 유효한 탭이 있으면 그대로 둔다(A2 · CA4)
  const tabOf = (r, tab) => (ROW_TABS.includes(r.tab) ? r.tab : tab);
  const rowsOf = (list, tab) => (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object').map((r) => ({
    id: String(r.id ?? r.findingId ?? r.targetId ?? ''),
    status: STATUSES.has(r.status) ? r.status : 'unknown',
    title: str(r.title) || defaultTitle(r, tabOf(r, tab)),
    detail: str(r.detail) || (Array.isArray(r.rules) ? r.rules.filter((x) => typeof x === 'string' && x).join(', ') : str(r.rules)),
    name: str(r.name),
    code: str(r.code),
    kindKey: str(r.kindKey),
    pendingId: str(r.pendingId),
    extra: extraOf(r),
    dismissed: r.dismissed === true,
    // 호스트가 준 id가 있는 항목만 「확인함」으로 닫을 수 있다. 화면이 지어낸 행에는 단추를 두지 않는다
    closable: r.closable !== false && String(r.id ?? r.findingId ?? '') !== '',
    tab: tabOf(r, tab),
  }));
  const rows = s.rows && typeof s.rows === 'object' ? s.rows : {};
  const byTab = { pc: rowsOf(rows.pc, 'pc'), apps: rowsOf(rows.apps, 'apps'), vault: rowsOf(rows.vault, 'vault') };
  const put = (list) => { for (const r of list) byTab[ROW_TABS.includes(r.tab) ? r.tab : 'pc'].push(r); };
  if (Array.isArray(s.findings)) put(rowsOf(s.findings, 'pc'));
  // 브리지 스냅숏 모양
  const titles = HOST_TITLES();
  if (Array.isArray(s.host?.items)) {
    put(rowsOf(s.host.items.map((i, k) => ({
      // 호스트가 준 id · 확인함 · 펼칠 내용(권한 목록)을 지켜야 권한 설정 확인 단추와 확인함이 동작한다(UI-A2 · CA14)
      id: str(i?.id) || `host-${k}`, closable: !!str(i?.id), status: i?.status, title: titles[i?.kind] || str(i?.name), name: titles[i?.kind] ? str(i?.name) : '', code: str(i?.code),
      kindKey: i?.kind === 'antivirus' ? 'antivirus' : i?.kind === 'browser-extension' ? 'extension' : '',
      dismissed: i?.dismissed === true, extra: i?.extra, detail: i?.detail,
    })), 'pc'));
  }
  if (Array.isArray(s.pendingPins)) {
    put(rowsOf(s.pendingPins.map((p) => ({
      id: str(p?.pendingId), status: 'caution', title: SUPPORT.sections.apps.mcp, name: str(p?.server), code: 'MCP_RUG_PULL', pendingId: str(p?.pendingId),
      extra: [...(Array.isArray(p?.diff?.changed) ? p.diff.changed : []), ...(Array.isArray(p?.diff?.added) ? p.diff.added : [])],
    })), 'apps'));
  }
  if (s.mcpTampered === true) put(rowsOf([{ id: 'mcp-tampered', closable: false, status: 'caution', title: SUPPORT.sections.apps.mcp, code: 'MCP_PIN_TAMPERED' }], 'apps'));
  if (Array.isArray(s.vault?.items) && !Array.isArray(rows.vault)) {
    put(rowsOf(s.vault.items.map((it) => ({ id: str(it?.id), status: 'danger', title: str(it?.name), detail: str(it?.rule), kindKey: 'vault' })), 'vault'));
  }
  const issues = (Array.isArray(s.issues) ? s.issues : []).filter((x) => x && typeof x === 'object').map((x) => ({ status: STATUSES.has(x.status) ? x.status : 'unknown', code: str(x.code), area: str(x.area) }));
  for (const x of issues) {
    put(rowsOf([{ id: `issue-${x.area}`, closable: false, status: x.status, title: x.area === 'vault' ? FIXED.tabs.vault : x.area === 'bundle-osv-index' ? SUPPORT.sections.apps.cve : x.area === 'bundle-yara-core' ? SUPPORT.sections.pc.download : SUPPORT.sections.apps.mcp, code: x.code }], x.area === 'vault' ? 'vault' : 'apps'));
  }
  const integrityFailed = s.integrityFailed === true || s.engine?.mode === 'down';
  // 호스트 신호가 있는데 모르는 값이면 초록이 아니라 확인하지 못함으로 본다(UI-A6 · CA5)
  const level = s.signal?.level;
  const hostSignal = level == null ? null : !SIGNALS.includes(level) ? 'unknown' : level !== 'safe' ? level : null;
  // 금고 조회 실패면 격리 수는 모름(null)이다. 0건으로 채우지 않는다(UI-A4 · CA4)
  const vaultUnknown = s.vault?.count === null || issues.some((x) => x.area === 'vault');
  const ttlMs = Number.isFinite(s.clipboardTtlMs) && s.clipboardTtlMs > 0 ? Math.ceil(s.clipboardTtlMs / 60000) : null;
  return {
    loaded: s.ok === true,
    tray: s.ok !== true || s.tray === 'off' || s.protection?.on === false || integrityFailed ? 'off' : 'on',
    fallback: s.fallback === true || s.engine?.mode === 'fallback',
    integrityFailed,
    bundleStale: s.bundleStale === true,
    hostSignal,
    // 브리지는 적용 중인 번들의 판(날짜)으로 준다
    rulesDate: str(s.rulesDate) || str(s.bundles?.['yara-core']?.version),
    dbDate: str(s.dbDate) || str(s.bundles?.['osv-index']?.version),
    rows: byTab,
    issues,
    ttlMinutes: Number.isFinite(s.clipboard?.ttlMinutes) ? s.clipboard.ttlMinutes : ttlMs,
    quarantineCount: vaultUnknown ? null : Number.isFinite(s.quarantine?.count) ? s.quarantine.count : Number.isFinite(s.vault?.count) ? s.vault.count : byTab.vault.filter((r) => r.kindKey === 'vault').length,
    otherCount: Number.isFinite(s.quarantine?.otherCount) ? s.quarantine.otherCount : Number.isFinite(s.vault?.otherCompartments) ? s.vault.otherCompartments : 0,
  };
}

/** 신호등 집계 대상: 검사 결과 행(PC 보안, 앱과 AI 도구)과 조회 실패. 격리 금고 안 파일은 이미 묶여 있어 빼낸다. */
export function signalItems(model) {
  return [...model.rows.pc, ...model.rows.apps, ...(model.issues || [])].map((r) => ({ status: r.status, dismissed: r.dismissed === true }));
}

// ------------------------------------------------------------------ DOM 도구(textContent 전용)
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = String(v);
    else if (k === 'className') node.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

// ------------------------------------------------------------------ 화면
const TAB_KEYS = ['pc', 'apps', 'privacy', 'vault'];

function boot() {
  const root = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const hasBridge = !!(window.synkShield && typeof window.synkShield.invoke === 'function');
  // preload가 없으면 ?mock=이 명시된 QA · 미리보기에서만 모의 데이터를 쓴다(CA3)
  const api = hasBridge ? window.synkShield : params.has('mock') ? createMockApi(params.get('mock') || 'unknown') : createClosedApi();
  const closed = api.closed === true;
  if (api.mock === true) window.synkShieldMock = api;

  const emptyModel = () => ({ ...normalizeSnapshot({}), integrityFailed: closed });
  const state = {
    tab: TAB_KEYS.includes(params.get('tab')) ? params.get('tab') : 'pc',
    model: emptyModel(),
    open: new Set(),
    toast: '',
    preview: { input: '', output: '', handle: '' },
    busy: false,
    piiBusy: false,
    composing: false,
    // 가명 미리보기 세대 번호: 비우기 · 계정 바뀜마다 올려 늦게 온 응답을 버린다(UI-A3 · CA15)
    piiSeq: 0,
  };

  // 화면 틀(한 번만 만든다). 알림 영역(aria-live)과 입력창은 다시 그릴 때도 같은 노드를 쓴다.
  const headerSlot = el('div', { className: 'slot' });
  const heroSlot = el('div', { className: 'slot' });
  const signalWrap = el('div', { className: 'wrap' });
  const signalSection = el('section', { className: 'signal wh', 'aria-live': 'polite' }, signalWrap);
  const tabsSlot = el('div', { className: 'slot' });
  const noticeSlot = el('div', { className: 'slot' });
  const toastEl = el('p', { className: 'toast', role: 'status', 'aria-live': 'polite' });
  const panelSlot = el('div', { className: 'slot' });
  const stageWrap = el('div', { className: 'wrap', id: 'panel', role: 'tabpanel' }, [noticeSlot, toastEl, panelSlot]);
  const stageEl = el('main', { className: 'stage wh' }, stageWrap);
  const footerSlot = el('div', { className: 'slot' });
  root.replaceChildren(headerSlot, heroSlot, signalSection, tabsSlot, stageEl, footerSlot);

  const piiInput = el('textarea', {
    id: 'pii-input', 'aria-label': SUPPORT.previewInput, spellcheck: 'false',
    on: {
      input: (e) => { state.preview.input = e.target.value; },
      compositionstart: () => { state.composing = true; },
      compositionend: (e) => { state.composing = false; state.preview.input = e.target.value; },
    },
  });
  const piiOutput = el('output', { id: 'pii-output', 'aria-label': SUPPORT.previewOutput, 'aria-live': 'polite' });
  const typing = () => state.composing || document.activeElement === piiInput;
  // 입력창 · 결과 · 화면 기록을 함께 비우고 세대를 올린다(진행 중이던 가림 · 되살리기 응답은 버려진다)
  const wipePreview = () => {
    state.piiSeq = (state.piiSeq || 0) + 1;
    state.preview = { input: '', output: '', handle: '' };
    piiInput.value = '';
    piiOutput.textContent = '';
  };

  const call = async (channel, args) => {
    try {
      const res = await api.invoke(channel, args);
      if (!res || typeof res !== 'object') { state.toast = FIXED.summaryUnknown; return { ok: false, error: 'NO_RESPONSE' }; }
      if (res.ok === false) state.toast = messageFor(res.error);
      else if (typeof res.code === 'string') state.toast = knownMessage(res.code);
      return res;
    } catch {
      state.toast = FIXED.summaryUnknown;
      return { ok: false, error: 'INVOKE_FAILED' };
    }
  };
  // 가명 기록이 남아 있는 동안 1분마다 스냅숏을 다시 받아 남은 시간을 맞춘다. 화면을 닫으면 멈춘다
  let ttlTimer = null;
  let hidden = false;
  const stopTtl = () => { clearTimeout(ttlTimer); ttlTimer = null; };
  const armTtl = () => {
    stopTtl();
    if (hidden || !(state.model.ttlMinutes > 0)) return;
    ttlTimer = setTimeout(refresh, 60000);
    ttlTimer?.unref?.(); // Node 시험에서 프로세스를 붙잡지 않는다(브라우저에서는 숫자라 건너뛴다)
  };
  const refresh = async () => {
    let snap;
    try { snap = await api.invoke('synk:shield-snapshot', {}); } catch { snap = null; }
    if (snap && snap.ok === true) state.model = normalizeSnapshot(snap);
    else {
      // 스냅숏 실패: 이전 초록을 그대로 두지 않고 확인하지 못함(또는 무결성 실패)으로 내린다
      state.model = { ...emptyModel(), integrityFailed: closed || snap?.integrityFailed === true || snap?.error === 'EGRESS_GUARD_DOWN' };
    }
    armTtl();
    render();
  };
  const act = (channel, args, after) => async () => {
    if (state.busy) return;
    state.busy = true;
    state.toast = '';
    try {
      const res = await call(channel, args);
      if (after) await after(res);
    } finally {
      state.busy = false;
    }
    await refresh();
  };
  const confirmed = (message) => { try { return window.confirm(message) === true; } catch { return false; } };

  const btn = (label, onClick, { key, ghost = false, sm = false, disabled = false, expanded } = {}) => el('button', {
    type: 'button', className: `btn${ghost ? ' ghost' : ''}${sm ? ' sm' : ''}`, text: label, disabled,
    dataset: key ? { focusKey: key } : undefined, 'aria-expanded': expanded === undefined ? null : expanded ? 'true' : 'false',
    on: { click: onClick },
  });

  function header(m) {
    return el('header', { className: 'top dk' }, el('div', { className: 'wrap' }, [
      el('div', { className: 'brand' }, [
        el('img', { className: 'brand-logo', src: './assets/brand/synk-master-white.svg', alt: 'SYNK' }),
        el('span', { className: 'brand-rule', 'aria-hidden': 'true' }),
        el('span', { className: 'brand-room', text: FIXED.roomTitle }),
        el('span', { className: 'brand-sub', text: FIXED.roomSubtitle }),
      ]),
      el('div', { className: `tray${m.tray === 'off' ? ' is-off' : ''}`, role: 'status' }, [
        el('span', { className: 'tray-mark', 'aria-hidden': 'true' }),
        el('span', { text: m.tray === 'off' ? FIXED.tray.off : FIXED.tray.on }),
      ]),
    ]));
  }

  function hero() {
    const t = FIXED.heroTitle;
    const cut = t.indexOf('한곳에서');
    return el('section', { className: 'hero dk' }, el('div', { className: 'wrap hero-grid' }, [
      el('div', {}, [
        el('span', { className: 'kick', text: FIXED.roomSubtitle }),
        el('h1', { className: 'title' }, [
          el('span', { className: 'l1', text: cut > 0 ? t.slice(0, cut).trim() : t }),
          cut > 0 ? el('span', { className: 'l2', text: t.slice(cut) }) : null,
        ]),
        el('p', { className: 'subtitle', text: FIXED.heroSub }),
      ]),
      el('div', { className: 'hero-actions' }, [
        btn(FIXED.buttons.checkNow, act('synk:shield-scan-host', { includeBrowserExt: true }), { key: 'hero-check' }),
        // 파일이나 폴더 아무것이나 고른다(복원용 폴더 고르기 kind: 'dir'과 구분)
        btn(FIXED.buttons.pickScan, act('synk:shield-scan-path', { action: 'pick', kind: 'any' }, async (res) => {
          if (res && typeof res.pickId === 'string') await call('synk:shield-scan-path', { action: 'start', pickId: res.pickId, mode: 'all' });
        }), { key: 'hero-pick', ghost: true }),
      ]),
    ]));
  }

  function updateSignal(m) {
    const signal = displaySignal(m);
    // 무결성 실패 안내는 무대 알림(role=alert) 한 곳에서만 말한다
    const summary = m.integrityFailed ? ''
      : signal === 'unknown' ? FIXED.summaryUnknown
        : m.bundleStale && signal === 'caution' ? FIXED.errors.BUNDLE_STALE : '';
    signalSection.dataset.signal = signal;
    signalWrap.replaceChildren(...[
      el('div', { className: 'signal-badge' }, [
        el('span', { className: 'mark', dataset: { signal }, 'aria-hidden': 'true' }),
        el('span', { text: badgeForSignal(signal) }),
      ]),
      summary ? el('p', { className: 'signal-summary', text: summary }) : null,
      m.fallback ? el('span', { className: 'signal-note', text: FIXED.notices.fallback }) : null,
    ].filter(Boolean));
  }

  function selectTab(key) {
    state.tab = key;
    state.toast = '';
    render();
    document.getElementById(`tab-${key}`)?.focus();
  }

  function tabs() {
    const list = el('div', { className: 'tablist', role: 'tablist', 'aria-label': FIXED.roomTitle });
    TAB_KEYS.forEach((key, i) => {
      list.append(el('button', {
        type: 'button', className: 'tab', role: 'tab', id: `tab-${key}`, 'aria-controls': 'panel',
        'aria-selected': state.tab === key ? 'true' : 'false', tabindex: state.tab === key ? '0' : '-1',
        text: FIXED.tabs[key],
        on: {
          click: () => selectTab(key),
          keydown: (e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            selectTab(TAB_KEYS[(i + (e.key === 'ArrowRight' ? 1 : TAB_KEYS.length - 1)) % TAB_KEYS.length]);
          },
        },
      }));
    });
    return el('nav', { className: 'tabs wh' }, el('div', { className: 'wrap' }, list));
  }

  function rowActions(r) {
    const B = FIXED.buttons;
    const k = (s) => `row-${r.tab}-${r.id}-${s}`;
    const isOpen = state.open.has(r.id);
    const toggle = () => { isOpen ? state.open.delete(r.id) : state.open.add(r.id); render(); };
    const who = r.title || r.name;
    const out = [];
    if (r.tab === 'vault') {
      if (r.kindKey !== 'vault') return out;
      out.push(btn(B.restore, async () => {
        if (!confirmed(`${who}\n${B.restore}`)) return;
        await act('synk:shield-quarantine-act', { action: 'restore', targetId: r.id })();
      }, { key: k('restore'), sm: true }));
      out.push(btn(B.restoreRename, async () => {
        if (!confirmed(`${who}\n${B.restoreRename}`)) return;
        await act('synk:shield-quarantine-act', { action: 'restore', targetId: r.id, conflictMode: 'rename-copy' })();
      }, { key: k('rename'), sm: true, ghost: true }));
      out.push(btn(B.restorePick, act('synk:shield-scan-path', { action: 'pick', kind: 'dir' }, async (res) => {
        if (res && typeof res.pickId === 'string' && confirmed(`${who}\n${B.restorePick}`)) await call('synk:shield-quarantine-act', { action: 'restore', targetId: r.id, pickId: res.pickId });
      }), { key: k('pick'), sm: true, ghost: true }));
      out.push(btn(B.deleteForever, async () => {
        if (!confirmed(`${who}\n${B.deleteForever}`)) return;
        await act('synk:shield-quarantine-act', { action: 'delete', targetId: r.id })();
      }, { key: k('delete'), sm: true, ghost: true }));
      return out;
    }
    if (r.kindKey === 'threat' && r.status === 'danger') out.push(btn(B.quarantine, act('synk:shield-quarantine-act', { action: 'quarantine', targetId: r.id }), { key: k('quarantine'), sm: true }));
    // 펼칠 내용(extra)이 없으면 죽은 단추를 두지 않는다(A3)
    if (r.kindKey === 'secret' && r.status !== 'ok' && r.extra.length) out.push(btn(B.openSecretSpot, toggle, { key: k('secret'), sm: true, ghost: true, expanded: isOpen }));
    if (r.kindKey === 'extension' && r.extra.length) out.push(btn(B.checkPermissions, toggle, { key: k('perm'), sm: true, ghost: true, expanded: isOpen }));
    if (r.kindKey === 'antivirus' && r.status !== 'ok') out.push(btn(B.openWindowsSecurity, act('synk:shield-open-windows-security', {}), { key: k('winsec'), sm: true, ghost: true }));
    if (r.code === 'MCP_RUG_PULL' && r.pendingId) out.push(btn(B.reviewChanges, toggle, { key: k('review'), sm: true, ghost: true, expanded: isOpen }));
    if (r.status === 'unknown' && !r.dismissed && r.closable) out.push(btn(B.acknowledge, act('synk:shield-config-and-bundles', { action: 'dismiss-finding', findingId: r.id }), { key: k('ack'), sm: true, ghost: true }));
    return out;
  }

  function rowView(r) {
    const detail = (r.code ? knownMessage(r.code) : '') || r.detail || (r.code && r.status === 'unknown' ? FIXED.summaryUnknown : '');
    const body = [el('p', { className: 'row-title' }, [document.createTextNode(r.title), r.name ? el('span', { className: 'row-name', text: r.name }) : null]), detail ? el('p', { className: 'row-detail', text: detail }) : null];
    // extra가 비어 있어도 펼침 본문(특히 MCP_RUG_PULL 승인)은 그린다(A3 · CA5)
    if (state.open.has(r.id)) {
      // 펼친 목록은 전부 보인다. 12개가 넘으면 전체 개수를 먼저 밝힌다(UI-CA2)
      if (r.extra.length > 12) body.push(el('p', { className: 'row-detail row-extra-count', text: `${r.extra.length}${SUPPORT.countUnit}` }));
      if (r.extra.length) body.push(el('p', { className: 'row-detail', dataset: { extraCount: String(r.extra.length) }, text: r.extra.join(', ') }));
      if (r.code === 'MCP_RUG_PULL' && r.pendingId) {
        body.push(el('div', { className: 'row-actions is-inline' }, btn(FIXED.buttons.acknowledge, async () => {
          // 변경된 도구 실행을 승인한다는 점을 먼저 분명히 알린다(CA15)
          if (!confirmed(`${FIXED.notices.rugPull}\n${FIXED.notices.mcpSharedConfirm}`)) return;
          await act('synk:shield-approve-mcp-pin', { pendingId: r.pendingId, decision: 'approve' })();
        }, { key: `row-${r.tab}-${r.id}-approve`, sm: true })));
      }
    }
    return el('li', { className: `row${r.dismissed ? ' is-dismissed' : ''}`, dataset: { status: r.status } }, [
      el('div', { className: 'row-status' }, [
        el('span', { className: 'mark sm', dataset: { status: r.status }, 'aria-hidden': 'true' }),
        el('span', { text: badgeForStatus(r.status) }),
      ]),
      el('div', { className: 'row-body' }, body),
      el('div', { className: 'row-actions' }, rowActions(r)),
    ]);
  }

  function rowsList(list, emptyText) {
    if (!list.length) return emptyText ? el('p', { className: 'empty', text: emptyText }) : null;
    return el('ul', { className: 'rows' }, list.map(rowView));
  }

  function panelPc(m) {
    return [
      el('div', { className: 'panel-head' }, [
        el('h2', { className: 'panel-title', text: FIXED.tabs.pc }),
        el('div', { className: 'panel-actions' }, [
          btn(FIXED.buttons.checkNow, act('synk:shield-scan-host', { includeBrowserExt: true }), { key: 'pc-check', sm: true }),
          btn(FIXED.buttons.updateRules, act('synk:shield-config-and-bundles', { action: 'update-bundles', bundleIds: ['yara-core', 'osv-index'] }), { key: 'pc-update', sm: true, ghost: true }),
        ]),
      ]),
      rowsList(m.rows.pc),
    ];
  }

  function panelApps(m) {
    return [
      el('div', { className: 'panel-head' }, [
        el('h2', { className: 'panel-title', text: FIXED.tabs.apps }),
        el('div', { className: 'panel-actions' }, [
          btn(FIXED.buttons.mcpProtectOn, async () => {
            if (!confirmed(FIXED.notices.mcpSharedConfirm)) return;
            await act('synk:shield-scan-mcp', { action: 'wrap' })();
          }, { key: 'apps-wrap', sm: true }),
          btn(FIXED.buttons.restoreAllConfig, async () => {
            if (!confirmed(`${FIXED.buttons.restoreAllConfig}\n${FIXED.notices.mcpSharedConfirm}`)) return;
            await act('synk:shield-scan-mcp', { action: 'restore-all' })();
          }, { key: 'apps-restore-all', sm: true, ghost: true }),
          btn(FIXED.buttons.resetPins, async () => {
            if (!confirmed(FIXED.notices.mcpSharedConfirm)) return;
            await act('synk:shield-scan-mcp', { action: 'reset-pins' })();
          }, { key: 'apps-reset', sm: true, ghost: true }),
        ]),
      ]),
      rowsList(m.rows.apps),
    ];
  }

  function panelPrivacy(m) {
    const B = FIXED.buttons;
    if (piiInput.value !== state.preview.input) piiInput.value = state.preview.input;
    piiOutput.textContent = state.preview.output;
    return [
      el('div', { className: 'panel-head' }, el('h2', { className: 'panel-title', text: FIXED.tabs.privacy })),
      m.fallback ? el('p', { className: 'notice', text: FIXED.notices.fallback }) : null,
      el('div', { className: 'preview' }, [
        el('div', { className: 'pane' }, [el('label', { className: 'pane-label', for: 'pii-input', text: SUPPORT.previewInput }), piiInput]),
        el('div', { className: 'pane' }, [el('span', { className: 'pane-label', text: SUPPORT.previewOutput }), piiOutput]),
      ]),
      el('div', { className: 'preview-bar' }, [
        btn(B.maskPaste, async () => {
          if (state.piiBusy) return;
          state.piiBusy = true;
          state.toast = '';
          const seq = state.piiSeq;
          try {
            const res = await call('synk:shield-pii-mask', { text: String(state.preview.input).slice(0, 200000), mode: 'preview' });
            // 기다리는 동안 비우기 · 계정 바뀜이 있었으면 결과를 버린다
            if (seq === state.piiSeq && res && typeof res.masked === 'string') { state.preview.output = res.masked; state.preview.handle = typeof res.handle === 'string' ? res.handle : ''; }
          } finally { state.piiBusy = false; }
          render();
          // 방금 생긴 가명 기록의 남은 시간을 바로 보인다
          if (seq === state.piiSeq) await refresh();
        }, { key: 'pii-mask', sm: true }),
        btn(B.unmask, async () => {
          if (state.piiBusy) return;
          state.piiBusy = true;
          state.toast = '';
          const seq = state.piiSeq;
          try {
            const res = await call('synk:shield-pii-unmask', { text: state.preview.output, handle: state.preview.handle || undefined });
            // 기다리는 동안 비우기 · 계정 바뀜이 있었으면 되살린 원문을 다시 띄우지 않는다
            if (seq === state.piiSeq && res && typeof res.text === 'string') state.preview.output = res.text;
          } finally { state.piiBusy = false; }
          render();
          if (seq === state.piiSeq) await refresh();
        }, { key: 'pii-unmask', sm: true, ghost: true, disabled: !state.preview.output }),
        btn(B.extendTtl, act('synk:shield-pii-unmask', { handle: state.preview.handle || undefined, extendTtl: true }), { key: 'pii-extend', sm: true, ghost: true }),
        m.ttlMinutes != null ? el('span', { className: 'ttl', text: `${SUPPORT.clipboardTtl} ${m.ttlMinutes}${SUPPORT.minutes}` }) : null,
      ]),
      el('ul', { className: 'facts' }, [
        el('li', { text: FIXED.clipboard.passwordManager }),
        el('li', { text: FIXED.clipboard.osHistory }),
      ]),
    ];
  }

  function panelVault(m) {
    return [
      el('div', { className: 'panel-head' }, [
        el('h2', { className: 'panel-title', text: FIXED.tabs.vault }),
        el('span', { className: 'ttl', text: `${SUPPORT.quarantineCount} ${m.quarantineCount == null ? FIXED.badges.unknown : `${m.quarantineCount}${SUPPORT.countUnit}`}${m.otherCount ? `, ${SUPPORT.otherCompartment} ${m.otherCount}${SUPPORT.countUnit}` : ''}` }),
      ]),
      rowsList(m.rows.vault, SUPPORT.sections.vault.empty),
    ];
  }

  function footer(m) {
    return el('footer', { className: 'foot dk' }, el('div', { className: 'wrap' }, [
      el('p', { className: 'foot-line', text: FIXED.privacyLine }),
      el('div', { className: 'foot-meta' }, [
        // 날짜를 모르면 값 없는 이름표를 남기지 않는다
        m.rulesDate ? el('span', {}, [document.createTextNode(SUPPORT.rulesDate), el('b', { text: m.rulesDate })]) : null,
        m.dbDate ? el('span', {}, [document.createTextNode(SUPPORT.dbDate), el('b', { text: m.dbDate })]) : null,
        el('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener noreferrer', text: SUPPORT.ccBy }),
      ]),
      // 다른 작업이 돌고 있어도 막히지 않고 바로 비운다. 호스트가 비웠다고 답한 뒤에만 화면 기록을 지운다(CA2)
      btn(FIXED.buttons.clearPseudo, async () => {
        // 누르는 순간 세대를 올려 진행 중인 가림 · 되살리기 응답이 나중에 화면에 닿지 않게 한다
        state.piiSeq = (state.piiSeq || 0) + 1;
        const res = await call('synk:shield-pii-clear', {});
        if (res && res.ok === true) {
          wipePreview();
          state.model = { ...state.model, ttlMinutes: null };
          stopTtl();
          state.toast = '';
        } else if (!state.toast) state.toast = FIXED.summaryUnknown;
        render();
      }, { key: 'foot-clear', sm: true, ghost: true }),
    ]));
  }

  function focusKeyOf(node) {
    if (!node || node === document.body) return null;
    if (node.dataset?.focusKey) return { key: node.dataset.focusKey };
    if (node.id) return { id: node.id };
    return null;
  }
  function restoreFocus(f) {
    if (!f) return;
    const active = document.activeElement;
    if (active && active !== document.body && root.contains(active)) return;
    const target = f.id ? document.getElementById(f.id) : root.querySelector(`[data-focus-key="${CSS.escape(f.key)}"]`);
    target?.focus();
  }

  function render({ force = false } = {}) {
    const m = state.model;
    const focus = focusKeyOf(document.activeElement);
    headerSlot.replaceChildren(header(m));
    heroSlot.replaceChildren(hero());
    updateSignal(m);
    tabsSlot.replaceChildren(tabs());
    noticeSlot.replaceChildren(...[m.integrityFailed ? el('p', { className: 'notice', role: 'alert', text: FIXED.notices.integrity }) : null].filter(Boolean));
    toastEl.textContent = state.toast;
    toastEl.hidden = !state.toast;
    // 입력창에 쓰는 중이거나 한글 조합 중이면 입력창이 든 칸은 그대로 둔다(CA9 · CA10 · A7).
    // 계정이 바뀌어 비울 때(force)는 예외로 즉시 다시 그린다(UI-A1 · CA1)
    if (force || !(state.tab === 'privacy' && typing())) {
      const panel = state.tab === 'apps' ? panelApps(m) : state.tab === 'privacy' ? panelPrivacy(m) : state.tab === 'vault' ? panelVault(m) : panelPc(m);
      panelSlot.replaceChildren(...panel.filter(Boolean));
      stageWrap.setAttribute('aria-labelledby', `tab-${state.tab}`);
    }
    footerSlot.replaceChildren(footer(m));
    restoreFocus(focus);
  }

  if (typeof api.on === 'function') {
    for (const ch of ALERT_CHANNELS) {
      try {
        api.on(ch, (payload) => {
          if (ch === 'synk:shield-alert' && payload && payload.code === 'AUTH_CHANGED') {
            // 입력 중 · 한글 조합 중이어도 이전 계정의 원문을 바로 지운다(UI-A1 · CA1)
            wipePreview();
            state.toast = FIXED.errors.AUTH_CHANGED;
            render({ force: true });
          }
          refresh();
        });
      } catch { /* 알림 연결 실패는 무시 */ }
    }
  }
  // 화면을 닫을 때 렌더러 입력 상태를 비운다(설계 0절)
  window.addEventListener('pagehide', () => { hidden = true; stopTtl(); wipePreview(); });
  // 뒤로 가기 저장본에서 되살아나면 남은 시간을 다시 받는다
  window.addEventListener('pageshow', (e) => { if (e?.persisted) { hidden = false; refresh(); } });

  render();
  refresh();
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
