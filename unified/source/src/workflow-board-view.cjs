'use strict';
// 솔리오 「워크플로우」 방 안의 계기판 자리(2026-12-02). tools/workflow-board/의 네 탭 계기판(12-03부터 검정 방 겉)을 WebContentsView 하나(space-view.cjs 짜임)에 띄운다.
// 짜임은 백업 방의 엔진 화면 자리(workbackup-view.cjs)와 같다.
// - 세션은 따로(persist:workflow-board), 샌드박스 · 문맥 격리 · Node 없음, 새 창 거절, 쪽 옮기기 막기, workflow-board-ui://app/ 밖 요청 모두 막기.
// - workflow-board-ui 처리기는 이 세션에만 단다. 정해진 파일 아홉 자리(ROUTES)만 내주고 그 밖은 모두 404다. 스킴 등록(standard · secure)은 main.cjs가 앱 준비 전에 한다.
// - 계기판의 외부 링크(GitHub, 허깅페이스)는 http · https 주소만 기본 브라우저로 연다. 이 자리에서는 아무 데도 옮겨 가지 않는다.
// - 이 자리의 preload(workflow-board-preload.cjs)는 synkDesktop.workflowBoard 하나(getSnapshot · rescan · openFolder)만 내놓는다.
// - 본체는 이 자리의 webContents · 주 프레임 · workflow-board-ui://app/ 주소에서 온 부름만 받고(fromView), 부를 때마다 지금 로그인한 계정을 다시 본다.
// - 볼 계정(workflow-board.cjs isAllowed)에만 자리를 만든다. 로그아웃하거나 다른 계정으로 바뀌면 자리를 닫고 캐시를 버린다.
//   자리는 처음 부를 때 만들어진다. 만들 때와 자리를 잡을 때 그 계정을 「본 계정」으로 적어 두어, 같은 계정의 첫 토큰 갱신 알림이 캐시를 버리지 않는다(GPT 검수 GA4).
// - 화면이 아래 여백(bottom)을 알리면 자리를 그만큼 줄인다. 좁은 창에서 창 아래로 내려간 「다음 일」 줄을 계기판이 덮지 않는다(GPT 검수 GA5).
// - 계기판 문서를 싣지 못했으면(did-fail-load, 계기판 밖에서 끝난 싣기) 실패로 적어 두고, 다음에 방이 보일 때 다시 싣는다(GPT 검수 GA7).
// 시험: desktop/tests/workflow-board.test.cjs.
const fs = require('node:fs');
const path = require('node:path');
const { BOARD_DIR, ID_MAX } = require('./workflow-board.cjs');

const SCHEME = 'workflow-board-ui';
const ORIGIN = `${SCHEME}://app`;
const ENTRY = `${ORIGIN}/`;
const PARTITION = 'persist:workflow-board';
const TOP_MAX = 160;
const FILE_MAX = 8 * 1024 * 1024;
const CHANNEL = Object.freeze({ snapshot: 'synk:workflow-board:snapshot', rescan: 'synk:workflow-board:rescan', openFolder: 'synk:workflow-board:open-folder' });
const FONTS = Object.freeze(['docs', '브랜드_폰트']);
const HTML = 'text/html; charset=utf-8', CSS = 'text/css; charset=utf-8', JS = 'text/javascript; charset=utf-8';
const route = (parts, mime) => Object.freeze({ parts: Object.freeze(parts), mime });
/* 내주는 파일. 주소의 길과 저장소 안 자리를 짝지어 둔다. 요청의 길로 파일 경로를 만들지 않는다 */
const ROUTES = Object.freeze({
  '/': route([...BOARD_DIR, 'index.html'], HTML),
  '/index.html': route([...BOARD_DIR, 'index.html'], HTML),
  '/style.css': route([...BOARD_DIR, 'style.css'], CSS),
  '/board-app.mjs': route([...BOARD_DIR, 'board-app.mjs'], JS),
  '/solio-adapter.mjs': route([...BOARD_DIR, 'solio-adapter.mjs'], JS),
  '/asset/suit': route([...FONTS, 'SUIT', 'SUIT-Variable.woff2'], 'font/woff2'),
  '/asset/inter': route([...FONTS, 'InterTight', 'InterTight-Regular.ttf'], 'font/ttf'),
  '/asset/inter-bold': route([...FONTS, 'InterTight', 'InterTight-Bold.ttf'], 'font/ttf'),
  '/asset/mono': route([...FONTS, 'DM_Mono', 'DMMono-Regular.ttf'], 'font/ttf'),
});
/* 계기판 문서의 CSP. 스크립트 · 글꼴 · 스타일은 이 자리에서만, 연결 · 프레임 · 폼 · worker는 없다. 계기판이 style 속성을 써서 인라인 스타일만 연다 */
const CSP = [
  "default-src 'none'",
  `script-src 'self' ${SCHEME}:`,
  `style-src 'self' ${SCHEME}: 'unsafe-inline'`,
  `font-src 'self' ${SCHEME}:`,
  `img-src 'self' ${SCHEME}: data:`,
  "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "frame-ancestors 'none'", "worker-src 'none'", "manifest-src 'none'",
].join('; ');

const BOTTOM_MAX = 160;
const band = (d, max) => !!d && 'value' in d && typeof d.value === 'number' && Number.isFinite(d.value) && d.value >= 0 && d.value <= max;

/* 화면의 자리 알림: {shown, top} 또는 {shown, top, bottom}. shown은 워크플로우 방이 화면에 있는지, top은 솔리오 머리 줄 아래 높이,
   bottom은 창 아래에 비워 둘 높이(창 아래로 내려간 「다음 일」 줄, CSS px). bottom이 없으면 0이다 */
function doorPlacement(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype) return null;
  const keys = Reflect.ownKeys(input);
  if (keys.length < 2 || keys.length > 3 || !keys.includes('shown') || !keys.includes('top') || (keys.length === 3 && !keys.includes('bottom'))) return null;
  const shown = Object.getOwnPropertyDescriptor(input, 'shown'), top = Object.getOwnPropertyDescriptor(input, 'top');
  const bottom = keys.length === 3 ? Object.getOwnPropertyDescriptor(input, 'bottom') : { value: 0 };
  if (!('value' in shown) || typeof shown.value !== 'boolean' || !band(top, TOP_MAX) || !band(bottom, BOTTOM_MAX)) return null;
  return { shown: shown.value, top: top.value, bottom: bottom.value };
}

/* 주소 하나를 내줄 파일로. workflow-board-ui://app/ 밖, 계정 · 포트가 붙은 주소, 표에 없는 길이면 null */
function requestRoute(url, repoRoot) {
  if (typeof url !== 'string' || url.length > 2048 || typeof repoRoot !== 'string' || !path.isAbsolute(repoRoot)) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== `${SCHEME}:` || u.host !== 'app' || u.username || u.password || u.port) return null;
  if (!Object.hasOwn(ROUTES, u.pathname)) return null;
  const r = ROUTES[u.pathname];
  return { file: path.join(repoRoot, ...r.parts), mime: r.mime, html: r.mime === HTML };
}

/* 이 자리의 화면이 보낸 부름인가: 그 webContents의 주 프레임이고, 그 프레임이 workflow-board-ui://app/에 있다 */
function fromView(event, contents) {
  try {
    if (!event || !contents || contents.isDestroyed?.()) return false;
    if (event.sender !== contents) return false;
    const frame = event.senderFrame;
    if (!frame || frame !== contents.mainFrame || frame.detached === true) return false;
    return typeof frame.url === 'string' && frame.url.startsWith(`${ORIGIN}/`);
  } catch { return false; }
}

/* 이 세션이 내보내도 되는 요청: workflow-board-ui://app/ 아래뿐이다 */
const requestAllowed = url => typeof url === 'string' && url.startsWith(`${ORIGIN}/`);

/* 계기판의 외부 링크 가운데 기본 브라우저로 열어도 되는 주소(http · https, 계정이 붙지 않은 것). 아니면 null */
function externalUrl(url) {
  if (typeof url !== 'string' || url.length > 2048) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || !u.hostname) return null;
  return u.href;
}

const accountId = account => (account && typeof account === 'object' && typeof account.synk_user_id === 'string' && account.synk_user_id ? account.synk_user_id : null);

/** 정해진 파일 하나를 읽어 답한다. { status, mime, body, html } */
async function respond(url, repoRoot, fsImpl = fs) {
  const miss = status => ({ status, mime: 'text/plain; charset=utf-8', body: null, html: false });
  const r = requestRoute(url, repoRoot);
  if (!r) return miss(404);
  try {
    const stat = await fsImpl.promises.stat(r.file);
    if (!stat.isFile() || stat.size > FILE_MAX) return miss(404);
    const body = await fsImpl.promises.readFile(r.file);
    if (body.length > FILE_MAX) return miss(404);
    return { status: 200, mime: r.mime, body, html: r.html };
  } catch { return miss(404); }
}

/* Electron protocol.handle의 처리기. 머리글은 내용 꼴 · 저장 금지, 문서에는 CSP를 붙인다 */
async function handleRequest(request, repoRoot, fsImpl = fs) {
  const answer = await respond(request?.url, repoRoot, fsImpl);
  const headers = { 'content-type': answer.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
  if (answer.html) headers['content-security-policy'] = CSP;
  return new Response(answer.status === 200 ? answer.body : null, { status: answer.status, headers });
}

function createWorkflowBoardDoor({
  WebContentsView, session, ipcMain, getWindow, createSpaceViewHost, preload, service, getAccount = () => null,
  openExternal = null, packaged = false, fsImpl = fs, now = Date.now, viewHost: givenViewHost = null,
} = {}) {
  if (!service) throw new Error('워크플로우 계기판 자리에는 서비스가 필요합니다.');
  const signedIn = () => { try { return accountId(getAccount()); } catch { return null; } };
  // holder는 지금 자리를 가진 계정, seen은 마지막으로 본 로그인 계정이다. 자리는 처음 부를 때 만들어지므로 만들 때의 로그인 계정에서 시작한다.
  // 그래야 만든 뒤 처음 오는 같은 계정의 알림(토큰 갱신)을 계정 바뀜으로 읽지 않는다(GPT 검수 GA4 · Claude 검수 CA1)
  // failed는 계기판 문서를 싣지 못한 자리다. 다음에 방이 보일 때 다시 싣는다(GPT 검수 GA7 · Claude 검수 CA2)
  let holder = null, seen = signedIn(), shown = false, top = 0, bottom = 0, surface = null, loaded = false, failed = false, sessionReady = false, lastExternal = 0;
  const viewHost = givenViewHost || createSpaceViewHost({ WebContentsView, getWindow, bottomInset: () => bottom, onChange: value => { if (!value?.open) { surface = null; loaded = false; failed = false; } } });

  const alive = () => !!surface && !surface.isDestroyed();
  const viewReady = () => alive() && loaded;
  const state = () => ({ open: alive(), shown, ready: viewReady() });

  function ensureSession() {
    if (sessionReady) return;
    const ses = session.fromPartition(PARTITION);
    ses.protocol.handle(SCHEME, request => handleRequest(request, service.repoRoot, fsImpl));
    // 이 세션은 계기판 파일 말고는 아무 데도 가지 않는다
    ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !requestAllowed(details?.url) }));
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', event => event.preventDefault());
    sessionReady = true;
  }

  function openOutside(url) {
    const target = externalUrl(url);
    if (!target || typeof openExternal !== 'function' || now() - lastExternal < 800) return;
    lastExternal = now();
    try { void Promise.resolve(openExternal(target)).catch(() => {}); } catch { /* 브라우저를 열지 못했다 */ }
  }

  function ensureSurface() {
    if (alive()) return surface;
    ensureSession();
    const created = viewHost.createSurface({
      // 계기판은 솔리오 검정 방 겉이다(12-03 시안 가). 문서가 뜨기 전 빈 자리도 검정이어야 흰 번쩍임이 없다
      backgroundColor: '#000000',
      webPreferences: { partition: PARTITION, preload, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, nodeIntegrationInWorker: false, webviewTag: false, spellcheck: false, navigateOnDragDrop: false, safeDialogs: true, devTools: !packaged },
    });
    const contents = created.webContents;
    contents.setWindowOpenHandler(({ url } = {}) => { openOutside(url); return { action: 'deny' }; });
    contents.on('will-navigate', event => event.preventDefault());
    contents.on('will-redirect', event => event.preventDefault());
    contents.on('will-frame-navigate', event => { if (!event.isMainFrame) event.preventDefault(); });
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.on('did-start-loading', () => { if (surface === created) loaded = false; });
    contents.on('did-finish-load', () => {
      if (surface !== created) return;
      loaded = String(contents.getURL?.() || '').startsWith(`${ORIGIN}/`);
      // 계기판 밖에서 끝난 싣기는 실패로 적는다. 방에 다시 들어오면 계기판을 다시 싣는다
      failed = !loaded;
      layout();
    });
    contents.on('did-fail-load', (_event, _code, _text, _url, isMainFrame) => { if (surface === created && isMainFrame !== false) { loaded = false; failed = true; layout(); } });
    created.once('closed', () => { if (surface === created) { surface = null; loaded = false; failed = false; } });
    surface = created;
    return created;
  }

  function loadView() {
    let s;
    try { s = ensureSurface(); } catch { return; }
    loaded = false; failed = false;
    Promise.resolve(s.loadURL(ENTRY)).catch(() => {});
  }

  function layout() {
    // 머리 줄 아래 높이(top)를 받기 전에는 띄우지 않는다. {shown:true, top:0}이면 계기판이 솔리오의 구와 머리 줄을 덮는다.
    // 아래 여백(bottom)은 자리를 만든 viewHost가 bottomInset으로 읽어 자리의 높이에서 뺀다
    const visible = viewReady() && shown && top > 0;
    try { viewHost.place({ visible, top }); } catch { /* 창이 없다 */ }
  }

  function closeSurface() {
    try { surface?.destroy(); } catch { /* 이미 닫혔다 */ }
    surface = null; loaded = false; failed = false; holder = null; shown = false;
    layout();
  }

  /** 솔리오 화면이 알린 자리. 볼 계정이고 이 PC에 계기판이 있을 때만 자리를 만들어 보인다 */
  function place(account, input) {
    const value = doorPlacement(input);
    if (!value) return { ok: false, code: 'INVALID_INPUT' };
    const id = accountId(account);
    if (holder !== null && holder !== id) closeSurface();
    shown = value.shown; top = value.top; bottom = value.bottom;
    if (!shown) { layout(); return { ok: true, ...state() }; }
    let allowed = false;
    try { allowed = id !== null && service.status(account)?.available === true; } catch { allowed = false; }
    if (!allowed) {
      if (alive()) closeSurface(); else { shown = false; layout(); }
      return { ok: false, code: 'FORBIDDEN', ...state() };
    }
    // 자리를 잡은 계정이 지금 본 로그인 계정이다. 뒤따르는 같은 계정의 알림은 캐시를 버리지 않는다
    holder = id; seen = id;
    // 자리가 없거나 앞 싣기가 실패했으면(GA7) 계기판을 (다시) 싣는다
    if (!alive() || failed) loadView();
    layout();
    return { ok: true, ...state() };
  }

  /** 로그인 알림마다 부른다. 로그아웃하거나 앞서 본 계정과 다른 계정이 되었을 때만 자리를 닫고 캐시를 버린다. 같은 계정의 알림(토큰 갱신)은 그대로 둔다 */
  function accountChanged(account) {
    const id = accountId(account);
    if (id === seen) return;
    seen = id;
    if (holder !== null && holder !== id) closeSurface();
    try { service.reset(); } catch { /* 캐시가 없다 */ }
  }

  /** 플랫폼 창이 새로 생겼다. 앞 창에 붙어 있던 자리는 닫는다. 새 화면이 자리를 다시 알린다 */
  function windowChanged() {
    if (surface) closeSurface();
  }

  /** 앱 끝 · 업데이트 직전 */
  function dispose() {
    closeSurface();
    seen = null;
    try { service.reset(); } catch { /* 캐시가 없다 */ }
  }

  /* 계기판의 부름. 보낸 쪽을 먼저 보고, 지금 로그인한 계정이 자리를 가진 계정인지 다시 본다 */
  async function call(event, work) {
    if (!fromView(event, surface?.webContents)) return { ok: false, code: 'INVALID_SENDER' };
    let account = null;
    try { account = getAccount(); } catch { account = null; }
    const id = accountId(account);
    if (!id) return { ok: false, code: 'SIGN_IN_REQUIRED' };
    if (holder !== id) return { ok: false, code: 'AUTH_CHANGED' };
    try { return await work(account); } catch { return { ok: false, code: 'FAILED' }; }
  }
  function bind() {
    for (const channel of Object.values(CHANNEL)) ipcMain.removeHandler(channel);
    ipcMain.handle(CHANNEL.snapshot, event => call(event, account => service.getSnapshot(account)));
    ipcMain.handle(CHANNEL.rescan, event => call(event, account => service.rescan(account)));
    ipcMain.handle(CHANNEL.openFolder, (event, id) => call(event, account => service.openFolder(account, typeof id === 'string' ? id.slice(0, ID_MAX) : '')));
  }
  if (ipcMain) bind();

  return { place, state, accountChanged, windowChanged, dispose, fromView: event => fromView(event, surface?.webContents) };
}

module.exports = { createWorkflowBoardDoor, doorPlacement, requestRoute, fromView, requestAllowed, externalUrl, respond, handleRequest, ROUTES, CSP, CHANNEL, SCHEME, ORIGIN, ENTRY, PARTITION, TOP_MAX, BOTTOM_MAX };
