'use strict';
// 솔리오 합류 틀(0단계)의 실제 Electron 시험. 창은 하나도 보이지 않는다.
// ① window: 시험용 제품 둘로 생성 preload를 짓고, main.cjs와 같은 창 설정(sandbox)과 CSP로 메인 창과 곁창을 띄운다.
//    다리가 서는지, 열쇠 왕복과 계정 전환, 새로고침과 새 창의 첫 호출, 곁창에서 fetch, WebSocket, WebRTC, 폼 제출, 권한이 막히는지, Pick 미리보기가 메인 창에서 그려지는지를 본다.
// ② quit: main.cjs의 will-quit 본문을 그대로 떼어 초안 보호 취소, 설치기 넘김 실패, 넘김 성공을 차례로 돌린다.
// 결과는 「SYNK_MERGE_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
//   node desktop/tools/solio-merge-native-qa.cjs
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-merge-qa-', TAG = 'SYNK_MERGE_QA ';
const mainText = fs.readFileSync(path.join(root, 'src/main.cjs'), 'utf8').replace(/\r\n/g, '\n');
const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);

/* 시험용 제품. probe는 메인 다리와 곁창을 함께 쓰고, broken은 조각이 실행 중에 오류를 낸다 */
const product = (key, more = {}) => ({key, form: 'room', owner: 'test', compartments: ['personal', 'company'], service: () => ({count: 0}),
  ipc: {prefix: key, verbs: {ping: s => ({ok: true, count: ++s.count})}, validate: {ping: () => true}}, events: ['progress'], preload: {name: key}, ...more});
const PRODUCTS = [product('probe', {windows: [{key: 'probe', bridge: {call: ['ping']}}]}), product('broken')];

async function prepare(profile) {
  const {buildAll, loadKeys} = require('./preload-build.cjs');
  const build = path.join(profile, 'build');
  fs.mkdirSync(path.join(build, 'src/preload'), {recursive: true});
  fs.copyFileSync(path.join(root, 'src/preload.cjs'), path.join(build, 'src/preload.cjs'));
  fs.writeFileSync(path.join(build, 'src/preload/probe.fragment.cjs'), "module.exports=({invoke,subscribe})=>({ping:()=>invoke('ping'),onProgress:callback=>subscribe('progress',callback)});\n");
  fs.writeFileSync(path.join(build, 'src/preload/broken.fragment.cjs'), "throw Error('조각 오류');\n");
  for (const [name, text] of buildAll({root: build, products: PRODUCTS, keys: await loadKeys(root)})) {
    fs.mkdirSync(path.dirname(path.join(build, name)), {recursive: true});
    fs.writeFileSync(path.join(build, name), text);
  }
  const page = path.join(profile, 'page');
  fs.mkdirSync(page);
  fs.writeFileSync(path.join(page, 'index.html'), '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>곁창</title><script src="app.js"></script></head><body><form id="f" method="post"></form></body></html>');
  fs.writeFileSync(path.join(page, 'app.js'), 'window.pageRan=true;');
}

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  (async () => {
    const {spawnSync} = require('node:child_process');
    const all = {};
    for (const mode of ['window', 'quit']) {
      const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), out = path.join(profile, 'result.json');
      try {
        await prepare(profile);
        const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
        const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`, `--mode=${mode}`], {cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 400000});
        const result = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {ok: false, error: 'NO_RESULT'};
        all[mode] = run.status === 0 ? result : {...result, ok: false, status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2500)};
      } finally { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
    }
    const ok = Object.values(all).every(result => result.ok);
    process.stdout.write(TAG + JSON.stringify({ok, ...all}) + '\n');
    process.exitCode = ok ? 0 : 1;
  })().catch(error => { process.stderr.write(String(error?.stack || error) + '\n'); process.exitCode = 1; });
} else {
  const electron = require('electron');
  const {app, BrowserWindow, protocol, session, shell, ipcMain, Menu} = electron;
  const profile = arg('profile');
  if (!profile || !path.basename(profile).startsWith(PREFIX)) require('./electron-child-guard.cjs').refuse(__filename, '일회용 프로필이 없다');
  app.enableSandbox();
  app.setPath('userData', path.join(profile, 'userData'));
  app.on('window-all-closed', () => {});
  // 스킴 선언은 main.cjs의 그 줄을 그대로 쓴다
  const schemes = /^protocol\.registerSchemesAsPrivileged\(.*\);$/m.exec(mainText)[0];
  new Function('protocol', schemes)(protocol);

  const checks = [];
  const check = (name, ok, detail) => { checks.push({name, ok: ok === true, ...(ok === true ? {} : {detail})}); };
  const save = () => fs.writeFileSync(path.join(profile, 'result.json'), JSON.stringify({ok: checks.length > 0 && checks.every(c => c.ok), checks}));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, ms = 5000) { const end = Date.now() + ms; for (;;) { if (await test()) return true; if (Date.now() > end) return false; await wait(40); } }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const user = (generation, id) => ({signedIn: !!id, account: id ? {synk_user_id: id} : null, sessionGeneration: generation});

  async function windowMode() {
    Menu.setApplicationMenu(null);
    const net = require('node:net'), dgram = require('node:dgram');
    const {createNativeContent} = require('../src/native-content.cjs');
    const {preferences, nativeContentSecurityPolicy} = require('../src/security.cjs');
    const guard = require('../src/write-guard.cjs');
    const {createLifecycle} = require('../src/lifecycle.cjs');
    const {createWorkTable} = require('../src/work-table.cjs');
    const {createRegistry} = require('../src/registry.cjs');
    const {createCompanionFactory, CSP} = require('../src/companion-window.cjs');
    // 밖으로 나간 흔적을 세는 자리: TCP(HTTP, WebSocket, TURN TCP)와 UDP(TURN, STUN)
    let tcp = 0, udp = 0;
    const server = net.createServer(socket => { tcp++; socket.on('error', () => {}); socket.destroy(); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port, datagram = dgram.createSocket('udp4');
    datagram.on('message', () => { udp++; });
    await new Promise(resolve => datagram.bind(port, '127.0.0.1', resolve));

    let state = user(1, 'A'), window = null;
    const opened = [], live = () => bus.live(), workTable = createWorkTable({readKey: live});
    const Hidden = function (options) { const w = new BrowserWindow({...options, show: false}); w.show = () => { w.qaShown = true; }; w.focus = () => {}; opened.push(w); return w; };
    const external = [], companions = createCompanionFactory({BrowserWindow: Hidden, session, shell: {openExternal: async url => { external.push(url); }}, liveKey: live, writeGuard: guard, workTable,
      preloadFor: key => path.join(profile, 'build/src/preload', `companion-${key}.generated.cjs`)});
    const registry = createRegistry({manifests: PRODUCTS, writeGuard: guard, workTable, motif: () => null, switching: () => bus.switching(),
      host: {userData: app.getPath('userData'), accountStatus: () => state, liveKey: live, platform: () => true, checkSender: event => { if (event.sender !== window?.webContents) throw Error('UNTRUSTED_SENDER'); }, send: (...a) => bus.send(...a), accepting: () => true}});
    const deliver = (channel, value) => { if (window && !window.isDestroyed()) window.webContents.send(channel, value); };
    const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, deliver, registry, workTable, companions});
    registry.register(ipcMain);
    ipcMain.handle('synk:auth-ack', (_event, key) => bus.ack(key));
    ipcMain.handle('synk:auth-key', () => bus.firstKey());
    ipcMain.handle('synk:companion-work-list', event => { const record = companions.senderOf(event); return record ? workTable.list(record.id) : {ok: false, code: 'UNTRUSTED_SENDER'}; });
    const go = async next => { state = next; bus.publish(next); await bus.settled(); };
    await go(state);

    const ses = session.fromPartition('merge-qa-main'), native = createNativeContent({appRoot: root});
    ses.protocol.handle('synk-desktop', request => new URL(request.url).pathname === '/merge-qa.html'
      ? new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>QA</title></head><body></body></html>', {headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': nativeContentSecurityPolicy()}})
      : native(request));
    const {partition: _none, ...safe} = preferences(path.join(profile, 'build/src/preload.cjs'));
    const openMain = async () => { window = new BrowserWindow({width: 960, height: 680, show: false, webPreferences: {...safe, session: ses, backgroundThrottling: false}});
      window.webContents.on('did-finish-load', () => bus.greet()); await window.loadURL('synk-desktop://platform/merge-qa.html'); };
    const js = (target, code) => target.webContents.executeJavaScript(code, true);
    const PEER = `(async()=>{const found=[],peer=new RTCPeerConnection({iceServers:[{urls:['stun:192.0.2.1:3478','turn:192.0.2.1:3478?transport=udp','turn:192.0.2.1:3478?transport=tcp'],username:'u',credential:'p'}]});peer.onicecandidate=e=>{if(e.candidate)found.push(e.candidate);};peer.createDataChannel('x');await peer.setLocalDescription(await peer.createOffer());await new Promise(r=>setTimeout(r,2000));peer.close();return {udp:found.filter(c=>c.protocol==='udp').length,relay:found.filter(c=>c.type!=='host').length};})()`;
    const PING = "window.synkDesktop.authKey().then(now=>window.synkDesktop.probe.bind(now.authKey).ping())";
    await openMain();

    check('실제 샌드박스 창에서 생성 preload가 서고, 오류를 낸 조각만 빠진다', same(await js(window, "({bridge:typeof window.synkDesktop?.openCalm,probe:typeof window.synkDesktop?.probe?.bind,broken:typeof window.synkDesktop?.broken?.bind,node:typeof require,wipe:typeof window.synkDesktop?.dataWipe?.member})"),
      {bridge: 'function', probe: 'function', broken: 'undefined', node: 'undefined', wipe: 'function'}), await js(window, "Object.keys(window.synkDesktop||{}).length"));
    check('새로 뜬 창의 첫 등록부 호출이 지나간다', same(await js(window, PING), {ok: true, count: 1}), await js(window, PING));
    await js(window, "window.synkDesktop.authKey().then(now=>{window.oldBridge=window.synkDesktop.probe.bind(now.authKey);window.heard=[];window.synkDesktop.onAuthChanged?.(status=>window.heard.push(status.authKey));})");
    await go(user(2, 'B'));
    check('계정 알림을 받은 창이 새 열쇠를 확인한다', await until(() => bus.handRefusal() === null), bus.handRefusal());
    check('앞 계정에 묶인 다리는 거절되고 새 열쇠의 다리는 지나간다', (await js(window, 'window.oldBridge.ping()')).code === 'AUTH_CHANGED' && (await js(window, PING)).ok === true, null);
    const loaded = new Promise(resolve => window.webContents.once('did-finish-load', resolve)); window.webContents.reload(); await loaded;
    check('새로고침한 창의 첫 호출이 지나가고 손 배선 호출도 막히지 않는다', (await js(window, PING)).ok === true && bus.handRefusal() === null, bus.handRefusal());
    window.destroy(); window = null; await go(user(3, 'A')); await openMain();
    check('창이 없는 사이 계정이 바뀐 뒤 다시 만든 창의 첫 호출이 지나간다', (await js(window, PING)).ok === true && bus.handRefusal() === null, bus.handRefusal());

    // Pick 미리보기: 메인 창 CSP(frame-src 'none') 안에서 iframe srcdoc가 그려지는가
    window.webContents.on('console-message', (...a) => { const text = a[0]?.message ?? a[2]; if (/Content Security|Refused/i.test(String(text))) csp.push(String(text).slice(0, 200)); });
    const csp = [];
    await js(window, `import('./solio-pick-arena.mjs').then(({createBlindFrame})=>{const f=createBlindFrame(document,'<!doctype html><html><head><style>html,body{margin:0;height:100%;background:rgb(0,200,80)}</style></head><body>미리보기<script>document.body.style.background="red"</'+'script></body></html>','후보');f.style.cssText='position:fixed;left:0;top:0;width:400px;height:300px;border:0';document.body.append(f);return new Promise(r=>{f.onload=()=>r(true);setTimeout(()=>r(false),3000);});})`);
    await wait(500);
    // 바쁜 PC에서는 숨은 창이 늦게 그려지거나 찍기가 한 번 실패한다. 바탕색이 나올 때까지 잠시 다시 찍는다
    let b = 0, g = 0, r = 0;
    for (let n = 0; n < 20; n++) {
      try { [b, g, r] = (await window.webContents.capturePage({x: 100, y: 150, width: 4, height: 4})).toBitmap(); } catch { /* 다음에 다시 찍는다 */ }
      if (r !== 255 || g !== 255 || b !== 255) { if (r || g || b) break; }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    const frames = window.webContents.mainFrame.frames.map(frame => frame.url);
    check('Pick 미리보기(iframe srcdoc, sandbox)가 메인 창에서 그려지고 안의 스크립트는 돌지 않는다', frames.length === 1 && frames[0] === 'about:srcdoc' && Math.abs(g - 200) < 12 && r < 40 && b < 110, {frames, rgb: [r, g, b], csp});

    // 곁창
    const spec = {key: 'probe', title: '곁창', entry: {kind: 'bundled', dir: path.join(profile, 'page')}, binding: 'account', compartments: ['personal', 'company'], bridge: {call: ['ping']}, externalLinks: 'none'};
    const companion = companions.createCompanionWindow(spec), result = await companion.open({compartmentId: 'personal'});
    const panel = opened.at(-1);
    check('곁창이 뜨고 생성된 다리가 선다', result.ok === true && panel?.qaShown === true && same(await js(panel, '({ran:window.pageRan,work:typeof window.synkProbe?.work?.list,main:typeof window.synkDesktop,node:typeof require,origin:location.origin})'),
      {ran: true, work: 'function', main: 'undefined', node: 'undefined', origin: 'synk-companion://probe'}), result);
    const issued = workTable.issue({product: 'probe', holder: companions.list()[0].id, compartmentId: 'personal'});
    workTable.issue({product: 'probe', holder: 'main', compartmentId: 'personal'});
    check('곁창은 자기가 든 작업 표만 본다', same((await js(panel, 'window.synkProbe.work.list()')).map(row => row.workId), [issued.workId]), null);
    const attempts = await js(panel, `(async()=>{const out={};const url='127.0.0.1:${port}';
      out.csp=(await fetch(location.href).then(r=>r.status,()=>'blocked'));
      out.fetch=await fetch('http://'+url+'/').then(()=>'sent',()=>'blocked');
      out.image=await new Promise(r=>{const i=new Image();i.onload=()=>r('sent');i.onerror=()=>r('blocked');i.src='http://'+url+'/x.png';});
      out.socket=await new Promise(r=>{try{const s=new WebSocket('ws://'+url+'/');s.onopen=()=>r('sent');s.onerror=()=>r('blocked');}catch{r('blocked');}});
      out.peer=await ${PEER};
      out.permission=await navigator.mediaDevices.getUserMedia({audio:true}).then(()=>'granted',e=>e.name);
      const f=document.getElementById('f');f.action='http://'+url+'/post';f.submit();await new Promise(r=>setTimeout(r,400));out.popup=window.open('https://example.com/')===null;return out;})()`);
    check('곁창 페이지의 fetch, 그림, WebSocket, WebRTC, 폼 제출, 새 창, 권한이 실제로 막힌다', attempts.fetch === 'blocked' && attempts.image === 'blocked' && attempts.socket === 'blocked' && attempts.peer.relay === 0 && attempts.popup === true && attempts.permission !== 'granted' && tcp === 0 && udp === 0
      && panel.webContents.getURL().startsWith('synk-companion://probe/') && external.length === 0, {attempts, tcp, udp, url: panel.webContents.getURL(), external});
    // WebRTC는 이 PC 안의 주소로는 나가지 않아 위의 수만으로는 모른다. 그래서 둘로 나눠 본다.
    // UDP: 공장을 거치지 않은 창은 UDP 후보를 내고 곁창은 하나도 내지 않는다. TCP: 세션에 프록시를 걸면 TURN TCP가 그 프록시로 간다(곁창의 프록시는 닿을 수 없는 자리다)
    const proxied = session.fromPartition('merge-qa-proxy'); await proxied.setProxy({mode: 'fixed_servers', proxyRules: `http://127.0.0.1:${port}`, proxyBypassRules: '<-loopback>'});
    const plain = new BrowserWindow({show: false, webPreferences: {sandbox: true, session: proxied}}); await plain.loadURL('data:text/html,<title>x</title>');
    const open = await js(plain, PEER), before = tcp; plain.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); await js(plain, PEER); plain.destroy();
    check('WebRTC를 막는 두 겹이 실제로 막는 값이다', open.udp > 0 && attempts.peer.udp === 0 && before + tcp > 0 && /127\.0\.0\.1:1$/.test(await panel.webContents.session.resolveProxy('https://192.0.2.1/')), {open, companion: attempts.peer, tcp});
    const prefs = [window, panel].map(w => { const p = w.webContents.getLastWebPreferences(); w.webContents.openDevTools({mode: 'detach', activate: false}); return [p.sandbox, p.contextIsolation, p.nodeIntegration, !!p.webviewTag, w.webContents.isDevToolsOpened()]; });
    check('두 창 모두 sandbox, contextIsolation을 켜고 nodeIntegration, webview, 개발자 도구를 끈다', prefs.every(row => same(row, [true, true, false, false, false])), prefs);
    const head = await panel.webContents.session.fetch('synk-companion://probe/index.html');
    check('곁창의 CSP 헤더가 공장 값이고 입구 폴더 밖은 내주지 않는다', head.headers.get('content-security-policy') === CSP && (await panel.webContents.session.fetch('synk-companion://probe/..%2fresult.json')).status === 404, head.headers.get('content-security-policy'));
    await js(panel, "localStorage.setItem('secret','A')");
    check('다른 칸으로 바로 바꾸지 않고, 바꾸면 앞 저장소가 보이지 않는다', (await companion.open({compartmentId: 'company'})).code === 'COMPANION_BUSY' && (await companion.open({compartmentId: 'company', replace: true})).ok === true
      && panel.isDestroyed() && await js(opened.at(-1), "localStorage.getItem('secret')") === null, null);
    const second = opened.at(-1);
    await go(user(4, 'A'));
    check('같은 회원의 다시 로그인에서도 곁창이 닫히고 작업 표가 비워진다', second.isDestroyed() && companions.list().length === 0 && workTable.size() === 0, {rows: workTable.size()});
    check('다시 연 곁창의 첫 호출이 지나가고 앞 저장소는 비어 있다', (await companion.open({compartmentId: 'personal'})).ok === true && same(await js(opened.at(-1), "window.synkProbe.work.list().then(l=>[l,localStorage.getItem('secret')])"), [[], null]), null);
    const hold = guard.beginWipe({member: 'A', compartment: 'personal'}); companions.closeScope({member: 'A', compartment: 'personal'});
    check('칸을 지우는 동안 그 칸의 곁창은 닫히고 열리지 않는다', opened.at(-1).isDestroyed() && (await companion.open({compartmentId: 'personal'})).code === 'DATA_DELETING', null);
    hold.unlock();
    await companions.closeAll();
    for (const w of BrowserWindow.getAllWindows()) w.destroy();
    server.close(); datagram.close();
  }

  function quitMode() {
    const {createQuitSequence} = require('../src/quit-sequence.cjs');
    const {installDraftExitGuard} = require('../src/draft-exit.cjs');
    const start = mainText.indexOf("app.on('will-quit',event=>{"), body = mainText.slice(start, mainText.indexOf('\n});', start) + 4);
    let choice = 0, asked = 0, rendering = null, cleaned = [], installs = [], installing = false, created = 0, finish = null, window = null;
    const ctx = {app, curtain: null, quittingRequested: false, platformTray: null, startupWindow: null, startupGate: null, handoffVisibility: null, endHandoffWhenShown() {}, endHandoff() {},
      quitSequence: createQuitSequence({quit: () => app.quit(), steps: () => [rendering && {key: 'shortform', stage: 3, run: () => { const name = rendering; rendering = null; cleaned.push(name); app.quit(); return wait(60); }}]}),
      platformUpdate: {needsInstallHandoff: () => installing, isBusy: () => false, dispose() {}, completeInstall: async () => { const ok = installs.length > 0; installs.push(ok); if (ok) installing = false; return {ok}; }},
      createWindow: () => { created++; void openWindow(); }};
    Object.defineProperty(ctx, 'window', {get: () => window});
    async function openWindow() {
      window = new BrowserWindow({width: 400, height: 300, show: false, webPreferences: {sandbox: true}});
      installDraftExitGuard({contents: window.webContents, window, dialog: {showMessageBoxSync: () => { asked++; return choice; }}});
      const now = window; now.on('closed', () => { if (window === now) window = null; });
      await now.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><title>초안</title><script>addEventListener("beforeunload",event=>{if(window.dirty){event.preventDefault();event.returnValue="";}});</script>'));
      await now.webContents.executeJavaScript('window.dirty=true;1', true);
      finish?.();
    }
    const noGlobal = new Proxy(ctx, {has: (_t, key) => typeof key === 'string' && !(key in globalThis), get: (t, key) => t[key]});
    new Function('ctx', `with(ctx){${body}}`)(noGlobal);
    return (async () => {
      await openWindow();
      rendering = 'first';
      app.quit(); await until(() => asked === 1); await wait(200);
      check('초안 보호 창에서 종료를 취소하면 정리가 한 번도 돌지 않고 하던 일을 이어 간다', cleaned.length === 0 && ctx.quitSequence.accepting() && rendering === 'first' && !!window, {cleaned, phase: ctx.quitSequence.phase()});
      installing = true; app.quit(); await until(() => asked === 2); await wait(200);
      check('업데이트로 끝내다 취소해도 같다', cleaned.length === 0 && installs.length === 0 && ctx.quitSequence.accepting(), {cleaned, installs});
      choice = 1; const back = new Promise(resolve => { finish = resolve; });
      app.quit(); await Promise.race([back, wait(5000)]);
      check('설치기 넘김이 실패하면 정리는 한 번, 넘김도 한 번이고 창이 돌아와 다시 일을 받는다', same(cleaned, ['first']) && same(installs, [false]) && created === 1 && !!window && ctx.quitSequence.accepting(), {cleaned, installs, created, phase: ctx.quitSequence.phase()});
      rendering = 'second'; finish = null;
      app.on('quit', () => { check('돌아온 창에서 시작한 일도 다음 종료에서 한 번 정리되고, 넘김이 성공하면 앱이 끝난다', same(cleaned, ['first', 'second']) && same(installs, [false, true]) && created === 1, {cleaned, installs, created}); save(); });
      app.quit();
      await wait(15000);
      check('앱이 끝난다', false, {cleaned, installs, phase: ctx.quitSequence.phase()}); save(); app.exit(3);
    })();
  }

  void app.whenReady().then(() => (arg('mode') === 'quit' ? quitMode() : windowMode().then(() => { save(); app.exit(0); })))
    .catch(error => { check('시험 실행', false, String(error?.stack || error).slice(0, 1500)); save(); app.exit(2); });
}
