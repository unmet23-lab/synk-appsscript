'use strict';

// SYNK Calm 전용 창(2026-12-08 유호님 승인): 솔리오 PC의 커스텀 목록과 Ctrl K 찾기에서 연다.
// 계정도 미리 읽기 다리(preload)도 없이 공개 주소 https://synk.im/calm/ 하나만 여는 검은 창이다. 앱 원천은 experiences/synk-calm.
// 그 경로 밖으로는 옮겨 가지 않고, 논문 근거 같은 바깥 https 링크는 기본 브라우저로 넘긴다. 요청도 그 경로 안만 받는다.
// 권한은 Calm 「더보기 → 전체 화면」의 전체 화면과, 호흡 세션 동안 화면이 꺼지지 않게 하는 화면 켜 두기(Wake Lock, Fable F1)만 허락한다.
// 회복 기록과 저장한 소리는 이 창 전용 저장 공간에만 남는다.
const CALM_URL = 'https://synk.im/calm/';
const CALM_PARTITION = 'persist:synk-calm';
const CALM_OPEN_FAILED = Object.freeze({ ok: false, code: 'CALM_OPEN_FAILED', message: 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.' });
const CALM_PERMISSIONS = Object.freeze(['fullscreen', 'screen-wake-lock']);
// 이 시간 안에 첫 화면이 서지 않으면(망이 멈춤) 더 기다리지 않고 닫는다. 창이 보인 뒤에는 남은 그림 · 소리를 기다려도 닫지 않는다(Fable F2)
const CALM_SHOW_MS = 20_000;

function calmPage(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.host === 'synk.im' && !u.username && !u.password && u.pathname.startsWith('/calm/');
  } catch { return false; }
}
function outsideLink(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !calmPage(value) ? u.href : null;
  } catch { return null; }
}

// 권한을 묻는 쪽이 Calm 쪽인지는 처리기가 넘기는 요청 주소(없으면 그 창의 주소)로 본다(main.cjs의 다른 처리기와 같은 꼴).
// 확인 처리기의 출처 글(requestingOrigin)은 끝 빗금 유무가 판마다 달라 쓰지 않는다(Fable F4)
function calmAsks(contents, permission, details) {
  return CALM_PERMISSIONS.includes(permission) && calmPage(details?.requestingUrl || contents?.getURL?.());
}

function createCalmWindow({ BrowserWindow, session, shell, preferences, url = CALM_URL, showWithinMs = CALM_SHOW_MS }) {
  // shownPanel: 손님에게 이미 보인 창. 남은 그림 · 소리를 받는 중이어도 다시 누르면 앞으로 가져온다(Fable FA1)
  let panel = null, opening = null, guarded = false, shownPanel = null;
  function guardSession() {
    if (guarded) return;
    guarded = true;
    const ses = session.fromPartition(CALM_PARTITION);
    ses.setPermissionRequestHandler((contents, permission, answer, details) => answer(calmAsks(contents, permission, details)));
    ses.setPermissionCheckHandler((contents, permission, _origin, details) => calmAsks(contents, permission, details));
    ses.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !calmPage(details.url) }));
    ses.removeAllListeners?.('will-download');
    ses.on?.('will-download', event => event.preventDefault());
  }
  function close() {
    const old = panel;
    panel = null;
    if (old && !old.isDestroyed()) old.destroy();
  }
  function bringBack(instance) {
    if (instance.isMinimized?.()) instance.restore();
    instance.show();
    instance.focus?.();
  }
  async function load() {
    guardSession();
    const instance = new BrowserWindow({ title: 'SYNK Calm', width: 1280, height: 820, minWidth: 360, minHeight: 560,
      show: false, autoHideMenuBar: true, backgroundColor: '#000000', webPreferences: preferences(undefined, CALM_PARTITION) });
    panel = instance;
    const contents = instance.webContents;
    let status = 0, shown = false, timer = null;
    // 첫 응답이 Calm 주소의 정상 응답(400 미만)이고 첫 화면이 그려졌으면 남은 그림 · 소리를 다 받기 전에 창을 보인다(Fable F2)
    const reveal = () => {
      if (shown || panel !== instance || instance.isDestroyed() || !(status > 0 && status < 400) || !calmPage(contents.getURL?.())) return;
      shown = true;
      shownPanel = instance;
      clearTimeout(timer);
      instance.show();
      instance.focus?.();
    };
    contents.setWindowOpenHandler(({ url: target }) => {
      const out = outsideLink(target);
      if (out) void Promise.resolve().then(() => shell.openExternal(out)).catch(() => null);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, target) => {
      if (calmPage(target)) return;
      event.preventDefault();
      const out = outsideLink(target);
      if (out) void Promise.resolve().then(() => shell.openExternal(out)).catch(() => null);
    });
    contents.on('will-redirect', (event, target) => { if (!calmPage(target)) event.preventDefault(); });
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.on('did-navigate', (_event, _target, code) => { status = Number(code) || 0; });
    instance.once('ready-to-show', reveal);
    instance.on('closed', () => { if (panel === instance) panel = null; });
    try {
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => { if (!shown) reject(Error('CALM_TIMEOUT')); }, showWithinMs);
        instance.loadURL(url).then(resolve, reject);
      });
      // 아직 공개되지 않았거나 주소가 사라졌으면(404 따위) 빈 창을 남기지 않고 닫는다
      if (panel !== instance || instance.isDestroyed() || status >= 400) throw Error('CALM_UNAVAILABLE');
      if (!shown) { shown = true; shownPanel = instance; instance.show(); instance.focus?.(); }
      return { ok: true };
    } catch {
      // 먼저 보인 창은 닫지 않고 실패로 치지 않는다. 손님이 불러오는 중에 닫았거나, 보인 뒤 남은 불러오기가 끊겨도 쓰던 창은 그대로다(Fable FA2)
      if (shown) return { ok: true };
      if (panel === instance) close();
      return CALM_OPEN_FAILED;
    } finally {
      clearTimeout(timer);
    }
  }
  function open() {
    // 살아 있는 창이 다 불러왔거나 이미 보였으면 앞으로 가져온다. 불러오는 중이면 그 한 번을 함께 기다린다(Fable FA1)
    if (panel && !panel.isDestroyed() && (!opening || shownPanel === panel)) {
      bringBack(panel);
      return opening || Promise.resolve({ ok: true });
    }
    if (opening) return opening;
    const run = load();
    opening = run;
    void run.finally(() => { if (opening === run) opening = null; });
    return run;
  }
  return { open, close };
}

module.exports = { CALM_URL, CALM_PARTITION, CALM_PERMISSIONS, CALM_SHOW_MS, calmPage, outsideLink, createCalmWindow };
