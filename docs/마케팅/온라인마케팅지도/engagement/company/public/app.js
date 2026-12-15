'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const app = $('#app');
const overlay = $('#overlay');
const METRICS = [
  ['views', '조회수', 'play'], ['likes', '좋아요', 'heart'], ['followers', '팔로워·구독자', 'users'],
  ['shares', '공유', 'share'], ['comments', '댓글', 'chat'], ['saves', '저장', 'bookmark'], ['reach', '도달', 'eye']
];
const PLATFORMS = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  link: '<path d="m10 13 4-4m-5 7-2 2a4.24 4.24 0 0 1-6-6l4-4a4.24 4.24 0 0 1 6 0m2 0 2-2a4.24 4.24 0 0 1 6 6l-4 4a4.24 4.24 0 0 1-6 0"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  settings: '<path d="m10 3-.5 2-2 .8L5.7 5 3 9l1.7 1.3v3.4L3 15l2.7 4 1.8-.8 2 .8.5 2h4l.5-2 2-.8 1.8.8 2.7-4-1.7-1.3v-3.4L21 9l-2.7-4-1.8.8-2-.8-.5-2Z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', refresh: '<path d="M20 7v5h-5M4 17v-5h5M6.1 6.1A8 8 0 0 1 19.6 9M4.4 15a8 8 0 0 0 13.5 2.9"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>', left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="m9 6 9 6-9 6Z"/><rect x="2" y="3" width="20" height="18" rx="5"/>', heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8Z"/>',
  bookmark: '<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  chart: '<path d="M3 3v18h18M6 15l5-5 4 3 6-8"/>', lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>', check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.01"/>', globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M5 16H3V3h13v2"/>',
  external: '<path d="M14 3h7v7m0-7L10 14M10 3H3v18h18v-7"/>', inbox: '<path d="m3 3-2 12v6h22v-6L21 3ZM1 15h6l2 3h6l2-3h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/>',
  megaphone: '<path d="m3 11 15-5v12L3 13v-2Z"/><path d="M8 14v5a2 2 0 0 0 2 2h1"/><path d="M18 9a3 3 0 0 1 0 6"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5v-13Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z"/>',
  presentation: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8M8 10h8"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'
};
const icon = (name, extra = '') => `<svg class="icon ${extra}" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.grid}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const validNumber = value => typeof value === 'number' && Number.isFinite(value);
const numberFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const number = value => validNumber(value) ? numberFormatter.format(value) : '—';
const deltaText = value => validNumber(value) ? (value > 0 ? '+' : '') + number(value) : '—';
const deltaClass = value => !validNumber(value) ? 'none' : value > 0 ? 'positive' : value < 0 ? 'negative' : '';
const delta = (value, suffix = '') => `<span class="delta ${deltaClass(value)}">${deltaText(value)}${suffix}</span>`;
const platformKey = value => String(value || '').toLowerCase();
const platformLabel = value => PLATFORMS[platformKey(value)] || ({threads:'Threads',x:'X',linkedin:'LinkedIn',douyin:'Douyin',vk:'VK',xiaohongshu:'Xiaohongshu'})[platformKey(value)] || value || '채널';
const platformMark = value => { const key = platformKey(value); return `<span class="platform-mark ${escape(key)}" aria-label="${escape(platformLabel(value))}">${({ youtube: 'YT', instagram: 'IG', facebook: 'f', tiktok: 'Tk' })[key] || 'SNS'}</span>`; };
const todayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormatter = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const dateToday = () => todayFormatter.format(new Date());
const shiftDate = (date, offset) => new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const formatDate = date => date ? date.slice(5).replace('-', '.') : '—';
const time = value => { if (!value) return '수집 전'; const d = new Date(value); return Number.isFinite(d.getTime()) ? timeFormatter.format(d) : '—'; };
const safeUrl = value => { try { const u = new URL(value, location.origin); return ['http:', 'https:'].includes(u.protocol) ? u.href : '#'; } catch { return '#'; } };
const state = { workspaceToolsOpen:false, pendingBareLanding:false, workspaceSidebarOpen:false, workspaceSidebarView:'', workspaceMobileMenuOpen:false, user: null, csrf: '', data: null, report: null, tab: 'home', marketingView: 'summary', channelStatus: 'all', scope: 'mine', teamId: '', collectionFilter: 'attention', analysisView: 'daily', range: 'week', start: shiftDate(dateToday(), -6), end: dateToday(), ownerId: '', platform: '', channel: '', channelSearch: '', channelPlatform: '', metric: 'views', chartMode: 'change', error: '', loading: false, authMode: 'login', authToken: '', reportRequest: 0, modalRequest: 0, returnFocus: null, initialized: false };
let toastTimer, pollTimer, hypePollTimer, collectionPollPending=false;
Object.assign(state, {historyRange:'all',historyGroup:'day',historyStart:'',historyEnd:'',historyDate:'',hype:null,hypeScope:'',hypeError:'',hypeRequest:0});
const isAdmin = () => state.user?.role === 'admin';
const canManageTeam = () => ['admin', 'manager'].includes(state.user?.role);
const isViewer = () => state.user?.role === 'viewer';
const roleLabel = role => ({admin:'관리자',manager:'팀장',member:'실무자',viewer:'보기 전용'})[role] || '팀원';
const canEditChannel = channel => !isViewer() && (channel?.canEdit ?? (isAdmin() || channel?.owners?.some(row => row.id === state.user?.id)));
const canConnectChannel = channel => !isViewer() && (channel?.canConnect ?? canEditChannel(channel));
const canManageChannelOwners = channel => !isViewer() && (channel?.canManageOwners ?? isAdmin());
const autoSupported = platform => Object.hasOwn(PLATFORMS, platformKey(platform));
const channelName = channel => channel?.displayName || channel?.handle || channel?.canonicalUrl || '이름 없는 채널';
const busyRuns = () => (state.data?.runs || []).some(run => ['running', 'queued'].includes(run.status));
let renderedTab = '';
const searchIcon = () => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';

async function api(path, body, method = body === undefined ? 'GET' : 'POST', {signal} = {}) {
  signal?.throwIfAborted();
  // Cancelling one read never cancels a shared native session recovery.
  const wait=async pending=>{
    if(!signal)return pending;
    let onAbort;
    try{signal.throwIfAborted();return await Promise.race([pending,new Promise((_,reject)=>{onAbort=()=>reject(signal.reason);signal.addEventListener('abort',onAbort,{once:true});})]);}
    finally{if(onAbort)signal.removeEventListener('abort',onAbort);}
  };
  const authStamp=companyAuthSnapshot();
  const adminWrite=method!=='GET'&&state.tab==='admin'&&isAdmin()&&typeof adminIsTrackedWrite==='function'&&adminIsTrackedWrite(path);
  if(authStamp.userId&&typeof ensureNativeSynkCompanySession==='function'){
    const recovery=ensureNativeSynkCompanySession();if(recovery?.then)await wait(recovery);
    if(!companyAuthCurrent(authStamp))throw companyAuthChanged();
  }
  signal?.throwIfAborted();
  path = demoApiUrl(path,method);
  const response = await fetch(path, { method, ...(signal?{signal}:{}), credentials: 'same-origin', headers: { ...(isDemoMode() && !['/api/me','/api/login','/api/logout','/api/launch'].includes(path.split('?')[0]) ? {'X-Synk-Demo':'1'} : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' && state.csrf ? { 'X-CSRF-Token': state.csrf } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const content = await wait(response.json().catch(() => ({})));
  signal?.throwIfAborted();
  if(!companyAuthCurrent(authStamp))throw companyAuthChanged();
  if (!response.ok) {
    const err = new Error(content.error || '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
    err.status = response.status;
    err.code = typeof content.code === 'string' ? content.code : null;
    err.details = content.details && typeof content.details === 'object' && !Array.isArray(content.details) ? content.details : null;
    if (response.status === 401 && state.user) clearCompanySessionView();
    throw err;
  }
  if(adminWrite&&typeof adminNoteWriteSucceeded==='function')adminNoteWriteSucceeded(authStamp);
  const dataVersion=typeof response.headers?.get==='function'?(response.headers.get('x-synk-data-version')||''):'';
  if(dataVersion&&content&&typeof content==='object'&&typeof apiResponseVersions!=='undefined'&&apiResponseVersions)apiResponseVersions.set(content,dataVersion);
  return content;
}
const apiResponseVersions=typeof WeakMap==='function'?new WeakMap():null;
// Track every identity assignment, including expiry messages from the messenger module.
// A logout followed by the same account still starts a distinct session generation.
let companyAuthGeneration=0;
let pendingInviteRecovery=null;
function clearPendingInviteRecovery(){pendingInviteRecovery=null;}
function setPendingInviteRecovery(entry){pendingInviteRecovery=entry;}
function takePendingInviteRecovery(stamp=companyAuthSnapshot()){const entry=pendingInviteRecovery;pendingInviteRecovery=null;return entry&&companyAuthCurrent(entry.stamp)&&companyAuthCurrent(stamp)?entry:null;}
function inviteResultMarkup({id='',name='',inviteUrl='',code='',localOnly=false}={}){
  return `<div class="invite-result"${id?` data-invite-result-id="${escape(id)}"`:''}><div class="form-success">${escape(name)} 님의 초대 링크를 만들었어요.</div><p class="notice">아래 링크를 그 크루에게 직접 보내 주세요. 링크에서 이름과 비밀번호를 정하면 로그인할 수 있어요.</p>${localOnly ? '<div class="note-box">이 링크는 지금 이 컴퓨터에서만 열려요. 크루 컴퓨터에서 열려면 회사 서버에 연결해야 해요.</div>' : ''}<div class="link-row"><input readonly aria-label="팀원 초대 링크" value="${escape(inviteUrl)}">${button('복사', 'copy', 'copy', '', `data-value="${escape(inviteUrl)}"`)}</div><div class="field"><span>초대 코드</span><div class="link-row"><input readonly aria-label="초대 코드" value="${escape(code)}">${button('복사', 'copy', 'copy', '', `data-value="${escape(code)}"`)}</div></div><p class="tiny muted">3일 동안 한 번 사용해요. 초대한 직원에게만 전달해 주세요. 초대 관리에서 취소할 수 있어요.</p></div>`;
}
for(const key of ['user','csrf']){
  let value=state[key];
  Object.defineProperty(state,key,{enumerable:true,configurable:false,get:()=>value,set(next){
    if(key==='user'?(value?.id||null)!==(next?.id||null):value!==next){companyAuthGeneration++;if(typeof workspaceEntryIdentityChanged==='function')workspaceEntryIdentityChanged();if(typeof rsiHealthAuthChanged==='function')rsiHealthAuthChanged();if(typeof quickDecisionsReset==='function')quickDecisionsReset();if(typeof originBoardReset==='function')originBoardReset();if(typeof opsCockpitReset==='function')opsCockpitReset();clearPendingInviteRecovery();if(key==='user'&&value?.id&&typeof resetWorkroom==='function')resetWorkroom();if(typeof clientDeskReset==='function')clientDeskReset();if(typeof resetAdminWorkspace==='function')resetAdminWorkspace();}
    value=next;
    globalThis.SynkDeviceNotifications?.syncIdentity({userId:state.user?.id||null,csrf:state.csrf||'',generation:companyAuthGeneration});
  }});
}
const companyAuthSnapshot=()=>({generation:companyAuthGeneration,userId:state.user?.id||null});
const companyAuthCurrent=stamp=>Boolean(stamp)&&stamp.generation===companyAuthGeneration&&stamp.userId===(state.user?.id||null);
const companyAuthChanged=()=>Object.assign(new Error('로그인 상태가 바뀌어 이전 요청을 적용하지 않았어요.'),{code:'SESSION_CHANGED'});
function clearCompanySessionView(){
  clearPendingInviteRecovery();
  state.hypeRequest++;state.hype=null;state.workspaceToolsOpen=false;state.workspaceMobileMenuOpen=false;state.pendingBareLanding=false;
  if(typeof resetContentWorkspace==='function')resetContentWorkspace();
  if(typeof resetStudioWorkspace==='function')resetStudioWorkspace();
  if(typeof resetAdminWorkspace==='function')resetAdminWorkspace();
  state.user=null;state.csrf='';state.data=null;state.report=null;closeModal();renderAuth();
}

function notify(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 5000); }
function query(overrides = {}) { const detailed = state.tab === 'analysis'; const values = { start: state.start, end: state.end, scope: state.scope, teamId: state.teamId, ...(detailed ? { ownerId: state.ownerId, platform: state.platform, channel: state.channel } : {}), ...overrides }; return new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value != null)).toString(); }
function scopedChannels() { if (state.scope === 'team' && !state.teamId) return []; return (state.data?.channels || []).filter(row => (!state.teamId || row.teamId === state.teamId) && (state.scope !== 'mine' || row.owners?.some(owner => owner.id === state.user?.id))); }
function scopeLabel() { if (state.scope === 'mine') return '내 담당'; if (state.scope === 'team' || state.teamId) return (state.data?.teams || []).find(team => team.id === state.teamId)?.name || '팀 없음'; return isAdmin() ? '회사 전체' : '볼 수 있는 전체'; }
function reportTabs() { return ['analysis','history'].includes(state.tab) || (state.tab === 'overview' && state.marketingView !== 'channels'); }

function empty(title, text, action = '', compact = false, glyph = 'chart') { return `<div class="empty ${compact ? 'compact' : ''}"><span class="empty-icon">${icon(glyph)}</span><h3>${title}</h3><p>${text}</p>${action}</div>`; }
function button(text, action, glyph = '', classes = '', attrs = '') { return `<button class="btn ${classes}" type="button" data-action="${action}" ${attrs}>${glyph ? icon(glyph) : ''}${text}</button>`; }
function statusBadge(status, connected = false) {
  const statuses = { success: ['수집 완료', 'good'], collected: ['수집 완료', 'good'], ready: ['수집 가능', 'good'], collecting: ['수집 중', 'running'], 'not-connected': ['연결해야 함', 'warn'], interrupted: ['멈춤', 'error'], running: ['수집 중', 'running'], queued: ['곧 수집', 'running'], error: ['수집 실패', 'error'], failed: ['수집 실패', 'error'], partial: ['일부만 수집', 'warn'], needs_connection: ['연결해야 함', 'warn'], 'needs-connection': ['연결해야 함', 'warn'], archived: ['보관됨', ''], skipped: ['수집 건너뜀', ''], pending: ['첫 수집 전', ''] };
  const [label, className] = statuses[status] || (connected ? ['첫 수집 전', ''] : ['연결해야 함', 'warn']);
  return `<span class="status-badge ${className}"><i class="dot"></i>${label}</span>`;
}
function metricCell(metric, mode = 'period') { return `<span class="num">${number(metric?.latest)}</span><span class="subnum">${delta(metric?.[mode]?.delta)}${validNumber(metric?.[mode]?.rate) ? ` <span class="muted">(${deltaText(metric[mode].rate)}%)</span>` : ''}</span>`; }
function metricCoverage(metric) { return `${number(metric?.latestCount ?? 0)} / ${number(metric?.eligible ?? 0)}개 확인`; }
function providerFor(platform) { return (state.data?.oauthProviders || []).find(item => platformKey(item.id) === platformKey(platform)); }
function capabilityFor(platform) { return (state.data?.capabilities || []).find(item => platformKey(item.id) === platformKey(platform)); }
function requirementText(value) { return Array.isArray(value) ? value : value ? [value] : []; }

// Which way this browser last came in ('synk' | 'password') — only decides whether the company password form starts open.
function lastWorkspaceLogin() { try { return localStorage.getItem('synk.workspace.lastLogin') || ''; } catch { return ''; } }
// SYNK ID cannot be used here (not set up, or a browser without the browser flow): the company password row starts open.
function synkLoginUnavailable() { try { const status = synkCompanyStatus; return Boolean(status) && (!status.enabled || (!(typeof getSynkDesktopBridge === 'function' && getSynkDesktopBridge()) && !status.browserEnabled)); } catch { return false; } }
function rememberWorkspaceLogin(kind) { try { if (['synk', 'password'].includes(kind)) localStorage.setItem('synk.workspace.lastLogin', kind); } catch {} }
// A screen that sends people here to sign in names itself with ?after=<key>; only these same-origin paths come back.
const AFTER_LOGIN = { 'pulse-staff': '/pulse-app/?mode=staff' }, AFTER_LOGIN_KEY = 'synk.workspace.after', AFTER_LOGIN_MS = 15 * 60_000;
function rememberAfterLogin() {
  const search = new URLSearchParams(location.search), key = search.get('after');
  if (key === null) return;
  try { if (Object.hasOwn(AFTER_LOGIN, key)) sessionStorage.setItem(AFTER_LOGIN_KEY, JSON.stringify({ key, at: Date.now() })); } catch {}
  search.delete('after'); const rest = search.toString(); history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
}
function afterLoginTarget() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(AFTER_LOGIN_KEY) || 'null');
    if (saved && Object.hasOwn(AFTER_LOGIN, saved.key) && Date.now() - saved.at < AFTER_LOGIN_MS && Date.now() >= saved.at) return AFTER_LOGIN[saved.key];
    sessionStorage.removeItem(AFTER_LOGIN_KEY);
  } catch {}
  return null;
}
function continueAfterLogin() {
  const target = afterLoginTarget();
  if (!target) return false;
  try { sessionStorage.removeItem(AFTER_LOGIN_KEY); } catch {}
  location.replace(target); return true;
}

async function initialize() {
  try {
    if (typeof rememberAfterLogin === 'function') rememberAfterLogin();
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    const requestedView=new URLSearchParams(location.search).get('tab')||params.get('view');
    if(isDemoMode()&&['messenger','home','workroom','handbook','teaching'].includes(requestedView)){location.replace(requestedView==='teaching'?demoTeachingUrl():requestedView==='home'?demoHomeUrl():requestedView==='workroom'?demoWorkroomUrl():requestedView==='handbook'?demoHandbookUrl():demoMessengerUrl());return;}
    state.requestedView=[requestedView,new URLSearchParams(location.search).get('section')||params.get('section')||'',new URLSearchParams(location.search).get('teamId')||params.get('teamId')||undefined,new URLSearchParams(location.search).get('draftId')||params.get('draftId')||undefined];
    selectWorkspaceView(...state.requestedView);
    if(typeof workspaceInboxFromLocation==='function')workspaceInboxFromLocation();
    const launch = params.get('launch');
    if (launch) { history.replaceState(null, '', location.pathname + location.search); await api('/api/launch', { token: launch }); }
    // A reset link opens its own screen before the SYNK and platform entry checks, which would send a platform tab to OAuth or block it.
    const reset = params.get('reset');
    if (reset && !isDemoMode()) { history.replaceState(null, '', location.pathname + location.search); state.authMode = 'reset'; state.authToken = reset; state.resetLink = null; renderAuth(); await inspectResetLink(); return; }
    if(typeof prepareWorkspaceEntryHandoff==='function'&&await prepareWorkspaceEntryHandoff()){renderAuth();return;}
    // A teacher-only account can enter its classroom without company membership.
    // 오프라인 한국어 교육 보관(12-12) 중에는 교사 전용 입장을 열지 않는다. 회사 계정은 아래 일반 입장으로 들어와 수업 화면을 연다.
    if(state.tab==='teaching'&&!isDemoMode()&&!(typeof waEntryArchived==='function'&&waEntryArchived('teaching'))){
      let me=await api('/api/me');
      // Native teacher entry must not expose an old company's cookie identity.
      const native=window.synkDesktop?.teacher?await window.synkDesktop.authStatus():null;
      const companyAllowed=!native||native.signedIn&&native.account?.synk_user_id===me.synkUserId;
      if(native&&companyAllowed&&me.user){const checked=await prepareNativeSynkCompanyEntry();if(checked===false){renderTeachingOnly();return;}me=checked?.me||me;assertSynkPlatformIdentity(me,checked);}
      state.csrf=companyAllowed?me.csrfToken||'':'';state.user=companyAllowed?me.user:null;state.synkUserId=companyAllowed?me.synkUserId||null:null;state.platformUrl=me.platformUrl||null;
      if(!state.user){renderTeachingOnly();state.initialized=true;return;}
      await loadState();state.initialized=true;startPolling();return;
    }
    const synkEntry=!isDemoMode()&&typeof prepareSynkCompanyEntry==='function'?await prepareSynkCompanyEntry():true;
    if(synkEntry===false)return;
    const me = synkEntry?.me||await api('/api/me');
    if(!isDemoMode()&&typeof assertSynkPlatformIdentity==='function')assertSynkPlatformIdentity(me,synkEntry);
    state.csrf = me.csrfToken || '';
    state.user = me.user;
    state.synkUserId = me.synkUserId || null;
    state.platformUrl = me.platformUrl || null;
    state.passwordSet = me.passwordSet === true;
    // Remember the way this browser actually came in (a SYNK session names its SYNK ID; a pressed but unfinished SYNK login records nothing).
    if (state.user && !isDemoMode() && typeof rememberWorkspaceLogin === 'function') rememberWorkspaceLogin(me.synkUserId ? 'synk' : 'password');
    if (state.user && !isDemoMode() && typeof continueAfterLogin === 'function' && continueAfterLogin()) return;
    if (state.user) selectRequestedView();
    if (params.get('invite')) { state.authMode = 'join'; state.authToken = params.get('invite'); history.replaceState(null, '', location.pathname + location.search); }
    else if (me.needsSetup || params.get('setup')) { state.authMode = 'setup'; state.authToken = params.get('setup') || ''; if (params.get('setup')) history.replaceState(null, '', location.pathname + location.search); }
    if (!state.user || state.authMode === 'join') { renderAuth(); return; }
    // A SYNK ID round trip that failed while a company session was already open: say so once; the open session stays.
    if (!isDemoMode() && typeof takeSynkReturnFailure === 'function' && takeSynkReturnFailure()) notify('SYNK ID로 들어오지 못했어요. 지금 들어와 있는 회사 계정은 그대로예요.');
    if (!isDemoMode() && !requestedView && !params.get('invite') && !params.get('setup') && location.search === '' && location.hash === '') state.pendingBareLanding = true;
    await loadState();
    if(reportTabs())await loadReport();
    if(state.tab==='content')await loadContentWorkspace();
    state.initialized = true;
    startPolling();
    const status = new URLSearchParams(location.search);
    if (status.get('connected')) { const purpose=status.get('connectionPurpose'),comments=purpose==='comments',publishing=purpose==='publishing';if(publishing&&typeof snsSimpleFocus==='function')snsSimpleFocus(status.get('connected'));notify(publishing?'게시 권한을 연결했어요. 자동 게시는 아직 꺼져 있어요. 방금 연결한 계정 줄에서 「권한 확인 후 자동 게시 켜기」를 눌러 주세요.':comments?'댓글 권한을 연결했어요. SNS 문의함에서 댓글 수집을 켜 주세요.':'계정을 연결했어요. 첫 수집 결과는 채널 카드에 보여요.');selectWorkspaceView(comments||publishing?'social':'channels',publishing?'accounts':comments?'inbox':'');render(); }
    if (status.get('connectionError')) { notify(status.get('connectionError')); state.tab = 'channels'; render(); }
    if (status.has('connected') || status.has('connectionError')) { const resultUrl=new URL(location.href);if(status.get('connected')&&['comments','publishing'].includes(status.get('connectionPurpose'))){resultUrl.searchParams.set('tab','social');resultUrl.searchParams.set('section',status.get('connectionPurpose')==='publishing'?'accounts':'inbox');}resultUrl.searchParams.delete('connected');resultUrl.searchParams.delete('connectionError');resultUrl.searchParams.delete('connectionPurpose');history.replaceState(null,'',resultUrl.pathname+resultUrl.search+resultUrl.hash); }
  } catch (err) { if(err.code==='SESSION_CHANGED')return; app.classList?.add('boot-shell'); app.innerHTML = `<main class="initial-loading" id="main"><img class="brand-logo" src="/brand-logo.svg" alt="SYNK"><div class="empty"><h3>워크스페이스를 열지 못했어요</h3><p>${escape(err.message)}</p>${button('다시 불러오기', 'reload', 'refresh', 'primary')}</div></main>`;if(typeof renderSynkPlatformEntryRecovery==='function')renderSynkPlatformEntryRecovery(err); }
}
// Team and settings links depend on the role, so the first choice runs before sign-in fails them; choose them again once the user is known.
let legacyReportAssetsPromise=null,legacyReportAssetsState='idle';
// 성과 분석 지연 묶음이 다 왔는지(검수 GB7·GA1): 성장 홈 하나만 보지 않고 묶음의 모든 화면 함수가 준비됐는지 본다.
const LEGACY_REPORT_FUNCTIONS=['growthHomeSection','growthHistoryPage','teamTrendsSection','comparisonChartsSection','weeklySummaryPanel','publicationFlowPanel'];
function legacyReportAssetsReady(){return LEGACY_REPORT_FUNCTIONS.every(name=>typeof globalThis[name]==='function');}
function legacyReportAssetsLoaded(){return legacyReportAssetsState==='loaded'&&legacyReportAssetsReady();}
function legacyReportStyleLoad(href){
  // 지연 CSS도 실패를 잡는다(검수 GA2): 실패한 <link>는 지워서 다시 들어올 때 새로 받는다.
  const existing=document.querySelector(`link[rel="stylesheet"][href="${CSS.escape(href)}"]`);
  if(existing&&existing.dataset.legacyState!=='loading')return Promise.resolve(existing.dataset.legacyState!=='failed');
  if(existing)return new Promise(resolve=>{existing.addEventListener('load',()=>resolve(true),{once:true});existing.addEventListener('error',()=>resolve(false),{once:true});});
  return new Promise(resolve=>{
    const link=document.createElement('link');link.rel='stylesheet';link.href=href;link.dataset.legacyState='loading';
    let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);if(ok)link.dataset.legacyState='loaded';else{link.dataset.legacyState='failed';link.remove();}resolve(ok);};
    const timer=setTimeout(()=>finish(false),20000);
    link.onload=()=>finish(true);link.onerror=()=>finish(false);
    document.head.appendChild(link);
  });
}
function ensureLegacyReportAssets({force=false}={}){
  if(typeof document==='undefined')return Promise.resolve(false);
  if(legacyReportAssetsLoaded())return Promise.resolve(true);
  if(legacyReportAssetsState==='failed'){if(!force)return Promise.resolve(false);legacyReportAssetsState='idle';}
  if(legacyReportAssetsPromise)return legacyReportAssetsPromise;
  const tpl=document.getElementById('legacy-report-assets');
  if(!tpl?.content){legacyReportAssetsState=legacyReportAssetsReady()?'loaded':'failed';return Promise.resolve(legacyReportAssetsState==='loaded');}
  const links=[...tpl.content.querySelectorAll('link[rel="stylesheet"][href]')].map(el=>el.getAttribute('href')).filter(Boolean);
  const scripts=[...tpl.content.querySelectorAll('script[src]')].map(el=>el.getAttribute('src')).filter(Boolean);
  legacyReportAssetsState='loading';
  legacyReportAssetsPromise=(async()=>{
    const styles=Promise.all(links.map(legacyReportStyleLoad));
    let failed=false;
    for(const src of scripts){
      const existing=document.querySelector(`script[src="${CSS.escape(src)}"]`);
      if(existing&&existing.dataset.legacyState!=='loading')continue;
      const ok=await new Promise(resolve=>{
        if(existing){existing.addEventListener('load',()=>resolve(true),{once:true});existing.addEventListener('error',()=>resolve(false),{once:true});return;}
        const s=document.createElement('script');s.src=src;s.dataset.legacyState='loading';s.onload=()=>{s.dataset.legacyState='loaded';resolve(true);};s.onerror=()=>{s.remove();resolve(false);};document.body.appendChild(s);
      });
      if(!ok)failed=true;
    }
    const stylesOk=(await styles).every(Boolean);
    const ready=!failed&&stylesOk&&legacyReportAssetsReady();
    legacyReportAssetsState=ready?'loaded':'failed';
    legacyReportAssetsPromise=null;
    return ready;
  })();
  return legacyReportAssetsPromise;
}
function selectRequestedView() { const requested = state.requestedView; state.requestedView = null; if ((['members','settings','admin','crm','research','ops-health','tips','collected','workflow-board'].includes(requested?.[0])||requested?.[0]==='ops-approvals'||requested?.[0]==='origin-board'||requested?.[0]==='rsi') && state.tab !== requested[0]) selectWorkspaceView(...requested); else if (requested?.[0]==='workroom'&&requested?.[1]==='stories') selectWorkspaceView(...requested); }
async function loadState() {
  // Polling passes {quiet:true}: an unchanged answer keeps the screen as it is, a changed one repaints in the background.
  const quiet=arguments[0]?.quiet===true;
  const authStamp=companyAuthSnapshot();if(!authStamp.userId)throw companyAuthChanged();
  const organizationStamp=typeof organizationWriteStamp==='function'?organizationWriteStamp():null;
  let data;
  try{data=await api('/api/state');}catch(err){if(!quiet&&typeof adminOnStateLoadFailed==='function')adminOnStateLoadFailed(err);throw err;}
  if(!companyAuthCurrent(authStamp))throw companyAuthChanged();
  if(organizationStamp!==null&&organizationStamp!==organizationWriteStamp())return loadState({quiet});
  if(!isDemoMode()&&data.user?.id!==authStamp.userId){clearCompanySessionView();throw companyAuthChanged();}
  const signature=JSON.stringify(data);if(quiet&&signature===state.dataSignature)return null;state.dataSignature=signature;
  state.data=data;state.user=data.user||state.user;initializeDemoRange(data);resetTeamOverview();if(typeof resetTeamTrends==='function')resetTeamTrends(quiet);normalizeMarketingScope();if(!quiet&&typeof waApplyBareLanding==='function')waApplyBareLanding();if(!quiet&&typeof adminOnStateLoaded==='function')adminOnStateLoaded();if(quiet&&typeof renderBackground==='function')renderBackground();else render();return data;
}
async function loadReport() {
  const quiet = arguments[0]?.quiet === true, paint = quiet && typeof renderBackground === 'function' ? renderBackground : render;
  if (state.tab === 'overview' && state.scope === 'team' && state.marketingView !== 'channels' && typeof loadTeamTrends === 'function') { state.error='';state.loading=false;await loadTeamTrends(false,{quiet});return; }
  // The simple home always describes today. Historical periods belong to analysis.
  if (state.tab === 'overview' && state.marketingView !== 'channels') { state.end = reportToday(); state.start = shiftDate(state.end,-((new Date(state.end+'T00:00:00Z').getUTCDay()+6)%7)); state.range = 'custom'; }
  const requestId = ++state.reportRequest; state.loading = true; state.error = ''; if (!quiet) render();
  if (state.tab === 'analysis') void loadTeamOverview(false, { quiet });
  if (state.tab === 'overview' && state.homeExtrasOpen && !isDemoMode()) void loadHype();
  try { const report = await api(`/api/analytics?${query({growth:state.tab==='overview'?'1':null,history:state.tab==='history'?'1':null,...(state.tab==='history'?{start:reportToday(),end:reportToday(),...(typeof historyRequestDates==='function'?historyRequestDates(reportToday()):{historyStart:state.historyStart||null,historyEnd:state.historyEnd||null})}:{})})}`); if (requestId !== state.reportRequest) return; state.report = report; }
  catch (err) { if (requestId !== state.reportRequest) return; state.error = err.message; }
  finally { if (requestId === state.reportRequest) { state.loading = false; paint(); } }
}
function startPolling() {
  if(!isDemoMode())startWorkspaceSummary();
  if(isDemoMode())return;
  clearInterval(pollTimer); clearInterval(hypePollTimer);
  pollTimer = setInterval(() => { void pollCollectionState(); }, 7000);
  hypePollTimer = setInterval(() => { if (state.user && !document.hidden && !overlay.children.length && state.tab === 'overview' && state.homeExtrasOpen && !$('#hype-spotlight')?.contains(document.activeElement)) void loadHype(); }, 60000);
}
const channelJobActive = channel => ['queued','running'].includes(channel.collectionProgress?.status);
async function pollChannelCards(){
  const scope = new URLSearchParams({scope:state.scope,teamId:state.teamId || ''}).toString();
  const userId = state.user?.id;
  const progress = await api('/api/collection-progress?' + scope);
  if(userId!==state.user?.id || scope!==new URLSearchParams({scope:state.scope,teamId:state.teamId || ''}).toString() || !document.querySelector('[data-action="collect-all"]'))return;
  const items = new Map((progress.items || []).map(row=>[row.channelId,row]));
  for(const channel of scopedChannels())channel.collectionProgress=items.get(channel.id)||null;
  for(const card of document.querySelectorAll('[data-channel-card]')) {
    const output=card.querySelector('[data-collection-result]'), item=items.get(card.dataset.channelCard);
    if(output && typeof ssCollectionProgress==='function')output.innerHTML=ssCollectionProgress(item);
  }
  const trigger=document.querySelector('[data-action="collect-all"]');
  const active=scopedChannels().some(channelJobActive);
  if(trigger)trigger.disabled=active;
  if(!active)await loadState({quiet:true});
}
async function pollCollectionState(){
  if(collectionPollPending||!state.user||document.hidden||overlay.children.length)return;
  if(state.tab==='social' && document.querySelector?.('[data-ss-progress-summary], [data-ss-action="collect-all"]'))return;
  const cardsActive=document.querySelector?.('[data-action="collect-all"]') && scopedChannels().some(channelJobActive);
  if(!cardsActive && !busyRuns())return;
  collectionPollPending=true;
  try{if(cardsActive){await pollChannelCards();return;}const changed=await loadState({quiet:true});if(changed&&reportTabs())await loadReport({quiet:true});}
  catch{ /* A visible manual refresh remains available. */ }
  finally{collectionPollPending=false;}
}
const hypeScopeKey = () => `${state.user?.id || ''}:${state.scope}:${state.teamId}`;
async function loadHype() {
  const request = ++state.hypeRequest, scope = hypeScopeKey();
  if (state.hypeScope !== scope) { state.hype = null; state.hypeError = ''; }
  state.hypeScope = scope;
  try {
    const feed = await api('/api/hype?' + new URLSearchParams({scope:state.scope,teamId:state.teamId}));
    if (request !== state.hypeRequest || scope !== hypeScopeKey() || !state.user) return;
    state.hype = feed; state.hypeError = '';
  } catch (error) { if (request !== state.hypeRequest || scope !== hypeScopeKey()) return; state.hype = null; state.hypeError = error.message; }
  const current = $('#hype-spotlight');
  if (current && state.user) {
    const focused = current.contains(document.activeElement) ? document.activeElement : null;
    const action = focused?.dataset.action, id = focused?.dataset.id;
    current.outerHTML = hypeSection();
    if (action) $(`#hype-spotlight [data-action="${CSS.escape(action)}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''}`)?.focus({preventScroll:true});
  }
}

function renderAuth() {
  clearPendingInviteRecovery();
  if(typeof resetTeachingWorkspace==='function')resetTeachingWorkspace(); if(typeof studentsReset==='function')studentsReset();
  if(typeof quickDecisionsReset==='function')quickDecisionsReset(); if(typeof originBoardReset==='function')originBoardReset(); if(typeof opsCockpitReset==='function')opsCockpitReset();
  if(typeof resetNativeSynkCompanyView==='function')resetNativeSynkCompanyView();
  if(typeof wpSyncIdentity==='function')wpSyncIdentity();
  if(typeof resetMarinHome==='function')resetMarinHome();
  if(typeof hideChartLeaders==='function')hideChartLeaders(true);
  state.workspaceToolsOpen=false;state.workspaceSidebarOpen=false;state.workspaceSidebarView='';state.workspaceMobileMenuOpen=false;state.pendingBareLanding=false;
  resetWorkspaceModule();
  const join = state.authMode === 'join', setup = state.authMode === 'setup', help = state.authMode === 'help', reset = state.authMode === 'reset';
  // One login rule (2026-11-12): 「SYNK ID로 로그인」 first; the company password form folds under its own name and opens by itself
  // when SYNK ID is not ready, after a password reset, or when this browser last came in with the company password.
  const login = !setup && !join && !help && !reset, companyOpen = login && Boolean(state.authNotice || state.authPrefill || (typeof lastWorkspaceLogin === 'function' && lastWorkspaceLogin() === 'password') || (typeof synkLoginUnavailable === 'function' && synkLoginUnavailable()));
  const afterNote = login && typeof afterLoginTarget === 'function' && afterLoginTarget() ? '<p class="auth-after-note" role="status">로그인하면 PULSE 직원 화면으로 돌아가요.</p>' : '';
  const title = setup ? '우리 회사 공간 만들기' : join ? '팀에 합류하기' : help ? '로그인이 막혔나요?' : reset ? (state.resetLink?.retry ? '링크를 확인하지 못했어요' : state.resetLink?.error ? '이 링크는 쓸 수 없어요' : '새 비밀번호 정하기') : '다시 만나 반가워요';
  const description = setup ? '처음 한 번, 회사 이름과 관리자 계정을 등록해 주세요.' : join ? '' : help ? '메일 없이 다시 들어오는 길이에요. 맞는 것을 골라 주세요.' : reset ? (state.resetLink?.retry ? '링크가 아직 살아 있을 수 있어요. 잠시 뒤 다시 확인해 주세요.' : state.resetLink?.error ? '새 링크를 받거나 다른 길로 들어와 주세요.' : state.resetLink?.loginId ? `${escape(state.resetLink.name)} 님 계정의 비밀번호를 새로 정해요.` : '관리자가 만든 비밀번호 재설정 링크예요.') : '회사 계정으로 대화, 마케팅, 제작 업무를 함께 이어가세요.';
  const eyebrow = setup ? '처음 설정' : join ? '팀 초대 수락' : help ? '로그인 도움말' : reset ? '새 비밀번호' : '회사 계정 로그인';
  app.classList?.remove('boot-shell');
  app.innerHTML = `<main class="auth-layout" id="main"><div class="auth-shell-inner"><header class="auth-brand-head"><div class="auth-brand"><img class="brand-logo" src="/brand-logo.svg" alt="SYNK"><span>Workspace</span></div><span class="auth-brand-badge">팀 업무 공간</span></header><section class="auth-form-card" aria-labelledby="auth-card-title"><div class="auth-card-head"><div class="eyebrow">${eyebrow}</div><h1 id="auth-card-title" tabindex="-1">${title}</h1>${description ? `<p class="auth-description">${description}</p>` : ''}</div>${help ? authHelpBody() : reset ? authResetBody() : `${login ? `${afterNote}<details class="auth-company auth-company-disclosure" id="auth-company"${companyOpen ? ' open' : ''}><summary>회사 비밀번호로 로그인</summary>` : ''}<form class="form-stack" id="auth-form" data-form="auth">${state.authNotice && !setup && !join ? `<div class="auth-notice" role="status">${escape(state.authNotice)}</div>` : ''}<div class="form-error" role="alert"></div>${setup ? '<label class="field">회사 이름<input name="companyName" required maxlength="100" value="SYNK" autocomplete="organization"></label>' : ''}${setup || join ? '<label class="field">내 이름<input name="name" required maxlength="80" autocomplete="name" placeholder="이름을 입력해 주세요"></label>' : ''}${!join ? `<label class="field">${setup?'이메일':'회사 계정 이메일'}<input name="email" type="${setup?'email':'text'}" required autocomplete="username" placeholder="${setup?'name@company.com':'초대받은 회사 계정 이메일'}" maxlength="254" value="${setup?'':escape(state.authPrefill||'')}"></label>` : ''}<label class="field">${login ? '회사 비밀번호' : '비밀번호'}<input name="password" type="password" required ${setup || join ? 'minlength="9" maxlength="256" autocomplete="new-password" placeholder="9자 이상으로 입력해 주세요"' : 'autocomplete="current-password" placeholder="회사 비밀번호를 입력해 주세요"'}></label>${login ? '<p class="auth-company-note">SYNK ID 비밀번호가 아니라, 회사에서 정한 비밀번호예요.</p>' : ''}${setup && !state.authToken ? '<label class="field">관리자 시작 코드<input name="setupToken" required autocomplete="off" placeholder="회사 프로그램의 시작 코드를 입력해 주세요"><small>처음 실행한 컴퓨터의 관리자 시작 화면에서 확인할 수 있어요.</small></label>' : ''}<button class="btn primary auth-submit" type="submit">${setup ? '회사 공간 만들기' : join ? '초대 수락하고 시작하기' : '로그인'}${icon('arrow')}</button></form>${login ? '</details><div class="auth-secondary-actions"><button type="button" class="text-button auth-help-link" data-action="auth-help">로그인이 막혔나요?</button></div>' : ''}<div class="auth-form-footer">${join ? '초대 링크는 한 번만 사용할 수 있어요.<br><button type="button" class="text-button" data-action="auth-login">이미 계정이 있다면 로그인</button>' : setup ? '관리자만 크루를 초대하고 전체 현황을 관리할 수 있어요.' : '계정이 없다면 회사 관리자에게 초대를 요청해 주세요.'}</div>`}</section></div></main>`;
  if(!setup&&!join&&!help&&!reset&&typeof installSynkLogin==='function')void installSynkLogin();
  // PC 앱(native)에서 비밀번호로 들어오거나 가입하면 지금 SYNK ID에 이어진다는 한 줄(synk-id.js installNativeLinkNote, 검정 구 4단계 7절)
  if((join||login)&&typeof installNativeLinkNote==='function')void installNativeLinkNote();
  if(help)void installAuthHelpSynk();
  waAuthMount(join);
  // After a reset the login ID is filled in; the next field to type is the new password.
  if(!setup&&!join&&!help&&!reset&&state.authPrefill)$('#auth-form input[name="password"]')?.focus();
}
// Login recovery without mail (2026-10-23): a SYNK ID sign-in, an administrator's one-time link, and the server's link for an administrator.
const untilFormatter = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
const untilTime = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? untilFormatter.format(date) : ''; };
function authHelpBody() {
  return `<div class="auth-help auth-help-steps"><section class="auth-help-way auth-help-step"><h3>SYNK ID를 연결했다면</h3><p>회사 비밀번호 없이 들어올 수 있어요. SYNK ID 화면에서 가입할 때 쓴 방법(Google 또는 이메일) 그대로 들어오면 돼요. 들어온 뒤 계정 메뉴 → 로그인 정보에서 회사 계정 이메일을 보고, 회사 비밀번호가 아직 없으면 바로 정할 수 있어요.</p><div class="synk-login-entry"><button type="button" class="btn primary synk-id-button" id="auth-help-synk" aria-describedby="auth-help-synk-note" disabled>SYNK ID로 로그인</button><p class="table-foot synk-id-login-note" id="auth-help-synk-note" role="status">연결 상태를 확인하고 있어요.</p></div></section><section class="auth-help-way auth-help-step"><h3>회사 비밀번호를 잊었다면</h3><p>회사 관리자에게 「비밀번호 재설정 링크」를 부탁해 주세요. 링크는 60분 동안 한 번 쓸 수 있고, 열면 내 회사 계정 이메일이 보여요. 새 비밀번호를 정하면 다른 기기의 로그인은 모두 끝나요.</p></section><section class="auth-help-way auth-help-step"><h3>회사 계정 이메일이 기억나지 않으면</h3><p>초대받을 때 쓴 이메일이에요. 예전 메신저 아이디는 회사 비밀번호를 정하기 전까지만 쓸 수 있어요. 관리자가 사람·조직 화면에서 알려 줄 수 있어요.</p></section><p class="auth-help-admin">관리자 계정이 막혔다면 서버를 맡은 운영 담당에게 「관리자 복구 링크」를 부탁해 주세요. 서버에서 30분짜리 링크를 만들어 드려요.</p><div class="auth-form-footer"><button type="button" class="text-button" data-action="auth-login">로그인으로 돌아가기</button></div></div>`;
}
function authResetBody() {
  const link = state.resetLink;
  if (!link) return '<p class="auth-reset-wait" role="status">링크를 확인하고 있어요.</p>';
  if (link.error) return `<div class="form-error" role="alert">${escape(link.error)}</div>${link.retry ? '<button class="btn primary auth-submit" type="button" data-action="auth-reset-retry">다시 확인하기' + icon('refresh') + '</button>' : ''}<div class="auth-form-footer"><button type="button" class="text-button" data-action="auth-help">다른 길 보기</button><br><button type="button" class="text-button" data-action="auth-login">로그인으로 돌아가기</button></div>`;
  const until = untilTime(link.expiresAt);
  return `<dl class="auth-account"><div><dt>회사 계정 이메일</dt><dd>${escape(link.loginId)}</dd></div><div><dt>이름</dt><dd>${escape(link.name)}</dd></div></dl><form class="form-stack" id="auth-reset-form" data-form="password-reset"><div class="form-error" role="alert"></div><input type="text" name="username" autocomplete="username" value="${escape(link.loginId)}" readonly hidden><label class="field">새 비밀번호<input name="password" type="password" required minlength="9" maxlength="256" autocomplete="new-password" placeholder="9자 이상으로 입력해 주세요"></label><label class="field">새 비밀번호 확인<input name="confirmPassword" type="password" required minlength="9" maxlength="256" autocomplete="new-password" placeholder="한 번 더 입력해 주세요"></label><button class="btn primary auth-submit" type="submit">새 비밀번호 정하기${icon('arrow')}</button></form><div class="auth-form-footer">${until ? `이 링크는 ${escape(until)}까지 한 번 쓸 수 있어요. ` : ''}새 비밀번호를 정하면 이 계정의 다른 로그인은 모두 끝나고, 회사 계정 이메일과 새 회사 비밀번호로 다시 들어와요.</div>`;
}
async function inspectResetLink() {
  const token = state.authToken, current = () => state.authMode === 'reset' && state.authToken === token;
  try { const link = await api('/api/password-reset/inspect', { token }); if (current()) state.resetLink = { name: String(link.name || ''), loginId: String(link.loginId || ''), expiresAt: link.expiresAt }; }
  // Only a 403 means the link itself is spent or expired. A busy limit or a broken connection keeps the link to check again.
  catch (error) { if (current()) state.resetLink = error.status === 403 ? { error: error.message } : { error: error.status ? error.message : '연결이 끊겨 링크를 확인하지 못했어요. 인터넷 연결을 확인하고 다시 확인해 주세요.', retry: true }; }
  if (current()) { renderAuth(); ($('#auth-reset-form input[name="password"]') || $('[data-action="auth-reset-retry"]') || $('.auth-form-card h1, .auth-form-card h2'))?.focus(); }
}
async function installAuthHelpSynk() {
  const button = $('#auth-help-synk'), note = $('#auth-help-synk-note');
  if (!button || !note) return;
  if (typeof synkCompanyRequest !== 'function' || typeof beginSynkCompany !== 'function') { note.textContent = '이 화면에서는 SYNK ID 로그인을 쓸 수 없어요. 아래 길을 이용해 주세요.'; return; }
  try {
    const status = await synkCompanyRequest('status');
    if (!button.isConnected) return;
    const native = typeof getSynkDesktopBridge === 'function' && Boolean(getSynkDesktopBridge());
    button.disabled = !status.enabled || (!native && !status.browserEnabled);
    note.textContent = button.disabled ? 'SYNK ID 로그인은 연결 준비 중이에요. 아래 길을 이용해 주세요.' : '회사 계정에 연결한 SYNK ID로 들어가요.';
    button.onclick = () => beginSynkCompany('login', {}, button, note);
  } catch (error) { if (note.isConnected) note.textContent = error.message; }
}
function shell(content) {
  if(typeof teachingPrepareRender==='function')teachingPrepareRender();
  const practiceEdit=typeof wpCaptureEdit==='function'?wpCaptureEdit():null;
  if(practiceEdit?.composing){syncWorkspaceLocation();return;}
  if(state.tab==='admin'&&typeof adminIsComposing==='function'&&adminIsComposing()){adminState.deferredRender=true;syncWorkspaceLocation();return;}
  if(state.tab==='home'&&typeof marinHomeShell==='function'){
    if(typeof adminWorkspaceSyncMount==='function')adminWorkspaceSyncMount();
    if(typeof hideChartLeaders==='function')hideChartLeaders();
    const input=document.getElementById('marin-input'),editing=input&&document.activeElement===input,selection=editing?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null,logTop=document.getElementById('marin-conversation')?.scrollTop;
    const inboxTop=document.getElementById('ws-inbox-body')?.scrollTop,detailNode=document.getElementById('ws-inbox-detail-body'),detailTop=detailNode?.scrollTop,detailKey=detailNode?.dataset?.key||'',propsTop=document.getElementById('ws-inbox-props')?.scrollTop,sameHome=renderedTab==='home';
    if(editing&&marinHome.composing){syncWorkspaceLocation();mountWorkspaceModule();return;}
    // 사무실: 누르는 중, 메뉴, 글 쓰는 중의 배경 그리기는 미루고, 살아 있는 결재판과 초점은 새 화면으로 옮긴다
    if(sameHome&&typeof wsOfficeHold==='function'&&wsOfficeHold()){if(typeof workspaceRepaintLater==='function')workspaceRepaintLater(app);syncWorkspaceLocation();return;}
    const officeSnap=sameHome&&typeof wsOfficeCapture==='function'?wsOfficeCapture():null;
    const nextView=typeof captureMarinNextView==='function'?captureMarinNextView():null;
    app.classList?.remove('boot-shell');
    app.innerHTML=marinHomeShell(content);renderedTab='home';state.workspaceSidebarOpen=false;syncWorkspaceToolsDrawer();syncWorkspaceLocation();mountWorkspaceModule();syncMarinHome();
    if(officeSnap&&typeof wsOfficeKeepQd==='function')wsOfficeKeepQd(officeSnap);
    if(typeof ensureTeachingWorkspace==='function')ensureTeachingWorkspace();
    if(logTop!=null){const log=document.getElementById('marin-conversation');if(log)log.scrollTop=logTop;}
    if(sameHome&&inboxTop!=null){const list=document.getElementById('ws-inbox-body');if(list)list.scrollTop=inboxTop;const detail=document.getElementById('ws-inbox-detail-body');if(detail&&detailTop!=null&&(detail.dataset?.key||'')===detailKey){detail.scrollTop=detailTop;const props=document.getElementById('ws-inbox-props');if(props&&propsTop!=null)props.scrollTop=propsTop;}}
    if(officeSnap&&typeof wsOfficeRestore==='function')wsOfficeRestore(officeSnap);
    if(typeof restoreMarinNextView==='function')restoreMarinNextView(nextView);
    if(editing){const restored=document.getElementById('marin-input');restored?.focus({preventScroll:true});restored?.setSelectionRange(...selection);}
    return;
  }
  if(typeof hideChartLeaders==='function')hideChartLeaders();
  const openDetails=[...(app.querySelectorAll?.('details[id][open]')||[])].map(element=>element.id);
  const focused=app.contains(document.activeElement)?document.activeElement:null;
  const focusedSelection=focused&&focused.matches?.('[data-admin-search]')&&Number.isInteger(focused.selectionStart)?[focused.selectionStart,focused.selectionEnd,focused.selectionDirection||'none']:null;
  const focusSelector=focused?['data-action','data-org-action','data-tab','data-mode','data-view','data-metric','data-filter','data-org-filter','data-brand','data-date','data-scope','data-range','data-chart','data-id','data-channel-search','data-channel-platform','data-scope-team','data-comparison-filter','data-demo-persona','data-history-action','data-history-field','data-history-value','data-history-date','data-team-trend-action','data-team-trend-value','data-team-trend-team','data-team-trend-compare','data-team-trend-date','data-admin-search','data-admin-company','data-admin-status','data-admin-tab','data-admin-member','data-admin-action','data-admin-invite-status','data-admin-preset'].filter(key=>focused.hasAttribute(key)).map(key=>`[${key}="${CSS.escape(focused.getAttribute(key))}"]`).join(''):'';
  const tabs=typeof workspaceOpenableTabs==='function'?workspaceOpenableTabs():workspaceAvailableTabs(),utilityTabs=typeof workspaceUtilityTabsAll==='function'?workspaceUtilityTabsAll():workspaceUtilityTabs();
  const primaryView=workspacePrimaryView(),active=[...tabs,...utilityTabs].find(row=>row[0]===primaryView),data=state.data||{},attention=(data.collection?.needsConnection||0)+(data.collection?.needsReconnect||0)+(data.collection?.failed||0);
  const entering=renderedTab!==state.tab;renderedTab=state.tab;
  const kept=typeof workspaceRepaintCapture==='function'?workspaceRepaintCapture(app,entering):null;
  if(kept?.deferred){syncWorkspaceLocation();return;}
  // 넓은 화면은 #main이 스크롤한다. 같은 화면을 다시 그릴 때(필터, 접기, 늦게 온 자료) 읽던 자리를 지킨다. 예전에 창 스크롤이 다시 그리기를 넘어 남던 것과 같다.
  const mainTop=!entering&&!kept&&typeof workspaceRepaint!=='undefined'&&typeof workspaceViewKey==='function'&&workspaceRepaint.key===workspaceViewKey()?document.getElementById('main')?.scrollTop:null;
  if(state.workspaceSidebarView&&state.workspaceSidebarView!==primaryView&&['marketing','messenger'].includes(primaryView))state.workspaceSidebarOpen=false;state.workspaceSidebarView=primaryView;
  app.classList?.remove('boot-shell');
  const tabRows=!entering&&typeof workspaceTabRowsKeep==='function'?workspaceTabRowsKeep(app):[];
  app.innerHTML=workspaceAppShell(content,{entering,title:active?.[1]});
  if(mainTop){const main=document.getElementById('main');if(main)main.scrollTop=mainTop;}
  syncWorkspaceToolsDrawer();
  if(typeof wpRestoreEdit==='function')wpRestoreEdit(practiceEdit);
  if(focusSelector&&!kept?.focus){const target=app.querySelector(focusSelector);if(target&&!target.closest('[inert],[hidden]')){target.focus({preventScroll:true});if(focusedSelection&&target.matches?.('[data-admin-search]'))try{target.setSelectionRange(...focusedSelection);}catch{}}else if(target)document.getElementById('ws-tools-toggle')?.focus({preventScroll:true});}
  for(const id of openDetails){const element=document.getElementById(id);if(element?.tagName==='DETAILS')element.open=true;}
  if(typeof workspaceRepaintRestore==='function')workspaceRepaintRestore(app,kept);
  if(typeof workspaceTabRowsShow==='function')workspaceTabRowsShow(app,tabRows);
  syncWorkspaceLocation();
  if(typeof workspaceRepaintDone==='function')workspaceRepaintDone();
  mountWorkspaceModule();
  if(typeof ensureTeachingWorkspace==='function')ensureTeachingWorkspace();
  if(state.tab==='crm'&&typeof crmHubEnsure==='function')crmHubEnsure();
  if(state.tab==='ops-health'&&typeof opsrEnsureOps==='function')opsrEnsureOps();
  if(state.tab==='research'&&typeof opsrEnsureResearch==='function')opsrEnsureResearch();
  if(state.tab==='students'&&typeof ensureStudents==='function')ensureStudents();
  if(state.tab==='workroom'&&typeof ensureWorkroom==='function')ensureWorkroom();
  if(state.tab==='social'&&typeof socialWorkspaceEnsure==='function')socialWorkspaceEnsure();
  if(state.tab==='handbook'&&typeof ensureCompanyGuide==='function')ensureCompanyGuide();
  if(typeof adminWorkspaceSyncMount==='function')adminWorkspaceSyncMount();
}
function render() { if(typeof workspaceEntryPending!=='undefined'&&workspaceEntryPending&&state.authMode==='join'){renderAuth();return;}waNormalizeView(); if(typeof clientSearchSyncIdentity==='function')clientSearchSyncIdentity(); if(typeof wpSyncIdentity==='function')wpSyncIdentity(); const inTrends=state.tab==='workroom'||(state.tab==='research'&&typeof opsResearchState!=='undefined'&&opsResearchState.researchSection==='trends'); if(typeof wrSuspendDaily==='function'&&(!state.user||!inTrends))wrSuspendDaily(); const inStudents=state.tab==='students'||(state.tab==='crm'&&typeof crmHubState!=='undefined'&&crmHubState.section==='students'); if(typeof studentsLeave==='function'&&(!state.user||!inStudents))studentsLeave(); if (!state.user) { if(state.tab==='teaching'&&!isDemoMode()&&typeof renderTeachingOnly==='function'&&!(typeof waEntryArchived==='function'&&waEntryArchived('teaching')))renderTeachingOnly();else renderAuth();return; } if (!state.data) return; if(isDemoMode() && (!['overview','analysis','history'].includes(state.tab)||state.marketingView==='channels'))selectWorkspaceView('all'); if(['channels','collection','studio'].includes(state.tab))selectWorkspaceView(state.tab); if(isMarketingWorkspace()&&!legacyReportAssetsLoaded()){if(legacyReportAssetsState==='loaded')legacyReportAssetsState='idle';if(legacyReportAssetsState==='idle'){void ensureLegacyReportAssets().then(()=>{if(isMarketingWorkspace())render();});}if(legacyReportAssetsState==='failed'){shell('<section class="empty"><h1>성과 분석을 불러오지 못했어요</h1><p>연결 상태를 확인한 뒤 다시 불러와 주세요.</p><button type="button" class="btn primary" data-action="reload-legacy-report">다시 불러오기</button></section>');return;}if(legacyReportAssetsState==='loading'){shell('<section class="empty"><h1>성과 분석을 불러오고 있어요</h1><p>잠시만 기다려 주세요.</p></section>');return;}} if (!isAdmin() && ['settings','admin','ops-health','tips','collected','workflow-board'].includes(state.tab)) state.tab = 'home'; if (state.tab === 'ops-approvals' && (!isAdmin() || isDemoMode())) state.tab = 'home'; if (state.tab === 'origin-board' && (!isAdmin() || isDemoMode() || typeof originBoardPage!=='function')) state.tab = 'home'; if (!isAdmin() && state.tab === 'rsi') state.tab = 'home'; if(state.tab!=='admin'&&typeof adminLeaveIfNeeded==='function')adminLeaveIfNeeded(); if(isMarketingWorkspace())state.lastMarketingTab=state.tab; shell(({ crm:typeof crmHubPage==='function'?crmHubPage:()=>'', research:typeof researchHubPage==='function'?researchHubPage:()=>'', 'ops-health':typeof opsHealthPage==='function'?opsHealthPage:()=>'', lectures:waWorkPage,path:waWorkPage,students:typeof studentsPage==='function'?studentsPage:()=>'',teaching:typeof teachingWorkspacePage==='function'?teachingWorkspacePage:()=>'',home: typeof marinHomePage==='function'?marinHomePage:()=>'<section class="empty"><h1>홈을 준비하고 있어요</h1><p>잠시 뒤 다시 불러와 주세요.</p></section>', social: renderSocialWorkspace, workroom: marinWorkroomPage, handbook: companyGuidePage, overview: marketingPage, analysis: analysisPage, history: historyPage, members: membersPage, admin: typeof adminWorkspacePage==='function'?adminWorkspacePage:()=>'', tips: typeof tipSharesPage==='function'?tipSharesPage:()=>'', collected: typeof collectedPage==='function'?collectedPage:()=>'', 'workflow-board': typeof workflowBoardPage==='function'?workflowBoardPage:()=>'', 'ops-approvals': typeof opsApprovalsPage==='function'?opsApprovalsPage:()=>'', 'origin-board': typeof originBoardPage==='function'?originBoardPage:()=>'', rsi: typeof rsiHealthPage==='function'?rsiHealthPage:()=>'', settings: settingsPage, messenger: messengerWorkspacePage, content: contentPage })[state.tab]()); }
function pageHeading(kicker,title,description,actions='') { const names={'EXPLORE YOUR GROWTH':'성과 분석','CHANNEL LIBRARY':'채널','PEOPLE & TEAMS':'사람·조직','COLLECTION CENTER':'수집 센터'};return `<header class="page-heading"><div><h1>${names[kicker]||title}</h1><p>${description}</p></div>${actions?`<div class="heading-actions">${actions}</div>`:''}</header>`; }
function marketingScopeDescription() {
  return state.scope === 'mine' ? '내가 맡은 채널의 성과예요.' : state.scope === 'team' ? '팀마다 성과를 나란히 비교해요.' : isAdmin() ? '회사 전체 채널의 성과와 수집 상태예요.' : '내가 볼 수 있는 채널을 모두 모았어요.';
}
function marketingReportSwitch(){return `<div class="marketing-report-switch" role="group" aria-label="현황 보기 방식">${[['overview','이번 주 비교'],['history','전체 추이'],['analysis','상세 분석']].map(([id,label])=>`<button type="button" data-action="report-view" data-view="${id}" class="${state.tab===id?'active':''}" aria-pressed="${state.tab===id}">${label}</button>`).join('')}</div>`;}
function marketingReportHeading(actions = '') {
  return `<header class="page-heading marketing-scope-heading"><div><h1>${marketingScopeTitle()}</h1><p>${marketingScopeDescription()}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ''}</header>${marketingReportSwitch()}`;
}
function marketingScopeEmpty() {
  const noTeam = state.scope === 'team' && !state.teamId;
  // An administrator gets the first running team even without one of their own, so a missing team here means none is running.
  const paused = noTeam && isAdmin() && (state.data?.teams || []).some(team => team.active === false);
  const title = paused ? '운영 중인 팀이 없어요' : noTeam ? '팀을 만들면 팀별 현황이 보여요' : state.scope === 'mine' ? '내가 맡은 채널이 아직 없어요' : state.scope === 'team' ? '이 팀에 연결된 채널이 없어요' : '등록된 채널이 아직 없어요';
  const description = paused ? '사람·조직에서 멈춘 팀을 다시 운영하거나 새 팀을 만들어 주세요.' : noTeam ? (isAdmin() ? '팀을 만들고 크루와 채널을 넣어 주세요. 그러면 팀마다 비교할 수 있어요.' : '아직 속한 팀이 없어요. 관리자에게 팀에 넣어 달라고 해 주세요.') : state.scope === 'mine' ? '채널을 맡거나 새로 등록하면 내 성과만 따로 볼 수 있어요.' : '채널을 등록하고 계정을 연결하면 성과가 여기에 보여요.';
  const actions = noTeam ? (isAdmin()?button('사람·조직으로 가기','tab','users','primary','data-tab="members"'):'') : !isViewer()?button('채널 화면으로 가기','tab','link','primary','data-tab="channels"'):'';
  return `<section class="marketing-scope-empty">${empty(title,description,actions,false,noTeam?'users':'link')}</section>`;
}
function contextBar({ period = true } = {}) {
  const teams = (state.data.teams || []).filter(team => team.active !== false && (isAdmin() || team.id === state.user.teamId)), mode = marketingScope();
  const scopeButtons = !period ? `<div class="segmented scope-segment" aria-label="채널 관리 범위">${[['all','전체 채널'],['mine','내 담당'],['team','팀별']].map(([id,label])=>`<button class="${mode===id?'active':''}" data-action="scope" data-scope="${id}" aria-pressed="${mode===id}">${label}</button>`).join('')}</div>` : '';
  return `<section class="context-panel marketing-context-bar" aria-label="집계 범위와 기간"><div class="context-scope">${scopeButtons}${mode==='team' ? `<select class="filter-select scope-team" aria-label="집계할 팀" data-scope-team ${!teams.length?'disabled':''}>${teams.length?teams.map(team=>`<option value="${escape(team.id)}" ${team.id===state.teamId?'selected':''}>${escape(team.name)}</option>`).join(''):'<option value="">팀 없음</option>'}</select>` : ''}${period?`<span class="scope-summary">관리 중 <b>${scopedChannels().filter(row=>row.active!==false).length}</b>개 채널</span>`:''}</div>${period ? `<div class="context-period"><div class="segmented" aria-label="집계 기간">${[['week','최근 7일'],['month','월별'],['quarter','분기별'],['custom','직접 선택']].map(([key,label]) => `<button type="button" class="${state.range === key ? 'active' : ''}" data-action="range" data-range="${key}">${label}</button>`).join('')}</div><div class="date-control"><button class="icon-button" data-action="move-range" data-direction="-1" aria-label="이전 기간">${icon('left')}</button><input type="date" aria-label="집계 시작일" value="${state.start}" data-date="start" max="${state.end}"><span>—</span><input type="date" aria-label="집계 종료일" value="${state.end}" data-date="end" min="${state.start}" max="${reportToday()}"><button class="icon-button" data-action="move-range" data-direction="1" aria-label="다음 기간" ${state.end >= reportToday() ? 'disabled' : ''}>${icon('right')}</button></div></div>` : ''}</section>`;
}

function marketingPage(){return state.marketingView==='channels'?channelsPage():overviewPage();}
function overviewPage() {
  const report=state.report,channels=scopedChannels(),mode=marketingScope();
  if(mode==='team'&&typeof teamTrendsSection==='function')return `<header class="growth-home-heading"><div><h1>팀 현황</h1><p>팀마다 반응이 어떻게 다른지 나란히 봐요.</p></div></header>${marketingReportSwitch()}${teamTrendsSection()}`;
  const teams=(state.data.teams||[]).filter(team=>team.active!==false&&(isAdmin()||team.id===state.user.teamId));
  const heading=`<header class="growth-home-heading"><div><h1>${marketingScopeTitle()}</h1><p>${mode==='mine'?'내 채널의 이번 주와 지난주예요.':mode==='team'?'우리 팀의 이번 주와 지난주예요.':'회사 전체의 이번 주와 지난주예요.'}</p></div><div class="growth-home-tools">${mode==='team'?`<select class="filter-select" aria-label="집계할 팀" data-scope-team ${!teams.length?'disabled':''}>${teams.length?teams.map(team=>`<option value="${escape(team.id)}" ${team.id===state.teamId?'selected':''}>${escape(team.name)}</option>`).join(''):'<option value="">팀 없음</option>'}</select>`:''}</div></header>${marketingReportSwitch()}`;
  if(!channels.length)return heading+marketingScopeEmpty();
  return `${heading}${growthHomeSection(report)}<details class="growth-home-extras" id="growth-home-extras" ${state.homeExtrasOpen?'open':''}><summary>콘텐츠와 수집 상태</summary>${topContentSection(report)}${isDemoMode()?demoDataSummary():healthPanel()+hypeSection()}</details>`;
}
function hypeSection() {
  const feed = state.hypeScope === hypeScopeKey() ? state.hype : null, collection = feed?.collection || {}, items = feed?.items || [];
  const error = state.hypeScope === hypeScopeKey() && state.hypeError;
  const connected = collection.connectedChannels || 0;
  const status = error ? '불러오지 못함' : !feed ? '불러오는 중' : !connected ? '연결 전' : collection.enabled === false ? '자동 확인 꺼짐' : collection.collectingChannels ? '게시물 확인 중' : '30분마다 확인';
  const emptyTitle = error ? '하이라이트를 불러오지 못했어요' : !feed ? '새 반응을 확인하고 있어요' : !connected ? '계정을 연결하면 하이라이트가 시작돼요' : !feed.observedPostCount ? '첫 반응을 기다리는 중이에요' : '아직 눈에 띄는 반응이 없어요';
  const emptyText = error ? escape(error) : !feed ? '연결된 채널의 기록을 모으는 중이에요.' : !connected ? '연결하면 최근 7일 게시물 가운데 눈에 띄는 반응을 여기에 보여 드려요.' : !feed.observedPostCount ? '최근 게시물 수치가 모이면 여기에 보여 드릴게요.' : '기준을 넘은 게시물이 아직 없어요. 새 반응이 쌓이면 다시 볼게요.';
  return `<section class="hype-section" id="hype-spotlight" aria-labelledby="hype-heading"><div class="hype-heading"><div><div class="eyebrow">팀 하이라이트</div><h2 id="hype-heading">지금 눈에 띄는 게시물<span aria-hidden="true">↗</span></h2><p>${escape(scopeLabel())} · 최근 7일 게시물 · 위 기간과 상관없이 지금 반응을 봐요</p></div><div class="hype-controls"><span class="hype-status ${connected && collection.enabled !== false ? 'is-on' : ''}"><i></i>${status}</span>${button('고르는 기준','hype-rules','info','small quiet')}</div></div>${items.length ? `<div class="hype-grid" data-count="${items.length}">${items.map((item,index)=>hypeCard(item,index)).join('')}</div>` : `<div class="hype-empty"><span class="hype-empty-symbol" aria-hidden="true">✦</span><div><h3>${emptyTitle}</h3><p>${emptyText}</p></div>${button(error?'다시 불러오기':'예시 보기',error?'hype-refresh':'hype-preview',error?'refresh':'play','small')}</div>`}<div class="hype-footer"><span>${feed ? `연결 ${connected}/${collection.activeChannels || 0}개 · 최근 확인한 게시물 ${number(feed.observedPostCount || 0)}개` : '연결된 채널의 실제 수치로 골라요.'}${collection.partialChannels ? ` · 일부만 수집 ${collection.partialChannels}개` : ''}${collection.backoffChannels ? ` · 다시 시도 기다림 ${collection.backoffChannels}개` : ''}</span><span>${collection.nextCheckAt ? `다음 수집 ${time(collection.nextCheckAt)}` : collection.lastCheckedAt ? `마지막 수집 ${time(collection.lastCheckedAt)}` : '첫 수집 뒤에 시작해요'}${button('새로고침','hype-refresh','refresh','small quiet')}</span></div></section>`;
}
function hypeCard(item,index=0) {
  const acceleration = item.kind === 'acceleration';
  return `<article class="hype-card ${index===0?'hype-lead':''}"><div class="hype-card-top"><span class="hype-tag">${icon(acceleration?'chart':'bookmark')}${acceleration?'반응 빨라짐':'눈에 띄는 기록'}</span>${platformMark(item.platform)}</div><h3>${escape(item.title)}</h3><p class="hype-post-title">${escape(item.postTitle)}</p><div class="hype-stat"><strong>${acceleration && validNumber(item.ratio)?number(Math.floor(item.ratio*10)/10)+'×':number(item.value)}</strong><span>${acceleration?'평소 대비 증가 속도':escape(item.metricLabel)+' 누적'+(item.evidence?.lagged?' · 늦게 반영됨':'')}</span></div><p class="hype-summary">${escape(item.summary)}</p><div class="hype-card-bottom"><span>${escape(item.channelName)}<small>${time(item.evidence?.currentAt)} 확인</small></span>${button('왜 골랐나요?','hype-evidence','arrow','small',`data-id="${escape(item.id)}"`)}</div></article>`;
}
function hypeRules() {
  modal('어떤 게시물을 고르나요?', '최근 기록만 보고 골라요.', `<div class="hype-rules"><div><b>01</b><section><h3>최근 7일 게시물만</h3><p>연결된 계정을 30분마다 확인해요. 최근 90분 안에 실제로 수집한 게시물만 후보예요.</p></section></div><div><b>02</b><section><h3>반응이 빨라진 게시물</h3><p>15~90분 사이의 기록을 30분당 증가량으로 맞춰요. 같은 채널의 앞선 기록이 3번 이상 있고 그 중앙값보다 1.5배 이상 빠르면 골라요. 실제 증가량과 30분 환산 증가량이 모두 조회수 50회·좋아요 5개·댓글·공유·저장 2개를 넘어야 해요. 게시하고 지난 시간이나 광고 여부까지 맞춘 비교는 아니에요.</p></section></div><div><b>03</b><section><h3>앞선 기록이 모자랄 때</h3><p>비교할 기록이 모자라도 누적 수치가 눈에 띄면 보여 드려요. 이때는 ‘방금 돌파’, ‘평소보다 빠름’처럼 확인하지 않은 말은 쓰지 않아요.</p></section></div><div><b>04</b><section><h3>여러 채널에서 골고루</h3><p>채널과 담당자가 골고루 보이게 3개까지 골라요. 이름은 채널을 맡은 담당자이고, 게시물을 만든 사람과 다를 수 있어요. 새 수치가 들어오기 전까지는 같은 결과를 보여 줘요.</p></section></div></div><p class="table-foot">서버가 켜져 있고 계정 연결이 살아 있어야 수집돼요. 플랫폼 호출 한도에 걸리거나 오류가 나면 늦어지거나 일부 게시물이 빠질 수 있어요. 하이라이트는 이 화면에만 보여요.</p>`);
}
function hypeEvidence(id) {
  const item = state.hype?.items?.find(row=>row.id===id); if (!item) return;
  const e=item.evidence||{}, acceleration=item.kind==='acceleration';
  modal('이 게시물을 고른 이유', item.channelName, `<div class="hype-detail"><span class="hype-tag">${acceleration?'반응 빨라짐':'눈에 띄는 누적'}</span><h3>${escape(item.postTitle)}</h3><p>${escape(item.summary)}</p><dl><div><dt>지표</dt><dd>${escape(item.metricLabel)}</dd></div><div><dt>지금 누적</dt><dd>${number(item.value)}</dd></div>${validNumber(item.delta)?`<div><dt>그사이 증가</dt><dd>${deltaText(item.delta)} · ${number(e.intervalMinutes)}분 동안</dd></div>`:''}${acceleration?`<div><dt>30분당 증가량</dt><dd>${number(item.normalizedDelta)}</dd></div><div><dt>같은 채널 앞선 기록</dt><dd>${number(e.baselineCount)}번 · 중앙값 ${number(e.baselineMedian)}/30분</dd></div>`:''}<div><dt>확인 시각</dt><dd>${e.previousAt?`${time(e.previousAt)} → `:''}${time(e.currentAt)}</dd></div><div><dt>담당</dt><dd>${escape(item.owners?.map(owner=>owner.name).join(', ')||'담당자 없음')}</dd></div><div><dt>수치 출처</dt><dd>${escape(platformLabel(item.platform))} 공식 통계</dd></div></dl><p class="table-foot">${escape(e.comparisonLabel||'확인한 누적 수치예요.')} 플랫폼이 수치를 고치면 결과도 바뀔 수 있어요.</p><a class="btn primary" href="${escape(safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">게시물 열기${icon('external')}</a></div>`,false,true);
}
function hypePreview() {
  modal('하이라이트는 이렇게 보여요', '예시예요 · 게시물과 수치는 실제가 아니에요.', `<div class="hype-preview"><span class="hype-example-label">예시 · 실제 성과 아님</span><div class="hype-preview-card"><span class="hype-tag">↗ 반응 빨라짐</span><h3>담당 크루의 콘텐츠,<br>지금 관심이 붙고 있어요.</h3><p>사진 한 장으로 광고 세 컷 만들기</p><strong>2.4×</strong><span>같은 채널 평소 대비 조회 증가 속도</span><p class="hype-preview-proof">최근 30분 조회수 +1,200<br>앞선 기록 6번의 중앙값 +500/30분</p></div><p class="table-foot">실제 카드에는 게시물, 수집 시각, 고른 이유가 함께 보여요. 이 예시는 회사 성과에 들어가지 않아요.</p></div>`);
}
function metricSparkline(daily,key){
  const rows=daily.slice(-21),values=rows.map(row=>row.metrics?.[key]?.total),known=values.filter(validNumber);
  if(known.length<2)return '<div class="metric-sparkline sparkline-empty" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>';
  const min=Math.min(...known),range=Math.max(1,Math.max(...known)-min),x=i=>i/Math.max(1,rows.length-1)*140,y=v=>27-(v-min)/range*22;
  let d='',previous=false;values.forEach((v,i)=>{if(!validNumber(v)){previous=false;return;}d+=`${previous?'L':'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;previous=true;});
  return `<svg class="metric-sparkline" viewBox="0 0 140 32" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
}
function platformOverview(report){
  const channels=scopedChannels(),keys=[...new Set(channels.map(c=>c.platform))];
  const sum=values=>{const known=values.filter(validNumber);return known.length?known.reduce((a,b)=>a+b,0):null;};
  return `<section class="platform-overview"><div class="section-head"><div><h2>플랫폼별 성과</h2></div><span class="quiet-label">조회수 / 기간 증감</span></div>${keys.length?keys.map(key=>{const ids=new Set(channels.filter(c=>c.platform===key).map(c=>c.id)),groups=(report?.groups||[]).filter(g=>ids.has(g.id)),latest=sum(groups.map(g=>g.metrics?.views?.latest)),change=sum(groups.map(g=>g.metrics?.views?.period?.delta));return `<button class="platform-row" data-action="platform-focus" data-platform="${escape(key)}"><span class="platform-identity">${platformMark(key)}<span><strong>${escape(platformLabel(key))}</strong><small>${ids.size}개 채널</small></span></span><meter class="platform-meter" min="0" max="${Math.max(1,channels.length)}" value="${ids.size}" aria-label="등록 채널 ${ids.size}개"></meter><span class="platform-values"><strong>${number(latest)}</strong>${delta(change)}</span>${icon('right')}</button>`;}).join(''):empty('아직 등록된 채널이 없어요','채널 주소를 등록하면 플랫폼별로 모아 볼 수 있어요.','',true,'link')}</section>`;
}
function healthItems() { const ids = new Set(scopedChannels().map(row => row.id)); const items = state.data.collection?.items; if (items) return items.filter(row => ids.has(row.channelId)); return scopedChannels().map(channel => ({channelId:channel.id,status:channel.connected ? channel.status : 'needs-connection',label:!channel.connected ? '연결해야 함' : channel.status === 'success' ? '수집 완료' : '첫 수집 전',reason:channel.lastError || '',action:channel.connected ? 'collect' : 'connect',lastCollectedAt:channel.lastCollectedAt})); }
function healthPanel() {
  const channels=scopedChannels().filter(c=>c.active!==false),connected=channels.filter(c=>c.connected).length,missing=channels.length-connected,items=healthItems().filter(item=>/error|failed|reconnect|expired/.test(item.status));
  return `<section class="home-panel health-panel"><div class="section-head"><h2>수집 상태</h2></div><div class="health-main"><span>연결된 채널</span><strong>${connected}<small> / ${channels.length}</small></strong><progress value="${connected}" max="${Math.max(1,channels.length)}" aria-label="연결된 채널 비율"></progress></div><dl class="health-rows"><div><dt>연결할 채널</dt><dd>${missing}</dd></div><div><dt>수집 실패</dt><dd>${items.length}</dd></div></dl><div class="health-tip">${icon('info')}<p>${connected?'최근 게시물 반응을 30분마다 확인해요.':'채널을 연결하면 성과와 하이라이트가 채워져요.'}</p></div></section>`;
}
function dateTodayFrom(value) { const date = new Date(value); return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(date) : ''; }
function todayActions() {
  const items = healthItems().filter(item => (item.action && !['none','wait'].includes(item.action)) || item.status === 'partial').slice(0,3), setup = (state.data.oauthProviders || []).filter(row => !row.configured && !row.publicApiConfigured).length;
  return `<section class="home-panel action-panel"><div class="section-head"><div><div class="eyebrow">우선 확인</div><h2>오늘 할 일</h2></div><span class="quiet-label">${isViewer() ? '담당자가 처리해요' : '급한 것부터'}</span></div><div class="today-action-list">${isAdmin() && setup ? `<button class="today-action" data-action="tab" data-tab="settings"><span class="action-symbol">${icon('settings')}</span><span class="action-copy"><strong>플랫폼 연결 준비 ${setup}개 남음</strong><span>준비해야 크루가 자기 계정으로 연결할 수 있어요</span></span>${icon('right')}</button>` : ''}${items.map(item => { const channel = state.data.channels.find(row => row.id === item.channelId); return `<button class="today-action" data-action="${isViewer() ? 'channel-history' : item.action === 'connect' && canConnectChannel(channel) ? 'connect' : 'collection-focus'}" data-id="${escape(item.channelId)}"><span class="action-symbol ${item.action === 'connect' ? 'blue' : ''}">${icon(item.action === 'connect' ? 'link' : 'refresh')}</span><span class="action-copy"><strong>${escape(item.label || '수집 살펴보기')}</strong><span>${escape(channelName(channel))}</span></span>${icon('right')}</button>`; }).join('')}${!items.length && !(isAdmin() && setup) ? `<div class="all-clear">${icon('check')}<strong>지금 할 일이 없어요.</strong><span>새로 생기면 여기에 모아 드려요.</span></div>` : ''}</div></section>`;
}
function topContentSection(report) {
  const posts = (report?.byPost || []).filter(post => validNumber(post.metrics?.views?.period?.delta)).sort((a,b) => b.metrics.views.period.delta-a.metrics.views.period.delta).slice(0,3);
  return `<section class="section top-content"><div class="section-head"><div><h2>주목할 콘텐츠</h2><p>이 기간에 조회수가 많이 늘어난 순서예요.</p></div>${button('콘텐츠 더 보기','analysis-content','arrow','small quiet')}</div>${posts.length ? `<div class="content-grid">${posts.map((post,index) => contentCard(post,index)).join('')}</div>` : `<div class="content-empty"><span class="empty-icon">${icon('play')}</span><div><h3>아직 비교할 콘텐츠가 없어요</h3><p>게시물 기록이 쌓이면 조회수가 많이 늘어난 순서로 여기에 보여요.</p></div></div>`}</section>`;
}
function contentCard(post,index = 0) { const channel = state.data.channels.find(row => row.id === post.channelId); return `<button type="button" class="content-card" data-action="post-detail" data-id="${escape(post.id)}"><div class="content-preview">${post.thumbnailUrl ? `<img src="${escape(safeUrl(post.thumbnailUrl))}" loading="lazy" alt="">` : `<span class="content-placeholder">${icon('play')}</span>`}<span class="content-rank">${String(index+1).padStart(2,'0')}</span>${platformMark(channel?.platform)}</div><div class="content-card-body"><span class="content-channel">${escape(channelName(channel))}</span><h3>${escape(post.title || '제목 없는 콘텐츠')}</h3><div class="content-stats"><div><span>조회수 증가</span><strong class="delta ${deltaClass(post.metrics?.views?.period?.delta)}">${deltaText(post.metrics?.views?.period?.delta)}</strong></div><span class="content-date">${escape(post.publishedDate || '')}</span></div></div></button>`; }
function historyPage() {
  const teams=(state.data.teams||[]).filter(team=>team.active!==false&&(isAdmin()||team.id===state.user?.teamId));
  const teamControl=marketingScope()==='team'?`<select class="filter-select" aria-label="집계할 팀" data-scope-team ${!teams.length?'disabled':''}>${teams.length?teams.map(team=>`<option value="${escape(team.id)}" ${team.id===state.teamId?'selected':''}>${escape(team.name)}</option>`).join(''):'<option value="">팀 없음</option>'}</select>`:'';
  return marketingReportHeading(teamControl)+growthHistoryPage(state.report);
}
function loadHistoryReport(){return loadReport();}
function analysisPage() { const report = state.report, heading = `${marketingReportHeading(`<a class="btn" href="${escape(demoApiUrl('/api/export.csv?'+query()))}" download>${icon('download')}표 내려받기</a>`)}${contextBar()}`; if(!scopedChannels().length)return heading+marketingScopeEmpty(); return `${heading}${filters()}${comparisonChartsSection(report)}${chartSection(report)}${periodComparisonCharts(report)}<details class="report-data-details"><summary>기간별 수치 보기</summary>${periodSection(report)}</details><div class="analysis-tabs segmented" aria-label="상세 분석 종류">${[['daily','일별 기록'],['content','콘텐츠'],['channels','채널별'],...(canManageTeam() && state.scope !== 'mine' ? [['members','담당자별']] : [])].map(([id,label]) => `<button data-action="analysis-view" data-view="${id}" class="${state.analysisView === id ? 'active' : ''}">${label}</button>`).join('')}</div>${state.analysisView === 'daily' ? dailySection(report) : state.analysisView === 'channels' ? groupsSection(report) : state.analysisView === 'members' ? memberGroupsSection(report) : allContentSection(report)}`; }
function allContentSection(report) { const posts = [...(report?.byPost || [])].sort((a,b) => (b.metrics?.views?.period?.delta ?? -Infinity)-(a.metrics?.views?.period?.delta ?? -Infinity)); return `<section class="section"><div class="section-head"><div><h2>콘텐츠별 성과</h2><p>최근 기록과 이 기간 증감이에요.</p></div><span class="quiet-label">${posts.length}개 콘텐츠</span></div>${posts.length ? `<div class="content-grid">${posts.map(contentCard).join('')}</div>` : empty('아직 확인한 콘텐츠가 없어요','채널을 연결하고 첫 수집이 끝나면 게시물이 여기에 보여요.','','', 'play')}</section>`; }

function readinessNote() {
  const providers = state.data.oauthProviders || [], ready = providers.filter(row => row.configured || row.publicApiConfigured).length;
  if (!state.data.deployment?.localOnly && ready >= 4) return '';
  return `<div class="workspace-status">${icon('info')}<div>${state.data.deployment?.localOnly ? '<strong>지금은 이 컴퓨터에서만 돌고 있어요</strong><span>크루가 각자 들어오려면 회사 서버에 연결해야 해요.</span>' : ''}${ready < 4 ? `<span>플랫폼 연결 준비 ${ready}/4 · ${isAdmin() ? '설정에서 플랫폼 연결을 준비해 주세요.' : '관리자가 먼저 플랫폼 연결을 준비해야 해요.'}</span>` : ''}</div>${isAdmin() && ready < 4 ? button('설정 열기', 'tab', '', 'small quiet', 'data-tab="settings"') : ''}</div>`;
}
function filters() { return `<div class="analysis-filters"><span class="context-label">조건</span>${canManageTeam() && state.scope !== 'mine' ? `<select aria-label="담당자 선택" class="filter-select" data-filter="ownerId"><option value="">모든 담당자</option>${(state.data.members || []).filter(row => (row.active !== false && (!state.teamId || row.teamId === state.teamId)) || (Boolean(state.ownerId) && row.id === state.ownerId)).map(row => `<option value="${escape(row.id)}" ${state.ownerId === row.id ? 'selected' : ''}>${escape(row.name)}${row.active === false ? ' (이용 중지)' : ''}</option>`).join('')}</select>` : ''}<select aria-label="플랫폼 선택" class="filter-select" data-filter="platform"><option value="">모든 플랫폼</option>${[...new Set([...Object.keys(PLATFORMS),...scopedChannels().map(c=>platformKey(c.platform))])].map(key => [key,platformLabel(key)]).map(([key,label]) => `<option value="${key}" ${state.platform === key ? 'selected' : ''}>${label}</option>`).join('')}</select><select aria-label="채널 선택" class="filter-select" data-filter="channel"><option value="">모든 채널</option>${scopedChannels().filter(row => (!state.platform || platformKey(row.platform) === state.platform) && (!state.ownerId || row.owners?.some(owner => owner.id === state.ownerId))).map(row => `<option value="${escape(row.id)}" ${state.channel === row.id ? 'selected' : ''}>${escape(channelName(row))}</option>`).join('')}</select><span class="filter-note">이 화면의 모든 표와 그래프에 같이 적용돼요.</span></div>`; }

function chartSection(report) {
  const metric = report?.metrics?.[state.metric];
  const label = METRICS.find(row => row[0] === state.metric)?.[1];
  const value = state.chartMode === 'change' ? metric?.period?.delta : metric?.latest;
  return `<section class="chart-section" aria-label="일별 성장 추이"><div class="chart-header"><div><h2>성장 추이</h2><p>${state.chartMode === 'change' ? '전날과 그날 모두 기록이 있는 것만 비교해요' : '그날 수집한 콘텐츠 누적 수치의 합이에요'}</p></div><div class="chart-controls"><span class="chart-metric-label">${escape(label)}</span><div class="segmented"><button class="${state.chartMode === 'change' ? 'active' : ''}" data-action="chart-mode" data-mode="change">하루 증감</button><button class="${state.chartMode === 'total' ? 'active' : ''}" data-action="chart-mode" data-mode="total">누적 수치</button></div></div></div><div class="chart-total ${state.chartMode === 'change' ? `delta ${deltaClass(value)}` : ''}">${state.chartMode === 'change' ? deltaText(value) : number(value)}</div><div class="chart-summary">${state.chartMode === 'change' ? `이 기간 ${label} 증감 · 비교 ${number(metric?.period?.count ?? 0)} / ${number(metric?.period?.eligible ?? 0)}개` : `종료일까지 최근 ${label} 합계 · ${metric ? metricCoverage(metric) : '기록 없음'}`}</div><div class="chart-area">${chartSvg(report?.daily || [], label)}</div><div class="chart-legend"><span><i class="legend-marker"></i>${label}</span><span>기록이 없는 날은 선을 잇지 않아요.</span></div></section>`;
}
function chartSvg(daily, label) {
  const values = daily.map(row => state.chartMode === 'change' ? row.metrics?.[state.metric]?.change?.delta : row.metrics?.[state.metric]?.total);
  const known = values.filter(validNumber);
  if (!known.length) return `<div class="chart-empty"><span class="empty-icon">${icon('chart')}</span><h3>${state.chartMode === 'change' ? '변화를 비교할 기록이 아직 없어요' : '선택 기간에 수집된 기록이 없어요'}</h3><p>${state.chartMode === 'change' ? '첫 수집이 기준이 되고, 다음 날 수집부터 하루 증가량이 보여요.' : '채널을 연결해 수집하면 그래프가 채워져요.'}</p></div>`;
  const width = 900, height = 270, pad = { left: 48, right: 20, top: 48, bottom: 35 }, min = Math.min(0, ...known), max = Math.max(1, ...known), extent = max - min;
  const x = i => pad.left + i / Math.max(1, values.length - 1) * (width - pad.left - pad.right);
  const y = value => height - pad.bottom - ((value - min) / extent) * (height - pad.top - pad.bottom);
  const grid = [0, .5, 1].map(ratio => { const value = min + ratio * extent; return `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y(value)}" y2="${y(value)}" stroke="rgba(11,11,12,0.08)"/><text x="${pad.left - 10}" y="${y(value) + 4}" text-anchor="end" fill="#6B6B6E" font-size="11">${escape(compactNumber(value))}</text>`; }).join('');
  const segments = []; let current = [];
  values.forEach((value, i) => { if (validNumber(value)) current.push([x(i), y(value)]); else if (current.length) { segments.push(current); current = []; } }); if (current.length) segments.push(current);
  const paths = segments.map(points => {const line=points.map(([px,py],i)=>`${i?'L':'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');return `<path d="${line} L${points.at(-1)[0].toFixed(1)},${y(0).toFixed(1)} L${points[0][0].toFixed(1)},${y(0).toFixed(1)} Z" fill="url(#growth-fill)"/><path class="chart-line" d="${line}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;}).join('');
  const step = Math.max(1, Math.ceil(daily.length / 7));
  const labels = daily.map((row, i) => (i % step === 0 || i === daily.length - 1) ? `<text x="${x(i)}" y="${height - 8}" fill="#6B6B6E" font-size="11" text-anchor="middle">${formatDate(row.date)}</text>` : '').join('');
  const first=values.findIndex(validNumber);
  const dots = daily.map((row,i)=>{if(!validNumber(values[i]))return '';const tx=Math.max(pad.left,Math.min(width-188,x(i)-75)),ty=Math.max(2,y(values[i])-48);return `<g class="chart-point" role="button" tabindex="${i===first?'0':'-1'}" data-chart-point data-action="day" data-date="${row.date}" aria-label="${row.date} ${escape(label)} ${number(values[i])}, 상위 콘텐츠 및 상세 보기"><line class="chart-crosshair" x1="${x(i)}" x2="${x(i)}" y1="${pad.top}" y2="${height-pad.bottom}"/><circle class="chart-hit" cx="${x(i)}" cy="${y(values[i])}" r="12" fill="transparent"/><circle class="chart-dot" cx="${x(i)}" cy="${y(values[i])}" r="${daily.length>50?2:3.5}" fill="#FFFFFF" stroke="currentColor" stroke-width="2"/><g class="chart-callout" aria-hidden="true" pointer-events="none"><rect x="${tx}" y="${ty}" width="166" height="35" rx="7"/><text x="${tx+11}" y="${ty+22}">${formatDate(row.date)} · ${number(values[i])}</text></g></g>`;}).join('');
  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escape(label)} ${state.chartMode==='change'?'하루 증감':'누적 수치'} 그래프. 점을 가리키거나 방향키로 날짜를 고르면 상위 콘텐츠가 보여요. Enter를 누르면 그날 상세가 열려요."><defs><linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".13"/><stop offset="100%" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>${grid}${paths}${dots}${labels}</svg>`;
}
function compactNumber(value) { const abs = Math.abs(value); return abs >= 1e8 ? `${(value / 1e8).toFixed(1).replace('.0', '')}억` : abs >= 1e4 ? `${(value / 1e4).toFixed(1).replace('.0', '')}만` : number(Math.round(value)); }
function commandModal(){
  if(typeof openWorkspaceCommand==='function'){openWorkspaceCommand();return;}
  if(waFeature('clients')&&typeof clientSearchOpen==='function'){clientSearchOpen();return;}
  modal('빠른 검색','채널이나 메뉴 이름으로 찾아가요.',`<label class="command-input">${searchIcon()}<input type="search" data-command-search aria-label="채널 또는 메뉴 검색" placeholder="채널, 담당자, 메뉴 검색" autocomplete="off"></label><div class="command-results" aria-live="polite"></div><div class="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 이동 <kbd>Enter</kbd> 선택</span><span><kbd>Esc</kbd> 닫기</span></div>`);
  renderCommandResults('');
}
function renderCommandResults(value){
  const menuAliases={
    path:'path 패스 라이프 상담·정착 상담 정착 유학',
    lectures:'shift 시프트 아카데미 강의 특강',
    members:'사람·조직 사람 조직 직원',
    'ops-approvals':'운영 승인함 승인 릴스 댓글 dm 패치 영업 팔로업 시안 헤르메스 텔레그램',
    'origin-board':'오리진 현황판 판 기획 설계 구현 검수 지시 요청 대표 지시 origin board directive',
    'ops-health':'운영 현황 자동화 워크플로우 계기판 시스템 건강 자기개선 rsi',
    research:'수집함 공유한 게시물 수집 자료 트렌드 레퍼런스',
    crm:'고객 고객관리 통합함 문의 유학 상담 프로젝트 학생',
    'workflow-board':'워크플로우 계기판 자동화 예약 github 허깅페이스 모델',
    rsi:'시스템 건강 자기개선 rsi 제안',
    collected:'수집 자료 공모전 지원사업 벤치마킹 오픈소스',
    tips:'공유한 게시물 팁 링크 시안',
    admin:'관리자 권한 초대 계정',
    settings:'설정 비밀번호 알림',
  };
  const menuBadge=id=>{
    if(id==='messenger'){
      const n=Math.max(0,Number(typeof workspaceModule==='object'&&workspaceModule?.summary?.messenger?.unread)||0);
      return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 안 읽은 메시지 ${n}개</span>`:'';
    }
    if(typeof workspaceAdminAllowed==='function'&&!workspaceAdminAllowed())return '';
    if(id==='ops-approvals'&&typeof opsApprovalsPendingCount==='function'){const n=opsApprovalsPendingCount();return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 승인 대기 ${n}건</span>`:'';}
    if(id==='origin-board'&&typeof originBoardPendingCount==='function'){const n=originBoardPendingCount();return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 확인을 기다리는 설계 ${n}건</span>`:'';}
    if(id==='tips'&&typeof tipSharesWaitingCount==='function'){const n=tipSharesWaitingCount();return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 고르실 시안 ${n}개</span>`:'';}
    if(id==='collected'&&typeof collectedUndecided==='function'){const n=collectedUndecided();return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 판단 전 ${n}개</span>`:'';}
    if(id==='workflow-board'&&typeof workflowBoardAttentionCount==='function'){
      const n=workflowBoardAttentionCount();
      if(n)return `<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 확인 필요 ${n}건</span>`;
      if(typeof workflowBoardStaleFlag==='function'&&workflowBoardStaleFlag())return '<b class="command-badge is-stale" aria-hidden="true">!</b><span class="sr-only">, 동기화 확인 필요</span>';
    }
    if(id==='rsi'&&typeof rsiHealthUndecided==='function'){const n=rsiHealthUndecided();return n?`<b class="command-badge" aria-hidden="true">${n>99?'99+':n}</b><span class="sr-only">, 판단 전 제안 ${n}개</span>`:'';}
    return '';
  };
  const q=value.trim().toLocaleLowerCase(),menuQ=value.trim().toLowerCase();
  const utilTabs=workspaceUtilityTabs(),utilIds=new Set(utilTabs.map(([id])=>id));
  const adminShortcuts=menuQ&&(typeof workspaceAdminAllowed==='function'?workspaceAdminAllowed():(isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode())))
    ?[['tips','공유한 게시물','inbox'],...(typeof collectedPage==='function'?[['collected','수집 자료','download']]:[]),...(typeof workflowBoardPage==='function'?[['workflow-board','워크플로우 계기판','grid']]:[]),...(typeof rsiHealthPage==='function'?[['rsi','시스템 건강','chart']]:[])].filter(([id])=>!utilIds.has(id))
    :[];
  const menus=[...workspaceAvailableTabs().map(([id,label,glyph])=>[id,workspaceNavDisplayLabel(id,label),glyph,label]),...workspaceMarketingTabs.filter(([id])=>waViewAllowed(id)).map(([id,label,glyph])=>[id,`마케팅 · ${label}`,glyph,label]),...utilTabs.map(([id,label,glyph])=>[id,label,glyph,label]),...adminShortcuts.map(([id,label,glyph])=>[id,label,glyph,label])].filter(([id,display,,raw])=>!menuQ||`${display} ${raw} ${menuAliases[id]||''}`.toLowerCase().includes(menuQ));
  const channels=(state.data?.channels||[]).filter(c=>!q||channelSearchText(c).includes(q)).slice(0,8);
  $('.command-results',overlay).innerHTML=`${menus.length?'<div class="command-label">메뉴</div>':''}${menus.map(([id,label,glyph])=>`<button class="command-item" data-action="command-tab" data-tab="${id}">${icon(glyph)}<span>${label}</span>${menuBadge(id)}${icon('right')}</button>`).join('')}${channels.length?'<div class="command-label">채널</div>':''}${channels.map(c=>`<button class="command-item" data-action="command-channel" data-id="${escape(c.id)}">${platformMark(c.platform)}<span><strong>${escape(channelName(c))}</strong><small>${escape((c.owners||[]).map(u=>u.name).join(', '))} · ${escape(c.teamName||'팀 없음')}</small></span>${icon('right')}</button>`).join('')}${!menus.length&&!channels.length?'<p class="command-empty">맞는 결과가 없어요. 다른 이름으로 찾아보세요.</p>':''}`;
}
document.addEventListener('input',event=>{if(event.target.matches('[data-command-search]'))renderCommandResults(event.target.value);});
document.addEventListener('keydown',event=>{
  // Ctrl K(설계 3.3): 한글 조합 중이면 아무것도 하지 않는다. 글 쓰는 칸 안이거나 위에 층(대화상자, 덮개, 도구 서랍, 오른쪽 클릭 메뉴, 겹쳐 뜬 사이드바)이 열려 있으면
  // 명령창을 열지 않되 브라우저 주소창으로 초점이 튀지 않게 막는다. 수정 요청을 쓰다 눌러도 명령창이 끼어들지 않는다.
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&(event.code==='KeyK'||String(event.key||'').toLowerCase()==='k')){
    if(!state.user||event.defaultPrevented||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    const writing=typeof wsIsEditable==='function'?wsIsEditable(document.activeElement):/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'');
    const layered=typeof wsLayerOpen==='function'?wsLayerOpen():overlay.children.length>0;
    if(!writing&&!layered)commandModal();
    return;
  }
  const search=$('[data-command-search]',overlay);
  if(search&&!event.isComposing&&event.keyCode!==229&&['ArrowDown','ArrowUp','Enter'].includes(event.key)){
    const buttons=[...overlay.querySelectorAll('.command-item')],index=buttons.indexOf(document.activeElement);if(!buttons.length)return;
    if(event.key==='Enter'&&document.activeElement===search){event.preventDefault();buttons[0].click();}
    else if(event.key!=='Enter'){event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}
  }
  const point=event.target.closest?.('[data-chart-point]');
  if(point&&['Enter',' ','ArrowLeft','ArrowRight'].includes(event.key)){
    event.preventDefault();if(event.key==='Enter'||event.key===' '){point.dispatchEvent(new MouseEvent('click',{bubbles:true}));return;}
    const points=[...point.closest('svg').querySelectorAll('[data-chart-point]')],next=points[(points.indexOf(point)+(event.key==='ArrowRight'?1:-1)+points.length)%points.length];point.setAttribute('tabindex','-1');next.setAttribute('tabindex','0');next.focus();
  }
});
function dailySection(report) {
  const days = report?.daily || [];
  return `<section class="section"><div class="section-head"><div><h2>일별 기록</h2><p>날짜를 누르면 그날의 콘텐츠별 수치와 증가량이 열려요.</p></div></div><div class="table-wrap desktop-only"><table class="data-table"><thead><tr><th>날짜</th>${METRICS.map(([, label]) => `<th>${label}<br><span class="legend-muted">그날 누적 / 전날 대비</span></th>`).join('')}<th>새 콘텐츠</th></tr></thead><tbody>${days.length ? [...days].reverse().map(row => `<tr><td><button class="text-button row-date" data-action="day" data-date="${row.date}">${formatDate(row.date)} <span class="muted tiny">${new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(row.date + 'T00:00:00Z'))}</span>${icon('right')}</button></td>${METRICS.map(([key]) => `<td><span class="num">${number(row.metrics?.[key]?.total)}</span><span class="subnum">${delta(row.metrics?.[key]?.change?.delta)}</span></td>`).join('')}<td>${number(row.newPosts)}</td></tr>`).join('') : '<tr><td colspan="9" class="muted table-empty-cell">선택 기간을 불러오고 있어요.</td></tr>'}</tbody></table></div><div class="daily-card-list">${[...days].reverse().map(row => `<button class="daily-card" data-action="day" data-date="${row.date}"><span class="daily-card-head"><strong>${formatDate(row.date)} <small>${new Intl.DateTimeFormat('ko-KR',{weekday:'short',timeZone:'UTC'}).format(new Date(row.date+'T00:00:00Z'))}</small></strong><span>새 콘텐츠 ${number(row.newPosts)}개 ${icon('right')}</span></span><span class="daily-card-metrics">${['views','likes','followers'].map(key => `<span><small>${METRICS.find(row=>row[0]===key)[1]}</small><strong>${number(row.metrics?.[key]?.total)}</strong>${delta(row.metrics?.[key]?.change?.delta)}</span>`).join('')}</span></button>`).join('')}</div><p class="table-foot">조회수는 확인한 콘텐츠를 더한 값이라 채널 전체 조회수와 다를 수 있어요. 도달은 콘텐츠마다 센 사람 수를 더한 값이라 겹치는 사람이 있어요. —는 기록이 없거나 비교할 수 없다는 뜻이에요. 하루 증감은 두 날 모두 기록이 있는 것만 비교하고, 새 콘텐츠는 게시 전을 0으로 봐요.</p></section>`;
}
function groupsSection(report) {
  const groups = report?.groups || [];
  if (!groups.length) return '';
  return `<section class="section"><div class="section-head"><div><h2>채널별 성과</h2><p>종료일까지 최근 기록을 더한 값이에요. 아래 작은 숫자는 이 기간 증감이에요.</p></div><span class="subtle">${groups.length}개 채널</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>채널</th><th>콘텐츠</th>${METRICS.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${groups.map(group => { const channel = state.data.channels.find(row => row.id === group.id); return `<tr><td><button class="text-button row-label" data-action="channel-detail" data-id="${escape(group.id)}">${escape(channel ? channelName(channel) : group.label)}</button><div class="tiny muted">${escape(channel ? platformLabel(channel.platform) : '')}</div></td><td>${number(group.postCount)}</td>${METRICS.map(([key]) => `<td>${metricCell(group.metrics?.[key])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></section>`;
}
function memberGroupsSection(report) {
  if (!canManageTeam() || !(report?.memberGroups || []).length) return '';
  return `<section class="section"><div class="section-head"><div><h2>담당자별 성과</h2><p>수집할 때의 담당자 기준이에요. 담당자가 바뀐 날을 건너는 증감은 비교하지 않아요.</p></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>담당자</th><th>채널</th>${METRICS.slice(0, 4).map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${report.memberGroups.map(member => `<tr><td><button class="text-button" data-action="member-filter" data-id="${escape(member.id)}">${escape(member.name)}</button></td><td>${number(member.channelCount)}</td>${METRICS.slice(0, 4).map(([key]) => `<td>${metricCell(member.metrics?.[key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="table-foot">${escape(report.memberGroupsBasis || '수집할 때의 담당자로 셌어요. 담당자를 알 수 없는 옛 기록은 빼고, 여럿이 맡은 채널은 회사 합계에서 한 번만 세요.')}</p></section>`;
}
function periodSection(report) {
  if (!report) return '';
  const comparable = report.metrics?.views?.period;
  return `<section class="section"><div class="section-head"><div><h2>기간별 증감</h2><p>${escape(state.start.replaceAll('-', '.'))} — ${escape(state.end.replaceAll('-', '.'))} · 같은 대상의 시작 전날과 종료일 기록을 비교해요.</p></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>지표</th><th>최근 합계</th><th>이 기간 증감</th><th>증감률</th><th>직전 기간 증감</th><th>직전 증감률</th><th>비교 / 전체</th></tr></thead><tbody>${METRICS.map(([key, label]) => { const metric = report.metrics?.[key]; return `<tr><td>${label}</td><td class="num">${number(metric?.latest)}</td><td class="num">${delta(metric?.period?.delta)}</td><td>${validNumber(metric?.period?.rate) ? delta(metric.period.rate, '%') : '—'}</td><td>${delta(metric?.previousPeriod?.delta)}</td><td>${validNumber(metric?.previousPeriod?.rate) ? delta(metric.previousPeriod.rate, '%') : '—'}</td><td>${number(metric?.period?.count ?? 0)} / ${number(metric?.period?.eligible ?? 0)}</td></tr>`; }).join('')}</tbody></table></div><p class="table-foot">비교 기준일 ${escape(comparable?.baseDate || '—')} · 직전 기간은 이 기간과 날수가 같아요. 두 기간에 비교한 대상 수는 다를 수 있어요. 기준 수치가 0이거나 기록이 없으면 증감률은 —예요.</p></section>`;
}
function passwordPanel() {
  return `<section class="settings-panel section"><h2>내 회사 비밀번호</h2><p>회사 계정 이메일 <strong>${escape(state.user?.email || '')}</strong> · 회사 비밀번호 ${state.passwordSet === false ? '아직 없음' : '정해 둠'}</p>${passwordForm()}</section>`;
}
// Shared by the settings page and the login information window every crew can open. Without a password there is nothing to confirm.
function passwordForm() {
  const set = state.passwordSet !== false;
  return `<form class="form-stack" data-form="password"><div class="form-error" role="alert"></div><input type="text" name="username" autocomplete="username" value="${escape(state.user?.email || '')}" readonly hidden>${set ? '<label class="field">현재 비밀번호<input name="oldPassword" type="password" required autocomplete="current-password" placeholder="지금 쓰는 비밀번호"></label>' : ''}<div class="field-row"><label class="field">새 비밀번호<input name="password" type="password" required minlength="9" maxlength="256" autocomplete="new-password" placeholder="9자 이상으로 입력해 주세요"></label><label class="field">새 비밀번호 확인<input name="confirmPassword" type="password" required minlength="9" maxlength="256" autocomplete="new-password" placeholder="한 번 더 입력해 주세요"></label></div><p class="tiny muted">${set ? `${isAdmin() ? '현재 비밀번호가 기억나지 않으면 서버를 맡은 운영 담당에게 「관리자 복구 링크」(30분)를 부탁해 주세요.' : '현재 비밀번호가 기억나지 않으면 관리자에게 비밀번호 재설정 링크를 부탁해 주세요.'} 바꾸면 이 기기는 그대로이고, 다른 기기의 로그인은 끝나요.` : '아직 회사 비밀번호가 없어요. 새 비밀번호만 정하면 회사 계정 이메일과 이 비밀번호로도 들어올 수 있어요.'}</p><div><button type="submit" class="btn primary">${set ? '비밀번호 바꾸기' : '비밀번호 정하기'}</button></div></form>`;
}
async function loginInfoModal() {
  // Opened from the settings window, whose entry button disappears: closing returns to the account button instead.
  const fromDialog = overlay.contains(document.activeElement);
  modal('로그인 정보', escape(state.user?.name || ''), '<p class="notice" role="status">로그인 정보를 불러오고 있어요.</p>');
  if (fromDialog) state.returnFocus = $('[data-action="marin-account"]') || $('#ws-tools-toggle') || null;
  const request = state.modalRequest;
  try {
    const [me, synk] = await Promise.all([api('/api/me'), typeof synkCompanyRequest === 'function' ? synkCompanyRequest('status').catch(() => null) : null]);
    const body = $('.modal-body', overlay); if (request !== state.modalRequest || !body) return;
    state.passwordSet = me.passwordSet === true;
    // The status names a SYNK ID login email only to the SYNK session that came in with it (synk-identity.mjs status).
    const loginEmail = String(synk?.loginEmail || ''), companyEmail = String(me.user?.email || '');
    const synkLine = !synk?.enabled ? 'SYNK ID 로그인은 준비 중이에요.' : synk.linked ? (loginEmail ? `연결돼 있어요. 지금 들어온 SYNK ID 이메일: ${loginEmail}` : '연결돼 있어요. 로그인 화면의 「SYNK ID로 로그인」으로 비밀번호 없이 들어올 수 있어요.') : '아직 연결 전이에요. 연결해 두면 로그인 화면의 「SYNK ID로 로그인」으로 비밀번호 없이 들어올 수 있어요.';
    const differs = loginEmail && loginEmail.toLowerCase() !== companyEmail.toLowerCase() ? '<p class="notice login-info-differs">회사 계정 이메일과 SYNK ID 로그인 이메일이 달라요. 어느 쪽으로 들어와도 같은 회사 계정이지만, 회사 비밀번호 칸에는 회사 계정 이메일을 넣어 주세요.</p>' : '';
    body.innerHTML = `<dl class="login-info"><div><dt>회사 계정 이메일</dt><dd>${escape(companyEmail)}</dd></div><div><dt>회사 비밀번호</dt><dd>${state.passwordSet ? '정해 둠' : '아직 없음'}</dd></div><div><dt>SYNK ID</dt><dd>${escape(synkLine)}${synk?.enabled ? ' <button type="button" class="text-button" data-action="synk-id-account">연결 관리</button>' : ''}</dd></div></dl>${differs}${passwordForm()}`;
    $('form[data-form="password"] input:not([hidden])', body)?.focus();
  } catch (error) { const body = $('.modal-body', overlay); if (request === state.modalRequest && body) body.innerHTML = `<div class="form-error" role="alert">${escape(error.message)}</div>`; }
}
function recentRuns(limit = 10) {
  const runs = (state.data.runs || []).slice(0, limit);
  if (!runs.length) return '';
  return `<section class="section"><div class="section-head"><div><h2>최근 수집 기록</h2><p>어느 채널을 수집했고 어디서 막혔는지 보여요.</p></div>${state.tab==='settings'?button('새로고침', 'refresh', 'refresh', 'small'):''}</div><div class="run-list">${runs.map(run => `<div class="run">${statusBadge(run.status)}<div class="run-body"><div class="run-title">${escape(run.channelName || channelName(state.data.channels.find(row => row.id === run.channelId)))}</div><div class="run-message">${escape(run.message || (run.status === 'running' ? '채널에서 최신 기록을 가져오고 있어요.' : '수집이 끝났어요.'))}</div><div class="run-time">${time(run.startedAt)}${run.finishedAt ? ` → ${time(run.finishedAt)}` : ''}</div></div></div>`).join('')}</div></section>`;
}
function channelsPage() {
  const channels=scopedChannels(),active=channels.filter(row=>row.active!==false),issues=active.filter(channelNeedsAttention).length;
  const actions=!isViewer()?button('모두 수집','collect-all','refresh','',channels.some(channelJobActive)?'disabled':'')+button('채널 등록','add-channel','plus','primary'):'';
  return `${pageHeading('','채널과 수집','계정 연결, 담당자, 수집 상태를 여기서 관리해요.',actions)}${contextBar({period:false})}<div class="channel-management-summary"><div><span>관리 중</span><strong>${active.length}</strong></div><div><span>연결됨</span><strong>${active.filter(row=>row.connected).length}</strong></div><div class="${issues?'needs-attention':''}"><span>살펴볼 것</span><strong>${issues}</strong></div><button type="button" class="text-button" data-action="refresh">${icon('refresh')}새로고침</button></div><div class="channel-status-filters" aria-label="채널 상태">${[['all','전체'],['attention','살펴볼 것'],['connected','연결됨'],['archived','보관됨']].map(([id,label])=>`<button type="button" data-action="channel-status" data-filter="${id}" aria-pressed="${state.channelStatus===id}" class="${state.channelStatus===id?'active':''}">${label}</button>`).join('')}</div>${channels.length?`${channelToolbar(channels)}<div class="channel-list">${channels.map(channelCard).join('')}</div><div id="channel-search-empty" ${channels.some(channelVisible)?'hidden':''}>${empty('조건에 맞는 채널이 없어요','다른 상태를 선택하거나 검색어를 바꿔 보세요.','',true,'link')}</div>`:empty('첫 채널을 등록해 주세요','등록하면 연결과 수집 상태가 여기에 보여요.','',false,'link')}<details class="collection-history"><summary>최근 수집 기록</summary>${recentRuns(12)}</details>`;
}
function channelNeedsAttention(channel){
  if(channel.active===false)return false;
  const health=healthItems().find(row=>row.channelId===channel.id);
  return health?health.action==='connect'||/error|failed|partial|expired|reconnect/.test(health.status):autoSupported(channel.platform)&&!channel.connected;
}
function channelCollectionNote(channel){
  const item=healthItems().find(row=>row.channelId===channel.id);
  if(!item||(!item.nextRetryAt&&!/partial/.test(item.status)))return '';
  return `<div class="channel-collection-note"><span>${escape(item.reason||item.label||'결과 기다리는 중')}</span>${item.nextRetryAt?`<small>다시 시도 ${time(item.nextRetryAt)}</small>`:''}</div>`;
}
function channelCard(channel) {
  const inactive = channel.active === false, supported = autoSupported(channel.platform);
  return `<article class="channel-card ${inactive ? 'inactive' : ''}" data-channel-card="${escape(channel.id)}" ${channelVisible(channel) ? '' : 'hidden'}><div class="channel-card-top">${platformMark(channel.platform)}<div class="channel-title-block"><span class="channel-platform">${escape(platformLabel(channel.platform))}</span><h3 class="channel-title">${escape(channelName(channel))}</h3></div>${supported ? statusBadge(inactive ? 'archived' : channel.status,channel.connected) : '<span class="status-badge">기록만 보관</span>'}</div><a class="channel-url" href="${escape(safeUrl(channel.canonicalUrl))}" target="_blank" rel="noopener noreferrer">${escape(channel.handle || channel.canonicalUrl)} ${icon('external')}</a><div class="channel-ownership"><span class="owner-avatar">${escape(channel.owners?.[0]?.name?.slice(0,1) || '?')}</span><div><strong>${escape((channel.owners || []).map(row => row.name).join(', ') || '담당자 없음')}</strong><span>${escape(channel.teamName || (state.data.teams || []).find(team => team.id === channel.teamId)?.name || '팀 없음')}</span></div></div>${channel.pendingHandoff ? '<div class="handoff-banner">'+icon('users')+'<span><strong>담당자 바꾸는 중</strong>새 담당자가 계정을 연결하면 끝나요.</span></div>' : ''}${channel.lastError ? `<div class="channel-error">${escape(channel.lastError)}</div>` : ''}${channel.warnings?.length ? `<div class="channel-warning">${channel.warnings.map(escape).join('<br>')}</div>` : ''}${channelCollectionNote(channel)}<div data-collection-result>${typeof ssCollectionProgress==='function'?ssCollectionProgress(channel.collectionProgress):''}</div><div class="channel-last">${icon('clock')}${channel.lastCollectedAt ? `최근 API 수집 ${time(channel.lastCollectedAt)}` : channel.externalCollection?.lastObservedAtAnyKind ? `최근 화면·파일 확인 ${time(channel.externalCollection.lastObservedAtAnyKind)}` : 'API 수집 기록 없음'}</div><div class="channel-bottom">${canConnectChannel(channel) ? button(!supported ? '안내 보기' : channel.connected ? '연결 관리' : '계정 연결','connect','link','small',`data-id="${escape(channel.id)}"`) : ''}${!inactive && supported && canEditChannel(channel) ? button('수집','collect','refresh','small',`data-id="${escape(channel.id)}" ${['running','queued','collecting'].includes(channel.status) ? 'disabled' : ''}`) : ''}${canManageChannelOwners(channel) ? button('담당자','owners','users','small quiet',`data-id="${escape(channel.id)}"`) : ''}${button('담당 기록','channel-history','','small quiet',`data-id="${escape(channel.id)}"`)}${canEditChannel(channel) ? button('정보 수정','channel-settings','settings','small quiet',`data-id="${escape(channel.id)}"`) : ''}</div></article>`;
}

function channelSearchText(channel) { return [channelName(channel), channel.canonicalUrl, ...(channel.owners || []).map(row => row.name)].join(' ').toLocaleLowerCase(); }
function channelVisible(channel) { return scopedChannels().some(row => row.id === channel.id) && (state.channelStatus==='all'||(state.channelStatus==='attention'&&channelNeedsAttention(channel))||(state.channelStatus==='connected'&&channel.active!==false&&channel.connected)||(state.channelStatus==='archived'&&channel.active===false)) && (!state.channelPlatform || platformKey(channel.platform) === state.channelPlatform) && channelSearchText(channel).includes(state.channelSearch.trim().toLocaleLowerCase()); }
function channelToolbar(channels) { return `<div class="channel-toolbar"><label class="search-field">${icon('link')}<input type="search" aria-label="채널과 담당자 검색" data-channel-search value="${escape(state.channelSearch)}" placeholder="채널 이름, 주소, 담당자로 찾기"></label><select class="filter-select" aria-label="등록 채널 플랫폼" data-channel-platform><option value="">모든 플랫폼</option>${[...new Set(channels.map(row => platformKey(row.platform)))].map(key => `<option value="${escape(key)}" ${state.channelPlatform === key ? 'selected' : ''}>${escape(platformLabel(key))}</option>`).join('')}</select><span class="tiny muted" id="channel-visible-count">${channels.filter(channelVisible).length}개 채널</span></div>`; }
function filterChannelCards() { let count = 0; document.querySelectorAll('[data-channel-card]').forEach(card => { const channel = state.data.channels.find(row => row.id === card.dataset.channelCard); const visible = channel && channelVisible(channel); card.hidden = !visible; if (visible) count++; }); const label = $('#channel-visible-count'); if (label) label.textContent = `${count}개 채널`; const empty = $('#channel-search-empty'); if (empty) empty.hidden = count > 0; }
function membersPage() { return organizationPage(); }
function pulseAutoReplyPanel() {
  // PULSE 고객 문의 자동 안내(2026-10-19). 관리자에게만 서버가 설정을 실어 보낸다. 키는 다시 보여 주지 않는다.
  const s = state.data.pulseAutoReply;
  if (!s) return '';
  const usage = s.usage || {}, money = value => '$' + (Number(value) || 0).toFixed(2);
  const status = s.enabled ? '켜짐' : '꺼짐', keyLine = s.configured ? `연결된 키 ${escape(s.keyHint || '')}` : '아직 키가 없어요';
  const warnText = s.keyState === 'credit-low' ? '크레딧이 부족해 지금은 「담당자에게 전달했어요」 고정 안내만 보내요. 크레딧이 들어온 키를 다시 저장하면 이어서 답해요.' : s.keyState === 'key-invalid' ? '키가 거절됐어요(만료·삭제·권한). 지금은 고정 안내만 보내요. 새 키를 저장하면 이어서 답해요.' : '';
  const warn = warnText ? `<div class="note-box">${icon('info')}<div>${escape(warnText)}</div></div>` : '';
  const reasonText = { 'project-daily-limit': '프로젝트 하루 수 초과', budget: '한도 초과', 'credit-low': '크레딧 부족', 'key-invalid': '키 거절', api: '호출 실패', 'invalid-output': '답 검사에서 걸림', 'invalid-response': '응답 이상', 'stop-refusal': '답을 거절함', 'stop-max_tokens': '답이 너무 김', disabled: '꺼져 있었음', answered: '담당자가 먼저 답함', 'facts-error': '프로젝트 사실을 못 읽음', 'stale-sending': '서버가 호출 중 꺼짐', 'stale-claimed': '서버가 준비 중 꺼짐', 'post-error': '대화에 못 붙임', project: '프로젝트가 보관됨', target: '문의가 처리됨', capacity: '대화가 꽉 참' };
  const errorText = { timeout: '시간 초과', network: '연결 끊김', api_error: '서비스 오류', overloaded_error: '서비스 혼잡', rate_limit_error: '호출이 많음', not_found_error: '모델을 찾지 못함', invalid_request_error: '요청 거절' };
  const resultText = row => row.status === 'answered' ? (row.decision === 'handoff' ? '자동 안내(담당자 전달)' : '자동 안내') : row.status === 'fallback' ? '고정 안내' : row.status === 'skipped' ? '건너뜀' : '처리 중';
  const recent = (s.recent || []).slice(0, 5).map(row => `<li>${escape(new Date(row.claimedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))} · ${escape(resultText(row))}${row.reason ? ' · ' + escape(reasonText[row.reason] || row.reason) : ''}${row.reason === 'api' && row.error ? '(' + escape(errorText[row.error] || row.error) + ')' : ''}${Number.isFinite(row.costUsd) ? ' · ' + money(row.costUsd) : ''}</li>`).join('');
  return `<section class="settings-panel" data-pulse-auto-reply><h2>PULSE 고객 문의 자동 안내</h2><p>고객이 PULSE에서 문의를 남기면 그 프로젝트에서 고객에게 이미 보이는 사실만으로 먼저 답하고 「자동 안내」로 표시해요. 가격·범위·일정 변경·환불처럼 사람이 정할 일은 담당자에게 넘기고, 문의는 담당자 할 일에 그대로 남아요. 서버에서 돌아서 이 컴퓨터가 꺼져 있어도 답해요.</p>${warn}<p class="small">지금 ${status} · ${keyLine} · 오늘 답 ${Number(usage.todayCount) || 0}건·고정 안내 ${Number(usage.todayFallbacks) || 0}건 ${money(usage.todayUsd)} · 이번 달 ${money(usage.monthUsd)} / 한도 ${money(s.monthlyUsd)}</p><form class="form-stack" data-form="pulse-auto-reply"><div class="form-error" role="alert"></div><label class="check-row"><input type="checkbox" name="enabled" ${s.requested ? 'checked' : ''}><span>문의에 자동 안내로 먼저 답하기</span></label><label class="field">Claude API 키<input name="apiKey" type="password" autocomplete="off" spellcheck="false" maxlength="512" placeholder="${s.configured ? '바꿀 때만 넣어 주세요' : 'sk-ant-로 시작하는 키'}"><small>키는 서버에 암호화해 두고 다시 보여 주지 않아요.</small></label><label class="field">하루 한도(달러)<input name="dailyUsd" type="number" min="0.1" max="50" step="0.1" value="${escape(String(s.dailyUsd))}"></label><label class="field">한 달 한도(달러)<input name="monthlyUsd" type="number" min="1" max="500" step="1" value="${escape(String(s.monthlyUsd))}"></label><label class="field">프로젝트당 하루 자동 안내<input name="perProjectDaily" type="number" min="1" max="50" step="1" value="${escape(String(s.perProjectDaily))}"><small>한도를 넘으면 담당자에게 넘긴다는 고정 안내만 보내요.</small></label>${s.configured ? '<label class="check-row"><input type="checkbox" name="removeKey"><span>저장된 키 지우기(자동 안내도 꺼져요)</span></label>' : ''}<div><button type="submit" class="btn primary">자동 안내 설정 저장</button></div></form>${recent ? `<details><summary>최근 문의 처리 ${Math.min((s.recent || []).length, 5)}건</summary><ul class="small">${recent}</ul></details>` : ''}</section>`;
}
// 11-13: 전체 수집은 하루 한 번 또는 두 번(기본 09 · 21시). 서버 schedule.hoursKst를 그대로 보이고, 없으면(옛 설정) hourKst 하나만 — 실제로 도는 횟수를 부풀리지 않는다. 설정이 아예 없을 때만 기본 09 · 21.
function settingsHours(schedule = {}) { const ok = h => Number.isInteger(h) && h >= 0 && h <= 23; const list = Array.isArray(schedule.hoursKst) ? [...new Set(schedule.hoursKst.filter(ok))].sort((a, b) => a - b).slice(0, 2) : []; if (list.length) return [list[0], list[1] ?? null]; return ok(schedule.hourKst) ? [schedule.hourKst, null] : [9, 21]; }
function settingsHoursPayload(values = {}) { const first = values.hourKst === '' || values.hourKst === undefined ? NaN : Number(values.hourKst), second = values.hourKst2 === '' || values.hourKst2 === undefined ? null : Number(values.hourKst2); const ok = h => Number.isInteger(h) && h >= 0 && h <= 23; if (!ok(first)) throw new Error('첫 수집 시각을 골라 주세요.'); return second === null || !ok(second) || second === first ? [first] : [first, second].sort((a, b) => a - b); }
function settingsHoursFields(schedule = {}) { const [first, second] = settingsHours(schedule), option = (h, on) => `<option value="${h}" ${on ? 'selected' : ''}>${String(h).padStart(2, '0')}:00 · 한국 시간</option>`, hours = Array.from({ length: 24 }, (_, i) => i), nextMs = Date.parse(schedule.nextAt || ''), nextKst = Number.isFinite(nextMs) ? new Date(nextMs + 9 * 3600e3) : null, nextLine = schedule.enabled === false ? '지금 자동 수집이 꺼져 있어요. ' : nextKst ? `다음 전체 수집 예정: ${nextKst.getUTCMonth() + 1}월 ${nextKst.getUTCDate()}일 ${String(nextKst.getUTCHours()).padStart(2, '0')}:${String(nextKst.getUTCMinutes()).padStart(2, '0')} (한국 시간) · ` : ''; return `<div class="field settings-hours" role="group" aria-labelledby="settings-hours-title"><span id="settings-hours-title">전체 수집 시각 · 하루 한 번 또는 두 번</span><div class="field-row"><label class="field">첫째 시각<select name="hourKst">${hours.map(h => option(h, h === first)).join('')}</select></label><label class="field">둘째 시각<select name="hourKst2"><option value="" ${second === null ? 'selected' : ''}>없음 · 하루 한 번</option>${hours.map(h => option(h, h === second)).join('')}</select></label></div><small>${nextLine}${Array.isArray(schedule.hoursKst) ? '' : '지금 서버 설정은 하루 한 번이에요. 둘째 시각을 고르고 저장하면 두 번 모아요. '}둘째 시각을 「없음」으로 두면 하루 한 번, 첫째와 같은 시각이면 한 번으로 저장해요. 최근 7일 게시물은 이와 따로 30분마다 확인해요. 서버가 꺼져 있으면 수집하지 않아요.</small></div>`; }
function settingsPage() {
  const rawSchedule = state.data.schedule || {}, schedule = { ...rawSchedule, nextAt: rawSchedule.nextAt ?? state.data.collection?.nextCollectionAt ?? null };
  const legacyCard = state.data.legacyImportAvailable === false ? '' : `<section class="settings-panel"><h2>예전 SYNK 기록 가져오기</h2><p>개인용 SNS 성장 기록장에 있던 채널과 직접 적은 기록을 이 회사 공간으로 가져와요.</p><div class="note-box">${icon('inbox')}<div>이미 가져온 것은 다시 만들지 않아요. 가져온 채널은 관리자가 맡게 되고, 채널 카드에서 담당자를 바꿀 수 있어요.</div></div><div class="mt-23">${button('예전 기록 가져오기', 'import-legacy', 'download')}</div></section>`;
  return `<header class="page-heading"><div><h1>설정</h1><p>회사 이름, 수집 시각, 플랫폼 연결을 정해요.</p></div></header><div class="settings-grid"><section class="settings-panel"><h2>회사와 수집 시각</h2><p>서버가 켜져 있을 때 한국 시간으로 수집해요.</p><form class="form-stack" data-form="settings" data-initial-company="${escape(state.data.companyName || 'SYNK')}" data-initial-enabled="${schedule.enabled ? '1' : '0'}" data-initial-hours="${escape(settingsHours(schedule).filter(h => h !== null).join(','))}"><div class="form-error" role="alert"></div><label class="field">회사 이름<input name="companyName" value="${escape(state.data.companyName || 'SYNK')}" required maxlength="100"></label><label class="check-row"><input type="checkbox" name="enabled" ${schedule.enabled ? 'checked' : ''}><span>자동 수집 (정한 시각마다 전체 + 30분마다 최근 게시물)</span></label>${settingsHoursFields(schedule)}<label class="field">광고 메일 보낸 곳 전화번호 · 선택<input name="contactPhone" value="${escape(schedule.contactPhone || '')}" maxlength="40" data-initial="${escape(schedule.contactPhone || '')}" placeholder="예) 02-1234-5678"></label><label class="field">광고 메일 보낸 곳 주소 · 선택<input name="businessAddress" value="${escape(schedule.businessAddress || '')}" maxlength="200" data-initial="${escape(schedule.businessAddress || '')}" placeholder="예) 서울특별시 ○○구 …"><small>후속 안내(광고) 메일 발송에 필요한 법정 표시 정보예요.</small></label>${schedule.contactPhone && schedule.businessAddress && /^\+?(?:\(\d{1,5}\)|\d)(?:(?:\s*[-.]\s*|\s)?(?:\(\d{1,5}\)|\d))*$/.test(String(schedule.contactPhone).trim()) && !/\([^)]*\)\s*\(/.test(String(schedule.contactPhone).trim()) && (String(schedule.contactPhone).match(/\d/g) || []).length >= 7 && (String(schedule.contactPhone).match(/\d/g) || []).length <= 20 ? '<small>후속 안내(광고) 메일 발송에 필요한 보낸 곳 정보가 준비됐어요. 발송 시점에 비어 있으면 대기 중이던 메일은 건너뛰고 다시 보내지 않아요.</small>' : '<small class="warn">전화번호와 주소를 모두 저장해야 후속 안내(광고) 메일이 나가요. 비어 있는 동안은 새 발송을 만들지 않고, 이미 대기 중이던 메일은 발송 시점에 비어 있으면 건너뛰어요.</small>'}<div><button type="submit" class="btn primary">저장</button></div></form></section>${pulseAutoReplyPanel()}${legacyCard}</div>${passwordPanel()}<section class="section"><div class="section-head"><div><h2>플랫폼 연결 준비</h2><p>관리자가 한 번 준비해 두면 크루는 채널마다 ‘계정 연결’을 눌러 자기 계정으로 연결해요.</p></div></div><div class="capability-grid">${(state.data.capabilities || []).filter(row => autoSupported(row.id)).map(capabilityCard).join('')}</div></section>${recentRuns()}`;
}
function capabilityCard(capability) {
  const provider = providerFor(capability.id), requirements = requirementText(provider?.requirements || capability.requirements);
  const metricNames = Array.isArray(capability.metrics) ? capability.metrics.map(item => typeof item === 'string' ? METRICS.find(row => row[0] === item)?.[1] || item : item.label || item.key).join(' · ') : '';
  return `<article class="capability"><div class="capability-title">${platformMark(capability.id)}<span>${escape(capability.label || platformLabel(capability.id))}</span><span class="status-badge push-right ${provider?.configured ? 'good' : 'warn'}">${provider?.configured ? '준비됨' : '준비 전'}</span></div><ul>${requirements.map(item => `<li>${escape(item)}</li>`).join('')}</ul>${metricNames ? `<div class="metrics-label">받는 수치 · ${escape(metricNames)}<br>계정 종류·권한·콘텐츠에 따라 빠지는 수치가 있어요.</div>` : ''}<div class="link-row mt-16">${button('연결 준비하기', 'provider', 'settings', 'small', `data-platform="${escape(capability.id)}"`)}${capability.docsUrl ? `<a href="${escape(safeUrl(capability.docsUrl))}" target="_blank" rel="noopener noreferrer" class="tiny">플랫폼 연결 안내 ↗</a>` : ''}</div></article>`;
}

function modal(title, subtitle, body, wide = false, drawer = false) {
  if(typeof hideChartLeaders==='function')hideChartLeaders();
  if(state.workspaceToolsOpen&&typeof setWorkspaceToolsOpen==='function'){document.getElementById('ws-tools-toggle')?.focus({preventScroll:true});setWorkspaceToolsOpen(false,{restoreFocus:false});}
  state.modalRequest++;
  if(!(overlay.querySelector('.modal')&&state.returnFocus&&!app.contains(document.activeElement))){
    state.returnFocus = document.activeElement;
    state.returnFocusContext = { userId: state.user?.id || null, tab: state.tab };
  }
  overlay.innerHTML = `<div class="modal-backdrop ${drawer ? 'drawer-backdrop' : ''}"><section class="modal ${wide ? 'wide' : ''} ${drawer ? 'drawer' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-head"><div><h2 id="modal-title">${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div><button type="button" class="modal-close" data-action="close-modal" aria-label="닫기">${icon('close')}</button></header><div class="modal-body">${body}</div></section></div>`;
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => (overlay.querySelector('input:not([type="hidden"]),textarea,select') || overlay.querySelector('button'))?.focus());
}
function closeModal() {
  if(typeof clientSearchCancel==='function')clientSearchCancel();
  const active=document.activeElement,canRestore=!active||active===document.body||active===document.documentElement||overlay.contains(active);
  const returnFocus=state.returnFocus,context=state.returnFocusContext;
  const sameContext=!context||(context.userId===(state.user?.id||null)&&context.tab===state.tab);
  state.modalRequest++; overlay.innerHTML = ''; document.body.classList.remove('modal-open'); state.returnFocus = null; state.returnFocusContext = null;
  if(canRestore&&sameContext&&returnFocus){
    if(returnFocus.isConnected!==false&&!returnFocus.disabled&&!returnFocus.closest?.('[inert],[hidden]')){returnFocus.focus?.();}
    else{
      const selector=returnFocus.hasAttribute?['data-action','data-org-action','data-tab','data-mode','data-view','data-metric','data-filter','data-org-filter','data-brand','data-date','data-scope','data-range','data-chart','data-id','data-channel-search','data-channel-platform','data-scope-team','data-comparison-filter','data-demo-persona','data-history-action','data-history-field','data-history-value','data-history-date','data-team-trend-action','data-team-trend-value','data-team-trend-team','data-team-trend-compare','data-team-trend-date','data-admin-search','data-admin-company','data-admin-status','data-admin-tab','data-admin-member','data-admin-action','data-admin-invite-status','data-admin-preset'].filter(key=>returnFocus.hasAttribute(key)).map(key=>`[${key}="${CSS.escape(returnFocus.getAttribute(key))}"]`).join(''):'';
      const matched=selector?app.querySelector(selector):null;
      if(matched&&!matched.disabled&&!matched.closest('[inert],[hidden]')){matched.focus({preventScroll:true});}
      else if(returnFocus.hasAttribute?.('data-org-action')||returnFocus.closest?.('.organization-page')){
        app.querySelector('.organization-page [data-org-action="reset"],.organization-page [data-org-filter="query"],.organization-page [data-org-action="refresh"]')?.focus({preventScroll:true});
      }
    }
  }
  if(typeof adminOnModalClosed==='function')adminOnModalClosed();
}
function addChannelModal() { modal('채널 등록', '채널 주소를 한 줄에 하나씩 붙여 넣어 주세요.', `<form class="form-stack" data-form="add-channels"><div class="form-error" role="alert"></div><label class="field">채널 주소<textarea name="urls" required placeholder="https://www.youtube.com/@우리채널\nhttps://www.instagram.com/우리계정/\nhttps://www.facebook.com/우리페이지\nhttps://www.tiktok.com/@우리계정"></textarea><small>여러 주소를 한 번에 등록할 수 있어요. 이미 있는 주소는 건너뛰어요.</small></label>${isAdmin() ? `<label class="field">담당자<select name="ownerId">${(state.data.members || []).filter(row => row.active !== false && row.role !== 'viewer').map(row => `<option value="${escape(row.id)}" ${row.id === state.user.id ? 'selected' : ''}>${escape(row.name)}</option>`).join('')}</select></label>` : ''}<div class="note-box">${icon('info')}<div>등록한 뒤 채널 카드에서 <strong>계정 연결</strong>을 눌러 주세요. 첫 수집이 끝나면 콘텐츠와 수치가 보여요.</div></div><div class="modal-actions">${button('취소', 'close-modal')}<button type="submit" class="btn primary">등록하기${icon('plus')}</button></div></form>`); }
async function dayModal(date) {
  modal(`${escape(date.replaceAll('-', '.'))}의 기록`, '그날 기록과 콘텐츠마다 전날보다 늘거나 준 양이에요.', '<div class="loading-panel"><span class="loading-line"></span></div>', true, true);
  const request = ++state.modalRequest;
  try {
    const report = await api(`/api/day?${query({ date, start: undefined, end: undefined })}`);
    if (request !== state.modalRequest) return;
    const day = report.daily?.find(row => row.date === date), metrics = report.metrics || day?.metrics || {};
    const posts = report.byPost || [];
    $('.modal-body', overlay).innerHTML = `<div class="day-metrics">${METRICS.map(([key, label]) => { const metric = metrics[key]; return `<div class="day-metric"><div class="label">${label}</div><div class="number">${number(metric?.total)}</div><div>${delta(metric?.day?.delta ?? metric?.change?.delta)} <span class="tiny muted">전날 대비</span></div><div class="tiny muted mt-5">그날 기록 ${number(metric?.count ?? 0)} / ${number(metric?.eligible ?? 0)}</div></div>`; }).join('')}</div><div class="section-head"><div><h3>콘텐츠별 수치</h3><p>큰 숫자는 그날 누적, 아래 숫자는 전날보다 늘거나 준 양이에요.</p></div><span class="subtle">${posts.length}개 콘텐츠</span></div>${posts.length ? `<div class="table-wrap desktop-only"><table class="data-table"><thead><tr><th>콘텐츠</th>${METRICS.filter(row => row[0] !== 'followers').map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${[...posts].sort((a, b) => (b.metrics?.views?.day?.delta ?? -Infinity) - (a.metrics?.views?.day?.delta ?? -Infinity)).map(post => `<tr><td class="post-cell"><a class="post-title" href="${escape(safeUrl(post.url))}" target="_blank" rel="noopener noreferrer">${escape(post.title || '제목 없는 콘텐츠')} ↗</a><div class="post-meta">${escape(channelName(state.data.channels.find(row => row.id === post.channelId)))} · ${escape(post.publishedDate || '')}${post.publishedDate === date ? ' <span class="status-badge good">새로 올림</span>' : ''}</div></td>${METRICS.filter(row => row[0] !== 'followers').map(([key]) => `<td><span class="num">${number(post.metrics?.[key]?.total)}</span><span class="subnum">${delta(post.metrics?.[key]?.day?.delta)}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="day-post-list mobile-only">${posts.map(post => `<article class="day-post-card"><a class="post-title" href="${escape(safeUrl(post.url))}" target="_blank" rel="noopener noreferrer">${escape(post.title || '제목 없는 콘텐츠')} ↗</a><p class="post-meta">${escape(channelName(state.data.channels.find(row=>row.id===post.channelId)))} · ${escape(post.publishedDate || '')}</p><div class="day-post-metrics">${METRICS.filter(row=>row[0]!=='followers').map(([key,label])=>`<div><span>${label}</span><strong>${number(post.metrics?.[key]?.total)}</strong>${delta(post.metrics?.[key]?.day?.delta)}</div>`).join('')}</div></article>`).join('')}</div>` : empty('이 날짜까지 확인한 콘텐츠가 없어요', '콘텐츠를 수집하면 게시물이 여기에 보여요.', '', true, 'inbox')}<p class="table-foot">팔로워·구독자는 채널 수치라 콘텐츠마다 나누지 않아요. 받지 못한 수치를 0으로 채우지 않고, 수집하기 전 날짜도 짐작해 채우지 않아요.</p>`;
  } catch (err) { if (request === state.modalRequest) $('.modal-body', overlay).innerHTML = `<div class="form-error">${escape(err.message)}</div>`; }
}
function connectModal(id) {
  const channel = state.data.channels.find(row => row.id === id); if (!channel) return;
  if (!autoSupported(channel.platform)) { modal(`${escape(platformLabel(channel.platform))} 수집 안내`, escape(channelName(channel)), '<div class="note-box">' + icon('info') + '<div>이 플랫폼은 채널 주소와 예전 기록만 보관해요. 자동 수집은 YouTube·Instagram·Facebook·TikTok만 돼요. 예전 기록은 전체 현황에서 볼 수 있어요.</div></div>'); return; }
  const provider = providerFor(channel.platform), capability = capabilityFor(channel.platform);
  const requirements = requirementText(capability?.requirements);
  const key = platformKey(channel.platform);
  const meta = ['instagram', 'facebook'].includes(key);
  const authTypes = key === 'instagram' ? [['instagram-login','Instagram 로그인 토큰'],['instagram-facebook','Facebook에 연결된 Instagram 토큰']] : [['facebook-page','Facebook 페이지 토큰'],['facebook-user','Facebook 사용자 토큰']];
  const commentConnection = meta && provider?.configured ? `<div class="mt-15"><a class="btn" href="/api/oauth/${encodeURIComponent(key)}/start?channelId=${encodeURIComponent(id)}&amp;comments=1">${icon('link')}댓글 권한 연결</a><p class="tiny muted mt-10">댓글을 읽고 답하는 권한을 더 받아요. 연결한 뒤 SNS 문의함에서 댓글 수집을 켜면 자동으로 가져와요.</p></div>` : '';
  const publishingConnection = (meta || key === 'youtube') && provider?.configured ? `<div class="mt-15"><a class="btn" href="/api/oauth/${encodeURIComponent(key)}/start?channelId=${encodeURIComponent(id)}&amp;publishing=1">${icon('link')}게시 권한 연결</a><p class="tiny muted mt-10">연결한 뒤 SNS · 마케팅의 계정 화면에서 이 계정 줄의 「권한 확인 후 자동 게시 켜기」를 눌러 주세요. 권한만 연결해서는 예약 게시가 시작되지 않아요.</p></div>` : '';
  const manualFields = key === 'youtube' ? '<label class="field">YouTube 공개 통계 키<input name="apiKey" type="password" autocomplete="off" required placeholder="Google Cloud에서 만든 키 붙여 넣기"></label>' : `${meta ? `<label class="field">토큰 종류<select name="authType" required>${authTypes.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>` : ''}<label class="field">액세스 토큰<input name="accessToken" type="password" autocomplete="off" required placeholder="권한을 받은 토큰 붙여 넣기"></label>${meta ? `<label class="field">${key === 'instagram' ? 'Instagram 프로페셔널 계정 번호' : 'Facebook 페이지 번호'}<input name="accountId" required autocomplete="off" inputmode="numeric"><small>${key === 'instagram' ? '개발자 앱 번호가 아니라 Instagram 계정의 숫자 번호를 넣어 주세요.' : '연결할 회사 페이지의 숫자 번호를 넣어 주세요.'}</small></label><label class="field">Meta 연결 버전<input name="apiVersion" placeholder="비워 두면 기본 버전" autocomplete="off"></label><p class="tiny muted">저장하기 전에 Meta에서 실제 계정과 허락된 권한을 확인해요. 이때 댓글이나 답장은 보내지 않아요.</p>` : ''}`;
  modal(`${escape(platformLabel(channel.platform))} 계정 연결`, escape(channelName(channel)), `<div class="connection-status">${statusBadge(channel.status, channel.connected)} <span class="tiny muted">${channel.connected ? '연결돼 있어요 · 수집이 되는지는 채널 카드에 보여요' : '아직 연결하지 않았어요'}</span></div><div class="connection-help">${requirements.length ? `<ul>${requirements.map(item => `<li>${escape(item)}</li>`).join('')}</ul>` : '<p>이 페이지를 관리하는 계정으로 로그인하고, 수치를 볼 권한을 허락해 주세요.</p>'}${capability?.docsUrl ? `<a href="${escape(safeUrl(capability.docsUrl))}" target="_blank" rel="noopener noreferrer">플랫폼 연결 안내 ↗</a>` : ''}</div>${provider?.configured ? `<a class="btn primary" href="/api/oauth/${encodeURIComponent(key)}/start?channelId=${encodeURIComponent(id)}">${icon('link')}${escape(platformLabel(channel.platform))}에서 ${channel.connected ? '다시 연결' : '계정 연결'}</a><p class="tiny muted mt-13">플랫폼 로그인 화면에서 맡은 계정과 페이지가 맞는지 봐 주세요.</p>` : `<div class="note-box">${icon('info')}<div><strong>관리자가 먼저 연결을 준비해야 해요.</strong><br>${isAdmin() ? '설정에서 플랫폼 연결을 준비하면 크루가 자기 계정으로 연결할 수 있어요.' : '관리자에게 이 플랫폼 연결을 준비해 달라고 해 주세요. 준비되면 여기서 바로 로그인할 수 있어요.'}</div></div>${isAdmin() ? `<div class="mt-15">${button('연결 준비하기', 'provider', 'settings', '', `data-platform="${escape(key)}"`)}</div>` : ''}`}${commentConnection}${publishingConnection}${channel.connected && canEditChannel(channel) ? `<div class="mt-20">${button('연결 끊기', 'disconnect', '', 'small danger', `data-id="${escape(id)}"`)}</div>` : ''}${isAdmin() ? `<details class="advanced"><summary>토큰·키로 직접 연결 (관리자)</summary><p class="tiny muted mt-10">이미 받아 둔 토큰이나 키가 있을 때만 써요. 저장한 값은 다시 보여 주지 않아요.</p><form class="form-stack" data-form="connection" data-id="${escape(id)}"><div class="form-error" role="alert"></div>${manualFields}<button type="submit" class="btn">${meta ? '확인하고 연결' : '저장하고 연결'}</button></form></details>` : ''}`);
}
function providerModal(platform) {
  const key = platformKey(platform), provider = providerFor(key), capability = capabilityFor(key);
  modal(`${escape(platformLabel(platform))} 연결 준비`, '한 번 해 두면 크루가 각자 계정을 연결할 수 있어요.', `<form class="form-stack" data-form="provider" data-platform="${escape(key)}"><div class="form-error" role="alert"></div><div class="note-box">${icon('info')}<div>플랫폼 개발자 앱에서 수치를 볼 권한을 승인받은 뒤 아래를 채워 주세요. <strong>여기에 저장한다고 계정이 연결되지는 않아요.</strong> 크루가 채널마다 계정을 연결해야 해요.</div></div>${provider?.redirectUri ? `<label class="field">로그인 뒤 돌아올 주소<div class="link-row"><input readonly value="${escape(provider.redirectUri)}" aria-label="로그인 뒤 돌아올 주소"><button type="button" class="btn small" data-action="copy" data-value="${escape(provider.redirectUri)}">${icon('copy')}복사</button></div><small>플랫폼 개발자 앱의 리디렉션 주소 칸에 그대로 넣어 주세요.</small></label>` : ''}<label class="field">${key === 'tiktok' ? '클라이언트 키' : '앱 ID'}<input name="clientId" autocomplete="off" placeholder="${provider?.configured ? '바꿀 때만 입력' : '개발자 앱 화면에서 복사'}"></label><label class="field">앱 시크릿 코드<input name="clientSecret" type="password" autocomplete="new-password" placeholder="${provider?.configured ? '바꿀 때만 입력' : '개발자 앱 화면에서 복사'}"><small>저장한 코드는 다시 보여 주지 않아요.</small></label>${key === 'youtube' ? '<label class="field">YouTube 공개 통계 키 <span class="muted tiny">선택</span><input name="apiKey" type="password" autocomplete="off" placeholder="Google Cloud에서 만든 키"><small>이 키를 넣어 두면 YouTube 채널의 공개 수치를 모을 수 있어요.</small></label>' : ''}${capability?.docsUrl ? `<a class="tiny" href="${escape(safeUrl(capability.docsUrl))}" target="_blank" rel="noopener noreferrer">${escape(platformLabel(platform))} 연결 안내 ↗</a>` : ''}<div class="modal-actions">${button('취소', 'close-modal')}<button type="submit" class="btn primary">저장</button></div></form>`);
}
function teamOptions(selected = '', allowEmpty = true) { return `${allowEmpty ? '<option value="">팀 없음</option>' : ''}${(state.data.teams || []).filter(team => team.active !== false || team.id === selected).map(team => `<option value="${escape(team.id)}" ${team.id === selected ? 'selected' : ''}>${escape(team.name)}</option>`).join('')}`; }
function roleOptions(selected = 'member', admin = false) { return [...(admin ? ['admin'] : []),'manager','member','viewer'].map(role => `<option value="${role}" ${selected === role ? 'selected' : ''}>${roleLabel(role)}</option>`).join(''); }
function ownersModal(id) {
  const channel = state.data.channels.find(row => row.id === id); if (!channel || !canManageChannelOwners(channel)) return;
  modal('담당자 바꾸기',escape(channelName(channel)),`<form class="form-stack" data-form="owners" data-id="${escape(id)}"><div class="form-error" role="alert"></div>${channel.pendingHandoff ? '<div class="note-box">'+icon('clock')+'<div><strong>담당자를 바꾸는 중이에요.</strong>새 담당자가 계정을 연결하면 끝나요. 다른 사람으로 바꾸려면 「담당 기록」에서 지금 요청을 먼저 취소해 주세요.</div></div>' : ''}${isAdmin() ? `<label class="field">소속 팀<select name="teamId">${teamOptions(channel.teamId)}</select></label>` : ''}<div class="owner-options">${(state.data.members || []).filter(row => row.active !== false && row.role !== 'viewer').map(member => `<label class="check-row"><input type="checkbox" name="userIds" value="${escape(member.id)}" ${channel.owners?.some(owner => owner.id === member.id) ? 'checked' : ''}><span>${escape(member.name)} <small>${roleLabel(member.role)}</small><br><small>${escape(member.email)}</small></span></label>`).join('')}</div><label class="field">바꾸는 이유<input name="reason" maxlength="300" placeholder="예: 해외 운영팀으로 업무가 옮겨 감"></label><div class="note-box">${icon('info')}<div>계정을 연결한 담당자를 빼면 <strong>새 담당자가 계정을 연결할 때까지 지금 담당자가 그대로 맡아요.</strong> 예전 기록은 그때 담당자 몫으로 남고, 바뀐 날부터 비교를 새로 시작해요.</div></div><div class="modal-actions">${button('담당 기록','channel-history','','',`data-id="${escape(id)}"`)}<button class="btn primary" type="submit" ${channel.pendingHandoff ? 'disabled' : ''}>저장</button></div></form>`);
}
function inviteModal() { modal('직원 초대','회사·직무·담당 업무를 정하고 초대해요.',`<form class="form-stack" data-form="invite"><div class="form-error" role="alert"></div><label class="field">이름<input name="name" required maxlength="80" autocomplete="off" placeholder="이름을 입력해 주세요"></label><label class="field">로그인 이메일<input name="email" type="email" required maxlength="254" autocomplete="off" placeholder="name@company.com"></label><div class="field-row"><label class="field">소속 팀<select name="teamId">${teamOptions()}</select></label><label class="field">접근 권한<select name="role">${roleOptions()}</select></label></div>${waFields()}<p class="notice">팀장은 자기 팀을 관리하고, 보기 전용은 허락된 팀의 성과만 봐요. 초대 메일은 보내지 않으니 만든 링크를 직접 전해 주세요.</p><div class="modal-actions">${button('취소','close-modal')}<button type="submit" class="btn primary">초대 링크 만들기${icon('arrow')}</button></div></form>`); }
function teamModal(id) { const team = (state.data.teams || []).find(row => row.id === id); modal(team ? '팀 수정' : '새 팀 만들기','실제로 함께 일하는 사람들 단위로 만들어 주세요.',`<form class="form-stack" data-form="team" data-id="${escape(id || '')}"><div class="form-error" role="alert"></div><label class="field">팀 이름<input name="name" value="${escape(team?.name || '')}" required maxlength="80" placeholder="예: 콘텐츠팀"></label>${team ? `<label class="check-row"><input type="checkbox" name="active" ${team.active !== false ? 'checked' : ''}><span>운영 중인 팀</span></label><p class="notice">운영을 멈춰도 팀과 담당 기록은 남아요. 크루나 채널이 남아 있으면 먼저 다른 팀으로 옮겨 주세요.</p>` : ''}<div class="modal-actions">${button('취소','close-modal')}<button class="btn primary" type="submit">${team ? '저장' : '팀 만들기'}</button></div></form>`); }
function assignmentModal(id) {
  const member=(state.data.members||[]).find(row=>row.id===id),own=member?.id===state.user.id;
  if(!member||!isAdmin()||(member.role==='admin'&&!own))return;
  modal(own?'내 팀 정하기':'크루의 팀과 역할',escape(member.name),`<form class="form-stack" data-form="assignment" data-id="${escape(id)}"><div class="form-error" role="alert"></div><label class="field">소속 팀<select name="teamId">${teamOptions(member.teamId)}</select></label>${own?'<p class="muted">팀을 고르면 그 팀 대화방에 들어가요. 관리자 역할은 그대로예요.</p>':`<label class="field">역할<select name="role">${roleOptions(member.role)}</select></label><div class="note-box">${icon('lock')}<div>팀장은 자기 팀을, 실무자는 맡은 채널을 관리해요. 역할을 바꾸면 볼 수 있는 범위도 바뀌어요.</div></div>`}<div class="modal-actions">${button('취소','close-modal')}<button class="btn primary" type="submit">저장</button></div></form>`);
}
function channelSettingsModal(id) { const channel=state.data.channels.find(row=>row.id===id);if(!channel)return;modal('채널 정보',escape(channelName(channel)),`<form class="form-stack" data-form="channel-details" data-id="${escape(id)}"><div class="form-error" role="alert"></div><label class="field">보일 이름<input name="displayName" required maxlength="150" value="${escape(channel.displayName)}"></label><div class="field-row"><label class="field">브랜드 코드<input name="brand" maxlength="80" value="${escape(channel.brand || '')}" placeholder="예: PULSE"></label><label class="field">국가<input name="country" maxlength="80" value="${escape(channel.country || '')}" placeholder="예: 몽골"></label></div><label class="field">콘텐츠 언어<input name="language" maxlength="80" value="${escape(channel.language || '')}" placeholder="예: 몽골어"></label><div class="modal-actions">${button(channel.active===false?'다시 관리하기':'보관하기','archive','','quiet',`data-id="${escape(id)}"`)}<button type="submit" class="btn primary">저장</button></div></form>`); }
function postDrawer(id) {
  const post = (state.report?.byPost || []).find(row => row.id === id); if(!post)return; const channel=state.data.channels.find(row=>row.id===post.channelId);
  modal('콘텐츠 성과',`${escape(channelName(channel))} · ${escape(post.publishedDate || '')}`,`<div class="post-drawer-hero">${post.thumbnailUrl ? `<img src="${escape(safeUrl(post.thumbnailUrl))}" alt="">` : `<span class="content-placeholder">${icon('play')}</span>`}</div><h2 class="post-drawer-title">${escape(post.title || '제목 없는 콘텐츠')}</h2><a class="btn small" href="${escape(safeUrl(post.url))}" target="_blank" rel="noopener noreferrer">원본 열기 ${icon('external')}</a><div class="drawer-period"><strong>${state.start.replaceAll('-','.')} — ${state.end.replaceAll('-','.')}</strong><span>이 기간 · ${escape(scopeLabel())}</span></div><div class="post-metric-grid">${METRICS.filter(row=>row[0]!=='followers').map(([key,label])=>{const metric=post.metrics?.[key];return `<article><span>${label}</span><strong>${number(metric?.latest)}</strong><div>${delta(metric?.period?.delta)} <span>이 기간 증감</span></div><small>전날 대비 ${deltaText(metric?.day?.delta)}</small></article>`;}).join('')}</div><div class="note-box section">${icon('info')}<div>플랫폼이 주지 않거나 수집하지 못한 값은 —예요. 오래된 콘텐츠를 처음 수집한 수치는 오늘 늘어난 것으로 세지 않아요.</div></div>`,false,true);
}
// 채널 카드·담당자 창의 「담당 기록」과 빠른 검색의 채널이 여는 서랍. 10-02 원본을 git에 들일 때 빠져 단추가 오류만 띄웠다(10-20 되살림).
async function historyDrawer(id) {
  const channel = state.data.channels.find(row => row.id === id); if (!channel) return;
  modal('담당 기록', escape(channelName(channel)), '<div class="loading-panel"><span class="loading-line"></span></div>', false, true);
  const request = state.modalRequest;
  try {
    const result = await api(`/api/channels/${encodeURIComponent(id)}/history`);
    if (request !== state.modalRequest) return;
    const names = rows => (rows || []).map(row => row?.name).filter(Boolean).join(', ') || '담당자 없음';
    const teamName = teamId => (state.data.teams || []).find(team => team.id === teamId)?.name || '팀 없음';
    const reasonText = reason => ({migration:'처음 기록', assignment:'담당자 배정'})[reason] || reason;
    const sameOwners = event => names(event.beforeOwners) === names(event.afterOwners);
    const teamChanged = event => (event.beforeTeamId || null) !== (event.afterTeamId || null);
    const pending = (result.handoffs || []).filter(row => row.status === 'awaiting-connection');
    const changes = [...(result.events || [])].reverse().map(event => ({at: event.effectiveAt, html: `<h3>${event.baseline ? `처음 담당 · ${escape(names(event.afterOwners))}` : sameOwners(event) && teamChanged(event) ? `팀 ${escape(teamName(event.beforeTeamId))}${icon('arrow')}${escape(teamName(event.afterTeamId))}` : `${escape(names(event.beforeOwners))}${icon('arrow')}${escape(names(event.afterOwners))}`}</h3>${event.reason && !event.baseline ? `<p>${escape(reasonText(event.reason))}</p>` : ''}${!event.baseline && !sameOwners(event) && teamChanged(event) ? `<p>팀 ${escape(teamName(event.beforeTeamId))} → ${escape(teamName(event.afterTeamId))}</p>` : ''}${!event.baseline && event.actor ? `<p>${escape(event.actor.name)} 님이 바꿨어요</p>` : ''}`}));
    const cancelled = (result.handoffs || []).filter(row => row.status === 'cancelled').map(row => ({at: row.cancelledAt || row.requestedAt, html: `<h3>${escape(names(row.fromOwners))}${icon('arrow')}${escape(names(row.toOwners))} · 취소됨</h3>${row.reason ? `<p>${escape(row.reason)}</p>` : ''}`}));
    const items = [...changes, ...cancelled].filter(item => item.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const current = `<div class="history-current"><div class="eyebrow">지금 담당</div><h3>${escape(names(channel.owners))}</h3><p>${escape(channel.teamName || teamName(channel.teamId))}</p></div>`;
    const handoffs = pending.map(row => `<div class="handoff-card"><span class="status-badge warn">담당자 바꾸는 중</span><h3>${escape(names(row.fromOwners))} ${icon('arrow')} ${escape(names(row.toOwners))}</h3><p>새 담당자가 계정을 연결하면 끝나요. 그때까지는 지금 담당자가 맡아요.</p>${row.reason ? `<span class="muted">${escape(row.reason)}</span>` : ''}${canManageChannelOwners(channel) ? `<div class="mt-15">${button('담당자 바꾸기 취소', 'cancel-handoff', '', 'small', `data-id="${escape(id)}"`)}</div>` : ''}</div>`).join('');
    const timeline = items.length ? `<div class="history-timeline">${items.map(item => `<article class="history-event"><span class="history-point" aria-hidden="true"></span><div class="history-date">${escape(time(item.at))}</div>${item.html}</article>`).join('')}</div>` : empty('담당 기록이 아직 없어요', '담당자를 바꾸면 여기에 차례로 남아요.', '', true, 'users');
    $('.modal-body', overlay).innerHTML = `${current}${handoffs}<section class="section"><div class="section-head"><div><h3>바뀐 내역</h3><p>최근 것부터 보여요. 성과는 그때 담당자 몫으로 남아요.</p></div></div>${timeline}</section>`;
  } catch (err) { if (request === state.modalRequest) $('.modal-body', overlay).innerHTML = `<div class="form-error">${escape(err.message)}</div>`; }
}

function confirmModal(title, explanation, action, id = '') { modal(title, '', `<p class="notice">${explanation}</p><div class="form-error" role="alert"></div><div class="modal-actions">${button('취소', 'close-modal')}${button('확인', action, '', 'primary', `data-id="${escape(id)}"`)}</div>`); }

document.addEventListener('toggle', event => {
  const target=event.target;
  // The company password row (login screen): only a person opening it moves focus; opening by itself (SYNK ID not ready) leaves focus where it is.
  if(target?.id==='auth-company'){if(target.open&&document.activeElement===target.querySelector('summary')){const email=target.querySelector('input[name="email"]');(email&&!email.value?email:target.querySelector('input[name="password"]'))?.focus();}return;}
  if(target.id!=='growth-home-extras'||!target.isConnected||state.tab!=='overview')return;
  const opened=target.open&&!state.homeExtrasOpen;state.homeExtrasOpen=target.open;
  if(opened&&!isDemoMode())void loadHype();
},true);
document.addEventListener('click', async event => {
  if (event.target.classList.contains('modal-backdrop')) { closeModal(); return; }
  const target = event.target.closest('[data-action]'); if (!target || target.disabled) return;
  const action = target.dataset.action, id = target.dataset.id;
  try {
    if(action==='workspace-tools-toggle'||action==='workspace-sidebar-toggle'||action==='workspace-mobile-menu'){setWorkspaceToolsOpen(!workspaceToolsOpen());return;}
    if(action==='workspace-tools-close'||action==='workspace-sidebar-close'||action==='workspace-mobile-close'){setWorkspaceToolsOpen(false);return;}
    if(target.closest('#ws-tools-drawer')&&typeof setWorkspaceToolsOpen==='function'){document.getElementById('ws-tools-toggle')?.focus({preventScroll:true});setWorkspaceToolsOpen(false,{restoreFocus:false});}
    if(action==='device-notifications-open'){closeModal();void globalThis.SynkDeviceNotifications?.open();return;}
    if (action === 'share-workspace') { shareWorkspaceView(); return; }
    if (action === 'messenger-retry') { retryWorkspaceModule(); return; }
    if (action === 'command') { commandModal(); return; }
    if (action === 'origin-directive') { if(typeof openOriginDirectiveModal==='function')openOriginDirectiveModal(); return; }
    if (action === 'growth-metric') { if(METRICS.some(([key])=>key===target.dataset.metric))state.metric=target.dataset.metric; render(); return; }
    if (action === 'metric-focus') { state.ownerId = ''; state.platform = ''; state.channel = ''; state.metric = target.dataset.metric; state.tab = 'analysis'; state.report = null; await loadReport(); workspaceScrollTop(); return; }
    if (action === 'platform-focus') { state.platform = target.dataset.platform; state.channel = ''; state.ownerId = ''; state.tab = 'analysis'; state.report = null; await loadReport(); workspaceScrollTop(); return; }
    if(action==='report-view'){selectWorkspaceView(target.dataset.view);state.report=null;await loadReport();workspaceScrollTop();return;}
    if(action==='marketing-section'){selectWorkspaceView(target.dataset.tab);state.error='';state.report=null;render();if(reportTabs())await loadReport();if(state.tab==='content')await loadContentWorkspace();workspaceScrollTop();return;}
    if(action==='channel-status'){state.channelStatus=target.dataset.filter;render();return;}
    if(action==='workspace-manage'){modal('워크스페이스 관리','',`<div class="workspace-management-links">${workspaceUtilityTabs().map(([id,label,glyph])=>button(label,'command-tab',glyph,'',`data-tab="${id}"`)).join('')}</div>`);return;}
    if (action === 'command-tab') { closeModal(); selectWorkspaceView(target.dataset.tab); state.report = null; render(); if(reportTabs())await loadReport(); if(state.tab==='content')await loadContentWorkspace(); workspaceScrollTop(); return; }
    if (action === 'command-channel') { closeModal(); state.scope = 'all'; state.teamId = ''; state.channelSearch = ''; state.channelPlatform = ''; state.tab = 'channels'; render(); await historyDrawer(id); return; }
    if (action === 'reload') { location.reload(); return; }
    if (action === 'reload-legacy-report') { void ensureLegacyReportAssets({ force: true }).then(() => { if (isMarketingWorkspace()) render(); }); render(); return; }
    if (action === 'auth-login') { if(typeof releaseWorkspaceEntryInvite==='function')releaseWorkspaceEntryInvite();state.authMode = 'login'; state.authToken = ''; state.resetLink = null; renderAuth(); const email = $('#auth-form input[name="email"]'); if (email?.closest('details:not([open])')) $('.auth-form-card h1, .auth-form-card h2')?.focus(); else email?.focus(); return; }
    if (action === 'auth-reset-retry') { if (state.authMode !== 'reset' || !state.authToken) return; state.resetLink = null; renderAuth(); await inspectResetLink(); return; }
    if (action === 'auth-help') { state.authMode = 'help'; state.authToken = ''; state.resetLink = null; state.authNotice = ''; renderAuth(); $('.auth-form-card h1, .auth-form-card h2')?.focus?.(); return; }
    if (action === 'account-login-info') { await loginInfoModal(); return; }
    if (action === 'member-password-reset') { const row = state.data.members.find(row => row.id === id); if (!row) return; confirmModal('비밀번호 재설정 링크를 만들까요?', `${escape(row.name)} 님(${escape(row.email || '')})이 새 비밀번호를 정할 수 있는 링크를 만들어요. 60분 동안 한 번 쓸 수 있고, 전에 만든 링크는 못 쓰게 돼요. 링크를 직접 열어 봐도 비밀번호를 넣기 전에는 아무것도 바뀌지 않아요.`, 'member-password-reset-confirm', id); return; }
    if (action === 'member-password-reset-confirm') { target.disabled = true; const result = await api(`/api/members/${encodeURIComponent(id)}/password-reset`, {}); const until = untilTime(result.expiresAt); const heading = $('#modal-title', overlay); if (heading) heading.textContent = '비밀번호 재설정 링크'; $('.modal-body', overlay).innerHTML = `<div class="invite-result"><div class="form-success">${escape(result.name)} 님의 비밀번호 재설정 링크를 만들었어요.</div><p class="notice">회사 계정 이메일 <strong>${escape(result.loginId)}</strong> · ${escape(until)}까지 한 번 쓸 수 있어요. 아래 링크를 그 크루에게만 직접 보내 주세요.</p><div class="link-row"><input readonly aria-label="비밀번호 재설정 링크" value="${escape(result.resetUrl)}">${button('복사', 'copy', 'copy', '', `data-value="${escape(result.resetUrl)}"`)}</div><p class="tiny muted">링크에서 새 비밀번호를 정하면 그 크루의 다른 로그인은 모두 끝나요. 다시 만들면 이 링크는 못 써요.</p><div class="modal-actions">${button('닫기', 'close-modal')}</div></div>`; return; }
    if (action === 'scope') {
      state.scope=['mine','team'].includes(target.dataset.scope)?target.dataset.scope:'all';
      if(state.scope!=='team')state.teamId='';
      normalizeMarketingScope();state.ownerId='';state.channel='';state.platform='';state.report=null;render();if(reportTabs())await loadReport();return;
    }
    if (action === 'comparison-more') { state.comparisonExpanded = !state.comparisonExpanded; render(); return; }
    if (action === 'team-overview-retry') { await loadTeamOverview(true); return; }
    if (action === 'team-overview-select') { selectWorkspaceView('team','',id); await loadReport(); if(state.tab !== 'overview' || state.scope !== 'team' || state.teamId !== id) return; const detail = document.querySelector('.growth-summary, .marketing-scope-empty'); detail?.setAttribute('tabindex','-1'); detail?.focus({preventScroll:true}); detail?.scrollIntoView({behavior:'instant',block:'start'}); return; }
    if (action === 'team-scope') { selectWorkspaceView('team','',id);state.report=null;await loadReport();return; }
    if (action === 'analysis-view') { state.analysisView = target.dataset.view; render(); return; }
    if (action === 'analysis-content') { state.tab = 'analysis'; state.analysisView = 'content'; await loadReport(); return; }
    if (action === 'post-detail') { postDrawer(id); return; }
    if (action === 'hype-rules') { hypeRules(); return; }
    if (action === 'hype-preview') { hypePreview(); return; }
    if (action === 'hype-evidence') { hypeEvidence(id); return; }
    if (action === 'hype-refresh') { target.disabled = true; await loadHype(); return; }
    if (action === 'collection-filter') { state.collectionFilter = target.dataset.filter; render(); return; }
    if (action === 'collection-focus') { selectWorkspaceView('channels'); state.channelStatus='all'; state.channelSearch=''; state.channelPlatform=''; render(); document.querySelector(`[data-channel-card="${CSS.escape(id)}"]`)?.scrollIntoView({behavior:'smooth',block:'center'}); return; }
    if (action === 'channel-history') { await historyDrawer(id); return; }
    if (action === 'channel-settings') { channelSettingsModal(id); return; }
    if (action === 'team-edit') { if (isAdmin()) teamModal(id); return; }
    if (action === 'member-assignment') { if (isAdmin()) assignmentModal(id); return; }
    if (action === 'cancel-handoff') { confirmModal('담당자 바꾸기를 취소할까요?','지금 담당자와 연결은 그대로 두고, 새 담당자로 바꾸는 요청만 취소해요.','cancel-handoff-confirm',id); return; }
    if (action === 'cancel-handoff-confirm') { target.disabled = true; await api(`/api/channels/${encodeURIComponent(id)}/handoff/cancel`,{}); closeModal(); await loadState(); notify('담당자 바꾸기를 취소했어요.'); return; }
    if (action === 'tab') { if(target.tagName==='A'&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return; event.preventDefault(); selectWorkspaceView(target.dataset.tab); state.error = ''; state.report = null; render(); if (reportTabs()) await loadReport(); if(state.tab==='content')await loadContentWorkspace(); workspaceScrollTop(); return; }
    if (action === 'social-view') { selectWorkspaceView('social',target.dataset.view); state.error=''; render(); return; }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'logout') { const stamp=companyAuthSnapshot();await globalThis.SynkDeviceNotifications?.beforeLogout().catch(()=>{});if(!companyAuthCurrent(stamp))return;const logoutResult=await logoutSynkCompany(); if(!logoutResult.done)return; const teachingWarning=typeof logoutTeachingForCompany==='function'?await logoutTeachingForCompany():'';if(!companyAuthCurrent(stamp))return; clearInterval(pollTimer); clearInterval(hypePollTimer); clearPendingInviteRecovery(); state.hypeRequest++; state.hype = null; state.workspaceToolsOpen = false; state.workspaceMobileMenuOpen = false; state.pendingBareLanding = false; if(typeof resetContentWorkspace==='function')resetContentWorkspace(); if(typeof resetStudioWorkspace==='function')resetStudioWorkspace(); if(typeof socialWorkspaceReset==='function')socialWorkspaceReset(); if(typeof resetAdminWorkspace==='function')resetAdminWorkspace(); state.user = null; state.csrf = ''; state.data = null; state.report = null; state.authMode = 'login'; state.tab='home'; closeModal(); renderAuth(); if(logoutResult.warning||teachingWarning)notify([logoutResult.warning,teachingWarning].filter(Boolean).join(' ')); return; }
    if (action === 'refresh') { target.disabled = true; if(state.tab==='admin'&&typeof adminManualRefresh==='function'){await adminManualRefresh();notify('최신 상태로 불러왔어요.');return;} await loadState(); if (reportTabs()) await loadReport(); if(state.tab==='content')await loadContentWorkspace(); notify('최신 상태로 불러왔어요.'); return; }
    if (action === 'add-channel') { addChannelModal(); return; }
    if (action === 'day') { await dayModal(target.dataset.date); return; }
    if (action === 'chart-mode') { state.chartMode = target.dataset.mode; render(); return; }
    if (action === 'range') { state.range = target.dataset.range; if (state.range === 'custom') { render(); $('[data-date="start"]')?.focus(); return; } setRange(state.range); await loadReport(); return; }
    if (action === 'move-range') { moveRange(Number(target.dataset.direction)); await loadReport(); return; }
    if (action === 'channel-detail') { state.channel = id; state.tab = 'analysis'; await loadReport(); document.querySelector('.analysis-filters')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (action === 'member-filter') { state.tab = 'analysis'; state.ownerId = id; state.channel = ''; await loadReport(); document.querySelector('.analysis-filters')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (action === 'connect') { connectModal(id); return; }
    if (action === 'disconnect') { confirmModal('이 계정 연결을 끊을까요?', '연결 정보와 이 계정에서 자동으로 모은 콘텐츠·성장 기록이 지워져요. 직접 적었거나 예전 기록장에서 가져온 기록은 남아요. 다시 연결하면 그때부터 새로 모아요.', 'disconnect-confirm', id); return; }
    if (action === 'disconnect-confirm') { target.disabled = true; await api(`/api/channels/${encodeURIComponent(id)}/disconnect`, {}); closeModal(); await loadState(); await loadReport(); notify('연결을 끊고 자동으로 모은 기록을 지웠어요.'); return; }
    if (action === 'provider') { if (isAdmin()) providerModal(target.dataset.platform); return; }
    if (action === 'owners') { ownersModal(id); return; }
    if (action === 'invite') { inviteModal(); return; }
    if (action === 'collect' || action === 'collect-all') { target.disabled = true; const collection = await api(action === 'collect' ? `/api/channels/${encodeURIComponent(id)}/collect` : '/api/collect', action === 'collect-all' ? {scope:state.scope,teamId:state.teamId} : {}); await loadState(); if (action === 'collect-all' && !(collection.progress?.items?.length || collection.runs?.length)) { notify('이 범위에서 수집할 수 있는 계정이 없어요.'); return; } notify(action === 'collect-all' ? '계정별 수집 요청을 받았어요. 각 계정에서 진행 상황을 볼 수 있어요.' : '수집을 시작했어요.'); setTimeout(async () => { try { const changed = await loadState({ quiet: true }); if (changed && reportTabs()) await loadReport({ quiet: true }); } catch {} }, 1800); startPolling(); return; }
    if (action === 'copy') { try { await navigator.clipboard.writeText(target.dataset.value); notify('복사했어요.'); } catch { const field = target.closest('.link-row')?.querySelector('input'); field?.select(); notify('주소를 선택해 뒀어요. 복사해서 붙여 넣어 주세요.'); } return; }
    if (action === 'archive') { const row = state.data.channels.find(row => row.id === id); confirmModal(row.active === false ? '이 채널을 다시 관리할까요?' : '이 채널을 보관할까요?', '지금까지 모은 콘텐츠와 기록은 남아요. 보관하는 동안에는 자동 수집하지 않아요.', 'archive-confirm', id); return; }
    if (action === 'archive-confirm') { target.disabled = true; const row = state.data.channels.find(row => row.id === id); await api(`/api/channels/${encodeURIComponent(id)}/archive`, { active: row.active === false }); closeModal(); await loadState(); notify('채널 상태를 바꿨어요.'); return; }
    if (action === 'member-status') { const row = state.data.members.find(row => row.id === id); confirmModal(row.active === false ? '이 크루의 이용을 다시 허용할까요?' : '이 크루의 이용을 멈출까요?', `${escape(row.name)} 님의 ${row.active === false ? '로그인을 다시 허용해요.' : '로그인을 막고, 이 크루가 연결한 계정의 연결 정보와 자동으로 모은 기록을 지워요. 직접 적은 기록은 남아요.'}`, 'member-status-confirm', id); return; }
    if (action === 'member-status-confirm') { target.disabled = true; const row = state.data.members.find(row => row.id === id); await api(`/api/members/${encodeURIComponent(id)}/status`, { active: row.active === false }); closeModal(); await loadState(); notify('크루 이용 상태를 바꿨어요.'); return; }
    if (action === 'import-legacy') { confirmModal('예전 SYNK 기록을 가져올까요?', '개인 성장 기록장의 채널과 직접 적은 기록을 회사 공간으로 가져와요. 이미 있는 건 다시 만들지 않고, 원래 기록장도 그대로 둬요.', 'import-legacy-confirm'); return; }
    if (action === 'import-legacy-confirm') { target.disabled = true; const imported = await api('/api/import-legacy', {}); closeModal(); await loadState(); await loadReport(); notify(`새 채널 ${imported.added ?? 0}개를 가져왔어요.${imported.skipped?.length ? ` 지원하지 않는 주소 ${imported.skipped.length}개는 예전 기록장에 남겨 뒀어요.` : ' 담당자를 정해 주세요.'}`); return; }
  } catch (err) { if(err.code==='SESSION_CHANGED')return; target.disabled = false; const box = overlay.querySelector('.form-error'); if (box) box.textContent = err.message; else notify(err.message); }
});
document.addEventListener('change', async event => {
  const target = event.target;
  if (target.hasAttribute('data-comparison-filter')) { const field=target.dataset.comparisonFilter; if(field==='metric' && METRICS.some(([id])=>id===target.value))state.metric=target.value; if(field==='group')state.comparisonGroup=target.value; if(field==='mode' && ['latest','period'].includes(target.value))state.comparisonMode=target.value; state.comparisonExpanded=false; render(); return; }
  if (target.hasAttribute('data-scope-team')) { resetGrowthHistoryRange(); state.teamId = target.value; state.scope = 'team'; state.ownerId = ''; state.channel = ''; state.platform = ''; state.report = null; normalizeMarketingScope(); if (reportTabs()) await loadReport(); else render(); return; }
  if (target.hasAttribute('data-channel-platform')) { state.channelPlatform = target.value; filterChannelCards(); return; }
  if (target.dataset.filter) { state[target.dataset.filter] = target.value; if (target.dataset.filter !== 'channel') state.channel = ''; await loadReport(); }
  else if (target.dataset.chart === 'metric') { state.metric = target.value; render(); }
  else if (target.dataset.date) {
    const previous = state[target.dataset.date]; state[target.dataset.date] = target.value;
    if (!target.value || state.start > state.end || state.end > reportToday() || (Date.parse(state.end) - Date.parse(state.start)) / 86400000 > 365) { state[target.dataset.date] = previous; render(); notify('기간은 오늘까지, 366일 안으로 골라 주세요.'); return; }
    state.range = 'custom'; await loadReport();
  }
});
document.addEventListener('input', event => { if (event.target.hasAttribute('data-channel-search')) { state.channelSearch = event.target.value; filterChannelCards(); } });
document.addEventListener('submit', async event => {
  const form = event.target.closest('form[data-form]'); if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]'), error = form.querySelector('.form-error'), values = Object.fromEntries(new FormData(form));
  const inviteSubmit = form.dataset.form === 'invite', inviteStamp = inviteSubmit ? companyAuthSnapshot() : null, inviteModalRequest = state.modalRequest;
  const inviteOwned = () => Boolean(inviteStamp) && companyAuthCurrent(inviteStamp) && state.modalRequest === inviteModalRequest && form.isConnected !== false;
  if (submit) submit.disabled = true; if (error) error.textContent = '';
  try {
    switch (form.dataset.form) {
      case 'team': { await api(form.dataset.id ? `/api/teams/${encodeURIComponent(form.dataset.id)}` : '/api/teams', {name:values.name,...(form.dataset.id ? {active:values.active==='on'} : {})}); closeModal(); await loadState(); notify('팀 정보를 저장했어요.'); break; }
      case 'assignment': { if (values.role === 'manager' && !values.teamId) throw new Error('팀장은 팀을 꼭 골라야 해요.'); const ownTeam = form.dataset.id === state.user.id && state.user.role === 'admin'; await api(`/api/members/${encodeURIComponent(form.dataset.id)}/assignment`,{teamId:values.teamId || null,role:values.role}); closeModal(); await loadState(); notify(ownTeam ? '내 소속 팀을 저장했어요.' : '크루의 팀과 역할을 저장했어요.'); break; }
      case 'channel-details': { await api(`/api/channels/${encodeURIComponent(form.dataset.id)}/details`,values); closeModal(); await loadState(); notify('채널 정보를 저장했어요.'); break; }
      case 'password-reset': {
        // No session comes back (OWASP): the login screen opens with this login ID and the new password signs in as usual.
        if (values.password !== values.confirmPassword) throw new Error('새 비밀번호 두 칸이 서로 달라요.');
        let result;
        try { result = await api('/api/password-reset', { token: state.authToken, password: values.password }); }
        catch (error) { if (!error.status) throw new Error('연결이 끊겨 새 비밀번호를 저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'); throw error; }
        state.authMode = 'login'; state.authToken = ''; state.resetLink = null; state.authPrefill = String(result.loginId || '');
        state.authNotice = '새 회사 비밀번호를 정했어요. 이제부터는 아래 회사 계정 이메일과 새 비밀번호로 들어와요. 다른 기기의 로그인은 모두 끝났어요.';
        renderAuth(); break;
      }
      case 'auth': {
        if(!isDemoMode()&&typeof assertSynkCompanyPasswordAllowed==='function')assertSynkCompanyPasswordAllowed();
        const endpoint = state.authMode === 'join' ? '/api/join' : state.authMode === 'setup' ? '/api/setup' : '/api/login';
        if (state.authMode === 'join') values.token = state.authToken;
        if (state.authMode === 'setup') values.setupToken = state.authToken || values.setupToken;
        const entryAcceptance=endpoint==='/api/join'&&typeof beginWorkspaceEntryAcceptance==='function'&&beginWorkspaceEntryAcceptance();let signedIn=null;try{signedIn=await api(endpoint, values);}catch(error){if(entryAcceptance)failWorkspaceEntryAcceptance();throw error;}if(endpoint==='/api/join'&&typeof releaseWorkspaceEntryInvite==='function')releaseWorkspaceEntryInvite();state.authMode = 'login'; state.authToken = ''; state.authNotice = ''; state.authPrefill = '';
        if (endpoint === '/api/login' && typeof rememberWorkspaceLogin === 'function') rememberWorkspaceLogin('password');
        // PC 앱(native)에서는 비밀번호로 들어온 미연결 회사 계정을 방금 넣은 비밀번호로 지금 SYNK ID에 잇고 다시 싣는다(synk-id.js, 검정 구 4단계 7절)
        // 잇지 못하면 방금 만든 세션은 이미 끝났다. 가입 칸에는 이메일 칸이 없으니 로그인 칸을 새로 그리고 까닭을 안내로 보인다. 새로 그리면 연결 한 줄도 지금 SYNK ID로 다시 선다(회사 화면 검수 A1 · A2)
        if ((endpoint === '/api/join' || endpoint === '/api/login') && !isDemoMode() && typeof linkNativeCompanyAfterPassword === 'function') { const password = values.password; values.password = ''; let linked = false; try { linked = await linkNativeCompanyAfterPassword(password); } catch (linkError) { state.authMode = 'login'; state.authToken = ''; state.authNotice = linkError?.message || 'SYNK ID에 잇지 못했어요. 다시 로그인해 주세요.'; state.authPrefill = String(signedIn?.user?.email || values.email || ''); renderAuth(); break; } if (linked) break; }
        const synkEntry=!isDemoMode()&&typeof prepareSynkCompanyEntry==='function'?await prepareSynkCompanyEntry():true;if(synkEntry===false)break;
        const me = synkEntry?.me||await api('/api/me');if(!isDemoMode()&&typeof assertSynkPlatformIdentity==='function')assertSynkPlatformIdentity(me,synkEntry);state.platformUrl = me.platformUrl || null; state.passwordSet = me.passwordSet === true; state.user = me.user; state.csrf = me.csrfToken || ''; if(state.user&&!isDemoMode()&&typeof continueAfterLogin==='function'&&continueAfterLogin())break; const hadRequested = Boolean(state.requestedView?.[0]); if(state.user)selectRequestedView(); if(endpoint==='/api/login'&&!isDemoMode()&&!hadRequested&&location.search===''&&location.hash==='')state.pendingBareLanding=true; await loadState(); if(reportTabs())await loadReport(); if(state.tab==='content')await loadContentWorkspace(); startPolling(); break;
      }
      case 'add-channels': {
        const urls = values.urls.split(/\r?\n/).map(url => url.trim()).filter(Boolean), results = { added: [], existing: [], errors: [] };
        for (let index = 0; index < urls.length; index += 100) { const result = await api('/api/channels', { urls: urls.slice(index, index + 100).join('\n'), ...(values.ownerId ? { ownerId: values.ownerId } : {}) }); for (const key of Object.keys(results)) results[key].push(...(result[key] || [])); }
        await loadState();
        $('.modal-body', overlay).innerHTML = `<div class="form-success">새 채널 ${results.added.length}개 등록 · 이미 있음 ${results.existing.length}개${results.errors.length ? ` · 등록 못 함 ${results.errors.length}개` : ''}</div>${results.errors.length ? `<div class="batch-result"><div class="batch-summary">등록하지 못한 주소</div>${results.errors.map(row => `<div class="batch-entry"><div class="url">${escape(row.url)}</div><div>${escape(row.error)}</div></div>`).join('')}</div>` : ''}<p class="notice mt-20">채널 카드에서 계정을 연결하면 수집이 시작돼요.</p><div class="modal-actions">${button('채널 보기', 'registration-done', 'arrow', 'primary')}</div>`;
        $('.modal-body [data-action="registration-done"]', overlay).onclick = () => { closeModal(); state.tab = 'channels'; render(); }; break;
      }
      case 'connection': { const meta=['instagram','facebook'].includes(platformKey(state.data.channels.find(row=>row.id===form.dataset.id)?.platform));await api(`/api/channels/${encodeURIComponent(form.dataset.id)}/connection`, Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''))); closeModal(); await loadState(); if(state.tab==='social'&&typeof snswLoad==='function')await snswLoad(); notify(meta?'Meta 계정과 댓글 권한을 확인했어요. SNS 문의함에서 댓글 수집을 다시 켜 주세요.':'연결했어요. 「수집」을 눌러 실제로 되는지 봐 주세요.'); break; }
      case 'provider': { await api('/api/settings/provider', { platform: form.dataset.platform, ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '')) }); closeModal(); await loadState(); notify('연결 준비를 저장했어요. 이제 채널마다 계정을 연결해 주세요.'); break; }
      case 'owners': { const result = await api(`/api/channels/${encodeURIComponent(form.dataset.id)}/owners`, { userIds: new FormData(form).getAll('userIds'),reason:values.reason || '담당자 변경',...(isAdmin() ? {teamId:values.teamId || null} : {}) }); closeModal(); await loadState(); notify(result.requiresReconnect ? '담당자 바꾸기를 요청했어요. 새 담당자가 계정을 연결할 때까지는 지금 담당자가 맡아요.' : '담당자를 바꾸고 기록에 남겼어요.'); break; }
      case 'invite': {
        if (values.role === 'manager' && !values.teamId) throw new Error('팀장으로 초대하려면 팀을 골라 주세요.');
        values.teamId = values.teamId || null;values.workspaceProfile=waReadFields(form);
        const result = await api('/api/members/invite', values);
        if (!companyAuthCurrent(inviteStamp)) break;
        let localOnly = Boolean(state.data?.deployment?.localOnly);
        try { if (companyAuthCurrent(inviteStamp)) await loadState(); }
        catch (loadErr) { if (loadErr?.code === 'SESSION_CHANGED' || !companyAuthCurrent(inviteStamp)) break; }
        if (!companyAuthCurrent(inviteStamp)) break;
        localOnly = Boolean(state.data?.deployment?.localOnly);
        if (inviteOwned()) {
          const body = form.closest?.('.modal-body') || (state.modalRequest === inviteModalRequest ? $('.modal-body', overlay) : null);
          if (body) body.innerHTML = inviteResultMarkup({ id: result.id, name: values.name, inviteUrl: result.inviteUrl, code: result.code, localOnly });
        } else {
          setPendingInviteRecovery({ stamp: inviteStamp, id: result.id || '', name: values.name || '', inviteUrl: result.inviteUrl || '', code: result.code || '', expiresAt: result.expiresAt || '', localOnly });
          notify(`${values.name} 님 초대를 만들었어요. 초대 관리에서 결과를 한 번 볼 수 있어요.`);
        }
        break;
      }
      case 'password': { if (values.password !== values.confirmPassword) throw new Error('새 비밀번호 두 칸이 서로 달라요.'); const first = state.passwordSet === false; await api('/api/account/password', { oldPassword: values.oldPassword, password: values.password }); const me = await api('/api/me'); state.csrf = me.csrfToken || ''; state.user = me.user; state.passwordSet = me.passwordSet === true; form.reset(); if (form.closest('#overlay')) closeModal(); else if (state.tab === 'settings') render(); notify(first ? '회사 비밀번호를 정했어요. 이제 회사 계정 이메일과 이 비밀번호로도 들어올 수 있어요.' : '회사 비밀번호를 바꿨어요. 이 기기는 그대로이고, 다른 기기에서는 다시 로그인해야 해요.'); break; }
      case 'settings': { const hoursKst = settingsHoursPayload(values); const payload = {}; const initial = form.dataset || {}; /* GA1(merge3): 회사 이름 · 자동 수집 · 수집 시각도 처음 값과 다를 때만 보낸다 — 다른 탭이 저장한 값을 옛 값으로 되돌리지 않게(속성이 없으면 예전처럼 보낸다). */ /* GA2(merge3-r2): 한 줄 칸은 줄바꿈을 지우므로 회사 이름도 양쪽 모두 줄바꿈을 빼고 비교한다. */ const norm = v => String(v ?? '').replace(/[\r\n]+/g, '').trim(); if (initial.initialCompany === undefined || norm(values.companyName) !== norm(initial.initialCompany)) payload.companyName = values.companyName; const nextEnabled = values.enabled === 'on'; if (initial.initialEnabled === undefined || (nextEnabled ? '1' : '0') !== initial.initialEnabled) payload.enabled = nextEnabled; if (initial.initialHours === undefined || hoursKst.join(',') !== initial.initialHours) { payload.hourKst = hoursKst[0]; payload.hoursKst = hoursKst; } /* GA2: 연락처 두 칸은 처음 값과 다를 때(고치거나 일부러 비울 때)만 보낸다. GA2(merge3): 한 줄 칸은 줄바꿈을 지우므로 양쪽 모두 줄바꿈을 빼고 비교한다(norm은 위에서 정의). */ for (const key of ['contactPhone', 'businessAddress']) { const el = form.querySelector?.(`[name="${key}"]`) || form.elements?.[key]; const current = norm(values[key]); if (current !== norm(el?.dataset?.initial)) payload[key] = current; } const saved = await api('/api/settings', payload); const savedHours = Array.isArray(saved?.hoursKst) && saved.hoursKst.length ? saved.hoursKst : hoursKst; await loadState(); notify(savedHours.length === 2 ? `회사 이름과 수집 시각(하루 두 번 · ${savedHours.map(h => String(h).padStart(2, '0') + ':00').join(' · ')})을 저장했어요.` : `회사 이름과 수집 시각(하루 한 번 · ${String(savedHours[0]).padStart(2, '0')}:00)을 저장했어요.`); break; }
      case 'pulse-auto-reply': { const input = { dailyUsd: Number(values.dailyUsd), monthlyUsd: Number(values.monthlyUsd), perProjectDaily: Number(values.perProjectDaily), enabled: values.enabled === 'on' }; if (values.removeKey === 'on') { input.apiKey = ''; input.enabled = false; } else if (values.apiKey) input.apiKey = values.apiKey; await api('/api/settings/pulse-auto-reply', input); await loadState(); notify(input.enabled ? '자동 안내를 켰어요. 이제부터 들어오는 문의에 먼저 답해요.' : '자동 안내 설정을 저장했어요.'); break; }
    }
  } catch (err) {
    if(err.code==='SESSION_CHANGED')return;
    if (inviteSubmit) {
      if (!companyAuthCurrent(inviteStamp)) return;
      const uncertain = !err?.status ? '연결이 끊겨 초대 발급 결과를 확인하지 못했어요. 중복 발급을 막기 위해 다시 보내지 않았으니 초대 관리에서 대기 중 초대를 확인해 주세요.' : '';
      if (inviteOwned() && error?.isConnected !== false) error.textContent = uncertain || err.message;
      else notify(uncertain || `초대를 만들지 못했어요: ${err.message}`);
      return;
    }
    if (error?.isConnected) error.textContent = err.message; else notify(err.message);
  }
  finally { if (inviteSubmit ? (inviteOwned() && submit?.isConnected !== false) : submit?.isConnected) submit.disabled = false; }
});
document.addEventListener('keydown', event => {
  if (!overlay.children.length) return;
  if (event.key === 'Escape') { closeModal(); return; }
  if (event.key === 'Tab') { const focusable = [...overlay.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea,select,summary')].filter(node => node.getClientRects().length); if (!focusable.length) return; const first = focusable[0], last = focusable.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
});
function setRange(range) { const today = reportToday(); state.end = today; if (range === 'week') state.start = shiftDate(today, -6); if (range === 'month') state.start = today.slice(0, 7) + '-01'; if (range === 'quarter') state.start = today.slice(0, 4) + '-' + String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0') + '-01'; }
function moveRange(direction) {
  if (state.range === 'month' || state.range === 'quarter') {
    const step = state.range === 'month' ? 1 : 3, first = new Date(state.start + 'T00:00:00Z'); first.setUTCMonth(first.getUTCMonth() + step * direction, 1);
    const last = new Date(first); last.setUTCMonth(last.getUTCMonth() + step, 0);
    if (first.toISOString().slice(0, 10) > reportToday()) return;
    state.start = first.toISOString().slice(0, 10); state.end = last.toISOString().slice(0, 10) > reportToday() ? reportToday() : last.toISOString().slice(0, 10);
  } else { const length = Math.round((Date.parse(state.end) - Date.parse(state.start)) / 86400000) + 1; let start = shiftDate(state.start, length * direction), end = shiftDate(state.end, length * direction); if (end > reportToday()) { end = reportToday(); start = shiftDate(end, -(length - 1)); } state.start = start; state.end = end; }
}
window.synkDesktop?.onOpenView?.(view=>{if(view!=='teaching')return;selectWorkspaceView('teaching');closeModal();render();const url=new URL(location.href);url.searchParams.set('tab','teaching');history.replaceState(null,'',url.pathname+url.search+url.hash);});
initialize();
