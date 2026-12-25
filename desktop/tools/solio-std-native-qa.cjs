'use strict';
// 솔리오 표준을 진짜 앱에서 눌러 본다. 개발 실행 그대로(src/main.cjs, 등록부, 수명주기, preload, 화면)를 숨은 창으로 띄우고,
// 로그인만 지어낸 회원으로 바꾼 뒤 「내 사이트」를 처음부터 끝까지 사람처럼 누른다. 화면에는 창도 트레이도 알림도 뜨지 않는다.
// 앱을 세 번 켠다: 적고 점검하고 넘기고 계정을 바꾸고 끈다 → 원본 파일을 깨뜨린 채 다시 켠다 → 두 벌을 모두 깨뜨린 채 다시 켠다.
// 사이트에는 정말 접속한다(우리 홈페이지의 있는 쪽과 없는 쪽). 그 밖의 바깥 길은 모두 막고, 자료는 일회용 폴더에만 남는다.
//   node desktop/tools/solio-std-native-qa.cjs [캡처를 둘 폴더]
// 결과는 「SYNK_STD_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.resolve(__dirname, '..'), PREFIX = 'synk-std-qa-', TAG = 'SYNK_STD_QA ';

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'), out = process.argv[2] ? path.resolve(process.argv[2]) : '', runs = {};
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), at = (...p) => path.join(profile, ...p);
  if (out) fs.mkdirSync(out, { recursive: true });
  for (const d of ['Roaming', 'Local', 'Home', 'Temp']) fs.mkdirSync(at(d));
  const env = { ...process.env, APPDATA: at('Roaming'), LOCALAPPDATA: at('Local'), USERPROFILE: at('Home'), HOME: at('Home'), TEMP: at('Temp'), TMP: at('Temp') };
  delete env.ELECTRON_RUN_AS_NODE;
  try {
    for (const run of ['first', 'copy', 'broken']) {
      const file = at(run + '.json');
      const p = spawnSync(require('electron'), ['-r', __filename, root, '--synk-dev', '--client=platform'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 240000, env: { ...env, SYNK_STD_QA: JSON.stringify({ run, profile, file, out }) } });
      const result = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { ok: false, error: 'NO_RESULT' };
      runs[run] = p.status === 0 ? result : { ...result, ok: false, status: p.status, signal: p.signal, error: result.error || p.error?.message, stderr: p.stderr?.slice(-2500) };
      if (!runs[run].ok) break;
    }
  } finally { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); }
  const ok = Object.keys(runs).length === 3 && Object.values(runs).every(r => r.ok);
  process.stdout.write(TAG + JSON.stringify({ ok, runs }) + '\n');
  process.exitCode = ok ? 0 : 1;
} else {
  let given = null;
  try { given = JSON.parse(process.env.SYNK_STD_QA); } catch { given = null; }
  if (!given || !path.basename(given.profile).startsWith(PREFIX)) require('./electron-child-guard.cjs').refuse(__filename, '일회용 프로필이 없다');
  const { run, profile, file, out } = given, Module = require('node:module'), electron = require('electron'), { app, BrowserWindow } = electron, { EventEmitter } = require('node:events');
  const checks = [], errors = [], asked = [], opened = [], refused = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: ok === true, ...(ok === true ? {} : { detail }) }); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (read, ok = v => !!v, ms = 20000) => { const end = Date.now() + ms; let v; for (;;) { v = await read(); if (ok(v) || Date.now() > end) return v; await wait(120); } };

  /* 자료가 남는 자리는 모두 일회용 폴더 안이다 */
  for (const [name, dir] of [['appData', 'Roaming'], ['home', 'Home'], ['temp', 'Temp'], ['downloads', 'Home'], ['documents', 'Home'], ['desktop', 'Home']]) app.setPath(name, path.join(profile, dir));
  /* 바깥 길. 우리 홈페이지와, 정말 끊겼는지 묻는 자리 하나만 연다. 그 밖의 이름은 없는 주소라고 답한다 */
  const HOSTS = ['synk.im', 'www.naver.com'], dns = require('node:dns'), nowhere = host => Object.assign(new Error('getaddrinfo ENOTFOUND ' + host), { code: 'ENOTFOUND', hostname: host });
  let cut = false; // 인터넷이 끊긴 때
  const open = host => { const ok = !cut && HOSTS.includes(host); (ok ? asked : refused).push(host); return ok; }, look = dns.promises.lookup, lookOld = dns.lookup;
  dns.promises.lookup = (host, ...more) => (open(host) ? look(host, ...more) : Promise.reject(nowhere(host)));
  dns.lookup = (host, options, done) => (open(host) ? lookOld(host, options, done) : (done || options)(nowhere(host)));
  globalThis.fetch = async url => { refused.push(new URL(url).host); throw new TypeError('fetch failed'); };
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
  for (const s of ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  /* 다른 프로그램은 부르지 않는다. 이 PC의 AI 도구 로그인이나 보안 설정을 읽지 않는다 */
  const child = require('node:child_process'), none = () => Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
  child.spawn = () => { const p = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { on() {}, write() {}, end() {} }, pid: undefined, kill: () => false, unref() {}, ref() {} }); setImmediate(() => { p.emit('error', none()); p.emit('close', -4058, null); }); return p; };
  child.execFile = (...a) => { const done = a.findLast(x => typeof x === 'function'), p = child.spawn(); p.on('error', e => done?.(e, '', '')); return p; };

  /* 화면 밖의 것: 트레이, 알림, 단축키, 물음 창, 브라우저. 창은 만들기만 하고 보이지 않는다 */
  class Tray extends EventEmitter { setToolTip() {} setContextMenu() {} setImage() {} destroy() { this.gone = true; } isDestroyed() { return !!this.gone; } popUpContextMenu() {} getBounds() { return { x: 0, y: 0, width: 0, height: 0 }; } }
  class Notification extends EventEmitter { static isSupported() { return false; } show() {} close() {} }
  const quiet = { Tray, Notification, globalShortcut: { register: () => true, unregister() {}, unregisterAll() {}, isRegistered: () => false },
    dialog: { showMessageBox: async () => ({ response: 0, checkboxChecked: false }), showMessageBoxSync: () => 0, showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showSaveDialog: async () => ({ canceled: true }), showErrorBox: (title, text) => errors.push(`${title} ${text}`) },
    shell: { openExternal: async url => { opened.push(url); }, openPath: async p => { opened.push(p); return ''; }, showItemInFolder: p => { opened.push(p); }, beep() {} } };
  const seen = Object.create(electron, Object.fromEntries(Object.entries(quiet).map(([k, value]) => [k, { value, enumerable: true }])));
  for (const name of ['show', 'showInactive', 'focus', 'maximize', 'restore', 'moveTop', 'flashFrame', 'setAlwaysOnTop']) BrowserWindow.prototype[name] = function () {};
  app.setLoginItemSettings = () => {};

  /* 지어낸 로그인. 상태의 꼴은 auth-service.cjs의 snapshot과 같다 */
  const ME = '20000000-0000-4000-8000-000000000002', OTHER = '20000000-0000-4000-8000-000000000003';
  const auth = { now: { status: 'restoring', member: null, generation: 1 }, keep: null, ids: new Map(), tell() {} };
  auth.snapshot = () => { const { status, member, generation } = auth.now, on = status === 'signed-in'; if (!auth.ids.has(generation)) auth.ids.set(generation, require('node:crypto').randomUUID());
    return { configured: true, status, signedIn: on, sessionGeneration: generation, accountGeneration: auth.ids.get(generation), secureStorage: true, account: on ? { synk_user_id: member, display_name: '시험 회원' } : null, learningSync: false, library: on ? { status: 'ready', appIds: ['messenger'] } : { status: 'signed-out', appIds: [] }, onboarding: on ? { purpose: 'none' } : null, error: null }; };
  auth.to = (status, member) => { if (member !== auth.now.member) auth.now.generation++; Object.assign(auth.now, { status, member }); auth.tell(auth.snapshot()); };
  /* 같은 회원의 토큰을 새로 받는 동안. 회원과 세대는 그대로다 */
  auth.renew = on => { auth.keep = on ? auth.now.member : null; auth.now.status = on ? 'restoring' : 'signed-in'; auth.tell(auth.snapshot()); };
  const no = async () => ({ ok: false, error: { code: 'NETWORK', message: '연결하지 못했어요.', retryable: true } });
  const createAuthService = ({ onChange }) => { auth.tell = onChange; return { status: auth.snapshot, initialize: async () => { setTimeout(() => auth.to('signed-in', ME), 200); return auth.snapshot(); }, signIn: no, bindPlatform: auth.snapshot, identity: no, cancel: async () => auth.snapshot(),
    signOut: async () => { auth.to('signed-out', null); return { ok: true, status: auth.snapshot() }; }, accountRequest: no, getAccessToken: async () => { throw Object.assign(new Error('AUTH_REQUIRED'), { code: 'AUTH_REQUIRED' }); }, renewingAccountId: () => auth.keep, accountGeneration: () => auth.snapshot().accountGeneration, dispose() {} }; };
  const load = Module._load;
  Module._load = function (name, ...more) { const real = name === 'electron' ? seen : load.call(this, name, ...more); return /(?:^|\/)auth-service\.cjs$/.test(name) ? { ...real, createAuthService } : real; };

  /* 앱의 창 하나. 화면의 콘솔 오류를 모은다 */
  let win = null;
  app.on('browser-window-created', (_event, made) => {
    win ??= made;
    made.webContents.on('console-message', d => { if (d.level === 'error') errors.push(String(d.message).slice(0, 300)); });
    made.webContents.on('render-process-gone', (_e, d) => errors.push('render-process-gone ' + d.reason));
    made.webContents.on('preload-error', (_e, _p, error) => errors.push('preload ' + error.message));
  });
  const js = code => win.webContents.executeJavaScript(code), q = JSON.stringify;
  let shots = 0;
  async function shot(name) {
    if (!out) return;
    const grab = () => { win.webContents.invalidate(); return win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }); };
    // 움직임이 끝난 모습을 찍는다. 숨은 창은 장면을 드물게 그려 기다리는 때를 정해 둘 수 없다
    await grab(); await js("Promise.race([Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished)),new Promise(r=>setTimeout(r,4000))]).then(()=>true)"); await wait(400); await grab(); await wait(250);
    fs.writeFileSync(path.join(out, `${run}-${String(++shots).padStart(2, '0')}-${name}.png`), (await grab()).toPNG());
  }
  /* 손 밑에 있는 단추만 누른다 */
  const press = async sel => {
    const ok = await js(`(()=>{const b=document.querySelector(${q(sel)});if(!b||b.disabled||b.closest('[hidden],[inert]')||!b.getClientRects().length)return false;b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!b.contains(h))return false;b.focus({preventScroll:true});b.click();return true;})()`);
    await wait(350);
    return ok;
  };
  const key = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode, modifiers }); await wait(250); };
  const prog = () => js("document.querySelector('#portal-entry .orb-stage')?.dataset.prog||null");
  /* 이름을 아는 방은 Ctrl K로 간다. 계정이 바뀌는 사이에는 찾기가 닫히므로 설 때까지 다시 한다 */
  const room = (label, want) => until(() => enter(label, want), v => v, 20000);
  async function enter(label, want) {
    await key('K', ['control']);
    if (!(await until(() => js("document.activeElement?.dataset?.cmdkInput!==undefined"), v => v, 3000))) return false;
    win.webContents.insertText(label);
    const first = await until(() => js("document.querySelector('#portal-entry [data-command-palette] [role=option] .cmdk-l')?.textContent||''"), v => v === label, 3000);
    await key(first === label ? 'Return' : 'Escape');
    return (await until(prog, v => v === want, 3000)) === want;
  }
  /* 오늘은 「한 장씩」으로 열린다. 줄은 「목록」에서 본다 */
  const visits = () => room('방문자와 사이트', 'visits'), today = async () => (await room('오늘', 'oneclick')) && pressText('[data-room=solio-oneclick]', '목록');
  const face = () => js(`(()=>{const p=document.querySelector('#portal-entry [data-std-face]'),vis=n=>!!n&&!n.closest('[hidden]')&&n.getClientRects().length>0,t=s=>{const n=p.querySelector(s);return vis(n)?n.textContent.trim():''};
    return {title:t('.sfv-title'),say:t('.sfv-say'),then:t('.sfv-then'),live:t('.sfv-live'),count:t('.sfv-count'),typed:p.querySelector('[name=url]').value,rows:[...p.querySelectorAll('.sfv-row')].filter(vis).map(r=>r.querySelector('.sfv-name').textContent+'|'+r.querySelector('.sfv-word').textContent)};})()`);
  const faceUntil = (ok, ms) => until(face, ok, ms);
  const type = (url, label = '') => js(`(()=>{const p=document.querySelector('#portal-entry [data-std-face]');p.querySelector('[name=url]').value=${q(url)};p.querySelector('[name=label]').value=${q(label)};return true;})()`);
  /* 단추를 글로 찾아 누른다. row를 주면 그 줄의 단추다. 점검이 도는 동안에는 단추의 말이 바뀌어 있으니 설 때까지 기다린다 */
  const pressText = (scope, label, row) => until(() => pressNow(scope, label, row), v => v, 8000);
  const pressNow = async (scope, label, row = '') => (await js(`(()=>{document.querySelectorAll('[data-qa-press]').forEach(n=>delete n.dataset.qaPress);const b=[...document.querySelectorAll('#portal-entry ${scope} button')].find(b=>b.textContent.trim()===${q(label)}&&(b.closest('.sfv-row')?.textContent||'').includes(${q(row)}));if(b)b.dataset.qaPress='1';return !!b;})()`)) && press('#portal-entry [data-qa-press]');
  const pressFace = (label, row) => pressText('[data-std-face]', label, row);
  const TODAY = "document.querySelector('#portal-entry [data-room=solio-oneclick]')";
  const rows = () => js(`[...${TODAY}.querySelectorAll('[data-c^="row:check:site-watch:"]')].map(n=>({c:n.dataset.c,text:n.textContent.replace(/\\s+/g,' ').trim()}))`);
  const act = async (row, name) => (await press(`#portal-entry [data-c="${row}"]`)) && press(`#portal-entry [data-c="${row.replace('row:', 'act:')}:${name}"]`);
  /* 내 사이트의 저장 파일. 옛 사이트 점검이 쓰던 자리를 그대로 쓴다 */
  const DIR = () => path.join(app.getPath('userData'), 'SolioSiteProbe'), stdFiles = () => (fs.existsSync(DIR()) ? fs.readdirSync(DIR()).sort() : []);

  const OK_NAME = 'QA 홈', BAD_NAME = 'QA 없는 쪽', BAD = 'https://synk.im/qa-std-no-such-page/';
  const GOOD = OK_NAME + '|괜찮음', DOWN = BAD_NAME + '|지금 봐 주세요';
  async function settled() {
    await until(() => win && !win.webContents.isLoading() && win.webContents.getURL().startsWith('synk-desktop://platform/'), v => v, 40000);
    return until(() => js("(()=>{const s=document.querySelector('#portal-entry .orb-stage');return s?.dataset.ui==='app'&&s.dataset.prog||null;})()").catch(() => null), v => !!v, 40000);
  }

  const STORY = {
    async first() {
      check('로그인한 회원의 앱이 솔리오로 열린다', !!(await settled()), await js("document.querySelector('#portal-entry')?.innerHTML.slice(0,400)")); await wait(1200); await shot('처음');
      check('방문자와 사이트가 열린다', await visits(), await prog());
      let f = await faceUntil(x => !!x.say);
      check('아직 적지 않은 분께는 적을 자리를 말한다', f.title === '내 사이트' && /주소가 없습니다/.test(f.say) && !f.rows.length, f); await shot('적기전');
      await type('synk.im', OK_NAME); check('주소를 적는다', await pressFace('주소 추가'));
      f = await faceUntil(x => x.rows.includes(GOOD)); check('적자마자 정말 접속해 보고 괜찮다고 말한다', f.rows.length === 1 && f.rows[0] === GOOD && asked.includes('synk.im'), { f, asked, refused: refused.slice(-6) });
      await type(BAD, BAD_NAME); await pressFace('주소 추가'); f = await faceUntil(x => x.rows.includes(DOWN));
      check('없는 쪽은 지금 봐 달라고 말한다', f.rows.length === 2 && f.rows.includes(DOWN) && f.rows.includes(GOOD), f); await shot('두주소');
      await today(); let r = await until(rows, x => x.length > 0);
      check('오늘 목록에 그 주소 하나만 이름으로 선다', r.length === 1 && r[0].text.includes(BAD_NAME), r); await shot('오늘');
      const row = r[0]?.c || 'row:none';
      check('줄의 단추가 그 주소를 브라우저로 연다', (await act(row, 'press')) && (await until(() => opened, x => x.length > 0, 5000)).includes(BAD), { opened, acts: await js(`[...${TODAY}.querySelectorAll('[data-c^="act:check:"]')].map(n=>n.dataset.c+'='+n.textContent.trim())`) });
      const before = asked.length; win.emit('focus');
      check('돌아오시면 저절로 다시 본다', (await until(() => asked.length, n => n > before, 8000)) > before, { before, after: asked.length });
      await wait(1500);
      check('이 문제는 넘기기를 누르면 줄이 내려간다', (await act(row, 'skip')) && (await until(rows, x => !x.length, 6000)).length === 0, await rows());
      win.webContents.reload(); await wait(800); await settled(); await wait(1500);
      check('화면을 새로 읽어도 넘기신 것은 다시 서지 않는다', (await rows()).length === 0, await rows());
      await visits(); f = await faceUntil(x => x.rows.length === 2);
      check('판에는 넘겨 두신 것으로 남는다', f.rows.includes(BAD_NAME + '|넘겨 두심') && f.rows.includes(GOOD), f); await shot('넘긴뒤');
      await pressFace('다시 알리기', BAD_NAME); f = await faceUntil(x => x.rows.includes(DOWN), 8000); check('다시 알리기를 누르면 돌아온다', f.rows.includes(DOWN), f);

      await type('쓰다 만 주소'); auth.renew(true); await wait(700); const mid = await face(); auth.renew(false); await wait(900); f = await face();
      check('토큰을 새로 받는 동안 보던 판과 적던 글이 그대로다', [mid, f].every(x => x.typed === '쓰다 만 주소' && x.rows.length === 2), { mid, f });
      auth.to('signed-in', OTHER); await wait(1500); await settled(); await visits(); f = await faceUntil(x => !!x.then);
      check('다른 회원으로 바꾸면 앞 회원의 주소도 적던 글도 보이지 않는다', f.title === '내 사이트' && !f.rows.length && f.typed === '' && /손님께도 잘 열리는지/.test(f.then) && !JSON.stringify(await rows()).includes('QA'), f); await shot('다른회원');
      auth.to('signed-in', ME); await wait(1500); await settled(); await visits(); f = await faceUntil(x => x.rows.length === 2, 15000);
      check('돌아온 회원의 주소는 그대로다', f.rows.length === 2, f);

      cut = true; const told = await pressFace('지금 모두 점검'); f = await faceUntil(x => /인터넷/.test(x.say + x.then + x.live), 40000);
      check('인터넷이 끊기면 사이트 탓을 하지 않고 끊겼다고 말한다', /인터넷/.test(f.say + f.then + f.live) && !f.rows.includes(OK_NAME + '|지금 봐 주세요'), { told, f, refused: refused.slice(-6) }); await shot('끊김');
      cut = false; await pressFace('지금 모두 점검'); f = await faceUntil(x => x.rows.includes(GOOD) && x.rows.includes(DOWN), 40000);
      check('다시 이어지면 둘 다 제대로 본다', f.rows.includes(GOOD) && f.rows.includes(DOWN), f);
      const kept = stdFiles(), mains = kept.filter(n => !n.includes('.copy.'));
      check('자료는 회원마다 원본과 짝 두 벌로 남는다', mains.length === 2 && kept.length === 4 && mains.every(n => kept.includes(n.replace('.json', '.copy.json'))), kept);
    },
    async copy() {
      const names = stdFiles();
      for (const n of names.filter(n => !n.includes('.copy.'))) fs.writeFileSync(path.join(DIR(), n), '{"반쪽'); // 쓰다가 전원이 나간 원본
      await settled(); await wait(1200); check('껐다 켜도 방이 열린다', await visits(), await prog());
      const f = await faceUntil(x => x.rows.length === 2);
      check('원본이 깨져도 적어 두신 주소는 짝에서 그대로 돌아온다', f.rows.length === 2 && f.rows.some(r => r.startsWith(OK_NAME)) && f.rows.some(r => r.startsWith(BAD_NAME)), { f, names }); await shot('짝에서');
      const g = await faceUntil(x => x.rows.includes(GOOD) && x.rows.includes(DOWN), 30000); check('켜신 뒤 저절로 한 번 다시 본다', g.rows.includes(GOOD) && g.rows.includes(DOWN), g);
      check('깨진 원본은 지우지 않고 따로 둔다', stdFiles().some(n => n.includes('.broken-')), stdFiles());
    },
    async broken() {
      for (const n of stdFiles().filter(n => !n.includes('.broken-'))) fs.writeFileSync(path.join(DIR(), n), '{"반쪽');
      await settled(); await wait(1200); await today(); const r = await until(rows, x => x.length > 0);
      check('두 벌이 모두 깨지면 오늘 목록이 먼저 말한다', r.length === 1 && r[0].c === 'row:check:site-watch:stop', r); await shot('두벌깨짐');
      await press(`#portal-entry [data-c="${r[0]?.c}"]`); await press('#portal-entry [data-c="act:check:site-watch:stop:cure"]');
      check('새로 시작하기 전에 한 번 여쭙는다', await until(() => js("!!document.querySelector('#portal-entry [data-c=\"ok:check:site-watch:stop:cure\"]')"), v => v, 5000)); await shot('여쭘');
      check('새로 시작을 누르면 줄이 내려간다', (await press('#portal-entry [data-c="ok:check:site-watch:stop:cure"]')) && !(await until(rows, x => !x.length, 8000)).length, await rows());
      await visits(); await faceUntil(x => !!x.say); await type('synk.im', OK_NAME); await pressFace('주소 추가'); const f = await faceUntil(x => x.rows.includes(GOOD));
      check('새로 적으면 다시 잘 돈다', f.rows.length === 1 && f.rows[0] === GOOD, f); await shot('새로시작');
    },
  };
  const save = more => { const bad = [...new Set(errors)]; fs.writeFileSync(file, JSON.stringify({ ok: !bad.length && checks.length > 0 && checks.every(c => c.ok) && !more?.error, checks, errors: bad, asked: asked.length, ...more })); };
  app.whenReady().then(async () => {
    try { await until(() => win, v => v, 30000); await STORY[run](); save(); } catch (error) { save({ error: String(error?.stack || error) }); }
    // 끄는 길도 앱의 것 그대로다. 정리하느라 5초를 넘기면 막힌 것으로 본다
    const t0 = Date.now(), stuck = setTimeout(() => { check('앱이 제때 꺼진다', false, 'QUIT_STUCK'); save(); app.exit(3); }, 12000);
    app.on('quit', () => { clearTimeout(stuck); check('앱이 제때 꺼진다', Date.now() - t0 < 5000, Date.now() - t0); save(); });
    app.quit();
  });
}
