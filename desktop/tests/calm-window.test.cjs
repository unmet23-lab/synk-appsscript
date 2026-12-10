'use strict';

// SYNK Calm 전용 창(src/calm-window.cjs, 2026-12-08): 계정도 preload도 없이 https://synk.im/calm/ 하나만 여는 곁창이다.
// 가짜 BrowserWindow · session · shell로 돌린다. 주소는 모두 공개 주소이거나 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { CALM_URL, CALM_PARTITION, CALM_PERMISSIONS, CALM_SHOW_MS, calmPage, outsideLink, createCalmWindow } = require('../src/calm-window.cjs');
const { preferences } = require('../src/security.cjs');

const tick = () => new Promise(resolve => setImmediate(resolve));
const FAILED = { ok: false, code: 'CALM_OPEN_FAILED', message: 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.' };

// hold: 응답 전에 멈춤 · after: 첫 화면을 그린 뒤 남은 것을 받는 동안 멈춤 · paint: 첫 화면(ready-to-show)을 그리는지
// failAfterPaint: 첫 화면을 그린 뒤 남은 불러오기가 끊김
function harness({ status = 200, fail = false, hold = null, after = null, paint = true, failAfterPaint = false, showWithinMs = null } = {}) {
  const made = [], external = [], partitions = [];
  const downloads = new EventEmitter();
  const ses = {
    permission: null, check: null, request: null,
    setPermissionRequestHandler(fn) { ses.permission = fn; },
    setPermissionCheckHandler(fn) { ses.check = fn; },
    webRequest: { onBeforeRequest(fn) { ses.request = fn; } },
    removeAllListeners(name) { downloads.removeAllListeners(name); },
    on(name, fn) { downloads.on(name, fn); },
    downloads,
  };
  const session = { fromPartition(name) { partitions.push(name); return ses; } };
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.destroyed = false;
      this.minimized = false;
      this.shown = 0;
      this.focused = 0;
      this.restored = 0;
      const contents = new EventEmitter();
      contents.setWindowOpenHandler = fn => { contents.openHandler = fn; };
      contents.getURL = () => this.url || '';
      this.webContents = contents;
      made.push(this);
    }
    // 실제 창처럼 닫힌 창의 불러오기는 ERR_ABORTED로 끝난다
    async loadURL(url) {
      this.loaded = url;
      if (hold) await hold.promise;
      if (this.destroyed) throw Error('ERR_ABORTED');
      if (fail) throw Error('ERR_INTERNET_DISCONNECTED');
      this.url = url;
      this.webContents.emit('did-navigate', {}, url, status, 'synthetic');
      if (paint) this.emit('ready-to-show');
      if (after) await after.promise;
      if (this.destroyed) throw Error('ERR_ABORTED');
      if (failAfterPaint) throw Error('ERR_FAILED');
    }
    show() { this.shown++; }
    focus() { this.focused++; }
    isMinimized() { return this.minimized; }
    restore() { this.minimized = false; this.restored++; }
    isDestroyed() { return this.destroyed; }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit('closed');
    }
  }
  const shell = { openExternal: async url => { external.push(url); } };
  return { calm: createCalmWindow({ BrowserWindow, session, shell, preferences, ...(showWithinMs ? { showWithinMs } : {}) }), made, external, partitions, ses };
}
function navEvent() {
  return { prevented: false, preventDefault() { this.prevented = true; } };
}

test('calmPage takes only https://synk.im/calm/ pages, and outsideLink hands other plain https links to the default browser', () => {
  assert.equal(CALM_URL, 'https://synk.im/calm/');
  assert.equal(CALM_PARTITION, 'persist:synk-calm');
  for (const yes of [CALM_URL, 'https://synk.im/calm/app.css', 'https://synk.im/calm/assets/sea-depth.webp?v=12#x', 'https://SYNK.IM/calm/'])
    assert.equal(calmPage(yes), true, yes);
  for (const no of ['https://synk.im/calm', 'http://synk.im/calm/', 'https://synk.im/', 'https://synk.im/account/platform.html', 'https://synk.im/calm/../account/',
    'https://synk.im.example.com/calm/', 'https://example.com/calm/', 'https://user:pw@synk.im/calm/', 'https://synk.im:8443/calm/', 'javascript:alert(1)', 'file:///C:/calm/', '', 'not a url', undefined, null])
    assert.equal(calmPage(no), false, String(no));
  assert.equal(outsideLink('https://pubmed.ncbi.nlm.nih.gov/12345678/'), 'https://pubmed.ncbi.nlm.nih.gov/12345678/');
  assert.equal(outsideLink('https://synk.im/'), 'https://synk.im/', '같은 누리집이라도 Calm 밖이면 기본 브라우저로 간다');
  for (const no of ['https://synk.im/calm/app.mjs', 'http://example.com/', 'javascript:alert(1)', 'file:///C:/x', 'https://u:p@example.com/', 'mailto:a@example.com', 'nope', undefined])
    assert.equal(outsideLink(no), null, String(no));
});

test('opens one black window on its own partition with the hardened preferences and no preload, and shows it only after the page loads', async () => {
  const h = harness();
  assert.deepEqual(await h.calm.open(), { ok: true });
  assert.equal(h.made.length, 1);
  const [w] = h.made;
  assert.equal(w.loaded, CALM_URL);
  assert.deepEqual([w.options.title, w.options.show, w.options.backgroundColor, w.options.autoHideMenuBar], ['SYNK Calm', false, '#000000', true]);
  const web = w.options.webPreferences;
  assert.deepEqual([web.preload, web.partition, web.sandbox, web.contextIsolation, web.nodeIntegration, web.webviewTag, web.webSecurity], [undefined, CALM_PARTITION, true, true, false, false, true]);
  assert.deepEqual(h.partitions, [CALM_PARTITION]);
  assert.deepEqual([w.shown, w.focused], [1, 1]);
});

test('the Calm session grants only fullscreen and screen wake lock to Calm pages, lets through only requests inside /calm/, and cancels downloads', async () => {
  const h = harness();
  await h.calm.open();
  assert.deepEqual(CALM_PERMISSIONS, ['fullscreen', 'screen-wake-lock']);
  const ask = (url, permission, details) => { let said; h.ses.permission({ getURL: () => url }, permission, v => { said = v; }, details); return said; };
  assert.equal(ask(CALM_URL, 'fullscreen'), true);
  // Calm은 호흡 세션 동안 화면 켜 두기를 부탁한다(app.mjs navigator.wakeLock). 거절하면 Windows 화면 끄기 시간에 세션 도중 화면이 꺼진다(Fable F1)
  assert.equal(ask(CALM_URL, 'screen-wake-lock'), true);
  for (const p of ['media', 'notifications', 'clipboard-read', 'geolocation', 'openExternal', 'automatic-fullscreen', 'window-management', 'idle-detection'])
    assert.equal(ask(CALM_URL, p), false, p);
  assert.equal(ask('https://synk.im/account/', 'fullscreen'), false);
  assert.equal(ask(undefined, 'fullscreen'), false);
  assert.equal(ask(CALM_URL, 'screen-wake-lock', { requestingUrl: 'https://example.com/' }), false, '부탁한 틀의 주소가 있으면 그 주소로 본다');
  // 확인 처리기: 출처 글의 끝 빗금 유무와 상관없이 요청 주소(없으면 창의 주소)로 본다(Fable F4)
  const check = (permission, origin, details, url) => h.ses.check(url === undefined ? null : { getURL: () => url }, permission, origin, details);
  assert.equal(check('fullscreen', 'https://synk.im/', { requestingUrl: CALM_URL, isMainFrame: true }), true);
  assert.equal(check('fullscreen', 'https://synk.im', { requestingUrl: 'https://synk.im/calm/?mode=sleep', isMainFrame: true }), true);
  assert.equal(check('screen-wake-lock', 'https://synk.im/', { isMainFrame: true }, CALM_URL), true);
  assert.equal(check('media', 'https://synk.im/', { requestingUrl: CALM_URL }), false);
  assert.equal(check('fullscreen', 'https://synk.im/', { requestingUrl: 'https://synk.im/account/' }), false);
  assert.equal(check('fullscreen', 'https://synk.im/', {}), false, '어느 주소도 모르면 거절한다');
  assert.equal(check('fullscreen', 'https://example.com/', { requestingUrl: 'https://example.com/calm/' }), false);
  const req = url => { let said; h.ses.request({ url }, v => { said = v; }); return said; };
  assert.deepEqual(req('https://synk.im/calm/assets/icon-192.png'), { cancel: false });
  for (const url of ['https://synk.im/account/platform.html', 'https://synk.im/favicon.ico', 'https://www.google-analytics.com/g/collect', 'http://synk.im/calm/'])
    assert.deepEqual(req(url), { cancel: true }, url);
  const download = navEvent();
  h.ses.downloads.emit('will-download', download);
  assert.equal(download.prevented, true);
  await h.calm.open();
  assert.equal(h.partitions.length, 1, '세션 지킴은 한 번만 건다');
});

test('new windows and navigation away go to the default browser only as plain https, and the window itself never leaves /calm/', async () => {
  const h = harness();
  await h.calm.open();
  const c = h.made[0].webContents;
  assert.deepEqual(c.openHandler({ url: 'https://pubmed.ncbi.nlm.nih.gov/1/' }), { action: 'deny' });
  assert.deepEqual(c.openHandler({ url: 'https://synk.im/calm/?again' }), { action: 'deny' });
  assert.deepEqual(c.openHandler({ url: 'javascript:alert(1)' }), { action: 'deny' });
  const stay = navEvent();
  c.emit('will-navigate', stay, 'https://synk.im/calm/?mode=sleep');
  const away = navEvent();
  c.emit('will-navigate', away, 'https://doi.org/10.1000/synthetic');
  const plain = navEvent();
  c.emit('will-navigate', plain, 'http://example.com/');
  const bounce = navEvent();
  c.emit('will-redirect', bounce, 'https://example.com/login');
  const inside = navEvent();
  c.emit('will-redirect', inside, 'https://synk.im/calm/index.html');
  const webview = navEvent();
  c.emit('will-attach-webview', webview);
  await tick();
  await tick();
  assert.deepEqual([stay.prevented, away.prevented, plain.prevented, bounce.prevented, inside.prevented, webview.prevented], [false, true, true, true, false, true]);
  assert.deepEqual(h.external, ['https://pubmed.ncbi.nlm.nih.gov/1/', 'https://doi.org/10.1000/synthetic'], '튕겨 낸 주소와 http는 기본 브라우저로도 보내지 않는다');
});

test('a missing page or a failed load leaves no empty window and answers CALM_OPEN_FAILED, and the next open tries again', async () => {
  for (const setup of [{ status: 404 }, { fail: true }]) {
    const h = harness(setup);
    assert.deepEqual(await h.calm.open(), FAILED, JSON.stringify(setup));
    assert.deepEqual([h.made[0].destroyed, h.made[0].shown], [true, 0]);
    await h.calm.open();
    assert.equal(h.made.length, 2, '실패한 창을 다시 쓰지 않고 새로 연다');
  }
  assert.ok(!/[·—]|해요|드려요/.test(FAILED.message));
});

test('opening again reuses the live window and restores it, overlapping opens share one load, and a closed window is rebuilt', async () => {
  const hold = Promise.withResolvers();
  const h = harness({ hold });
  const first = h.calm.open(), second = h.calm.open();
  assert.equal(first, second, '불러오는 동안 다시 눌러도 같은 한 번을 기다린다');
  hold.resolve();
  assert.deepEqual(await first, { ok: true });
  assert.equal(h.made.length, 1);
  const [w] = h.made;
  w.minimized = true;
  assert.deepEqual(await h.calm.open(), { ok: true });
  assert.deepEqual([h.made.length, w.restored, w.shown, w.minimized], [1, 1, 2, false]);
  w.destroy();
  assert.deepEqual(await h.calm.open(), { ok: true });
  assert.equal(h.made.length, 2, '손님이 닫은 창은 새로 짓는다');
});

test('the window shows at its first paint without waiting for the rest, closing it while the rest loads is not a failure, and a painted 404 never shows (Fable F2)', async () => {
  const after = Promise.withResolvers();
  const h = harness({ after });
  const pending = h.calm.open();
  await tick();
  await tick();
  const [w] = h.made;
  assert.deepEqual([w.shown, w.focused], [1, 1], '첫 화면이 서면 남은 그림 · 소리를 받기 전에 보인다');
  // 먼저 보인 창이 뒤로 가거나 작아진 채 다시 누르면, 남은 것을 받는 중이어도 앞으로 가져오고 같은 한 번을 함께 기다린다(Fable FA1)
  w.minimized = true;
  assert.equal(h.calm.open(), pending, '보인 뒤 남은 것을 받는 동안 다시 눌러도 같은 한 번이다');
  assert.deepEqual([w.restored, w.shown, w.focused, w.minimized], [1, 2, 2, false]);
  assert.equal(h.made.length, 1);
  w.destroy();
  after.resolve();
  assert.deepEqual(await pending, { ok: true }, '먼저 보인 창을 손님이 닫은 것은 실패가 아니다');
  assert.deepEqual([w.shown, w.focused], [2, 2]);
  // 먼저 보인 창은 남은 불러오기가 끊겨도 닫지 않고 실패로 치지 않는다. 다시 누르면 그 창을 앞으로 가져온다(Fable FA2)
  const late = Promise.withResolvers();
  const broken = harness({ after: late, failAfterPaint: true });
  const kept = broken.calm.open();
  await tick();
  await tick();
  late.resolve();
  assert.deepEqual(await kept, { ok: true });
  assert.deepEqual([broken.made[0].shown, broken.made[0].destroyed], [1, false]);
  assert.deepEqual(await broken.calm.open(), { ok: true });
  assert.deepEqual([broken.made.length, broken.made[0].shown], [1, 2], '살아 있는 그 창을 다시 쓴다');
  // 다 받은 뒤에도 한 번만 보인다
  const whole = harness();
  assert.deepEqual(await whole.calm.open(), { ok: true });
  assert.deepEqual([whole.made[0].shown, whole.made[0].focused], [1, 1]);
  // 404 쪽은 그려져도 보이지 않고 닫힌다
  const missing = harness({ status: 404 });
  assert.deepEqual(await missing.calm.open(), FAILED);
  assert.deepEqual([missing.made[0].shown, missing.made[0].destroyed], [0, true]);
  // 첫 화면 소식(ready-to-show)이 없어도 다 받으면 보인다
  const quiet = harness({ paint: false });
  assert.deepEqual(await quiet.calm.open(), { ok: true });
  assert.equal(quiet.made[0].shown, 1);
});

test('when the first screen does not come within the limit the window closes and answers CALM_OPEN_FAILED, a late answer shows nothing, and the next open tries again (Fable F2)', async () => {
  assert.equal(CALM_SHOW_MS, 20_000);
  const hold = Promise.withResolvers();
  const h = harness({ hold, showWithinMs: 25 });
  assert.deepEqual(await h.calm.open(), FAILED);
  assert.deepEqual([h.made[0].shown, h.made[0].destroyed], [0, true]);
  hold.resolve();
  await tick();
  await tick();
  assert.equal(h.made[0].shown, 0, '늦게 온 응답이 닫힌 창을 다시 보이지 않는다');
  assert.deepEqual(await h.calm.open(), { ok: true });
  assert.equal(h.made.length, 2);
  // 창이 먼저 보였으면 남은 것을 오래 받아도 닫지 않는다
  const after = Promise.withResolvers();
  const slow = harness({ after, showWithinMs: 25 });
  const pending = slow.calm.open();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.deepEqual([slow.made[0].shown, slow.made[0].destroyed], [1, false]);
  after.resolve();
  assert.deepEqual(await pending, { ok: true });
});

test('close() during a load destroys the window and the pending open answers CALM_OPEN_FAILED without showing anything', async () => {
  const hold = Promise.withResolvers();
  const h = harness({ hold });
  const pending = h.calm.open();
  await tick();
  h.calm.close();
  hold.resolve();
  assert.deepEqual(await pending, FAILED);
  assert.deepEqual([h.made[0].destroyed, h.made[0].shown], [true, 0]);
  h.calm.close();
});

test('main answers synk:open-calm only on the platform client, preload exposes openCalm, and the window closes before quit', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  assert.match(main, /require\('\.\/calm-window\.cjs'\)/);
  assert.match(main, /function openCalm\(\)\{\s*if\(runtime\.clientId!=='platform'\|\|smoke\)return \{ok:false,code:'CALM_UNAVAILABLE'\};/);
  assert.match(main, /'synk:open-calm':openCalm,/);
  assert.match(main, /step\('calm',1,calmWindow,service=>service\.close\(\)\),/);
  assert.match(preload, /openCalm:\(\)=>ipcRenderer\.invoke\('synk:open-calm'\),/);
});
