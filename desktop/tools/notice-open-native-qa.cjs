'use strict';
// 공고 원문 열기의 실제 Electron 시험(2026-12-16). 창은 하나도 보이지 않고 브라우저도 뜨지 않는다.
// main.cjs와 같은 창 설정(sandbox, 실제 preload.cjs, synk-desktop 주소와 CSP)에 공모전 조사관 방(office-contests-room, office-contests-view)을 띄우고,
// 「공고 원문 열기」를 손 밑에 있는지 본 뒤 초점과 Enter로 누른다. 다리는 main.cjs의 synk:office-feature-action처럼 기능의 act로 가고,
// 여는 길도 main.cjs와 같은 createNoticeOpener({openExternal:url=>shell.openExternal(url)})다. shell.openExternal만 기록기로 바꿔
// 어떤 주소가 기본 브라우저로 넘어가는지 센다. 같은 창에서 공고 주소와 다른 바깥 주소를 링크, window.open, 주소 옮기기로 열면
// main.cjs의 새 창 처리기와 옮기기 막음(externalDestination, allowedNavigation)이 그대로 막는지도 본다.
// 결과는 「NOTICE_OPEN_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
//   node desktop/tools/notice-open-native-qa.cjs
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-notice-qa-', TAG = 'NOTICE_OPEN_QA ';
const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const {spawnSync} = require('node:child_process');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), out = path.join(profile, 'result.json');
  let result;
  try {
    const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
    const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`], {cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 400000});
    result = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {ok: false, error: 'NO_RESULT'};
    if (run.status !== 0) result = {...result, ok: false, status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2500)};
  } finally { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
  process.stdout.write(TAG + JSON.stringify(result) + '\n');
  process.exitCode = result.ok ? 0 : 1;
} else {
  const {app, BrowserWindow, protocol, session, shell, ipcMain, Menu} = require('electron');
  const profile = arg('profile');
  if (!profile || !path.basename(profile).startsWith(PREFIX)) require('./electron-child-guard.cjs').refuse(__filename, '일회용 프로필이 없다');
  const mainText = fs.readFileSync(path.join(root, 'src/main.cjs'), 'utf8').replace(/\r\n/g, '\n');
  app.enableSandbox();
  app.setPath('userData', path.join(profile, 'userData'));
  app.on('window-all-closed', () => {});
  // 스킴 선언은 main.cjs의 그 줄을 그대로 쓴다
  new Function('protocol', /^protocol\.registerSchemesAsPrivileged\(.*\);$/m.exec(mainText)[0])(protocol);

  const checks = [];
  const check = (name, ok, detail) => { checks.push({name, ok: ok === true, ...(ok === true ? {} : {detail})}); };
  const save = extra => fs.writeFileSync(path.join(profile, 'result.json'), JSON.stringify({ok: checks.length > 0 && checks.every(c => c.ok), checks, ...extra}));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, ms = 8000) { const end = Date.now() + ms; for (;;) { if (await test()) return true; if (Date.now() > end) return false; await wait(60); } }

  // 브라우저로 넘어가는 마지막 한 걸음만 기록기로 바꾼다. 바꾸지 못했으면 아무것도 누르지 않고 끝낸다(진짜 브라우저를 띄우지 않는다)
  const toBrowser = [];
  const recorder = async url => { toBrowser.push(String(url)); };
  try { shell.openExternal = recorder; } catch { /* 아래에서 다시 본다 */ }
  if (shell.openExternal !== recorder) { try { Object.defineProperty(shell, 'openExternal', {value: recorder, configurable: true, writable: true}); } catch { /* 아래에서 끝낸다 */ } }

  async function run() {
    if (shell.openExternal !== recorder) { check('shell.openExternal을 기록기로 바꿨다', false, 'SHELL_NOT_REPLACED'); return; }
    Menu.setApplicationMenu(null);
    const {createNoticeOpener} = require('../src/notice-link.cjs');
    const {createOfficeFeatures} = require('../src/office-features.cjs');
    const {preferences, nativeContentSecurityPolicy, externalDestination, allowedNavigation} = require('../src/security.cjs');
    const {createNativeContent} = require('../src/native-content.cjs');
    const crypto = require('node:crypto');

    // main.cjs와 같은 여는 길
    const noticeOpener = createNoticeOpener({openExternal: url => shell.openExternal(url)});
    const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호', sessionGeneration: 1};
    const MSS = 'https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1';
    const ROWS = [
      {title: '중소기업 지원사업 공고', url: MSS, deadline: '2098-12-28', organizer: '중소벤처기업부'},
      {title: '2027 예비창업패키지', url: 'https://k-startup.example.kr/notice/101', deadline: '2099-01-20', organizer: '창업진흥원'},
    ];
    const CID = url => crypto.createHash('sha256').update(new URL(url).href).digest('hex').slice(0, 16);
    const userData = path.join(profile, 'office');
    const features = createOfficeFeatures({userData,
      departments: async () => [{id: 'plan01', name: '기획부', folder: path.join(userData, 'plan')}],
      tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => ({ok: true, id: spec.id})},
      fetchContests: async () => ROWS,
      contestsTurn: async (_prompt, schema) => ({picks: schema.properties.picks.items.properties.id.enum.map(id => ({id, fit: 80, why: '우리 사업과 맞습니다.', scale: '최대 1억 원',
        eligibility: ['예비 창업자'], checklist: ['사업계획서'], pros: ['지원금이 큼'], cons: ['경쟁이 셈']}))}),
      openNotice: (url, sources) => noticeOpener(url, sources)});
    const act = (action, args) => features.act(YUHO, {feature: 'contests', departmentId: 'plan01', action, args}, () => true);
    const saved = await act('about-save', {work: '교육 서비스', target: '직장인', strength: '1:1 코칭'}), scan = await act('scan', {});
    check('조사관 기록을 준비했다(사업 요약 저장, 찾기 한 번)', saved?.ok === true && scan?.ok === true, {saved, scan});

    // main.cjs의 synk:office-feature-snapshot · synk:office-feature-action과 같은 꼴. 화면이 무엇을 보냈는지도 적는다
    const sent = [];
    ipcMain.handle('synk:auth-key', () => null);
    ipcMain.handle('synk:office-feature-snapshot', (_event, feature, departmentId) => features.snapshot(YUHO, {feature, departmentId}));
    ipcMain.handle('synk:office-feature-action', (_event, feature, departmentId, action, args) => {
      sent.push({feature, departmentId, action, args}); return features.act(YUHO, {feature, departmentId, action, args}, () => true);
    });

    const ses = session.fromPartition('notice-qa-main'), native = createNativeContent({appRoot: root});
    ses.protocol.handle('synk-desktop', request => new URL(request.url).pathname === '/notice-qa.html'
      ? new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>QA</title></head><body><main id="qa"></main>'
        + `<p><a id="link-notice" href="${MSS.replace(/&/g, '&amp;')}" target="_blank">공고 링크</a> <a id="link-other" href="https://evil.example.com/" target="_blank">다른 링크</a></p></body></html>`,
        {headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': nativeContentSecurityPolicy()}})
      : native(request));
    const {partition: _none, ...safe} = preferences(path.join(root, 'src/preload.cjs'));
    const win = new BrowserWindow({width: 1280, height: 900, show: false, webPreferences: {...safe, session: ses, backgroundThrottling: false}});
    // main.cjs 창의 바깥 주소 처리(external, setWindowOpenHandler, will-navigate)와 같은 꼴. 무엇을 열려 했는지도 적는다
    const ENTRY = 'synk-desktop://platform/index.html', asked = [];
    const external = url => { asked.push(url); const destination = externalDestination(url, ENTRY, 'platform', 'release'); if (destination) shell.openExternal(destination).catch(() => {}); };
    win.webContents.setWindowOpenHandler(({url}) => { external(url); return {action: 'deny'}; });
    win.webContents.on('will-navigate', (event, url) => { if (!allowedNavigation(url, ENTRY, 'platform')) { event.preventDefault(); external(url); } });
    const errors = [];
    win.webContents.on('console-message', (...a) => { const d = a[0]; const level = d?.level ?? a[1], text = d?.message ?? a[2]; if (level === 'error' || level === 3) errors.push(String(text).slice(0, 300)); });
    await win.loadURL('synk-desktop://platform/notice-qa.html');
    const js = code => win.webContents.executeJavaScript(code, true);

    check('실제 샌드박스 창에 실제 preload의 사무실 다리가 서고 Node는 없다',
      JSON.stringify(await js('({snap:typeof window.synkDesktop?.office?.featureSnapshot,act:typeof window.synkDesktop?.office?.featureAction,node:typeof require})')) === JSON.stringify({snap: 'function', act: 'function', node: 'undefined'}),
      await js('Object.keys(window.synkDesktop||{}).length'));

    // 공모전 조사관 방을 사무실처럼 잇는다(office-room.mjs의 ctr와 orb-face-view.mjs의 createContestsView)
    await js(`(async()=>{const [{createContestsRoom},{createContestsView}]=await Promise.all([import('./office-contests-room.mjs'),import('./office-contests-view.mjs')]);
      const host=document.getElementById('qa');let view=null;const room=createContestsRoom({api:window.synkDesktop.office,changed:()=>{if(view)view.render(room.scene(null,{deptName:'기획부'}));}});
      view=createContestsView(host,p=>room.handle(p));room.open('plan01');window.qaRoom=room;return true;})()`);
    const listed = await until(() => js("document.querySelectorAll('#qa [data-fx-act=ct-pick]').length===2"));
    check('조사관 방이 실제 다리로 기록을 읽어 공고 둘을 그린다', listed, await js("document.getElementById('qa').innerText.slice(0,400)"));

    // 손 밑에 있는지 본 뒤 초점을 두고 Enter(orb-face-browser-qa와 같은 누름)
    async function press(selector) {
      const at = await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return {found:false};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();
        const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!(top===el||el.contains(top)))return {found:true,under:false};el.focus();return {found:true,under:document.activeElement===el,off:!!el.disabled};})()`);
      if (!at.under || at.off) return at;
      win.webContents.sendInputEvent({type: 'keyDown', keyCode: 'Return'});
      win.webContents.sendInputEvent({type: 'char', keyCode: '\r'});
      win.webContents.sendInputEvent({type: 'keyUp', keyCode: 'Return'});
      await wait(250);
      return at;
    }
    const live = () => js('document.body.textContent');
    const pick = async id => { const at = await press(`#qa [data-fx-act=ct-pick][data-fx-arg="${id}"]`); return at.under && until(() => js(`document.querySelector('#qa [data-fx-act=ct-open][data-fx-arg="${id}"]')!==null`)); };
    const readId = scan?.readId;

    // ① 추천 꾸러미 출처(중소벤처기업부)의 공고: 번호 둘만 건너가고 그 공고 주소 하나가 브라우저로 간다
    const mss = CID(MSS);
    const picked = await pick(mss), at1 = await press(`#qa [data-fx-act=ct-open][data-fx-arg="${mss}"]`);
    const opened = await until(() => toBrowser.length === 1);
    await until(async () => /공고 원문을 브라우저에서 열었습니다/.test(await live()), 4000);
    const lastOpen = sent.filter(s => s.action === 'open');
    check('「공고 원문 열기」를 누르면 회차와 공고 번호만 건너가고, 그 공고 주소가 기본 브라우저로 넘어간다',
      picked && at1.under === true && opened && JSON.stringify(lastOpen) === JSON.stringify([{feature: 'contests', departmentId: 'plan01', action: 'open', args: {readId, contestId: mss}}])
        && JSON.stringify(toBrowser) === JSON.stringify([MSS]) && /공고 원문을 브라우저에서 열었습니다/.test(await live()),
      {picked, at1, lastOpen, toBrowser, text: (await live()).slice(0, 300)});

    // ② 출처 목록에 없는 사이트의 공고: 본체가 막고 화면은 까닭을 말한다. 브라우저로는 아무것도 가지 않는다
    const other = CID(ROWS[1].url);
    const picked2 = await pick(other), at2 = await press(`#qa [data-fx-act=ct-open][data-fx-arg="${other}"]`);
    const said = await until(async () => /공고 출처 목록에 없는 사이트의 공고라 열지 않았습니다/.test(await live()), 6000);
    check('출처 목록에 없는 사이트의 공고는 눌러도 열리지 않고 까닭 한 줄이 선다',
      picked2 && at2.under === true && said && sent.filter(s => s.action === 'open').length === 2 && toBrowser.length === 1,
      {picked2, at2, said, toBrowser, text: (await live()).slice(0, 300)});

    // ③ 화면이 주소를 직접 보내면 preload가 건네지 않는다
    const forged = await js(`window.synkDesktop.office.featureAction('contests','plan01','open',{readId:${JSON.stringify(readId)},contestId:${JSON.stringify(mss)},url:'https://evil.example.com/'})`);
    const forged2 = await js(`window.synkDesktop.office.featureAction('contests','plan01','open',{url:${JSON.stringify(MSS)}})`);
    check('주소를 함께 보내거나 주소만 보내면 preload가 본체로 건네지 않는다',
      forged?.ok === false && forged2?.ok === false && sent.filter(s => s.action === 'open').length === 2 && toBrowser.length === 1, {forged, forged2, toBrowser});

    // ④ 창의 링크 규칙은 그대로다: 공고 주소와 다른 바깥 주소를 링크, window.open, 주소 옮기기로 열어도 브라우저로 가지 않는다
    const windows = BrowserWindow.getAllWindows().length;
    const a1 = await press('#link-notice'), a2 = await press('#link-other');
    await js(`window.open(${JSON.stringify(MSS)},'_blank');window.open('https://evil.example.com/x','_blank');true`);
    await js(`location.href=${JSON.stringify(MSS)};true`).catch(() => null);
    await until(() => asked.length >= 5, 4000);
    check('창 안의 링크, window.open, 주소 옮기기는 공고 주소라도 막히고 새 창도 브라우저도 열리지 않는다',
      a1.under === true && a2.under === true && asked.length >= 5 && asked.includes(MSS) && asked.includes('https://evil.example.com/')
        && toBrowser.length === 1 && BrowserWindow.getAllWindows().length === windows && win.webContents.getURL() === 'synk-desktop://platform/notice-qa.html',
      {a1, a2, asked, toBrowser, windows: BrowserWindow.getAllWindows().length, url: win.webContents.getURL()});

    check('이 흐름에 화면 오류가 없다', errors.length === 0, errors);
    win.destroy();
    return {toBrowser, asked};
  }

  app.whenReady().then(run).then(extra => { save(extra || {}); app.exit(0); }, error => { check('시험이 끝까지 돌았다', false, String(error?.stack || error).slice(0, 1500)); save(); app.exit(0); });
}
