'use strict';
// 솔리오 백업 방의 받기 · 확인 길(src/solio-backup.cjs)을 Electron 본체 프로세스 안에서 돌린다(2026-11-23 T30).
// Node(OpenSSL)에서만 시험해 Electron(BoringSSL)에 blake2b512가 없다는 것을 놓쳤다. 그래서 이 파일은 node --test에서 자기 자신을
// Electron으로 다시 띄우고, 그 안에서 BLAKE2b · SHA-256 · Ed25519 열쇠 들이기 · minisign 서명 확인 · 피드 확인과 받기부터
// 관리자 확인 직전까지의 설치 길을 돌린다. 기대 값은 Node 쪽이 OpenSSL로 셈해 넘긴다(installations-asar.test.cjs와 같은 꼴).
// 기본은 합성 설치 파일과 시험 안에서 만든 minisign 열쇠다. 네트워크 · 계정 · PowerShell · 설치기 · 관리자 창을 쓰지 않는다.
// SYNK_SOLIO_BACKUP_LIVE=1이면 실제 피드와 게시된 설치 파일(37MB)을 받아 엔진의 운영 열쇠로 확인하고, 진짜 쥐기(PowerShell)까지 한다.
// 그때도 설치기는 띄우지 않는다(쥔 핸들에 RUN을 보내지 않고 놓는다).
// 비라이브에서는 방 안 엔진 화면 자리(src/workbackup-view.cjs)도 진짜 BrowserWindow · WebContentsView · space-view 자리 · 화면 파일 처리기로 띄운다.
// 숨긴 뷰에 합성 화면 파일이 실려 ready가 되는지, 싣기 실패와 시간 넘김이 load-failed로 바뀌고 「다시 열기」로 돌아오는지 본다(12-06 「여는 중」 멈춤).
const path = require('node:path');

const ACCOUNT = { synk_user_id: 'electron-probe-0001' };

async function electronProbe() {
  const { app } = require('electron');
  const fs = require('node:fs'), crypto = require('node:crypto'), { Readable } = require('node:stream');
  const root = process.argv[process.argv.length - 1];
  app.setPath('appData', path.join(root, 'Roaming')); app.setPath('userData', path.join(root, 'Roaming', 'Probe'));
  app.setPath('sessionData', path.join(root, 'Roaming', 'Probe', 'Session')); app.setPath('temp', path.join(root, 'Temp'));
  app.disableHardwareAcceleration();
  const result = { ok: false, electron: process.versions.electron, checks: [] };
  const write = () => fs.writeFileSync(path.join(root, 'result.json'), JSON.stringify(result, null, 1));
  try {
    await app.whenReady();
    const assert = require('node:assert/strict');
    const B = require('../src/solio-backup.cjs'), { createBlake2b512 } = require('../src/blake2b.cjs');
    const input = JSON.parse(fs.readFileSync(path.join(root, 'input.json'), 'utf8'));
    const check = name => result.checks.push(name);

    // 이 실행 환경에 blake2b512가 있는지 적어 둔다(없어야 이 시험이 실제로 그 틈을 덮는다)
    try { crypto.createHash('blake2b512'); result.nativeBlake2b = true; } catch (error) { result.nativeBlake2b = false; result.nativeBlake2bError = error.message; }

    // 1. BLAKE2b-512 직접 셈이 OpenSSL과 같다(RFC 7693 「abc」, 0 · 127 · 128 · 129바이트)
    for (const v of input.vectors) assert.equal(createBlake2b512().update(Buffer.from(v.hex, 'hex')).digest('hex'), v.blake, `${v.hex.length / 2} bytes`);
    check('blake2b-vectors');

    // 2. 엔진에 박힌 두 열쇠를 BoringSSL이 Ed25519 열쇠로 들인다
    assert.deepEqual(B.ENGINE_KEYS.map(k => B.publicKey(k.pub).id.toString('hex')), input.engineKeyIds);
    check('engine-keys-import');

    if (!input.live) {
      // 3. 파일 스트림의 크기 · SHA-256 · BLAKE2b
      const file = path.join(root, 'fixture.exe');
      const digest = await B.digestFile(file, input.size);
      assert.deepEqual([digest.size, digest.sha256, digest.blake.toString('hex')], [input.size, input.sha256, input.blake]);
      check('digest-file');

      // 4. 피드 받기 · 꼴 확인과 minisign 서명 확인(맞는 열쇠는 operating, 바뀐 바이트는 null)
      const keys = [{ role: 'operating', pub: input.pub }];
      const feedBytes = Buffer.from(JSON.stringify(input.feed));
      const request = async url => {
        if (url === B.FEED_URL) return { status: 200, headers: {}, body: Readable.from([feedBytes]) };
        if (url.startsWith('https://github.com/')) return { status: 302, headers: { location: 'https://release-assets.githubusercontent.com/github-production-release-asset/1/setup' }, body: Readable.from([]) };
        if (url.startsWith('https://release-assets.githubusercontent.com/')) return { status: 200, headers: { 'content-length': String(input.size) }, body: fs.createReadStream(file) };
        return { status: 404, headers: {}, body: Readable.from([]) };
      };
      const feed = await B.fetchFeed({ request });
      assert.deepEqual([feed.version, feed.size, feed.sha256], [input.feed.version, input.size, input.sha256]);
      const parsed = B.parseSignature(feed.signature);
      assert.equal(B.verifySignature(digest.blake, parsed, keys), 'operating');
      const other = Buffer.from(digest.blake); other[0] ^= 1;
      assert.equal(B.verifySignature(other, parsed, keys), null);
      assert.equal(B.verifySignature(digest.blake, parsed, B.ENGINE_KEYS), null, 'a test key is not an engine key');
      check('feed-and-signature');

      // 5. 방의 설치 길: 피드 → 받기 → 쥐기(가짜) → 확인 → setup 요청 → 관리자 확인(거절). 거절까지 오면 그 앞이 모두 통과한 것이다
      const log = [];
      const hold = async held => {
        log.push('hold');
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(held)).digest('hex');
        return { finalPath: held, sha256, release() { log.push('release'); }, async run() { log.push('run'); return { outcome: 'declined' }; } };
      };
      const service = B.createSolioBackup({
        platform: 'win32', env: { APPDATA: path.join(root, 'appdata') }, cacheRoot: path.join(root, 'cache'), run: async () => '{}', request, hold, keys,
        previewAccounts: [crypto.createHash('sha256').update(B.PREVIEW_SALT + input.account).digest('hex')], wait: async () => {},
      });
      assert.deepEqual(await service.start({ synk_user_id: input.account }, 'protect'), { ok: true });
      await service.whenIdle();
      const snap = await service.snapshot({ synk_user_id: input.account });
      result.install = snap.install;
      assert.deepEqual([snap.install.phase, snap.install.code, log], ['error', 'DECLINED', ['hold', 'run']]);
      check('install-path-to-admin-prompt');
    } else {
      // 실제 게시본: 피드를 받아 확인하고, 방의 설치 길로 받기 · 진짜 쥐기 · 확인 · 요청 쓰기까지 간 뒤 관리자 확인 앞에서 놓는다
      const feed = await B.fetchFeed();
      result.feed = { version: feed.version, size: feed.size, sha256: feed.sha256 };
      check('live-feed');
      const log = [];
      const hold = async held => {
        log.push('hold');
        const real = await B.holdSetup(held);
        // 쥔 동안 같은 바이트를 운영 열쇠로 따로 견줘 역할을 적는다(방은 역할을 밖에 알리지 않는다). 방이 받은 판의 피드로 견주려고
        // 피드를 다시 받아 파일 이름의 판과 같은지 본다. 그사이 새 판이 올라왔으면 판이 바뀌었다고 멈춘다(GPT GA4)
        // 이 견주기가 실패하면 방에 쥐개를 넘기기 전이라 방이 놓을 수 없다. 여기서 놓고 던진다(GPT -c GA2)
        try {
          const now = await B.fetchFeed();
          assert.equal(path.basename(held), `SynkWorkBackup-${now.version}-setup.exe`, 'the feed changed during the live run; run it again');
          const digest = await B.digestFile(held, now.size);
          result.live = { version: now.version, size: digest.size, sha256: digest.sha256, feedSha256: now.sha256, heldSha256: real.sha256, role: B.verifySignature(digest.blake, B.parseSignature(now.signature)) };
        } catch (error) { await real.release(); throw error; }
        return { finalPath: real.finalPath, sha256: real.sha256, release: () => { log.push('release'); return real.release(); }, async run() { log.push('run'); await real.release(); return { outcome: 'declined' }; } };
      };
      const service = B.createSolioBackup({
        platform: 'win32', env: { APPDATA: path.join(root, 'appdata') }, cacheRoot: path.join(root, 'cache'), run: async () => '{}', hold,
        previewAccounts: [crypto.createHash('sha256').update(B.PREVIEW_SALT + input.account).digest('hex')],
      });
      assert.deepEqual(await service.start({ synk_user_id: input.account }, 'protect'), { ok: true });
      await service.whenIdle();
      const snap = await service.snapshot({ synk_user_id: input.account });
      result.install = snap.install;
      assert.deepEqual([snap.install.phase, snap.install.code, log], ['error', 'DECLINED', ['hold', 'run']]);
      assert.equal(result.live.role, 'operating');
      assert.equal(result.live.sha256, result.live.feedSha256);
      assert.equal(result.live.heldSha256, result.live.feedSha256);
      check('live-install-path-to-admin-prompt');
    }
    if (!input.live) await doorProbe(root, check, result);
    result.ok = true; write(); app.exit(0);
  } catch (error) {
    result.message = error.message; result.stack = error.stack; write(); app.exit(1);
  }
}

/* 방 안 엔진 화면 자리를 진짜 Electron으로 띄운다. 호스트(WorkBackup.exe)만 대역이고, 화면 파일은 임시 설치 폴더의 합성 번들이다 */
async function doorProbe(root, check, result) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), crypto = require('node:crypto');
  const { BrowserWindow, WebContentsView, session, ipcMain } = require('electron');
  const { createWorkbackupDoor } = require('../src/workbackup-view.cjs');
  const { createWorkbackupUi } = require('../src/workbackup-ui.cjs');
  const { createSpaceViewHost } = require('../src/space-view.cjs');
  // 합성 설치 폴더: resources\manifest.json과 ui\index.html · ui\app.js(엔진 stage-resources.cjs와 같은 꼴)
  const location = path.join(root, 'WorkBackup'), res = path.join(location, 'resources');
  fs.mkdirSync(path.join(res, 'ui'), { recursive: true });
  const html = '<!doctype html><meta charset="utf-8"><title>업무 백업</title><link rel="icon" href="data:,"><script src="app.js"></script><p>synthetic</p>';
  const appJs = 'window.__wbLoaded = true;';
  const appFile = path.join(res, 'ui', 'app.js');
  fs.writeFileSync(path.join(res, 'ui', 'index.html'), html);
  fs.writeFileSync(appFile, appJs);
  const digest = text => ({ size: Buffer.byteLength(text), sha256: crypto.createHash('sha256').update(text).digest('hex') });
  fs.writeFileSync(path.join(res, 'manifest.json'), JSON.stringify({ version: 1, appVersion: '0.8.0', resticVersion: '0.19.1', files: { 'ui/index.html': digest(html), 'ui/app.js': digest(appJs) } }));

  // 처리기의 꼴: ok는 진짜 화면 파일, fail은 처리기 거절(싣기 실패), hang은 답 없음(시간 넘김)
  const real = createWorkbackupUi();
  let mode = 'ok', hangHits = 0;
  const pendingHangs = [];
  const ui = {
    load: (...a) => real.load(...a), unload: () => real.unload(),
    handle: request => (mode === 'fail' ? Promise.reject(new Error('synthetic failure')) : mode === 'hang' ? (hangHits++, new Promise(resolve => pendingHangs.push(() => resolve(new Response(null, { status: 503 }))))) : real.handle(request)),
  };
  let phase = 'idle';
  const createHost = options => ({
    start() { phase = 'ready'; options.onChange({ phase, version: '0.8.0', code: null }); },
    call: async () => ({ ok: true }), visible() {}, setWindow() {},
    bye() { phase = 'idle'; options.onChange({ phase, version: null, code: null }); },
    state: () => ({ phase, version: phase === 'ready' ? '0.8.0' : null, code: null }),
  });
  const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true } });
  await win.loadURL('data:text/html,<title>platform</title>');
  // 새 파티션의 첫 렌더러는 바쁜 PC에서 몇 초 걸린다(이 PC에서 1.5~10초). 정상 길은 넉넉히 기다리고, 시간 넘김은 답 없는 처리기와 짧은 기한의 문으로 따로 본다
  const makeDoor = (loadWaitMs, timers) => createWorkbackupDoor({
    WebContentsView, session, ipcMain, getWindow: () => win, createSpaceViewHost, preload: path.join(__dirname, '..', 'src', 'workbackup-view-preload.cjs'),
    createHost, ui, loadWaitMs, timers,
  });
  const until = async (door, what, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (what(door.state())) return door.state(); await new Promise(resolve => setTimeout(resolve, 50)); }
    throw new Error(`door did not reach the state: ${JSON.stringify(door.state())}`);
  };
  result.door = [];
  let door = makeDoor(30000);
  try {
    let at = Date.now();
    door.open({ account: 'electron-probe-0001', location, topic: 'status' });
    door.place({ shown: true, top: 100 });
    let s = await until(door, s => s.ready === true || s.ui !== 'ok' && s.ui !== 'loading' && s.ui !== 'none', 35000);
    result.door.push({ ...s, ms: Date.now() - at });
    assert.deepEqual([s.ui, s.ready], ['ok', true]);
    check('workbackup-door-load');

    // 새 창에 다시 싣는데 처리기가 거절한다: 「열지 못했습니다」
    mode = 'fail';
    door.windowChanged();
    s = await until(door, s => s.ui !== 'ok' || s.ready === true, 35000);
    result.door.push(s);
    assert.deepEqual([s.ui, s.ready, s.open], ['load-failed', false, true]);
    check('workbackup-door-fail');

    // 「다시 열기」: 목록을 다시 읽고 새 뷰에 싣는다
    mode = 'ok'; at = Date.now();
    door.open({ account: 'electron-probe-0001', location, topic: 'restore' });
    s = await until(door, s => s.ready === true || s.ui === 'load-failed', 35000);
    result.door.push({ ...s, ms: Date.now() - at });
    assert.deepEqual([s.ui, s.ready, s.topic], ['ok', true, 'restore']);
    check('workbackup-door-retry');

    // 필수 스크립트(app.js) 해시가 달라 404가 나면 index.html이 끝나도 준비 완료로 치지 않는다(GPT GA3)
    fs.writeFileSync(appFile, 'window.__wbLoaded = false;');
    door.windowChanged();
    s = await until(door, s => s.ui === 'load-failed' || s.ready === true, 35000);
    result.door.push(s);
    assert.deepEqual([s.ui, s.ready, s.open], ['load-failed', false, true]);
    fs.writeFileSync(appFile, appJs);
    check('workbackup-door-bad-asset');
  } finally { try { door.dispose(); } catch {} }

  // 답이 오지 않는 싣기는 loadWaitMs 뒤에 「열지 못했습니다」. 문마다 세션 처리기를 새로 다니 앞 문의 것을 내린다
  try { session.fromPartition('persist:workbackup-ui').protocol.unhandle('workbackup-ui'); } catch {}
  let deadline;
  // The default timer is exercised in workbackup-view.test.cjs with a pending load and a real clock.
  door = makeDoor(1500, {
    setTimeout(callback, ms) { deadline = {callback, ms}; return deadline; },
    clearTimeout(handle) { if (handle === deadline) deadline = null; },
  });
  try {
    mode = 'hang'; hangHits = 0;
    door.open({ account: 'electron-probe-0001', location, topic: 'status' });
    door.place({ shown: true, top: 100 });
    // Let the real Chromium request reach the unresponsive handler before expiring the load timer.
    const waiting = await until(door, () => hangHits > 0, 35000);
    assert.deepEqual([waiting.ui, waiting.ready, deadline?.ms], ['ok', false, 1500]);
    deadline.callback();
    const s = door.state();
    result.door.push({ ...s, hangHits });
    assert.deepEqual([s.ui, s.ready, s.open], ['load-failed', false, true]);
    check('workbackup-door-timeout');
  } finally {
    // 답이 없던 protocol.handle 약속을 닫아 Chromium 네트워크 프로세스가 종료 중 매달리지 않게 한다
    for (const release of pendingHangs.splice(0)) { try { release(); } catch {} }
    try { door.dispose(); } catch {}
    try { win.destroy(); } catch {}
  }
}

if (process.versions.electron) {
  // 엔진 화면의 스킴은 앱 준비 전에 등록한다(main.cjs와 같은 권한)
  require('electron').protocol.registerSchemesAsPrivileged([{ scheme: 'workbackup-ui', privileges: { standard: true, secure: true } }]);
  void electronProbe();
}
else {
  const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), crypto = require('node:crypto'), { spawn } = require('node:child_process');
  const live = process.env.SYNK_SOLIO_BACKUP_LIVE === '1';
  const blake = data => crypto.createHash('blake2b512').update(data).digest('hex');

  /* minisign 열쇠와 서명(Tauri signer와 같은 「ED」 꼴). solio-backup.test.cjs의 것과 같다 */
  function minisignKey() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const id = crypto.randomBytes(8), raw = publicKey.export({ format: 'jwk' }).x;
    const line = Buffer.concat([Buffer.from('Ed', 'latin1'), id, Buffer.from(raw, 'base64url')]).toString('base64');
    const pub = Buffer.from(`untrusted comment: minisign public key: ${id.toString('hex').toUpperCase()}\n${line}\n`).toString('base64');
    return { pub, sign(data, comment) {
      const sig = crypto.sign(null, crypto.createHash('blake2b512').update(data).digest(), privateKey);
      const global = crypto.sign(null, Buffer.concat([sig, Buffer.from(comment, 'utf8')]), privateKey);
      return Buffer.from(`untrusted comment: signature from tauri secret key\n${Buffer.concat([Buffer.from('ED', 'latin1'), id, sig]).toString('base64')}\ntrusted comment: ${comment}\n${global.toString('base64')}\n`).toString('base64');
    } };
  }

  test(`Electron main process: BLAKE2b, engine keys, minisign and feed checks, and the install path up to the administrator prompt${live ? ' (live feed)' : ''}`, { skip: process.platform !== 'win32', timeout: live ? 600000 : 120000 }, async t => {
    const tempRoot = path.resolve(os.tmpdir()), root = fs.mkdtempSync(path.join(tempRoot, 'synk-solio-electron-'));
    t.after(() => {
      const relative = path.relative(tempRoot, path.resolve(root));
      assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });
    for (const dir of ['Roaming', 'Temp', 'appdata', 'cache']) fs.mkdirSync(path.join(root, dir), { recursive: true });
    const vectors = [Buffer.from('abc'), Buffer.alloc(0), crypto.randomBytes(127), crypto.randomBytes(128), crypto.randomBytes(129)].map(data => ({ hex: data.toString('hex'), blake: blake(data) }));
    assert.equal(vectors[0].blake.slice(0, 16), 'ba80a53f981c4d0d', 'RFC 7693 Appendix A');
    const input = { live, vectors, account: ACCOUNT.synk_user_id, engineKeyIds: ['a906d76e18dc50e4', '6afbfdd8e4d59f4d'] };
    if (!live) {
      // 설치 파일과 같은 꼴의 합성 파일(블록 경계에 맞지 않는 3MB 남짓)
      const data = crypto.randomBytes(3 * 1024 * 1024 + 77), key = minisignKey(), version = '0.7.0', name = `SynkWorkBackup-${version}-setup.exe`;
      fs.writeFileSync(path.join(root, 'fixture.exe'), data);
      const entry = { signature: key.sign(data, `timestamp:1794880000\tfile:${name}\tversion:${version}`), url: `https://github.com/unmet23-lab/synk-policy/releases/download/workbackup-${version}/${name}`, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
      Object.assign(input, { size: data.length, sha256: entry.sha256, blake: blake(data), pub: key.pub, feed: { version, notes: '', pub_date: '2026-11-20T00:00:00Z', platforms: { 'windows-x86_64-nsis': entry, 'windows-x86_64': entry } } });
    }
    fs.writeFileSync(path.join(root, 'input.json'), JSON.stringify(input));
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_NO_ASAR;
    // This test runs only on Windows. Requiring the npm entry point can download Electron, so run the installed binary directly.
    const dist = env.ELECTRON_OVERRIDE_DIST_PATH || path.join(path.dirname(require.resolve('electron/package.json')), 'dist');
    const executable = path.join(dist, 'electron.exe');
    assert.ok(fs.existsSync(executable), 'Install the locked desktop dependencies and run node desktop/node_modules/electron/install.js before this test');
    const child = spawn(executable, [__filename, root], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', killed = false;
    child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
    // 바쁜 PC에서 Electron이 뜨다 멈추면 시험 기한에 걸려 까닭 없이 취소된다. 그 전에 프로세스 트리째 끄고 받은 출력을 보인다
    const watchdog = setTimeout(() => {
      killed = true;
      try { if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else child.kill('SIGKILL'); } catch {}
      try { child.stdout?.destroy(); child.stderr?.destroy(); } catch {}
    }, (live ? 600000 : 120000) - 10000);
    // 주 프로세스가 종료한 뒤 자손 프로세스가 파이프를 오래 쥐고 있어도 close 대기로 시험이 멈추지 않게 exit 뒤 짧게 정리한다
    const code = await new Promise((resolve, reject) => {
      let settled = false, drain = null;
      const done = value => { if (settled) return; settled = true; if (drain) clearTimeout(drain); resolve(value); };
      child.once('error', error => { if (!settled) { settled = true; if (drain) clearTimeout(drain); reject(error); } });
      child.once('close', done);
      child.once('exit', exitCode => { drain = setTimeout(() => done(exitCode), 1500); drain.unref?.(); });
    }).finally(() => clearTimeout(watchdog));
    const resultFile = path.join(root, 'result.json');
    assert.ok(!killed || fs.existsSync(resultFile), `Electron did not finish in time\n${output.slice(-4000)}`);
    assert.ok(fs.existsSync(resultFile), output.slice(-4000));
    const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
    if (live || process.env.SYNK_SOLIO_BACKUP_REPORT) t.diagnostic(JSON.stringify(result));
    assert.equal(code, 0, result.stack || output.slice(-4000));
    assert.equal(result.ok, true);
    assert.deepEqual(result.checks, live
      ? ['blake2b-vectors', 'engine-keys-import', 'live-feed', 'live-install-path-to-admin-prompt']
      : ['blake2b-vectors', 'engine-keys-import', 'digest-file', 'feed-and-signature', 'install-path-to-admin-prompt', 'workbackup-door-load', 'workbackup-door-fail', 'workbackup-door-retry', 'workbackup-door-bad-asset', 'workbackup-door-timeout']);
  });
}
