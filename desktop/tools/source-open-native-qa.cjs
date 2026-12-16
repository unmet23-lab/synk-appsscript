'use strict';
// 경쟁사, 시장 수요, 오픈소스, 홈페이지 제작 화면의 원문 열기 실제 Electron 시험(2026-12-16). 창은 하나도 보이지 않고 브라우저도 뜨지 않는다.
// notice-open-native-qa.cjs와 같은 창 설정(sandbox, 실제 preload.cjs, synk-desktop 주소와 CSP)에 네 방(room과 view)을 함께 띄우고,
// 원문 단추가 손 밑에 있는지 본 뒤 초점과 Enter로 누른다. 다리는 main.cjs의 synk:office-feature-action처럼 기능의 act로 가고,
// 여는 길도 main.cjs와 같은 createNoticeOpener({openExternal:url=>shell.openExternal(url)})다. shell.openExternal만 기록기로 바꿔
// 어떤 주소가 기본 브라우저로 넘어가는지 센다. 같은 창에서 원문 주소들을 링크, window.open, 주소 옮기기로 열면
// main.cjs의 새 창 처리기와 옮기기 막음(externalDestination, allowedNavigation)이 그대로 막는지도 본다.
// 페이지는 앱(index.html)과 같은 스타일시트를 같은 차례로 싣고, 기능 칸은 앱처럼 사무실 방 자리에 하나씩만 보인다.
// --captures=<폴더>를 주면 누른 뒤의 모양을 <폴더>/후/1440|960/<화면>.png로 찍는다(검수 묶음 --캡처에 그대로 준다).
// 결과는 「SOURCE_OPEN_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
//   node desktop/tools/source-open-native-qa.cjs [--captures=<폴더>]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-source-qa-', TAG = 'SOURCE_OPEN_QA ';
const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const {spawnSync} = require('node:child_process');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), out = path.join(profile, 'result.json');
  const captures = arg('captures') ? path.resolve(arg('captures')) : null;
  let result;
  try {
    const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
    const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`, ...(captures ? [`--captures=${captures}`] : [])], {cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 400000});
    result = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {ok: false, error: 'NO_RESULT'};
    if (run.status !== 0) result = {...result, ok: false, status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2500)};
  } finally { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
  process.stdout.write(TAG + JSON.stringify(result) + '\n');
  process.exitCode = result.ok ? 0 : 1;
} else {
  const {app, BrowserWindow, protocol, session, shell, ipcMain, Menu} = require('electron');
  const profile = arg('profile'), captures = arg('captures') || null;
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
    const {createOfficeFeatures, createFeatureStore} = require('../src/office-features.cjs');
    const {createMarketDemand} = require('../src/office-feature-market-demand.cjs');
    const {extractProfile} = require('../src/bizplan-profile-extractor.cjs');
    const {preferences, nativeContentSecurityPolicy, externalDestination, allowedNavigation} = require('../src/security.cjs');
    const {createNativeContent} = require('../src/native-content.cjs');

    // main.cjs와 같은 여는 길
    const noticeOpener = createNoticeOpener({openExternal: url => shell.openExternal(url)});
    const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호', sessionGeneration: 1};
    const DEPTS = [{id: 'mkt01', name: '마케팅부'}, {id: 'plan01', name: '기획부'}, {id: 'dev01', name: '개발부', tool: 'claude'}];
    const userData = path.join(profile, 'office');
    const store = createFeatureStore(userData), dir = (feature, dept) => store.dir(YUHO.synk_user_id, feature, dept);
    const put = (file, value) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };

    // 경쟁사: 등록한 가게 셋과 한 번 읽은 기록(값이 바뀐 상품 하나, 다른 사이트로 넘어간 페이지 하나)
    const REF = '20261204T010000Z-00000000-0000-4000-8000-0000000000a1';
    const SHOP = 'https://www.shop-a.example.kr/item/1', OWN = 'https://our-shop.example.kr/item', MOVED = 'https://moved.example.kr/item';
    put(path.join(dir('competitors', 'mkt01'), 'list.json'), {v: 1, weekly: {on: false, day: 1, hour: 9, since: 0},
      own: {name: '우리 가게', pages: [{id: 'op1', url: OWN, kind: 'product', label: '우리 상품'}]},
      rivals: [{id: 'r1', name: '꽃집A', pages: [{id: 'p1', url: 'https://shop-a.example.kr/item/1', kind: 'product', label: '장미 한 다발'},
        {id: 'p2', url: 'http://shop-b.example.kr/notice', kind: 'posts', label: '공지'}, {id: 'p3', url: MOVED, kind: 'product', label: '튤립'}]}]});
    put(path.join(dir('competitors', 'mkt01'), 'reads', REF + '.json'), {readAt: '2026-12-04T01:00:00.000Z', counted: true,
      changes: [{owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000, quote: '장미 한 다발 28,000원'}, {owner: 'r1', page: 'p3', field: 'price', was: 1000, now: 900, quote: '튤립 900원'}],
      pages: [{owner: 'r1', page: 'p1', status: 'ok', baseline: true, fields: {price: {value: 28000}}, finalUrl: SHOP},
        {owner: 'r1', page: 'p3', status: 'ok', baseline: true, fields: {price: {value: 900}}, finalUrl: 'https://evil.example.com/landing'}]});

    // 시장 수요: 세계은행 지표 페이지 하나와 다른 곳의 통계 페이지 하나에서 읽은 조사 한 번
    const WB = 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=KR';
    const reading = (seriesId, kind, year, value, unit, metricId) => ({seriesId, ...(metricId ? {metricId} : {}), kind, year, value, unit});
    const answer = ({country}) => ({country, pages: [
      {country, access: 'public', sourceUrl: WB, observations: [reading('past', 'demand', 2024, 100, 'households', 'buying-households'), reading('buyers', 'demand', 2025, 120, 'households', 'buying-households')]},
      {country, access: 'public', sourceUrl: 'https://statistics.example/sales', observations: [reading('size', 'marketSize', 2025, 100, 'USD')]},
    ], estimates: [{seriesId: 'change', kind: 'growthRate', operation: 'growth', inputs: ['past', 'buyers']}]});
    const survey = await createMarketDemand({root: path.join(dir('market-demand', 'plan01'), 'surveys'), readCountry: async brief => answer(brief), now: () => Date.UTC(2026, 11, 3)})
      .run({member: YUHO.synk_user_id, current: () => true, profile: extractProfile('업종: 교육 서비스\n대상 고객: 직장인'), selectedCountries: ['한국']});
    const revision = survey?.snapshot?.revision;

    // 오픈소스: 결과 한 번(GitHub 카드와 허깅페이스 카드)
    const OSS_READ = '20261204T020000Z-00000000-0000-4000-8000-0000000000b1', GH = 'https://github.com/kaji/ffmpeg-skill';
    const card = (id, name, url) => ({id, name, url, source: id.startsWith('gh:') ? 'github' : 'huggingface', where: '영상 자막 작업', how: '명령 한 줄로 자막을 붙입니다.', gain: '편집 시간이 줄어듭니다', effort: '하', risks: ['설치'],
      quote: 'This skill gives agents FFmpeg tools to cut and caption videos', license: {name: 'MIT', label: '상업 이용 됨', says: 'MIT'}, numbers: {stars: 2000, weekStars: 300, pushed: '2026-11-30', ageDays: 300}, heavyGb: null, owner: 'ok', plan: 'ok'});
    put(path.join(dir('oss', 'dev01'), 'reads', OSS_READ + '.json'), {id: OSS_READ, at: Date.UTC(2026, 11, 4), status: 'ok', level: 2, providers: ['claude'], summary: '', collected: {}, filtered: [], hot: [],
      fit: [card('gh:kaji/ffmpeg-skill', 'kaji/ffmpeg-skill', GH), card('hf:space:lab/voice-demo', 'lab/voice-demo', 'https://huggingface.co/spaces/lab/voice-demo')], dropped: []});

    // 홈페이지 제작: 사업계획서 한 장(목적 화면이 서게)과 직접 넣은 참고 사이트 하나
    const planDir = dir('bizplan', 'plan01'), planFile = path.join(userData, 'plan.md'), PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '차별점: 1:1 맞춤 코칭', '상품: 온라인 강의'];
    fs.mkdirSync(path.join(planDir, 'reads'), {recursive: true});
    fs.writeFileSync(planFile, PLAN.join('\n'));
    const st = fs.statSync(planFile), planRead = '20261203T000000Z-00000000-0000-4000-8000-000000000001';
    put(path.join(planDir, 'list.json'), {plan: {path: planFile, outline: []}, data: [], criteria: {mode: 'default', text: ''}});
    put(path.join(planDir, 'reads', planRead + '.json'), {id: planRead, at: 1, status: 'ok', provider: 'claude', plan: {name: 'plan.md', kind: 'md', path: planFile, stat: {size: st.size, mtimeMs: Math.round(st.mtimeMs)}}, data: [],
      paragraphs: PLAN.map(text => ({text, level: null, toc: false, inTable: false})), sections: [], items: [], notes: []});

    const features = createOfficeFeatures({userData, departments: async () => DEPTS,
      tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => ({ok: true, id: spec.id})},
      readCountry: async brief => answer(brief),
      openNotice: (url, sources) => noticeOpener(url, sources)});
    const added = await features.act(YUHO, {feature: 'homepage', departmentId: 'dev01', action: 'source-add', args: {url: 'https://linear.app', label: 'Linear'}}, () => true);
    check('네 기능의 기록을 준비했다(경쟁사 읽기, 시장 수요 조사, 오픈소스 결과, 참고 사이트 넣기)', Number.isSafeInteger(revision) && added?.ok === true, {revision, added});

    // main.cjs의 synk:office-feature-snapshot · synk:office-feature-action과 같은 꼴. 화면이 무엇을 보냈는지도 적는다
    const sent = [];
    ipcMain.handle('synk:auth-key', () => null);
    ipcMain.handle('synk:office-feature-snapshot', (_event, feature, departmentId) => features.snapshot(YUHO, {feature, departmentId}));
    ipcMain.handle('synk:office-feature-action', (_event, feature, departmentId, action, args) => {
      sent.push({feature, departmentId, action, args}); return features.act(YUHO, {feature, departmentId, action, args}, () => true);
    });

    const LINKS = [SHOP, WB, GH, 'https://linear.app/'];
    // 앱 창(index.html)의 스타일시트를 같은 차례로 싣는다. 기능 칸은 사무실 방(.room-office) 자리에 앱처럼 하나씩만 보인다(orb-face-view.mjs의 data-off-* 칸과 같은 class)
    const CSS = [...fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8').matchAll(/<link rel="stylesheet" href="\.\/([\w.-]+\.css)">/g)].map(m => m[1]);
    const PAGE = '<!doctype html><html lang="ko" data-theme="night"><head><meta charset="utf-8"><title>QA</title>'
      + CSS.map(f => `<link rel="stylesheet" href="./${f}">`).join('')
      + '<style>#qa-stage{position:absolute;top:96px;bottom:22px;left:48px;right:48px}#qa-links{padding:24px}</style></head><body>'
      + '<div id="portal-entry"><div id="qa-stage" class="room-office">'
      + '<div class="biz-host oss-host fx-host" id="qa-cmp" hidden></div><div class="biz-host oss-host fx-host" id="qa-mkt" hidden></div>'
      + '<div class="biz-host oss-host" id="qa-oss" hidden></div><div class="biz-host oss-host fx-host" id="qa-hp" hidden></div></div></div>'
      + '<p id="qa-links" hidden>' + LINKS.map((u, i) => `<a id="link-${i}" href="${u.replace(/&/g, '&amp;')}" target="_blank">링크 ${i}</a>`).join(' ') + '</p></body></html>';
    const ses = session.fromPartition('source-qa-main'), native = createNativeContent({appRoot: root});
    ses.protocol.handle('synk-desktop', request => new URL(request.url).pathname === '/source-qa.html'
      ? new Response(PAGE,
        {headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': nativeContentSecurityPolicy()}})
      : native(request));
    const {partition: _none, ...safe} = preferences(path.join(root, 'src/preload.cjs'));
    const win = new BrowserWindow({width: 1440, height: 900, useContentSize: true, show: false, backgroundColor: '#000000', webPreferences: {...safe, session: ses, backgroundThrottling: false}});
    // main.cjs 창의 바깥 주소 처리(external, setWindowOpenHandler, will-navigate)와 같은 꼴. 무엇을 열려 했는지도 적는다
    const ENTRY = 'synk-desktop://platform/index.html', asked = [];
    const external = url => { asked.push(url); const destination = externalDestination(url, ENTRY, 'platform', 'release'); if (destination) shell.openExternal(destination).catch(() => {}); };
    win.webContents.setWindowOpenHandler(({url}) => { external(url); return {action: 'deny'}; });
    win.webContents.on('will-navigate', (event, url) => { if (!allowedNavigation(url, ENTRY, 'platform')) { event.preventDefault(); external(url); } });
    const errors = [];
    win.webContents.on('console-message', (...a) => { const d = a[0]; const level = d?.level ?? a[1], text = d?.message ?? a[2]; if (level === 'error' || level === 3) errors.push(String(text).slice(0, 300)); });
    await win.loadURL('synk-desktop://platform/source-qa.html');
    const js = code => win.webContents.executeJavaScript(code, true);

    check('실제 샌드박스 창에 실제 preload의 사무실 다리가 서고 Node는 없다',
      JSON.stringify(await js('({snap:typeof window.synkDesktop?.office?.featureSnapshot,act:typeof window.synkDesktop?.office?.featureAction,node:typeof require})')) === JSON.stringify({snap: 'function', act: 'function', node: 'undefined'}),
      await js('Object.keys(window.synkDesktop||{}).length'));

    // 네 방을 사무실처럼 잇는다(office-room.mjs와 orb-face-view.mjs의 짝)
    await js(`(async()=>{const m=await Promise.all([import('./office-competitors-room.mjs'),import('./office-competitors-view.mjs'),import('./office-market-demand-room.mjs'),import('./office-market-demand-view.mjs'),
        import('./office-oss-room.mjs'),import('./office-oss-view.mjs'),import('./office-homepage-room.mjs'),import('./office-homepage-view.mjs')]);
      const api=window.synkDesktop.office, depts=${JSON.stringify(DEPTS)};
      const mount=(id,makeRoom,makeView,dept,name,extra={})=>{const host=document.getElementById(id);let view=null;
        const room=makeRoom({api,changed:()=>{if(view)view.render(room.scene(null,{deptName:name}));},...extra});view=makeView(host,p=>room.handle(p));room.open(dept);return room;};
      window.qa={cmp:mount('qa-cmp',m[0].createCompetitorsRoom,m[1].createCompetitorsView,'mkt01','마케팅부'),
        mkt:mount('qa-mkt',m[2].createMarketDemandRoom,m[3].createMarketDemandView,'plan01','기획부'),
        oss:mount('qa-oss',m[4].createOssRoom,m[5].createOssView,'dev01','개발부'),
        hp:mount('qa-hp',m[6].createHomepageRoom,m[7].createHomepageView,'dev01','개발부',{departments:()=>depts})};return true;})()`);
    const drawn = await until(() => js(`!!document.querySelector('#qa-cmp [data-fx-act="cmp-open"]')&&!!document.querySelector('#qa-mkt [data-fx-act="mkt-src"]')
      &&!!document.querySelector('#qa-oss [data-oss-act="oss-open"]')&&!!document.querySelector('#qa-hp [data-fx-act="hp-source-open"]')`), 12000);
    const anchors = await js(`[...document.querySelectorAll('#qa-stage a')].map(a=>a.href)`);
    check('네 방이 실제 다리로 기록을 읽어 원문 단추를 그리고, 앱 창이 열지 않는 바깥 링크(a)는 두지 않는다', drawn && anchors.length === 0,
      {drawn, anchors, css: CSS.length, text: drawn ? '' : (await js("document.getElementById('qa-stage').textContent")).slice(0, 1200)});

    // 손 밑에 있는지 본 뒤 초점을 두고 Enter(orb-face-browser-qa와 같은 누름)
    async function press(selector) {
      const at = await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return {found:false};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();
        const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!(top===el||el.contains(top)))return {found:true,under:false};el.focus();return {found:true,under:document.activeElement===el,off:!!el.disabled,top:Math.round(r.top)};})()`);
      if (!at.under || at.off) return at;
      win.webContents.sendInputEvent({type: 'keyDown', keyCode: 'Return'});
      win.webContents.sendInputEvent({type: 'char', keyCode: '\r'});
      win.webContents.sendInputEvent({type: 'keyUp', keyCode: 'Return'});
      await wait(250);
      return at;
    }
    const textOf = id => js(`document.getElementById(${JSON.stringify(id)}).textContent`);
    // 누른 뒤(Opus 대체 검수 F1): 누른 단추의 화면 위치(보던 자리)가 그대로이고 초점이 그 단추에 남으며, 결과 글은 하나만 그 줄 바로 아래 칸 안에 보인다.
    // 찍기(shot)는 단추로 다시 옮겨 찍으므로, 찍기 전에 잰다
    const stay = (selector, hostId, at) => js(`(()=>{const host=document.getElementById(${JSON.stringify(hostId)}),el=document.querySelector(${JSON.stringify(selector)});
      const hr=host.getBoundingClientRect(),spots=[...host.querySelectorAll('[data-fx-live],[data-oss-live]')].filter(p=>!p.hidden&&p.textContent.trim());
      const live=spots[0]||null,lr=live?live.getBoundingClientRect():null,br=el?el.getBoundingClientRect():null;
      return {focus:!!el&&document.activeElement===el,moved:br?Math.round(Math.abs(br.top-(${Number(at?.top)}))):null,spots:spots.length,
        near:!!live&&(live.dataset.fxLive==='near'||live.dataset.ossLive==='near'),seen:!!lr&&lr.top>=hr.top&&lr.bottom<=hr.bottom,
        gap:lr&&br?Math.round(lr.top-br.bottom):null,text:live?live.textContent:''};})()`);
    const stays = {};
    const stayOk = x => !!x && x.focus === true && x.moved !== null && x.moved <= 2 && x.spots === 1 && x.near === true && x.seen === true && x.gap >= -2 && x.gap <= 160;
    // 앱처럼 기능 칸 하나만 보인다
    const show = id => js(`(()=>{document.getElementById('portal-entry').hidden=false;document.getElementById('qa-links').hidden=true;
      for(const h of document.querySelectorAll('#qa-stage > .biz-host'))h.hidden=h.id!==${JSON.stringify(id)};return true;})()`);
    // 누른 뒤의 모양을 앱 크기 둘(1440, 960)로 찍는다. 숨은 창이라 한 번 그리게 한 뒤 찍는다(orb-face-browser-qa와 같은 길)
    const shots = [];
    async function shot(name, selector) {
      if (!captures) return;
      const sizeTo = async (W, H) => { win.setContentSize(W, H); for (let i = 0; i < 60 && (await js('innerWidth')) !== W; i++) { win.webContents.invalidate(); await wait(50); } };
      for (const [W, H] of [[1440, 900], [960, 680]]) {
        await sizeTo(W, H);
        await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(el)el.scrollIntoView({block:'center'});return true;})()`);
        await wait(250);
        win.webContents.invalidate(); await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true}).catch(() => {}); await wait(200); win.webContents.invalidate();
        const image = await win.webContents.capturePage(undefined, {stayHidden: true, stayAwake: true});
        const file = path.join(captures, '후', String(W), name + '.png');
        fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, image.toPNG());
        shots.push({name, width: W, size: image.getSize(), empty: image.isEmpty()});
      }
      await sizeTo(1440, 900); await wait(150);
    }
    const opens = () => sent.filter(s => s.action === 'open' || s.action === 'source-open');
    const OPENED = /브라우저에서 열었습니다/;

    // ① 경쟁사: 바뀐 것의 원문 열기는 읽기 번호와 차례만 건너가고, 같은 사이트의 마지막 주소가 브라우저로 간다
    await show('qa-cmp');
    const c1 = await press('#qa-cmp [data-fx-act="cmp-open"]');
    const c1ok = await until(() => toBrowser.length === 1) && await until(async () => OPENED.test(await textOf('qa-cmp')), 4000);
    stays.competitorsChanged = await stay('#qa-cmp [data-fx-act="cmp-open"]', 'qa-cmp', c1);
    check('경쟁사 「원문 열기」는 읽기 번호와 차례만 보내고, 그 가게 페이지가 기본 브라우저로 넘어간다',
      c1.under === true && c1ok && JSON.stringify(opens()) === JSON.stringify([{feature: 'competitors', departmentId: 'mkt01', action: 'open', args: {ref: REF, index: 0}}])
        && JSON.stringify(toBrowser) === JSON.stringify([SHOP]), {c1, sent: opens(), toBrowser, text: (await textOf('qa-cmp')).slice(0, 300)});
    await shot('competitors-changed', '#qa-cmp [data-fx-act="cmp-open"]');
    // 다른 사이트로 넘어간 페이지는 넘어간 주소가 아니라 등록한 주소를 연다. 왼쪽 목록에서 둘째 항목을 고른 뒤 누른다
    const keys = await js(`[...document.querySelectorAll('#qa-cmp [data-fx-act="cmp-pick"]')].map((b,i)=>{b.id='qa-pick-'+i;return b.dataset.fxArg;})`);
    const picked = await press('#qa-pick-1');
    const c2 = picked.under === true && await until(() => js(`document.querySelector('#qa-cmp [data-fx-act="cmp-open"]')?.dataset.fxArg===${JSON.stringify(keys[1] || '')}`), 4000);
    const c3 = await press('#qa-cmp [data-fx-act="cmp-open"]');
    const c3ok = await until(() => toBrowser.length === 2);
    check('경쟁사에서 다른 사이트로 넘어간 페이지는 넘어간 주소 대신 등록한 주소를 연다', c2 && c3.under === true && c3ok && toBrowser[1] === MOVED && !toBrowser.some(u => /evil/.test(u)),
      {c2, c3, toBrowser});
    // 전체 가게 목록의 가게 페이지 「원문」은 가게와 페이지 번호만 보내고 등록한 주소를 연다. http로 넣은 페이지에는 단추가 없다
    const t1 = await press('#qa-cmp [data-fx-act="cmp-tab"][data-fx-arg="all"]');
    const shopKey = t1.under === true && await until(() => js(`[...document.querySelectorAll('#qa-cmp [data-fx-act="cmp-pick"]')].some(b=>/꽃집A/.test(b.textContent))`), 4000)
      ? await js(`(()=>{const b=[...document.querySelectorAll('#qa-cmp [data-fx-act="cmp-pick"]')].find(b=>/꽃집A/.test(b.textContent));b.id='qa-shop-r1';return b.dataset.fxArg;})()`) : null;
    const t2 = shopKey ? await press('#qa-shop-r1') : {found: false};
    const pageArgs = t2.under === true && await until(() => js(`document.querySelectorAll('#qa-cmp [data-fx-act="cmp-open-page"]').length>0&&/장미 한 다발/.test(document.querySelector('#qa-cmp .cmp-pages')?.textContent||'')`), 4000)
      ? await js(`[...document.querySelectorAll('#qa-cmp [data-fx-act="cmp-open-page"]')].map(b=>b.dataset.fxArg)`) : [];
    const p0 = toBrowser.length;
    const t3 = await press('#qa-cmp [data-fx-act="cmp-open-page"][data-fx-arg="r1|p1"]');
    const t3ok = await until(() => toBrowser.length === p0 + 1) && await until(async () => OPENED.test(await textOf('qa-cmp')), 4000);
    stays.competitorsPage = await stay('#qa-cmp [data-fx-act="cmp-open-page"][data-fx-arg="r1|p1"]', 'qa-cmp', t3);
    const pSent = opens().filter(s => s.feature === 'competitors').at(-1);
    check('경쟁사 전체 가게의 페이지 「원문」은 가게와 페이지 번호만 보내 등록한 주소를 열고, http로 넣은 페이지에는 단추가 없다',
      t3.under === true && t3ok && JSON.stringify(pageArgs) === JSON.stringify(['r1|p1', 'r1|p3']) && JSON.stringify(pSent?.args) === JSON.stringify({owner: 'r1', page: 'p1'})
        && toBrowser[p0] === 'https://shop-a.example.kr/item/1', {t1, shopKey, t2, pageArgs, t3, pSent, toBrowser});
    await shot('competitors-shop-pages', '#qa-cmp .cmp-pages');

    // ② 시장 수요: 세계은행 지표 페이지의 출처 단추는 조사 판 번호와 나라, 지표만 보내고 그 페이지가 열린다. 다른 곳의 출처에는 단추가 없다
    await show('qa-mkt');
    const m0 = toBrowser.length;
    const srcArgs = await js(`[...document.querySelectorAll('#qa-mkt [data-fx-act="mkt-src"]')].map(b=>b.dataset.fxArg)`);
    const m1 = await press(`#qa-mkt [data-fx-act="mkt-src"][data-fx-arg="${srcArgs[0]}"]`);
    const m1ok = await until(() => toBrowser.length === m0 + 1) && await until(async () => OPENED.test(await textOf('qa-mkt')), 4000);
    stays.market = await stay(`#qa-mkt [data-fx-act="mkt-src"][data-fx-arg="${srcArgs[0]}"]`, 'qa-mkt', m1);
    const mSent = opens().filter(s => s.feature === 'market-demand');
    check('시장 수요 「출처 페이지 열기」는 조사 판 번호와 나라, 지표만 보내고 세계은행 지표 페이지가 열린다. 세계은행이 아닌 출처에는 단추가 없다',
      m1.under === true && m1ok && mSent.length === 1 && mSent[0].args.revision === revision && mSent[0].args.country === 'KR' && !('url' in mSent[0].args)
        && toBrowser[m0] === WB && !srcArgs.includes('KR/size'), {m1, srcArgs, mSent, toBrowser});
    await shot('market-demand-sources', `#qa-mkt [data-fx-act="mkt-src"][data-fx-arg="${srcArgs[0]}"]`);

    // ③ 오픈소스: 결과 번호와 카드 번호만 보내고 GitHub 페이지가 열린다
    await show('qa-oss');
    const o0 = toBrowser.length;
    const o1 = await press('#qa-oss [data-oss-act="oss-open"]');
    const o1ok = await until(() => toBrowser.length === o0 + 1) && await until(async () => OPENED.test(await textOf('qa-oss')), 4000);
    stays.oss = await stay('#qa-oss [data-oss-act="oss-open"]', 'qa-oss', o1);
    check('오픈소스 「원문 열기」는 결과 번호와 카드 번호만 보내고 GitHub 페이지가 기본 브라우저로 넘어간다',
      o1.under === true && o1ok && JSON.stringify(opens().filter(s => s.feature === 'oss')) === JSON.stringify([{feature: 'oss', departmentId: 'dev01', action: 'open', args: {id: OSS_READ, repo: 'gh:kaji/ffmpeg-skill'}}])
        && toBrowser[o0] === GH, {o1, sent: opens(), toBrowser, text: (await textOf('qa-oss')).slice(0, 300)});
    await shot('oss-card', '#qa-oss [data-oss-act="oss-open"]');

    // ④ 홈페이지 제작: 참고 사이트 주소 단추는 번호만 보내고 그 사이트가 열린다
    await show('qa-hp');
    const h0 = toBrowser.length;
    const h1 = await press('#qa-hp [data-fx-act="hp-source-open"]');
    const h1ok = await until(() => toBrowser.length === h0 + 1) && await until(async () => OPENED.test(await textOf('qa-hp')), 4000);
    stays.homepage = await stay('#qa-hp [data-fx-act="hp-source-open"]', 'qa-hp', h1);
    check('홈페이지 제작의 참고 사이트 주소를 누르면 번호만 보내고 그 사이트가 기본 브라우저로 넘어간다',
      h1.under === true && h1ok && JSON.stringify(opens().filter(s => s.feature === 'homepage')) === JSON.stringify([{feature: 'homepage', departmentId: 'dev01', action: 'source-open', args: {id: added?.source?.id}}])
        && toBrowser[h0] === 'https://linear.app/', {h1, sent: opens(), toBrowser, text: (await textOf('qa-hp')).slice(0, 300)});
    await shot('homepage-sources', '#qa-hp [data-fx-act="hp-source-open"]');
    check('원문을 연 뒤에도 보던 자리와 초점이 그대로이고, 결과 글은 누른 줄 바로 아래 칸 안에 하나만 보인다(Opus 대체 검수 F1)',
      Object.keys(stays).length === 5 && Object.values(stays).every(stayOk), stays);

    // ⑤ 허락 밖: http로 넣은 가게 페이지와 다른 곳의 시장 출처는 본체가 막는다(화면에는 단추가 없으니 다리로 직접 부른다)
    const n0 = toBrowser.length;
    const off1 = await js(`window.synkDesktop.office.featureAction('competitors','mkt01','open',{owner:'r1',page:'p2'})`);
    const off2 = await js(`window.synkDesktop.office.featureAction('market-demand','plan01','open',{revision:${revision},country:'KR',seriesId:'size'})`);
    check('허락 밖의 주소(http 가게 페이지, 세계은행이 아닌 통계 페이지)는 본체가 막고 브라우저로 가지 않는다',
      off1?.code === 'OFF_SOURCE' && off2?.code === 'OFF_SOURCE' && toBrowser.length === n0, {off1, off2, toBrowser});

    // ⑥ 화면이 주소를 직접 보내면 preload가 건네지 않는다
    const before = sent.length;
    const forged = await js(`Promise.all([
      window.synkDesktop.office.featureAction('competitors','mkt01','open',{ref:${JSON.stringify(REF)},index:0,url:'https://evil.example.com/'}),
      window.synkDesktop.office.featureAction('competitors','mkt01','open',{url:'https://evil.example.com/'}),
      window.synkDesktop.office.featureAction('market-demand','plan01','open',{revision:${revision},country:'KR',seriesId:'buyers',url:'https://evil.example.com/'}),
      window.synkDesktop.office.featureAction('oss','dev01','open',{id:${JSON.stringify(OSS_READ)},repo:'https://evil.example.com/x'}),
      window.synkDesktop.office.featureAction('homepage','dev01','source-open',{url:'https://evil.example.com/'})])`);
    check('주소를 함께 보내거나 주소만 보내면 preload가 본체로 건네지 않는다',
      Array.isArray(forged) && forged.every(r => r?.ok === false && r.code === 'VALUE') && sent.length === before && toBrowser.length === n0, {forged, toBrowser});

    // ⑦ 창의 링크 규칙은 그대로다: 원문 주소들을 링크, window.open, 주소 옮기기로 열어도 브라우저로 가지 않는다
    const windows = BrowserWindow.getAllWindows().length;
    await js(`(()=>{document.getElementById('portal-entry').hidden=true;document.getElementById('qa-links').hidden=false;return true;})()`);
    const pressed = [];
    for (let i = 0; i < LINKS.length; i++) pressed.push(await press('#link-' + i));
    await js(`window.open(${JSON.stringify(GH)},'_blank');window.open(${JSON.stringify(WB)},'_blank');true`);
    await js(`location.href=${JSON.stringify(SHOP)};true`).catch(() => null);
    await until(() => asked.length >= LINKS.length + 3, 4000);
    check('창 안의 링크, window.open, 주소 옮기기는 원문 주소라도 막히고 새 창도 브라우저도 열리지 않는다',
      pressed.every(a => a.under === true) && asked.length >= LINKS.length + 3 && LINKS.every(u => asked.includes(u)) && toBrowser.length === n0
        && BrowserWindow.getAllWindows().length === windows && win.webContents.getURL() === 'synk-desktop://platform/source-qa.html',
      {pressed, asked, toBrowser, windows: BrowserWindow.getAllWindows().length, url: win.webContents.getURL()});

    if (captures) check('누른 뒤의 모양을 앱 크기 둘로 찍었다(빈 그림 없음)', shots.length === 10 && shots.every(s => !s.empty && s.size.width > 0), shots);
    check('이 흐름에 화면 오류가 없다', errors.length === 0, errors);
    win.destroy();
    return {toBrowser, asked, shots};
  }

  app.whenReady().then(run).then(extra => { save(extra || {}); app.exit(0); }, error => { check('시험이 끝까지 돌았다', false, String(error?.stack || error).slice(0, 1500)); save(); app.exit(0); });
}
