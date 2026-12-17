'use strict';
// 사업 점검 창(renderer/solio-ops-panel.mjs)의 단추를 눌렀을 때 화면이 밀리지 않고 초점이 돌아오는지 보는 실제 Electron 시험(2026-12-17).
// 창은 하나도 보이지 않고 브라우저도 뜨지 않는다. 본체(업무 폴더)는 부르지 않고 가짜 다리가 답을 붙잡아 두었다가 놓는다.
// 이 창은 단추를 누르면 모든 단추를 잠그고 「진행 중」 줄을, 끝나면 「확인 필요」(새로고침 단추가 붙어 더 높다)나 「처리 결과」 줄을 몸통 위에
// 새로 세웠다. 그래서 몸통(왼쪽 목록과 오른쪽 자세히)이 통째로 그 줄 높이만큼 내려갔다가 올라와 누른 단추가 손 밑에서 빠졌고,
// 잠긴 단추에서 빠진 초점은 창으로 가서 일이 끝나도 돌아오지 않았다(Tab을 처음부터 다시 눌러야 했다).
// 네 단추를 잰다: 자세히의 처리 방향 고르기(실패), 자세히 끝의 「한 건 파일 저장」(자세히를 맨 아래까지 내린 채, 성공),
// 목록 칸의 전용 버튼 「일괄 저장」(목록을 굴려 둔 채, 처리 결과 글과 함께 성공), 머리 줄의 「오늘 점검」(성공, 몸통의 고른 줄을 잰다).
// 누를 때, 일하는 동안, 끝난 뒤에 누른 단추(오늘 점검은 몸통의 고른 줄)의 화면 높이가 2px 안이고, 끝나면 초점이 누른 단추로 돌아와야 통과다.
// 상태줄의 뜻을 전하는 색 점(실패는 빨강 점과 빨강 이름표, 처리 결과는 초록 점에 회색 글, 일하는 동안은 회색 점)과 보조 기기에 읽어 주는
// 숨은 줄의 글을 실제로 계산된 색과 글로 보고, 밝은 화면(로비가 밝을 때)에서도 실패가 빨강인지 본다(12-17 사업 점검 창 검수 Fable F1).
// 창 크기 둘(1440×900과 앱의 가장 작은 창 960×680)에서 장면마다 창을 새로 띄워 잰다.
// --captures=<폴더>를 주면 크기마다 막 연 창, 저장하는 동안, 고르기 실패 뒤, 일괄 저장이 끝난 뒤, 밝은 화면의 고르기 실패 뒤를
// <폴더>/후/1440|960/<화면>.png로 찍는다.
// --app-root=<폴더>를 주면 화면(renderer)을 그 폴더에서 싣는다. 고치기 전 판(git archive로 푼 desktop 폴더)과 견줄 때 쓴다.
// 결과는 「OPS_PANEL_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
//   node desktop/tools/ops-panel-native-qa.cjs [--captures=<폴더>] [--app-root=<폴더>]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-ops-panel-qa-', TAG = 'OPS_PANEL_QA ';
const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
const SIZES = ['1440x900', '960x680'];

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const {spawnSync} = require('node:child_process');
  const runs = [];
  for (const size of SIZES) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), out = path.join(profile, 'result.json');
    const pass = ['captures', 'app-root'].filter(name => arg(name)).map(name => `--${name}=${path.resolve(arg(name))}`);
    let result;
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`, `--size=${size}`, ...pass], {cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 300000});
      result = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {ok: false, error: 'NO_RESULT'};
      if (run.status !== 0) result = {...result, ok: false, status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2500)};
    } finally { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
    runs.push({size, ...result});
  }
  const result = {ok: runs.length === SIZES.length && runs.every(r => r.ok), runs};
  process.stdout.write(TAG + JSON.stringify(result) + '\n');
  process.exitCode = result.ok ? 0 : 1;
} else {
  const {app, BrowserWindow, protocol, session, shell, Menu} = require('electron');
  const profile = arg('profile'), captures = arg('captures') || null, appRoot = arg('app-root') || root;
  const [W0, H0] = (arg('size') || '1440x900').split('x').map(Number);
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
  const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 2;

  // 이 시험은 아무 주소도 열지 않는다. 무엇이 브라우저로 가려 하면 진짜 브라우저를 띄우지 않고 적는다
  const toBrowser = [];
  const recorder = async url => { toBrowser.push(String(url)); };
  try { shell.openExternal = recorder; } catch { /* 아래에서 다시 본다 */ }
  if (shell.openExternal !== recorder) { try { Object.defineProperty(shell, 'openExternal', {value: recorder, configurable: true, writable: true}); } catch { /* 아래에서 끝낸다 */ } }

  // 업무 폴더 하나에 일 열 건과 전용 버튼 둘. 첫 일은 처리 방향 둘과 긴 초안이 있어 자세히가 넘친다(맨 아래까지 내려 저장을 누를 수 있게)
  const KINDS = ['lead', 'balance', 'shop', 'delivery', 'tax', 'wait', 'faq', 'work'];
  const DRAFT = Array.from({length: 34}, (_, i) => `${i + 1}. 지난주 문의에 답장하지 못한 손님께 보낼 안내 문장입니다.`).join('\n');
  const DATA = {revision: 'r1', source: '우리 가게 업무 폴더', month: '2026-12', asOf: '2026-12-17 09:00', notices: ['12월 정산은 12월 31일까지 마칩니다.'],
    cards: [{id: 'c1', kind: 'lead', title: '답장하지 못한 문의 세 건', detail: '지난주에 들어온 문의 가운데 답장하지 않은 세 건입니다.', label: '오늘', canExport: true, draft: DRAFT,
      choices: [{id: 'now', label: '오늘 답장하기'}, {id: 'later', label: '다음 주로 미루기'}]},
    ...Array.from({length: 9}, (_, i) => ({id: `c${i + 2}`, kind: KINDS[(i + 1) % KINDS.length], title: `점검할 일 ${i + 2}`, detail: '자료를 대조해 확인할 일이 있습니다.', canExport: i % 2 === 0}))],
    recipes: [{id: 'rc1', name: '월말 정리', kinds: ['lead', 'tax']}, {id: 'rc2', name: '납품 묶음', kinds: ['delivery']}],
    suggestion: ['lead', 'tax']};
  const OK = {ok: true, data: {...DATA, revision: 'r2'}};
  const DONE_NOTE = {ok: true, data: {...DATA, revision: 'r3', message: '월말 정리 결과 두 개를 결과 폴더에 저장했습니다.'}};
  const FAIL = {ok: false, code: 'ERROR', message: '고른 방향을 반영하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'};

  async function run() {
    if (shell.openExternal !== recorder) { check('shell.openExternal을 기록기로 바꿨다', false, 'SHELL_NOT_REPLACED'); return; }
    Menu.setApplicationMenu(null);
    const {preferences, nativeContentSecurityPolicy, externalDestination, allowedNavigation} = require('../src/security.cjs');
    const {createNativeContent} = require('../src/native-content.cjs');
    // 앱 창(index.html)의 스타일시트를 같은 차례로 싣는다. 사업 점검 창은 앱처럼 문서 끝에 붙어 화면 전체를 덮는다
    const CSS = [...fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8').matchAll(/<link rel="stylesheet" href="\.\/([\w.-]+\.css)">/g)].map(m => m[1]);
    const PAGE = '<!doctype html><html lang="ko" data-theme="night"><head><meta charset="utf-8"><title>QA</title>'
      + CSS.map(f => `<link rel="stylesheet" href="./${f}">`).join('') + '</head><body><div id="portal-entry"></div></body></html>';
    const ses = session.fromPartition('ops-panel-qa-main'), native = createNativeContent({appRoot});
    ses.protocol.handle('synk-desktop', request => new URL(request.url).pathname === '/ops-panel-qa.html'
      ? new Response(PAGE, {headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': nativeContentSecurityPolicy()}})
      : native(request));
    const {partition: _none, ...safe} = preferences(path.join(root, 'src/preload.cjs'));
    const win = new BrowserWindow({width: W0, height: H0, useContentSize: true, show: false, backgroundColor: '#000000', webPreferences: {...safe, session: ses, backgroundThrottling: false}});
    const ENTRY = 'synk-desktop://platform/index.html', asked = [];
    const external = url => { asked.push(url); const destination = externalDestination(url, ENTRY, 'platform', 'release'); if (destination) shell.openExternal(destination).catch(() => {}); };
    win.webContents.setWindowOpenHandler(({url}) => { external(url); return {action: 'deny'}; });
    win.webContents.on('will-navigate', (event, url) => { if (!allowedNavigation(url, ENTRY, 'platform')) { event.preventDefault(); external(url); } });
    const errors = [];
    win.webContents.on('console-message', (...a) => { const d = a[0]; const level = d?.level ?? a[1], text = d?.message ?? a[2]; if (level === 'error' || level === 3) errors.push(String(text).slice(0, 300)); });
    await win.loadURL('synk-desktop://platform/ops-panel-qa.html');
    const js = code => win.webContents.executeJavaScript(code, true);

    // 창을 새로 띄우는 도우미와 잴 도우미. 가짜 다리는 답을 붙잡아 두고(waiting) 시험이 놓는다(release)
    await js(`(async()=>{const m=await import('./solio-ops-panel.mjs');const data=${JSON.stringify(DATA)};
      window.qaFresh=()=>{try{window.qaPanel?.destroy();}catch{}const held=[];
        const api={snapshot:()=>new Promise(r=>held.push({kind:'snapshot',resolve:r})),run:input=>new Promise(r=>held.push({kind:input.action,resolve:r}))};
        window.qaHeld=held;window.qaPanel=m.mountOpsPanelForTest({api,data},document.body);return true;};
      window.qaRelease=reply=>{const h=window.qaHeld.shift();if(!h)return null;h.resolve(reply);return h.kind;};
      window.qaName=a=>{const root=document.querySelector('.sops-backdrop');if(!a||a===document.body)return 'body';if(a===root)return '창';
        const d=a.dataset||{};return d.opsAction?d.opsAction+(d.choiceId?':'+d.choiceId:d.recipeId?':'+d.recipeId:''):(a.getAttribute('aria-label')||a.localName);};
      // 단추(또는 몸통의 고른 줄)의 화면 높이, 그 단추를 품은 칸의 스크롤 자리, 칸 안에 다 보이는가, 몸통 위 끝, 초점 자리, 몸통 위아래에 선 알림 줄,
      // 상태줄 이름표의 글자 색과 점의 색과 크기, 숨은 읽기 줄의 글
      window.qaSee=sel=>{const el=document.querySelector(sel),a=document.activeElement,pane=el&&el.closest('.sops-rail,.sops-detail-pane');
        const r=el?el.getBoundingClientRect():null,p=pane?pane.getBoundingClientRect():null,body=document.querySelector('.sops-body');
        return {el:!!el,off:el?!!el.disabled:null,top:r?Math.round(r.top):null,scroll:pane?Math.round(pane.scrollTop):null,
          inside:r&&p?r.top>=p.top-1&&r.bottom<=p.bottom+1:null,bodyTop:body?Math.round(body.getBoundingClientRect().top):null,
          focus:qaName(a),focused:!!el&&a===el,waiting:window.qaHeld.map(h=>h.kind),
          notes:[...document.querySelectorAll('[data-ops-banner],[data-ops-status]')].map(b=>(b.dataset.opsStatus||b.dataset.opsBanner)+':'+Math.round(b.getBoundingClientRect().height)+(b.nextElementSibling?'':'@끝')),
          tone:(()=>{const l=document.querySelector('.sops-status-label');if(!l)return null;const c=getComputedStyle(l),d=getComputedStyle(l,'::before');
            return {kind:l.closest('[data-ops-status]')?.dataset.opsStatus||null,color:c.color,dot:d.backgroundColor,size:d.width+' '+d.height};})(),
          live:document.querySelector('.sops-live')?.textContent??null};};
      return true;})()`);

    // 일이 끝난 그 자리를 찍는다. 끝이 있는 움직임은 끝내고 찍고, 거의 검으면 다시 찍는다(busy-focus-native-qa.cjs와 같은 길)
    const DARK = 48;
    const brightest = image => { const b = image.toBitmap(); let max = 0; for (let i = 0; i + 2 < b.length; i += 4 * 7) { const v = Math.max(b[i], b[i + 1], b[i + 2]); if (v > max) { max = v; if (max >= 250) break; } } return max; };
    const shots = [];
    async function shot(name) {
      if (!captures) return;
      await wait(250);
      let image = null, light = 0;
      for (let tries = 0; tries < 3; tries++) {
        await js(`(()=>{for(const a of document.getAnimations()){try{if(Number.isFinite(a.effect?.getComputedTiming?.().endTime))a.finish();}catch{}}return true;})()`);
        win.webContents.invalidate(); await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true}).catch(() => {}); await wait(200); win.webContents.invalidate();
        image = await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true});
        light = image.isEmpty() ? 0 : brightest(image);
        if (light >= DARK) break;
        await wait(400);
      }
      const file = path.join(captures, '후', String(W0), name + '.png');
      fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, image.toPNG());
      shots.push({name, width: W0, size: image.getSize(), empty: image.isEmpty(), light, dark: light < DARK});
    }

    // 손님의 휠처럼 단추를 품은 칸만 굴려 둔다(where: 'middle'은 칸 가운데쯤, 'bottom'은 맨 아래까지). 손 밑에 있는지 본 뒤 초점을 두고 Enter로 누른다
    // watch는 높이를 잴 자리다. 칸을 굴린 뒤, 누르기 바로 전의 높이를 적는다
    async function press(selector, where, watch) {
      const at = await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return {found:false};const pane=el.closest('.sops-rail,.sops-detail-pane');
        if(pane&&${JSON.stringify(where)}==='bottom')pane.scrollTop=pane.scrollHeight;
        else if(pane&&${JSON.stringify(where)}==='middle'){const r=el.getBoundingClientRect(),p=pane.getBoundingClientRect();pane.scrollTop+=r.top+r.height/2-(p.top+pane.clientHeight/2);}
        const r=el.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2),w=document.querySelector(${JSON.stringify(watch)});
        const watchTop=w?Math.round(w.getBoundingClientRect().top):null;
        if(!(top===el||el.contains(top)))return {found:true,under:false,top:Math.round(r.top),watchTop};el.focus();
        return {found:true,under:document.activeElement===el,off:!!el.disabled,top:Math.round(r.top),watchTop,scroll:pane?Math.round(pane.scrollTop):null,over:pane?Math.round(pane.scrollHeight-pane.clientHeight):null};})()`);
      if (!at.under || at.off) return at;
      win.webContents.sendInputEvent({type: 'keyDown', keyCode: 'Return'});
      win.webContents.sendInputEvent({type: 'char', keyCode: '\r'});
      win.webContents.sendInputEvent({type: 'keyUp', keyCode: 'Return'});
      await wait(250);
      return at;
    }
    const see = selector => js(`qaSee(${JSON.stringify(selector)})`);
    async function settle() { for (let i = 0; i < 40; i++) { if (await js('!window.qaPanel.getState().loading')) return true; await wait(50); } return false; }

    // 한 장면: 창을 새로 띄우고, 누르고, 일하는 동안을 잰 뒤 답을 놓고, 끝난 뒤를 잰다. watch는 높이를 잴 자리(기본은 누른 단추)
    async function scene({name, selector, where = 'none', reply, watch = selector, busyShot = null, doneShot = null}) {
      await js('qaFresh()');
      await wait(200);
      const before = await see(watch);
      const at = await press(selector, where, watch);
      const watchAt = at.watchTop;
      const during = await see(watch);
      if (busyShot) await shot(busyShot);
      const released = await js(`qaRelease(${JSON.stringify(reply)})`);
      const settled = await settle();
      await wait(150);
      const done = await see(watch);
      const pressedNow = watch === selector ? done : await see(selector);
      if (doneShot) await shot(doneShot);
      return {name, before, at, watchAt, during, released, settled, done, pressedFocused: pressedNow.focused, focusAfter: pressedNow.focus};
    }

    await js('qaFresh()');
    await wait(300);
    await shot('ops-open');
    const scenes = {
      choose: await scene({name: '처리 방향 고르기(실패)', selector: '[data-ops-action="choose"][data-choice-id="later"]', reply: FAIL, doneShot: 'ops-choose-fail'}),
      exportOne: await scene({name: '한 건 파일 저장(자세히 맨 아래, 성공)', selector: '[data-ops-action="export"][data-card-id="c1"]', where: 'bottom', reply: OK, busyShot: 'ops-export-busy'}),
      recipe: await scene({name: '전용 버튼 일괄 저장(목록을 굴려 둔 채, 처리 결과와 함께 성공)', selector: '[data-ops-action="runRecipe"][data-recipe-id="rc1"]', where: 'middle', reply: DONE_NOTE, doneShot: 'ops-recipe-done'}),
      refresh: await scene({name: '오늘 점검(성공, 몸통의 고른 줄을 잰다)', selector: '[data-ops-action="refresh"]', reply: OK, watch: '.sops-card-row[data-selected="true"]'}),
    };
    // 밝은 화면. 로비가 밝으면(.orb-stage[data-lobby-theme="light"]) 창도 종이 색이 된다. 고르기를 한 번 더 실패시켜 종이 색의 빨강을 본다
    await js(`(()=>{const s=document.createElement('div');s.className='orb-stage';s.dataset.lobbyTheme='light';s.id='qa-light';document.body.prepend(s);return true;})()`);
    const light = await scene({name: '처리 방향 고르기(실패, 밝은 화면)', selector: '[data-ops-action="choose"][data-choice-id="later"]', reply: FAIL, doneShot: 'ops-choose-fail-light'});
    await js(`(()=>{document.getElementById('qa-light')?.remove();return true;})()`);
    // 눌렀고(손 밑에서 초점과 Enter), 일하는 동안 본체 답을 기다렸고, 답을 놓은 뒤 일이 끝났다
    const ran = s => s.at?.under === true && s.during?.waiting?.length === 1 && !!s.released && s.settled === true;
    for (const [key, s] of Object.entries(scenes)) {
      check(`「${s.name}」을 눌러 일하는 동안과 끝난 뒤에도 ${key === 'refresh' ? '몸통의 고른 줄이' : '누른 단추가'} 보던 높이 2px 안이다`,
        ran(s) && near(s.during?.top, s.watchAt) && near(s.done?.top, s.watchAt), s);
      check(`「${s.name}」이 끝나면 초점이 누른 단추로 돌아온다`, ran(s) && s.pressedFocused === true, {focusAfter: s.focusAfter, during: s.during?.focus});
    }
    // 칸을 굴려 둔 채 눌러야 그 길을 잰 것이다(자세히는 맨 아래까지, 목록은 가운데쯤)
    check('자세히와 목록 칸은 넘쳐서 굴려 둔 채 눌렀고, 굴린 자리는 끝난 뒤에도 그대로다',
      scenes.exportOne.at?.scroll > 0 && scenes.recipe.at?.scroll > 0 && near(scenes.exportOne.done?.scroll, scenes.exportOne.at.scroll) && near(scenes.recipe.done?.scroll, scenes.recipe.at.scroll),
      {exportOne: [scenes.exportOne.at, scenes.exportOne.done], recipe: [scenes.recipe.at, scenes.recipe.done]});
    check('자세히 맨 아래의 「한 건 파일 저장」은 일하는 동안과 끝난 뒤에도 칸 안에 다 보인다',
      scenes.exportOne.at?.under === true && scenes.exportOne.during?.inside === true && scenes.exportOne.done?.inside === true, scenes.exportOne);
    // 뜻을 전하는 색(DESIGN 6번). 실패는 빨강 점과 빨강 이름표, 처리 결과는 초록 점에 회색 글, 일하는 동안은 회색 점이고 점은 7px 동그라미다.
    // 숨은 읽기 줄(role=status)은 상태줄과 같은 글을 이름표와 함께 읽어 준다. 색 값은 워크스페이스 시안 README 「색 되살림」의 값이다
    const RED = 'rgb(255, 93, 79)', PAPER_RED = 'rgb(181, 52, 38)', GREEN = 'rgb(63, 185, 80)', GRAY_DOT = 'rgb(140, 140, 140)', MUTED = 'rgb(168, 168, 168)';
    const tone = s => s?.done?.tone || {};
    check('고르기가 실패하면 상태줄은 빨강 점과 빨강 「확인 필요」이고, 숨은 줄이 그 글을 읽어 준다',
      tone(scenes.choose).kind === 'error' && tone(scenes.choose).color === RED && tone(scenes.choose).dot === RED && tone(scenes.choose).size === '7px 7px'
        && /^확인 필요 고른 방향을 반영하지 못했습니다\./.test(scenes.choose.done?.live || ''), {tone: tone(scenes.choose), live: scenes.choose.done?.live});
    check('일괄 저장이 끝나면 상태줄은 초록 점에 회색 「처리 결과」이고, 숨은 줄이 그 글을 읽어 준다',
      tone(scenes.recipe).kind === 'message' && tone(scenes.recipe).dot === GREEN && tone(scenes.recipe).color === MUTED
        && scenes.recipe.done?.live === '처리 결과 월말 정리 결과 두 개를 결과 폴더에 저장했습니다.', {tone: tone(scenes.recipe), live: scenes.recipe.done?.live});
    check('일하는 동안 상태줄은 회색 점의 「진행 중」이고, 숨은 줄이 진행을 읽어 준다',
      Object.values(scenes).every(s => s.during?.tone?.kind === 'loading' && s.during.tone.dot === GRAY_DOT && /^진행 중 /.test(s.during.live || '')),
      Object.fromEntries(Object.entries(scenes).map(([k, s]) => [k, {tone: s.during?.tone, live: s.during?.live}])));
    check('밝은 화면에서도 고르기 실패는 빨강 점과 빨강 이름표이고, 누른 단추는 보던 높이에서 초점을 돌려받는다',
      ran(light) && tone(light).kind === 'error' && tone(light).color === PAPER_RED && tone(light).dot === PAPER_RED
        && near(light.during?.top, light.watchAt) && near(light.done?.top, light.watchAt) && light.pressedFocused === true, light);
    check('이 시험에서 바깥 주소는 하나도 열리지 않았다', toBrowser.length === 0 && asked.length === 0, {toBrowser, asked});
    if (captures) check('막 연 창, 저장하는 동안, 고르기 실패 뒤, 일괄 저장이 끝난 뒤, 밝은 화면의 고르기 실패 뒤를 이 크기로 찍었다(빈 그림이나 거의 검은 그림이 없다)',
      shots.length === 5 && shots.every(s => !s.empty && s.size.width > 0 && !s.dark), shots);
    check('이 흐름에 화면 오류가 없다', errors.length === 0, errors);
    win.destroy();
    return {scenes, light, shots, appRoot: appRoot === root ? 'working' : appRoot};
  }

  app.whenReady().then(run).then(extra => { save(extra || {}); app.exit(0); }, error => { check('시험이 끝까지 돌았다', false, String(error?.stack || error).slice(0, 1500)); save(); app.exit(0); });
}
