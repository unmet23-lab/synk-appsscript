'use strict';
// 솔리오 백업 방 안의 엔진 화면 자리(experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md 2.2 · 2.4, 2026-11-26).
// 깔린 엔진의 화면 파일(workbackup-ui.cjs)을 WebContentsView 하나(space-view.cjs 짜임)에 띄우고, 그 화면의 부름만 호스트(solio-backup-host.cjs)에 넘긴다.
// - 세션은 따로(persist:workbackup-ui), 샌드박스 · 문맥 격리 · Node 없음, 새 창 거절, 쪽 옮기기 막기, workbackup-ui://app/ 밖 요청 모두 막기.
// - workbackup-ui 처리기는 이 세션에만 단다. 스킴 등록(standard · secure)은 main.cjs가 앱 준비 전에 한다.
// - 이 자리의 preload(workbackup-view-preload.cjs)는 synkBackupHost 하나(call · onState · onOpen · close)만 내놓는다. 메서드 목록은 들고 있지 않다.
// - 본체는 이 자리의 webContents · 주 프레임 · workbackup-ui://app/ 주소에서 온 부름만 받는다(fromView).
// - 방이 열리는 계정에만 자리를 만든다. 로그아웃하거나 다른 계정으로 바뀌면 자리를 닫고 bye를 보낸다.
// 시험: desktop/tests/workbackup-view.test.cjs.
const path = require('node:path');
const { createBackupHost, windowHandleText } = require('./solio-backup-host.cjs');
const { createWorkbackupUi, ORIGIN } = require('./workbackup-ui.cjs');

const PARTITION = 'persist:workbackup-ui';
const ENTRY = `${ORIGIN}/index.html`;
const TOP_MAX = 160;
/* 숨은 뷰에 화면 파일을 싣는 데 기다리는 시간. 넘으면 「열지 못했습니다」로 바꿔 「다시 열기」를 보인다(12-06 「여는 중」 멈춤) */
const LOAD_WAIT = 15000;
/* 엔진 화면에 넘기는 낱말: 엔진의 아홉 낱말(notify.rs TOPICS)과 방이 여는 화면 둘(설정 · 보호 시작) */
const VIEW_TOPICS = Object.freeze(['status', 'folders', 'changes', 'devices', 'restore', 'space', 'signin', 'update', 'move', 'settings', 'start']);

/* 화면의 자리 알림: 꼭 {shown, top}. shown은 백업 방이 화면에 있는지, top은 방의 길(← 원클릭 › …) 아래 높이(CSS px).
   엔진 화면은 방이 보이고, 화면을 열었고, 호스트와 화면 파일이 준비됐을 때만 보인다 */
function doorPlacement(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype) return null;
  const keys = Reflect.ownKeys(input);
  if (keys.length !== 2 || !keys.includes('shown') || !keys.includes('top')) return null;
  const shown = Object.getOwnPropertyDescriptor(input, 'shown'), top = Object.getOwnPropertyDescriptor(input, 'top');
  if (!('value' in shown) || !('value' in top) || typeof shown.value !== 'boolean' || typeof top.value !== 'number' || !Number.isFinite(top.value) || top.value < 0 || top.value > TOP_MAX) return null;
  return { shown: shown.value, top: top.value };
}

/* 이 자리의 화면이 보낸 부름인가: 그 webContents의 주 프레임이고, 그 프레임이 workbackup-ui://app/에 있다 */
function fromView(event, contents) {
  try {
    if (!event || !contents || contents.isDestroyed?.()) return false;
    if (event.sender !== contents) return false;
    const frame = event.senderFrame;
    if (!frame || frame !== contents.mainFrame || frame.detached === true) return false;
    return typeof frame.url === 'string' && frame.url.startsWith(`${ORIGIN}/`);
  } catch { return false; }
}

/* 이 세션이 내보내도 되는 요청: workbackup-ui://app/ 아래뿐이다 */
const requestAllowed = url => typeof url === 'string' && url.startsWith(`${ORIGIN}/`);
/* 화면의 뼈대 파일(문서 · 스크립트 · 스타일): 하나라도 못 실리면 빈 화면이 되므로 싣기 실패로 본다(GPT GA3) */
function essentialAsset(url) {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'workbackup-ui:' || u.host !== 'app') return false;
    const p = u.pathname.toLowerCase();
    return p === '/' || p === '' || p.endsWith('.html') || p.endsWith('.js') || p.endsWith('.mjs') || p.endsWith('.css');
  } catch { return false; }
}

function createWorkbackupDoor({
  WebContentsView, session, ipcMain, getWindow, createSpaceViewHost, preload,
  openExternal, openPath, stateRoot = null, spawn, env = process.env, timers = globalThis,
  jobRunning = () => false, onChange = () => {}, packaged = false,
  createHost = createBackupHost, ui: givenUi = null, viewHost: givenViewHost = null, loadWaitMs = LOAD_WAIT,
} = {}) {
  // topic은 아직 화면에 넘기지 않은 낱말, current는 지금 연 화면의 낱말(방의 길 이름)이다
  let account = null, location = null, open = false, topic = null, current = null, shown = false, top = 0;
  let uiState = 'none', loaded = false, surface = null, readySeq = 0, focusNext = false, sessionReady = false;
  // loadSeq는 화면 싣기의 차례 번호다. 닫기 · 실패 · 다시 싣기마다 올려 앞 싣기의 늦은 답과 시계가 새 화면을 건드리지 못하게 한다
  let loadTimer = null, loadSeq = 0, loadingView = false, loadFailedSeq = 0;
  const clearLoadTimer = () => { if (loadTimer !== null) { try { timers.clearTimeout(loadTimer); } catch {} loadTimer = null; } };
  const ui = givenUi || createWorkbackupUi();
  const notify = () => { try { onChange(state()); } catch { /* 화면 알림은 본체의 일이다 */ } };
  const host = createHost({
    spawn, env, timers, openExternal, openPath, stateRoot,
    shown: () => shown && open,
    idle: () => { try { return jobRunning() !== true; } catch { return false; } },
    onState: value => send('workbackup:state', value),
    onChange: hostChanged,
  });
  const viewHost = givenViewHost || createSpaceViewHost({ WebContentsView, getWindow, onChange: value => { if (!value?.open) { surface = null; loaded = false; } }, onFocusBand: () => { try { onChange({ ...state(), event: 'focus-band' }); } catch {} } });

  function state() {
    const h = host.state();
    return { open, topic: open ? current : null, host: h.phase, code: h.code, ui: uiState, ready: viewReady() };
  }
  const viewReady = () => open && host.state().phase === 'ready' && uiState === 'ok' && loaded && !!surface && !surface.isDestroyed();

  function send(channel, value) {
    try { if (surface && !surface.isDestroyed() && loaded) surface.webContents.send(channel, value); } catch { /* 화면이 닫히는 중 */ }
  }

  function ensureSession() {
    if (sessionReady) return;
    const ses = session.fromPartition(PARTITION);
    ses.protocol.handle('workbackup-ui', async request => {
      const reqSeq = loadSeq, active = loadingView;
      let response;
      try { response = await ui.handle(request); }
      catch (error) {
        if (active && reqSeq === loadSeq && essentialAsset(request?.url)) loadFailedSeq = reqSeq;
        throw error;
      }
      if (active && reqSeq === loadSeq && response && response.status >= 400 && essentialAsset(request?.url)) {
        loadFailedSeq = reqSeq;
      }
      return response;
    });
    // 이 세션은 엔진 화면 파일 말고는 아무 데도 가지 않는다
    ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !requestAllowed(details?.url) }));
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', event => event.preventDefault());
    sessionReady = true;
  }

  function ensureSurface() {
    if (surface && !surface.isDestroyed()) return surface;
    ensureSession();
    const created = viewHost.createSurface({
      backgroundColor: '#000000',
      // 이 뷰는 숨긴 채(setVisible(false)) 문서를 싣는다. 숨은 뷰의 스로틀링이 싣기를 수십 초 늦추거나 멈추지 않게 끈다
      webPreferences: { backgroundThrottling: false, partition: PARTITION, preload, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, nodeIntegrationInWorker: false, webviewTag: false, spellcheck: false, navigateOnDragDrop: false, safeDialogs: true, devTools: !packaged },
    });
    const contents = created.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', event => event.preventDefault());
    contents.on('will-redirect', event => event.preventDefault());
    contents.on('will-frame-navigate', event => { if (!event.isMainFrame) event.preventDefault(); });
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.on('did-start-loading', () => { if (surface === created) loaded = false; });
    contents.on('did-finish-load', () => {
      if (surface !== created) return;
      const failed = loadFailedSeq === loadSeq;
      clearLoadTimer(); loadingView = false;
      if (failed || !String(contents.getURL?.() || '').startsWith(`${ORIGIN}/`)) { failView(created); return; }
      loaded = true;
      deliverTopic(); layout(); notify();
    });
    // -3(ERR_ABORTED)은 새 싣기가 앞 싣기를 끊은 것이라 실패가 아니다
    contents.on('did-fail-load', (_event, code, _text, _url, isMainFrame) => {
      if (surface !== created || isMainFrame === false) return;
      if (code === -3) return;
      failView(created);
    });
    // 화면 프로세스가 사라졌거나 뷰가 닫혔다. 연 채였으면 「다시 열기」를 보인다
    created.once('closed', () => {
      if (surface !== created) return;
      clearLoadTimer(); loadSeq++;
      surface = null; loaded = false; loadingView = false;
      if (open && host.state().phase === 'ready' && uiState === 'ok') uiState = 'load-failed';
      layout(); notify();
    });
    surface = created;
    return created;
  }

  /* 화면을 싣지 못했다(싣기 실패 · 거절 · 다른 주소 · 시간 넘김). 깨진 뷰를 치우고 「열지 못했습니다」로 바꾼다.
     참조를 먼저 끊어 destroy가 부르는 closed가 다시 들어오지 않게 한다 */
  function failView(target = surface) {
    if (target && surface !== target) return;
    clearLoadTimer(); loadSeq++;
    loaded = false; loadingView = false;
    if (open && host.state().phase === 'ready' && uiState === 'ok') uiState = 'load-failed';
    const dead = surface;
    surface = null;
    try { dead?.destroy(); } catch {}
    layout(); notify();
  }

  function loadView() {
    if (!open || uiState !== 'ok') return;
    // 새 문서를 싣는 동안 지금 연 화면 낱말이 이미 비워졌으면 다시 채워 싣기 끝에 넘긴다(GPT GA1)
    if (current && !topic) topic = current;
    clearLoadTimer();
    const mySeq = ++loadSeq;
    loadFailedSeq = 0;
    let s;
    try { s = ensureSurface(); } catch { failView(); return; }
    loaded = false; loadingView = true;
    if (Number.isFinite(loadWaitMs) && loadWaitMs > 0) {
      loadTimer = timers.setTimeout(() => {
        loadTimer = null;
        if (mySeq !== loadSeq || loaded) return;
        if (open && host.state().phase === 'ready' && uiState === 'ok') failView(s);
        // 닫힌 동안 시간이 넘었으면 싣는 중 표시만 내린다. 다시 열 때 새로 싣는다
        else loadingView = false;
      }, loadWaitMs);
      loadTimer?.unref?.();
    }
    let pending;
    try { pending = s.loadURL(ENTRY); } catch (error) { pending = Promise.reject(error); }
    Promise.resolve(pending).catch(error => {
      if (mySeq !== loadSeq || surface !== s || loaded) return;
      if (error && error.code === 'ERR_ABORTED') return;
      failView(s);
    });
  }

  function deliverTopic() {
    if (!topic || !loaded) return;
    send('workbackup:open', topic);
    topic = null;
  }

  function layout() {
    // 길 높이(top)를 받기 전에는 띄우지 않는다. 원클릭 판이 보내는 {shown:true, top:0} 그대로 다시 열면 화면이 솔리오 띠와 길을 덮는다(Fable workbackup-solio-one-ui-20261127 F2)
    const visible = viewReady() && shown && top > 0;
    try { viewHost.place({ visible, top }); } catch { /* 창이 없다 */ }
    if (visible && focusNext) { focusNext = false; try { viewHost.focusView(); } catch {} }
  }

  function sendWindow() {
    let win = null;
    try { win = getWindow(); } catch { win = null; }
    if (!win || win.isDestroyed?.()) return;
    let text = null;
    try { text = windowHandleText(win.getNativeWindowHandle()); } catch { text = null; }
    host.setWindow(text);
  }

  /* 화면 파일 목록을 다시 읽고(F12), 맞으면 화면을 새로 싣는다 */
  function loadUi(version) {
    const seq = ++readySeq;
    uiState = 'loading';
    void Promise.resolve().then(() => ui.load(location, version)).then(result => {
      if (seq !== readySeq || host.state().phase !== 'ready') return;
      uiState = result;
      if (result === 'ok') loadView();
      layout(); notify();
    }, () => { if (seq === readySeq) { uiState = 'invalid'; layout(); notify(); } });
  }

  /* 호스트의 상태가 바뀜. 새 hello마다 화면 파일 목록을 다시 읽는다. 호스트가 끝나면(bye · 5분) 자리도 닫는다 */
  function hostChanged(h) {
    if (h.phase === 'ready') { sendWindow(); loadUi(h.version); }
    else {
      readySeq++;
      clearLoadTimer(); loadSeq++; loadingView = false;
      if (uiState === 'loading') uiState = 'none';
      if (h.phase === 'idle') closeDoor();
    }
    layout();
    notify();
  }

  function closeDoor() {
    open = false; topic = null; current = null; focusNext = false;
    // 참조를 먼저 끊는다. 정상 닫힘이 closed를 거쳐 「열지 못했습니다」로 적히지 않게 한다
    const dead = surface;
    surface = null;
    clearLoadTimer(); loadSeq++;
    loaded = false; loadingView = false; uiState = 'none';
    try { dead?.destroy(); } catch {}
    ui.unload();
    layout();
  }

  /* 방에서 화면을 연다. 호스트가 없거나 멈췄으면 띄운다. 이미 열려 있으면 낱말만 넘긴다 */
  function openDoor({ account: who, location: where, topic: word } = {}) {
    if (typeof who !== 'string' || !who || typeof where !== 'string' || !path.win32.isAbsolute(where) || !VIEW_TOPICS.includes(word)) return { ok: false, code: 'INVALID' };
    if (account !== null && account !== who) reset();
    if (location !== null && location.toLowerCase() !== where.toLowerCase()) { host.bye(); closeDoor(); }
    account = who; location = where; open = true; topic = word; current = word; focusNext = true;
    const h = host.state();
    if (!['starting', 'ready'].includes(h.phase)) host.start(path.win32.join(where, 'WorkBackup.exe'));
    else if (h.phase === 'ready' && uiState === 'ok') {
      // 뷰가 없거나, 있어도 싣기가 끝나지도 진행 중이지도 않으면 새로 싣는다. 싣는 중이면 새 낱말은 did-finish-load가 넘긴다
      if (!surface || surface.isDestroyed() || (!loaded && !loadingView)) loadView();
      else if (loaded) deliverTopic();
    }
    // 화면 파일을 싣지 못했던 호스트(설치 중 표식 · 판 다름 · 화면 싣기 실패 따위)는 「다시 열기」에서 목록을 한 번 더 읽고 새로 싣는다
    else if (h.phase === 'ready' && uiState !== 'loading') loadUi(h.version);
    host.visible(shown && open);
    layout(); notify();
    return { ok: true, view: true };
  }

  /* 화면이 close를 불렀거나 사람이 「← 원클릭」을 눌렀다. 자리를 숨기고 원클릭 판으로 돌아간다. 호스트는 5분 시계에 맡긴다 */
  function closeByPerson() {
    if (!open) return { ok: true };
    open = false; topic = null; current = null; focusNext = false;
    layout();
    // 원클릭 판에 머물러도(shown) 화면을 닫았으면 호스트에는 보이지 않는다고 알린다. 그래야 5분 시계가 돈다(카본 workbackup-solio-one-ui-20261127 A4)
    host.visible(shown && open);
    notify();
    return { ok: true };
  }

  function place(input) {
    const value = doorPlacement(input);
    if (!value) return { ok: false, code: 'INVALID_INPUT' };
    shown = value.shown; top = value.top;
    host.visible(shown && open);
    layout();
    return { ok: true, ...state() };
  }

  /* 로그아웃 · 계정 바뀜 · 앱 끝 · 업데이트 직전: 자리를 닫고 bye. 호스트는 죽이지 않는다 */
  function reset() {
    host.bye();
    closeDoor();
    account = null; location = null;
    notify();
  }
  function accountChanged(who) { if (account !== null && who !== account) reset(); }

  /* 엔진 화면의 부름. 보낸 쪽을 먼저 본다 */
  function bind() {
    for (const channel of ['workbackup:call', 'workbackup:close']) ipcMain.removeHandler(channel);
    ipcMain.handle('workbackup:call', (event, method, args) => (fromView(event, surface?.webContents) ? host.call(method, args) : { ok: false, error: '이 화면에서는 실행할 수 없습니다.', code: 'INVALID_SENDER' }));
    ipcMain.handle('workbackup:close', event => (fromView(event, surface?.webContents) ? closeByPerson() : { ok: false, code: 'INVALID_SENDER' }));
  }
  if (ipcMain) bind();

  /* 플랫폼 창이 새로 생겼다. 새 창 핸들을 호스트에 알리고, 앞 창에 붙어 있던 뷰와 자리 값을 비운 뒤 연 채였으면 새 창에 다시 싣는다 */
  function windowChanged() {
    sendWindow();
    // 앞 창의 자리 값(shown · top)을 비운다. 새 창이 place()로 알리기 전에는 새 뷰가 화면을 덮지 않는다(GPT GA2)
    shown = false; top = 0;
    host.visible(false);
    if (surface) {
      const old = surface;
      surface = null;
      clearLoadTimer(); loadSeq++;
      loaded = false; loadingView = false;
      try { old.destroy(); } catch {}
    }
    // 최초 전송에서 비워진 낱말을 다시 채워 새 뷰가 같은 화면으로 열리게 한다(GPT GA1)
    if (open && current && !topic) topic = current;
    const h = host.state();
    layout();
    if (open && h.phase === 'ready' && uiState === 'ok' && !loaded && !loadingView) { loadView(); notify(); }
    // 앞 창이 닫히면서 closed가 먼저 load-failed로 바꿔 두었어도, 새 창이 생기면 목록을 다시 읽고 새 뷰를 싣는다
    else if (open && h.phase === 'ready' && uiState === 'load-failed') { loadUi(h.version); notify(); }
    else notify();
  }

  return { open: openDoor, close: closeByPerson, place, state, reset, accountChanged, windowChanged, dispose: reset, fromView: event => fromView(event, surface?.webContents) };
}

module.exports = { createWorkbackupDoor, doorPlacement, fromView, requestAllowed, PARTITION, ENTRY, VIEW_TOPICS, LOAD_WAIT };
