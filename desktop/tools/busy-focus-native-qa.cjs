'use strict';
// 일을 시키는 단추의 초점 지킴 실제 Electron 시험(2026-12-17). 창은 하나도 보이지 않고 브라우저도 뜨지 않는다.
// 저장, 조사 시작, 맡기기처럼 누르면 일하는 동안 잠기는 단추는, 잠긴 동안 초점을 화면 안(제목, 대화 칸이면 그 칸의 제목)에 맡기되
// 보던 자리를 굴리지 않고, 일이 끝나면 누른 단추로 돌아와야 한다(renderer/office-feature-kit.mjs, renderer/office-oss-view.mjs).
// source-open-native-qa.cjs와 같은 창 설정(sandbox, 실제 preload.cjs, synk-desktop 주소와 CSP)과 앱과 같은 스타일시트로 방 다섯 칸을 띄우고,
// 손님이 휠로 굴리듯 그 기능 칸만 굴려 단추를 칸 가운데쯤에 둔 채 초점과 Enter로 누른다. 방 칸의 스크롤은 내내 0이어야 한다.
// 방 칸은 스크롤하지 않는 칸이다. 기능 칸 끝의 화면 읽기용 숨은 줄(.sr)처럼 절대 위치인 것이 방의 넘침을 늘려도, 코드가 칸 끝의 단추를
// scrollIntoView로 불러올 때 방 칸이나 문서가 굴러가면 머리 줄이 위로 사라지고 손님은 되돌릴 수 없다. 칸마다 그렇게 불러와 방이 0인지 본다(12-17).
// 대화 칸 셋(직원 규칙의 커뮤니티 공유 칸, 커뮤니티 글의 지우기 확인 칸과 채택 확인 칸)도 잰다. 칸이 가운데 맞춤이라 누른 일이 실패해 글 상자가
// 새로 서거나, 다시 누른 동안 지워지면 칸 높이가 바뀌며 단추가 그 반만큼 오르내렸다. 가짜 다리로 실패를 두 번 돌려 단추가 2px 안인지 본다(12-17 Fable F1).
// 자동 답장 칸(메일 요약 클라이언트)은 기능 칸과 클라이언트가 overflow hidden이던 동안 코드로 굴릴 수 있는 숨은 스크롤 칸이었다(지금은 clip). 칸 안의 단추,
// 숨은 줄, 자세히 칸을 scrollIntoView로 불러와도 그 둘과 방 칸, 문서가 0인지 본다(12-17 Fable F2). 안쪽 목록 칸은 제 스크롤로 움직여도 된다.
// 커뮤니티 공유 칸은 미리 보기가 길어 칸 안에서 내려 보는 대화 칸이다. 공용 틀이 다시 지을 때마다 칸이 맨 위로 돌아가 아래에서 누른 단추와 그 바로 위의
// 실패 글, 동의 확인란이 칸 밖으로 밀려났다. 화면 모듈에 장면을 손으로 지어 맨 아래까지 내린 채 누르고, 단추와 실패 글이 칸 안 보던 자리에 있는지 본다
// (12-17 Fable 다시 F1). 찍은 그림은 끝이 있는 움직임(방이 서서히 나타나는 효과 등)을 끝낸 뒤 찍고, 거의 검으면 다시 찍는다(12-17 Fable 다시 F2).
// 내 부서에 넣기 칸도 같은 길로 지어, 「넣는 방법」 젤리 줄까지 내린 채 젤리를 눌러 다시 그린다. 젤리 줄은 가로로 넘기는 줄이라 세로도 auto로 계산되어,
// 세로로 1px만 넘쳐도 공용 틀이 칸 대신 그 줄을 1px 굴리고 멈췄다. 줄 높이를 1px 줄인 장면도 함께 재어 칸이 굴러 젤리 단추가 제자리인지 본다(12-17 Fable 다시 검수 F1).
// 다리는 main.cjs의 synk:office-feature-action처럼 기능의 act로 가되,
// 잴 일의 답은 붙잡아 두었다가 놓는다. 붙잡은 동안(일하는 중)과 놓은 뒤(일이 끝난 뒤)에 누른 단추의 화면 위치, 칸의 스크롤 자리, 초점 자리를 잰다.
// 창 크기 둘(1440×900과 앱의 가장 작은 창 960×680)에서 새 기록으로 한 번씩 잰다. 칸이 넘치지 않아 아래로 굴릴 수 없는 크기도 있으니,
// 단추마다 적어도 한 크기에서는 굴려 둔 채 재야 통과다. 맡겨서 대화 칸이 닫히는 길은 초점이 갈 고른 줄을 보던 자리 위로 숨긴 채 맡겨,
// 닫힐 때 칸이 그 줄로 굴러가지 않는지 본다. 이것도 적어도 한 크기에서는 숨긴 채 재야 통과다.
// --captures=<폴더>를 주면 크기마다 일이 끝난 그 자리 그대로(맡기기 칸은 막 연 모습도, 방 칸 굴림은 홈페이지 칸 끝 단추를 불러온 모습으로,
// 대화 칸 셋은 막 연 모습과 두 번째 실패 뒤 모습으로, 내 부서에 넣기 칸은 젤리 줄이 1px 넘친 채 젤리를 누른 뒤 모습으로) <폴더>/후/1440|960/<화면>.png로 찍는다(검수 묶음 --캡처에 그대로 준다). 단추를 다시 데려오지 않으니 고치기 전 화면이 튄 모습이 남는다.
// --app-root=<폴더>를 주면 화면(renderer)을 그 폴더에서 싣는다. 고치기 전 판(git archive로 푼 desktop 폴더)과 견줄 때 쓴다.
// 결과는 「BUSY_FOCUS_QA <json>」 한 줄로 내고 통과 0, 실패 1로 끝난다.
// 잴 때마다 단추와 그 위 칸들의 화면 높이(chain)를 함께 적어, 단추가 움직였으면 어느 층에서 밀렸는지 바로 보이게 한다.
//   node desktop/tools/busy-focus-native-qa.cjs [--captures=<폴더>] [--app-root=<폴더>] [--sizes=960x680]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const PREFIX = 'synk-busy-focus-qa-', TAG = 'BUSY_FOCUS_QA ';
const CASES = ['competitorsSchedule', 'marketRun', 'ossAboutSave', 'ossPlanSendFail', 'homepageSourceAdd'];
const arg = name => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
// --sizes=960x680처럼 주면 그 크기만 잰다. 까닭을 좇는 잼이라 통과로 치지 않는다(통과는 두 크기를 모두 잰 때만이다)
const SIZES = (arg('sizes') || '1440x900,960x680').split(',');

if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE) {
  const {spawnSync} = require('node:child_process');
  const runs = [];
  for (const [i, size] of SIZES.entries()) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)), out = path.join(profile, 'result.json');
    const pass = ['captures', 'app-root'].filter(name => arg(name)).map(name => `--${name}=${path.resolve(arg(name))}`);
    let result;
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = spawnSync(require('electron'), [__filename, `--profile=${profile}`, `--size=${size}`, ...pass], {cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 400000});
      result = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {ok: false, error: 'NO_RESULT'};
      if (run.status !== 0) result = {...result, ok: false, status: run.status, signal: run.signal, stderr: run.stderr?.slice(-2500)};
    } finally { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); }
    runs.push({size, ...result});
  }
  // 단추마다 적어도 한 크기에서는 보던 자리를 아래로 굴려 둔 채 쟀어야, 맨 위로 튀는 흠을 잡을 수 있는 잼이다
  const scrolled = Object.fromEntries(CASES.map(c => [c, runs.filter(r => r.verdicts?.[c]?.scrolledFirst === true).map(r => r.size)]));
  const everyScrolled = CASES.every(c => scrolled[c].length > 0);
  // 맡겨서 칸이 닫히는 길도 적어도 한 크기에서는 고른 줄이 보던 자리 밖에 숨은 채 쟀어야 굴림을 잡을 수 있다
  const closeHidden = runs.filter(r => r.cases?.ossPlanSendOk?.hidePick?.hidden === true).map(r => r.size);
  const result = {ok: !arg('sizes') && runs.length === SIZES.length && runs.every(r => r.ok) && everyScrolled && closeHidden.length > 0, everyScrolled, scrolled, closeHidden, runs};
  process.stdout.write(TAG + JSON.stringify(result) + '\n');
  process.exitCode = result.ok ? 0 : 1;
} else {
  const {app, BrowserWindow, protocol, session, shell, ipcMain, Menu} = require('electron');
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
  async function until(test, ms = 8000) { const end = Date.now() + ms; for (;;) { if (await test()) return true; if (Date.now() > end) return false; await wait(60); } }

  // 이 시험은 원문을 열지 않는다. 그래도 무엇이 브라우저로 가려 하면 진짜 브라우저를 띄우지 않고 적는다. 바꾸지 못했으면 아무것도 누르지 않고 끝낸다
  const toBrowser = [];
  const recorder = async url => { toBrowser.push(String(url)); };
  try { shell.openExternal = recorder; } catch { /* 아래에서 다시 본다 */ }
  if (shell.openExternal !== recorder) { try { Object.defineProperty(shell, 'openExternal', {value: recorder, configurable: true, writable: true}); } catch { /* 아래에서 끝낸다 */ } }

  async function run() {
    if (shell.openExternal !== recorder) { check('shell.openExternal을 기록기로 바꿨다', false, 'SHELL_NOT_REPLACED'); return; }
    Menu.setApplicationMenu(null);
    const {createOfficeFeatures, createFeatureStore} = require('../src/office-features.cjs');
    const {createMarketDemand} = require('../src/office-feature-market-demand.cjs');
    const {extractProfile} = require('../src/bizplan-profile-extractor.cjs');
    const {preferences, nativeContentSecurityPolicy, externalDestination, allowedNavigation} = require('../src/security.cjs');
    const {createNativeContent} = require('../src/native-content.cjs');

    const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호', sessionGeneration: 1};
    // 디자인부(dev02)는 오픈소스 조사를 아직 한 번도 하지 않아 첫 화면(우리 일 칸과 「저장만」)이 선다
    const DEPTS = [{id: 'mkt01', name: '마케팅부'}, {id: 'plan01', name: '기획부'}, {id: 'dev01', name: '개발부', tool: 'claude'}, {id: 'dev02', name: '디자인부', tool: 'claude'}];
    const userData = path.join(profile, 'office');
    const store = createFeatureStore(userData), dir = (feature, dept) => store.dir(YUHO.synk_user_id, feature, dept);
    const put = (file, value) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };

    // 경쟁사: 등록한 가게 하나와 한 번 읽은 기록(source-open-native-qa.cjs와 같은 자료)
    const REF = '20261204T010000Z-00000000-0000-4000-8000-0000000000a1';
    put(path.join(dir('competitors', 'mkt01'), 'list.json'), {v: 1, weekly: {on: false, day: 1, hour: 9, since: 0},
      own: {name: '우리 가게', pages: [{id: 'op1', url: 'https://our-shop.example.kr/item', kind: 'product', label: '우리 상품'}]},
      rivals: [{id: 'r1', name: '꽃집A', pages: [{id: 'p1', url: 'https://shop-a.example.kr/item/1', kind: 'product', label: '장미 한 다발'},
        {id: 'p2', url: 'http://shop-b.example.kr/notice', kind: 'posts', label: '공지'}, {id: 'p3', url: 'https://moved.example.kr/item', kind: 'product', label: '튤립'}]}]});
    put(path.join(dir('competitors', 'mkt01'), 'reads', REF + '.json'), {readAt: '2026-12-04T01:00:00.000Z', counted: true,
      changes: [{owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000, quote: '장미 한 다발 28,000원'}, {owner: 'r1', page: 'p3', field: 'price', was: 1000, now: 900, quote: '튤립 900원'}],
      pages: [{owner: 'r1', page: 'p1', status: 'ok', baseline: true, fields: {price: {value: 28000}}, finalUrl: 'https://www.shop-a.example.kr/item/1'},
        {owner: 'r1', page: 'p3', status: 'ok', baseline: true, fields: {price: {value: 900}}, finalUrl: 'https://moved.example.kr/item'}]});

    // 시장 수요: 세계은행 지표 페이지 하나와 다른 곳의 통계 페이지 하나에서 읽은 조사 한 번. 「지금 조사」도 같은 가짜 읽기로 돈다(망에 나가지 않는다)
    const WB = 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=KR';
    const reading = (seriesId, kind, year, value, unit, metricId) => ({seriesId, ...(metricId ? {metricId} : {}), kind, year, value, unit});
    const answer = ({country}) => ({country, pages: [
      {country, access: 'public', sourceUrl: WB, observations: [reading('past', 'demand', 2024, 100, 'households', 'buying-households'), reading('buyers', 'demand', 2025, 120, 'households', 'buying-households')]},
      {country, access: 'public', sourceUrl: 'https://statistics.example/sales', observations: [reading('size', 'marketSize', 2025, 100, 'USD')]},
    ], estimates: [{seriesId: 'change', kind: 'growthRate', operation: 'growth', inputs: ['past', 'buyers']}]});
    const survey = await createMarketDemand({root: path.join(dir('market-demand', 'plan01'), 'surveys'), readCountry: async brief => answer(brief), now: () => Date.UTC(2026, 11, 3)})
      .run({member: YUHO.synk_user_id, current: () => true, profile: extractProfile('업종: 교육 서비스\n대상 고객: 직장인'), selectedCountries: ['한국']});

    // 오픈소스(개발부): 결과 한 번(GitHub 카드와 허깅페이스 카드). 맡겨서 칸이 닫히는 길에서 고른 줄(맨 위 카드)을 보던 자리 위로 숨길 수 있게
    // 카드를 여럿 두어 목록을 길게 한다
    const OSS_READ = '20261204T020000Z-00000000-0000-4000-8000-0000000000b1';
    const MORE = ['mina/subtitle-kit', 'noa/clip-cutter', 'sora/thumb-maker', 'jun/voice-trim', 'hana/scene-split', 'ria/caption-sync'];
    const card = (id, name, url) => ({id, name, url, source: id.startsWith('gh:') ? 'github' : 'huggingface', where: '영상 자막 작업', how: '명령 한 줄로 자막을 붙입니다.', gain: '편집 시간이 줄어듭니다', effort: '하', risks: ['설치'],
      quote: 'This skill gives agents FFmpeg tools to cut and caption videos', license: {name: 'MIT', label: '상업 이용 됨', says: 'MIT'}, numbers: {stars: 2000, weekStars: 300, pushed: '2026-11-30', ageDays: 300}, heavyGb: null, owner: 'ok', plan: 'ok'});
    put(path.join(dir('oss', 'dev01'), 'reads', OSS_READ + '.json'), {id: OSS_READ, at: Date.UTC(2026, 11, 4), status: 'ok', level: 2, providers: ['claude'], summary: '', collected: {}, filtered: [], hot: [],
      fit: [card('gh:kaji/ffmpeg-skill', 'kaji/ffmpeg-skill', 'https://github.com/kaji/ffmpeg-skill'), card('hf:space:lab/voice-demo', 'lab/voice-demo', 'https://huggingface.co/spaces/lab/voice-demo'),
        ...MORE.map(name => card('gh:' + name, name, 'https://github.com/' + name))], dropped: []});

    // 홈페이지 제작: 사업계획서 한 장(목적 화면이 서게)
    const planDir = dir('bizplan', 'plan01'), planFile = path.join(userData, 'plan.md'), PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '차별점: 1:1 맞춤 코칭', '상품: 온라인 강의'];
    fs.mkdirSync(path.join(planDir, 'reads'), {recursive: true});
    fs.writeFileSync(planFile, PLAN.join('\n'));
    const st = fs.statSync(planFile), planRead = '20261203T000000Z-00000000-0000-4000-8000-000000000001';
    put(path.join(planDir, 'list.json'), {plan: {path: planFile, outline: []}, data: [], criteria: {mode: 'default', text: ''}});
    put(path.join(planDir, 'reads', planRead + '.json'), {id: planRead, at: 1, status: 'ok', provider: 'claude', plan: {name: 'plan.md', kind: 'md', path: planFile, stat: {size: st.size, mtimeMs: Math.round(st.mtimeMs)}}, data: [],
      paragraphs: PLAN.map(text => ({text, level: null, toc: false, inTable: false})), sections: [], items: [], notes: []});

    const features = createOfficeFeatures({userData, departments: async () => DEPTS,
      // 계획 맡기기(오픈소스 plan)는 업무 맡기기(submit)로 간다. 이 시험은 업무를 실제로 띄우지 않고 받았다고만 답한다
      tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => ({ok: true, id: spec.id}), submit: (_a, spec) => ({ok: true, id: spec.id})},
      readCountry: async brief => answer(brief),
      openNotice: async () => ({ok: false, code: 'QA_NO_OPEN'})});
    check('다섯 칸의 기록을 준비했다(경쟁사 읽기, 시장 수요 조사, 오픈소스 결과, 사업계획서)', Number.isSafeInteger(survey?.snapshot?.revision), {revision: survey?.snapshot?.revision});

    // main.cjs의 synk:office-feature-snapshot · synk:office-feature-action과 같은 꼴. 잴 일(hold)의 답은 놓을 때까지 붙잡는다.
    // 놓을 때 답을 주면 본체에 보내지 않고 그 답(실패)을 돌려준다
    const sent = [];
    let hold = null;
    ipcMain.handle('synk:auth-key', () => null);
    ipcMain.handle('synk:office-feature-snapshot', (_event, feature, departmentId) => features.snapshot(YUHO, {feature, departmentId}));
    ipcMain.handle('synk:office-feature-action', async (_event, feature, departmentId, action, args) => {
      const note = {feature, departmentId, action};
      sent.push(note);
      const h = hold && hold.feature === feature && hold.action === action ? hold : null;
      if (h) { hold = null; const reply = await new Promise(resolve => { h.release = resolve; }); if (reply) { note.reply = reply.code; return reply; } }
      const res = await features.act(YUHO, {feature, departmentId, action, args}, () => true);
      note.reply = res?.ok === false ? res.code || 'FAIL' : 'ok';
      return res;
    });

    // 앱 창(index.html)의 스타일시트를 같은 차례로 싣는다. 기능 칸은 사무실 방(.room-office) 자리에 앱처럼 하나씩만 보인다
    const CSS = [...fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8').matchAll(/<link rel="stylesheet" href="\.\/([\w.-]+\.css)">/g)].map(m => m[1]);
    // 직원 규칙(qa-er)과 자동 답장(qa-ar)은 앱의 [data-off-rules] · [data-off-reply] 칸과 같은 표식을 단다(자동 답장 CSS가 그 표식으로 칸을 고른다)
    const HOSTS = [['qa-cmp', 'fx-host'], ['qa-mkt', 'fx-host'], ['qa-oss', ''], ['qa-oss2', ''], ['qa-hp', 'fx-host'], ['qa-er', 'fx-host', 'data-off-rules'], ['qa-ar', 'fx-host', 'data-off-reply']];
    const PAGE = '<!doctype html><html lang="ko" data-theme="night"><head><meta charset="utf-8"><title>QA</title>'
      + CSS.map(f => `<link rel="stylesheet" href="./${f}">`).join('')
      + '<style>#qa-stage{position:absolute;top:96px;bottom:22px;left:48px;right:48px}</style></head><body>'
      + '<div id="portal-entry"><div id="qa-stage" class="room-office">'
      + HOSTS.map(([id, cls, attr]) => `<div class="biz-host oss-host${cls ? ' ' + cls : ''}" id="${id}"${attr ? ' ' + attr : ''} hidden></div>`).join('') + '</div>'
      // 커뮤니티 방은 사무실 방 밖에서 앱 위에 서는 검정 방이다(orb-face-view.mjs의 #orb-community와 같은 꼴). 잴 글 둘(지우기, 채택)을 따로 띄운다
      + ['qa-cm', 'qa-cm2', 'qa-cm3'].map(id => `<section class="room-community oss-host fx-host" id="${id}" data-room="solio-community" aria-label="솔리오 커뮤니티" hidden></section>`).join('')
      + '</div></body></html>';
    const ses = session.fromPartition('busy-focus-qa-main'), native = createNativeContent({appRoot});
    ses.protocol.handle('synk-desktop', request => new URL(request.url).pathname === '/busy-focus-qa.html'
      ? new Response(PAGE, {headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': nativeContentSecurityPolicy()}})
      : native(request));
    const {partition: _none, ...safe} = preferences(path.join(root, 'src/preload.cjs'));
    const win = new BrowserWindow({width: W0, height: H0, useContentSize: true, show: false, backgroundColor: '#000000', webPreferences: {...safe, session: ses, backgroundThrottling: false}});
    // main.cjs 창의 바깥 주소 처리와 같은 꼴(이 시험에서는 아무것도 열리지 않아야 한다)
    const ENTRY = 'synk-desktop://platform/index.html', asked = [];
    const external = url => { asked.push(url); const destination = externalDestination(url, ENTRY, 'platform', 'release'); if (destination) shell.openExternal(destination).catch(() => {}); };
    win.webContents.setWindowOpenHandler(({url}) => { external(url); return {action: 'deny'}; });
    win.webContents.on('will-navigate', (event, url) => { if (!allowedNavigation(url, ENTRY, 'platform')) { event.preventDefault(); external(url); } });
    const errors = [];
    win.webContents.on('console-message', (...a) => { const d = a[0]; const level = d?.level ?? a[1], text = d?.message ?? a[2]; if (level === 'error' || level === 3) errors.push(String(text).slice(0, 300)); });
    await win.loadURL('synk-desktop://platform/busy-focus-qa.html');
    const js = code => win.webContents.executeJavaScript(code, true);

    check('실제 샌드박스 창에 실제 preload의 사무실 다리가 서고 Node는 없다',
      JSON.stringify(await js('({snap:typeof window.synkDesktop?.office?.featureSnapshot,act:typeof window.synkDesktop?.office?.featureAction,node:typeof require})')) === JSON.stringify({snap: 'function', act: 'function', node: 'undefined'}),
      await js('Object.keys(window.synkDesktop||{}).length'));

    // 방 다섯 칸을 사무실처럼 잇는다(office-room.mjs와 orb-face-view.mjs의 짝)
    await js(`(async()=>{const m=await Promise.all([import('./office-competitors-room.mjs'),import('./office-competitors-view.mjs'),import('./office-market-demand-room.mjs'),import('./office-market-demand-view.mjs'),
        import('./office-oss-room.mjs'),import('./office-oss-view.mjs'),import('./office-homepage-room.mjs'),import('./office-homepage-view.mjs')]);
      const api=window.synkDesktop.office, depts=${JSON.stringify(DEPTS)};
      const mount=(id,makeRoom,makeView,dept,name,extra={})=>{const host=document.getElementById(id);let view=null;
        const room=makeRoom({api,changed:()=>{if(view)view.render(room.scene(null,{deptName:name}));},...extra});view=makeView(host,p=>room.handle(p));room.open(dept);return room;};
      window.qa={cmp:mount('qa-cmp',m[0].createCompetitorsRoom,m[1].createCompetitorsView,'mkt01','마케팅부'),
        mkt:mount('qa-mkt',m[2].createMarketDemandRoom,m[3].createMarketDemandView,'plan01','기획부'),
        oss:mount('qa-oss',m[4].createOssRoom,m[5].createOssView,'dev01','개발부'),
        oss2:mount('qa-oss2',m[4].createOssRoom,m[5].createOssView,'dev02','디자인부'),
        hp:mount('qa-hp',m[6].createHomepageRoom,m[7].createHomepageView,'dev01','개발부',{departments:()=>depts})};
      // 잴 것: 단추의 화면 위치, 칸(.biz-host)의 스크롤 자리, 초점 자리(짧은 이름), 초점이 칸 안에 있는가.
      // 대화 칸 안의 단추는 칸 아래 끝에서 단추까지의 거리(fromBottom)도 잰다. 가운데 맞춘 칸은 글 한 줄이 늘면 그 반만큼 내려가기 때문이다
      window.qaChain=(el,host)=>{const out=[];for(let n=el;n;n=n.parentElement)out.push(n.localName+(n.id?'#'+n.id:n.classList[0]?'.'+n.classList[0]:'')+':'+Math.round(n.getBoundingClientRect().top)+(n.scrollTop?'^'+Math.round(n.scrollTop):''));return out;};
      // 손님의 휠처럼 단추를 품은 기능 칸만 굴려 단추를 칸 가운데쯤에 둔다. 방 칸(overflow hidden)은 0으로 둔다.
      // 대화 칸(aria-modal) 안의 단추는 칸이 화면에 붙박여 있어 굴리지 않고 그대로 누른다(뒤 칸의 스크롤 자리를 바꾸지 않는다)
      window.qaBring=el=>{const host=el.closest('.biz-host'),stage=document.getElementById('qa-stage');stage.scrollTop=0;if(el.closest('[aria-modal="true"]'))return true;const r=el.getBoundingClientRect(),h=host.getBoundingClientRect();host.scrollTop+=r.top+r.height/2-(h.top+host.clientHeight/2);stage.scrollTop=0;return true;};
      window.qaMeasure=(sel,hostId)=>{const host=document.getElementById(hostId),el=document.querySelector(sel),a=document.activeElement;
        const name=!a||a===document.body?'body':(a.dataset&&(a.dataset.fxHead!=null||a.dataset.ossHead!=null))?'제목':(a.dataset&&(a.dataset.fxAct||a.dataset.ossAct))||(a.id?'#'+a.id:(a.dataset&&(a.dataset.fxF||a.dataset.ossF))||a.localName);
        const box=el&&el.closest('[aria-modal="true"]'),r=el?el.getBoundingClientRect():null;
        return {el:!!el,off:el?!!el.disabled:null,top:r?Math.round(r.top):null,fromBottom:box&&r?Math.round(box.getBoundingClientRect().bottom-r.top):null,
          scroll:Math.round(host.scrollTop),room:Math.round(host.scrollHeight-host.clientHeight),focus:!!el&&a===el,at:name,inside:!!a&&host.contains(a),outer:Math.round(document.getElementById('qa-stage').scrollTop),chain:el?qaChain(el,host):null};};
      return true;})()`);
    const drawn = await until(() => js(`!!document.querySelector('#qa-cmp [data-fx-act="cmp-settings"]')&&!!document.querySelector('#qa-mkt [data-fx-act="mkt-run"]')
      &&!!document.querySelector('#qa-oss [data-oss-act="oss-plan-open"]')&&!!document.querySelector('#qa-oss2 [data-oss-act="oss-about-save"]')&&!!document.querySelector('#qa-hp [data-fx-act="hp-source-add"]')`), 12000);
    check('다섯 칸이 실제 다리로 기록을 읽어 잴 단추를 그렸다', drawn, drawn ? undefined : (await js("document.getElementById('qa-stage').textContent")).slice(0, 1500));

    // 앱처럼 기능 칸 하나만 보인다
    // 커뮤니티 방(방 밖의 검정 방)도 함께 숨기고 드러낸다
    const show = id => js(`(()=>{for(const h of document.querySelectorAll('#qa-stage > .biz-host,#portal-entry > .room-community'))h.hidden=h.id!==${JSON.stringify(id)};document.getElementById('qa-stage').scrollTop=0;return true;})()`);
    const measure = (selector, hostId) => js(`qaMeasure(${JSON.stringify(selector)},${JSON.stringify(hostId)})`);
    // 칸만 굴려 단추를 가운데쯤에 두고, 손 밑에 있는지 본 뒤 초점을 두고 Enter(source-open-native-qa와 같은 누름). 누르기 전의 위치와 스크롤 자리를 함께 적는다
    async function press(selector, hostId) {
      const at = await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return {found:false};qaBring(el);const r=el.getBoundingClientRect();
        const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!(top===el||el.contains(top)))return {found:true,under:false};el.focus();
        const host=document.getElementById(${JSON.stringify(hostId)});return {found:true,under:document.activeElement===el,off:!!el.disabled,top:Math.round(r.top),scroll:Math.round(host.scrollTop),outer:Math.round(document.getElementById('qa-stage').scrollTop),chain:qaChain(el,host)};})()`);
      if (!at.under || at.off) return at;
      win.webContents.sendInputEvent({type: 'keyDown', keyCode: 'Return'});
      win.webContents.sendInputEvent({type: 'char', keyCode: '\r'});
      win.webContents.sendInputEvent({type: 'keyUp', keyCode: 'Return'});
      await wait(250);
      return at;
    }
    // 일이 끝난 그 자리를 이 크기 그대로 찍는다. 창 크기를 바꾸거나 단추를 다시 데려오지 않아, 고치기 전 화면이 맨 위로 튄 모습도
    // 그대로 남는다(Fable F2). 숨은 창이라 한 번 그리게 한 뒤 찍는다(source-open-native-qa와 같은 길)
    // 커뮤니티 방은 드러날 때마다 0.24초 동안 서서히 나타난다(solio-cm-in). 숨은 창에서는 그 도중이 찍혀 거의 검은 그림이 남을 수 있어
    // (12-17 Fable 다시 F2, 1440 채택 칸이 밝기 최대 9/255로 찍혔다) 끝이 있는 움직임은 끝낸 뒤 찍는다. 끝없이 도는 숨쉬기 표시는 그대로 둔다.
    // 그래도 가장 밝은 점이 바닥(48/255 아래)이면 잠시 뒤 다시 찍고, 세 번 모두 어두우면 거의 검은 그림으로 적어 판정에서 떨어뜨린다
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

    /* 한 단추를 잰다. 보던 자리를 아래로 굴려 둔 채 누르고, 그 일의 답을 붙잡은 동안(during)과 놓은 뒤(done)를 잰다.
       fail이면 놓을 때 실패 답을 돌려준다(대화 칸이 그대로 남는 길) */
    async function busy({feature, action, selector, hostId, fail = false}) {
      const h = hold = {feature, action, release: null};
      const at = await press(selector, hostId);
      // 누른 그 순간(답을 붙잡기 전)의 잼. 대화 칸 안 단추의 칸 아래 끝 거리가 여기 있다
      const pressed = at.under === true ? await measure(selector, hostId) : null;
      const arrived = at.under === true && !at.off && await until(() => typeof h.release === 'function', 6000);
      // 잠긴 화면이 한 번 그려진 뒤에 잰다
      if (arrived) await wait(200);
      const during = arrived ? await measure(selector, hostId) : null;
      if (typeof h.release === 'function') h.release(fail ? {ok: false, code: 'QA_HELD_FAIL'} : null); else hold = null;
      const settled = arrived && await until(() => js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});return !!el&&!el.disabled&&document.activeElement===el;})()`), 6000);
      await wait(200);
      const done = await measure(selector, hostId);
      return {at, pressed, arrived, during, settled, done};
    }
    const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 2;
    /* 판정: 일하는 동안 초점은 칸 안의 맡길 자리(parkAt)에 있고, 일이 끝나면 초점이 그 단추다. 단추는 누를 때의 화면 높이에서 2px 안이다
       (위에 줄이 늘면 칸을 그만큼 굴려 단추를 제자리에 두므로 스크롤 자리는 달라질 수 있다). 일하는 동안 단추가 화면에서 빠지면(지금 조사)
       스크롤 자리가 내용이 줄어 저절로 당겨진 만큼보다 더 올라가지 않았는지로 본다. 대화 칸 안의 단추도 화면 높이가 2px 안이어야 하고
       뒤 칸의 스크롤 자리도 그대로여야 한다. 칸이 가운데 맞춤이라 실패 글 한 줄이 새로 생기면 칸이 커지며 단추가 그 반(15px)만큼 내려갔다.
       칸 안의 결과 글 자리는 비어 있어도 한 줄을 지킨다(12-17). 칸 아래 끝에서의 거리(fromBottom)는 까닭을 좇는 잼으로만 남긴다.
       방 칸은 누를 때부터 끝날 때까지 0이다(outerStill).
       scrolledFirst(누르기 전에 칸이 아래로 굴러 있었는가)는 크기마다 적고, 두 크기를 모아 단추마다 한 번 이상이어야 한다 */
    const judge = (r, parkAt) => {
      const still = x => near(x.top, r.at.top) && (x.fromBottom == null || near(x.scroll, r.at.scroll));
      return {
        scrolledFirst: Number(r.at?.scroll) > 0,
        duringPark: !!r.during && r.during.inside === true && parkAt.includes(r.during.at),
        duringStill: !!r.during && (r.during.el ? still(r.during) : near(r.during.scroll, Math.min(r.at.scroll, r.during.room))),
        doneFocus: r.settled === true && r.done?.focus === true,
        doneStill: !!r.done && still(r.done),
        outerStill: [r.at, r.during, r.done].every(x => x && x.outer === 0)};
    };
    const passed = j => Object.entries(j).every(([k, v]) => k === 'scrolledFirst' || v === true);
    const cases = {};

    // ① 경쟁사 설정의 「이 때로 저장」: 저장하는 동안 잠긴다
    await show('qa-cmp');
    const s1 = await press('#qa-cmp [data-fx-act="cmp-settings"]', 'qa-cmp');
    const settingsOpen = s1.under === true && await until(() => js(`!!document.querySelector('#qa-cmp [data-fx-act="cmp-schedule-save"]')`), 4000);
    cases.competitorsSchedule = settingsOpen ? await busy({feature: 'competitors', action: 'schedule', selector: '#qa-cmp [data-fx-act="cmp-schedule-save"]', hostId: 'qa-cmp'}) : {settingsOpen, s1};
    await shot('competitors-schedule-save');

    // ② 시장 수요 「지금 조사」: 조사하는 동안 화면에서 빠졌다가 조사가 끝나면 다시 선다. 조사할 나라(한국)가 골라져 있어야 누를 수 있다
    await show('qa-mkt');
    const krPicked = await js(`(async()=>{const b=document.querySelector('#qa-mkt [data-fx-act="mkt-country"][data-fx-arg="KR"]');if(!b)return false;
      if(b.getAttribute('aria-pressed')!=='true')b.click();for(let i=0;i<60;i++){const r=document.querySelector('#qa-mkt [data-fx-act="mkt-run"]');if(r&&!r.disabled)return true;await new Promise(f=>setTimeout(f,50));}return false;})()`);
    cases.marketRun = krPicked ? await busy({feature: 'market-demand', action: 'run', selector: '#qa-mkt [data-fx-act="mkt-run"]', hostId: 'qa-mkt'})
      : {krPicked, scene: await js(`(()=>{const s=qa.mkt.scene(null,{});return {stage:s.stage,ready:s.ready,plan:s.plan&&s.plan.ready,picked:s.picked,canRun:s.canRun};})()`)};
    await shot('market-demand-run');

    // ③ 오픈소스 첫 화면 「저장만」(디자인부): 우리 일을 적고 저장하는 동안 잠긴다
    await show('qa-oss2');
    await js(`(()=>{const v={'about-work':'온라인 꽃집','about-make':'꽃다발 상품 사진','about-tools':'포토샵'};for(const [k,x] of Object.entries(v)){const n=document.querySelector('#qa-oss2 [data-oss-f="'+k+'"]');if(n){n.value=x;n.dispatchEvent(new Event('input',{bubbles:true}));}}return true;})()`);
    cases.ossAboutSave = await busy({feature: 'oss', action: 'about-save', selector: '#qa-oss2 [data-oss-act="oss-about-save"]', hostId: 'qa-oss2'});
    await shot('oss-about-save');

    // ④ 오픈소스 맡기기 칸 「맡기기」(개발부): 맡기는 동안 잠기고 뒤 화면은 inert다. 한 번은 실패 답으로 칸이 남는 길을, 한 번은 맡겨서 칸이 닫히는 길을 본다
    await show('qa-oss');
    const o1 = await press('#qa-oss [data-oss-act="oss-plan-open"]', 'qa-oss');
    const dialogOpen = o1.under === true && await until(() => js(`!!document.querySelector('#qa-oss .oss-dlg')`), 4000);
    // 막 연 칸(결과 글 없음)도 찍는다. 비어 있어도 한 줄을 지킨 결과 글 자리가 어떻게 보이는지 견준다(12-17)
    await shot('oss-plan-dialog-open');
    cases.ossPlanSendFail = dialogOpen ? await busy({feature: 'oss', action: 'plan', selector: '#qa-oss [data-oss-act="oss-plan-send"]', hostId: 'qa-oss', fail: true}) : {dialogOpen, o1};
    await shot('oss-plan-dialog');
    // 맡겨서 칸이 닫히는 길: 그 카드의 맡기기 단추가 사라지므로 초점은 고른 줄로 간다. 손님이 칸 뒤의 기능 칸을 굴려 둔 것처럼
    // 고른 줄이 보던 자리 위로 숨게 굴린 뒤 맡긴다. 칸이 닫혀도 보던 자리(스크롤)는 그대로여야 한다(카본 A3)
    const hidePick = dialogOpen ? await js(`(()=>{const host=document.getElementById('qa-oss'),item=host.querySelector('.oss-item[aria-current="true"]');if(!item)return {item:false};
      const h=host.getBoundingClientRect();host.scrollTop+=item.getBoundingClientRect().bottom-h.top+8;
      return {item:true,hidden:item.getBoundingClientRect().bottom<=host.getBoundingClientRect().top,scroll:Math.round(host.scrollTop),room:Math.round(host.scrollHeight-host.clientHeight)};})()`) : null;
    const o2 = dialogOpen ? await press('#qa-oss [data-oss-act="oss-plan-send"]', 'qa-oss') : null;
    const closed = !!o2 && o2.under === true && await until(() => js(`!document.querySelector('#qa-oss .oss-dlg')`), 6000);
    await wait(200);
    const afterClose = await measure('#qa-oss .oss-item[aria-current="true"]', 'qa-oss');
    cases.ossPlanSendOk = {hidePick, o2, closed, afterClose};

    // ⑤ 홈페이지 제작 「참고 사이트 넣기」: 넣는 동안 잠기고 주소 칸은 읽기만 된다
    await show('qa-hp');
    await js(`(()=>{const n=document.querySelector('#qa-hp [data-fx-f="hp-url"]');n.value='https://linear.app';n.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    cases.homepageSourceAdd = await busy({feature: 'homepage', action: 'source-add', selector: '#qa-hp [data-fx-act="hp-source-add"]', hostId: 'qa-hp'});
    await shot('homepage-source-add');

    // ⑥ 대화 칸 셋(12-17 Fable F1). 칸을 띄우는 방들은 그릴 때마다 제 칸을 드러내므로(office-feature-kit의 render) 앞의 다섯 잼을 마친 뒤에 띄운다.
    //    실제 다리 대신 가짜 다리(qaFake)를 쓴다. 이름마다 답을 정해 두고, qaFake.hold에 이름을 걸면 그 이름의 다음 부름은 놓을 때까지 기다린다
    //    (일하는 동안을 잰다). 칸의 모양만 재므로 서버와 본체에는 아무것도 가지 않는다. 자동 답장 방은 예약 시계를 쓰지 않게 한다
    const {COMMUNITY_ACTIONS} = require('../src/solio-community.cjs');
    await js(`(async()=>{const m=await Promise.all([import('./office-employee-rules-room.mjs'),import('./office-employee-rules-view.mjs'),import('./solio-community-room.mjs'),import('./solio-community-view.mjs'),
        import('./office-auto-reply-room.mjs'),import('./office-auto-reply-view.mjs')]);
      const F=window.qaFake={hold:null,held:null,answers:{},calls:[]};
      const answer=(name,input)=>{F.calls.push(name);const a=F.answers[name],v=typeof a==='function'?a(input):a;
        if(F.hold===name){F.hold=null;return new Promise(r=>{F.held={name,release:()=>r(v)};});}return Promise.resolve(v);};
      const mount=(id,make,makeView,scene)=>{let view=null;const r=make(()=>{if(view)view.render(scene(r));});
        view=makeView(document.getElementById(id),p=>{void Promise.resolve(r.handle(p)).then(()=>view.render(scene(r)));});return r;};
      const now=new Date().toISOString();
      const RULES={ok:true,department:{id:'dev01',name:'개발부',tool:'claude',role:'손님 문의에 답합니다.',prohibitions:['할인을 약속하지 않는다'],kind:'folder',folderName:'shop'},
        globalRules:{reportStyle:'brief',permissionMode:'confirm',chosen:true,guidanceLines:[]},effectiveOrder:[],
        markdownFiles:[{fileName:'CLAUDE.md',exists:true,readable:true,content:'# 손님 응대 규칙\\n손님에게는 존댓말로 답한다.\\n할인과 환불은 약속하지 않고 담당자에게 넘긴다.\\n',sha256:'a'.repeat(64),bytes:120,updatedAt:1,symlinkBlocked:false,tooLarge:false},
          {fileName:'AGENTS.md',exists:false,readable:false,content:null,sha256:null,bytes:0,updatedAt:null,symlinkBlocked:false,tooLarge:false}],folderState:'ok'};
      const er=mount('qa-er',changed=>m[0].createEmployeeRulesRoom({api:{snapshot:async()=>RULES,saveDepartmentRules:async()=>({ok:true}),saveMarkdown:async()=>({ok:true})},
        community:{createPost:input=>answer('createPost',input)},openCommunity:()=>true,changed,departmentName:()=>'개발부'}),m[1].createEmployeeRulesView,r=>r.scene());
      er.open('dev01');
      const COMMENT=(id,postId,body,name,badge)=>({id,postId,body,authorName:name,isAuthor:false,accepted:false,authorBadge:badge,reactionCount:0,myReacted:false,createdAt:now});
      const POST=id=>({ok:true,signedIn:true,post:{id,boardSlug:'rules',boardName:'규칙과 지시문 공유',state:'visible',deletedPlaceholder:false,title:'리뷰 답글 규칙',body:'손님이라고 부르고 할인은 약속하지 않습니다.',
        authorName:'나',isAuthor:true,reactionCount:0,commentCount:1,acceptedCommentId:null,myReacted:false,createdAt:now,editedAt:null,meta:null},comments:[COMMENT('c1',id,'잘 맞습니다','원장',null)]});
      const BOUNTY=id=>({ok:true,signedIn:true,post:{id,boardSlug:'qna',boardName:'질문과 답변',state:'visible',deletedPlaceholder:false,title:'자동 답장 권한 오류',body:'메일함을 연결한 뒤 권한 오류가 계속 뜹니다.',
        authorName:'나',isAuthor:true,reactionCount:0,commentCount:2,acceptedCommentId:null,myReacted:false,createdAt:now,editedAt:null,meta:null,
        bounty:{id:'b1',amount:100,status:'open',expiresAt:null,winnerCommentId:null,winnerUserId:null,reviewRequestedAt:null},diagnostic:null},
        comments:[COMMENT('c1',id,'메일함을 다시 연결해 보세요','멘토','mentor'),COMMENT('c2',id,'운영팀입니다. 연결을 확인해 드릴게요','운영','admin')]});
      Object.assign(F.answers,{readFeed:{ok:true,signedIn:true,boards:[],posts:[],page:1,pageSize:20,hasMore:false,viewer:{signedIn:true}},
        readPost:id=>(String(id)==='qa-bounty'?BOUNTY:POST)(String(id)),myPosts:{ok:true,posts:[],page:1,pageSize:20,hasMore:false},listDiagnostics:{ok:true,items:[]},
        wallet:{ok:true,wallet:{available:200,escrowed:100,buckets:{},lifetimeEarned:0,lifetimeSpent:0,welcomeGrantedAt:now,frozen:false},ledger:[]}});
      const cmApi=Object.fromEntries(${JSON.stringify([...COMMUNITY_ACTIONS, 'diagnoseLocal', 'prepareConsent'])}.map(n=>[n,input=>answer(n,input)]));
      const rooms={};
      for(const [id,postId] of [['qa-cm','qa-post'],['qa-cm2','qa-bounty']]){rooms[id]=mount(id,changed=>m[2].createSolioCommunityRoom({api:cmApi,changed,copy:async()=>true}),m[3].createSolioCommunityView,r=>r.scene());rooms[id].open({postId});}
      // 커뮤니티 공유 칸(Fable 다시 F1)은 방의 진단서 흐름 대신 화면 모듈에 장면을 손으로 지어 그린다(검수의 공유 칸 실험과 같은 길). 바탕 장면은 qa-cm 방의 것이다
      const LONG=n=>Array.from({length:n},(_,i)=>'자동 답장을 켠 뒤 메일함 권한 오류가 계속 뜹니다. 줄 '+(i+1)).join('\\n');
      const pubView=m[3].createSolioCommunityView(document.getElementById('qa-cm3'),()=>{},document);
      window.qaPub={render:extra=>pubView.render({...rooms['qa-cm'].scene(),busy:extra.busy||'',modal:{kind:'publish',title:'커뮤니티에 공유하기',modalId:'d1',target:'d1',
        postTitle:'자동 답장 권한 오류',body:LONG(4),canInclude:true,includeReply:true,notShareable:false,canPreview:true,
        preview:{title:'자동 답장 권한 오류',body:LONG(3),masked:true,rows:[['기능','자동 답장'],['증상','메일함을 연결한 뒤 권한 오류가 계속 뜹니다'],['해 본 것',['다시 연결','앱 다시 시작']]],replyBody:LONG(3)},
        agreeText:'위 내용이 커뮤니티에 공개되는 것에 동의합니다.',agree:true,canSend:true,error:null,...extra.modal}})};
      // 내 부서에 넣기 칸(12-17 Fable 다시 검수 F1)도 같은 길로 장면을 지어 그린다. 금지 사항 스무 줄(최대)이라 적용 뒤 모습이 길어 칸 안에서 내려 본다
      window.qaImp={render:extra=>pubView.render({...rooms['qa-cm'].scene(),busy:'',modal:{kind:'import',modalId:'i1',title:'내 부서에 규칙 넣기',target:'post:qa-post',postTitle:'리뷰 답글 규칙',
        departments:[['개발부','dev01'],['운영부','oper01']],deptId:'dev01',deptsLoading:false,deptsError:'',noDepts:false,
        targets:[['부서 역할과 금지 사항','role'],['CLAUDE.md','CLAUDE.md'],['AGENTS.md','AGENTS.md']],into:'role',modes:[['기존 내용 뒤에 덧붙이기','append'],['이 내용으로 바꾸기','replace']],mode:'append',
        loading:false,snapLoading:false,snapError:'',hasExisting:true,replaceWarn:false,emptyNote:false,hadMask:false,plan:{ok:true,code:'',text:''},
        preview:{kind:'role',summary:'부서 역할 480 / 1,000자, 금지 사항 20 / 20건',role:LONG(8),bans:Array.from({length:20},(_,i)=>'손님에게 할인이나 환불을 먼저 약속하지 않는다 '+(i+1)),added:18,skipped:2},
        canApply:true,busy:false,conflict:false,error:'',done:null,...extra}})};
      const items=Array.from({length:16},(_,i)=>({id:'m'+i,status:i%4===0?'긴급':i%3===0?'직접 처리':'답장 필요',subject:'주문 문의 '+(i+1)+': 다음 주 납품 일정과 수량 조정',reason:'납품 일정을 확인한 뒤 회신'}));
      const AR={ok:true,list:{mail:{rules:[]},sns:{rules:[]}},drafts:[],brief:{only:true,on:true,connected:true,providers:[{id:'gmail',address:'shop@example.test',configured:true,connected:true}],
        report:{at:Date.now(),received:16,sent:0,items,originals:{read:16,total:16},followups:[{id:'f1',done:false,kind:'직접 처리',subject:'계약서 서명'}]}}};
      mount('qa-ar',changed=>m[4].createAutoReplyRoom({api:{featureSnapshot:async()=>AR,featureAction:async()=>({ok:true}),connectMail:async()=>({ok:true}),disconnectMail:async()=>({ok:true})},
        changed,setTimer:()=>0,clearTimer:()=>{}}),m[5].createAutoReplyView,r=>r.scene(null,{deptName:'운영부'})).open('oper01');
      return true;})()`);
    const drawn2 = await until(() => js(`!!document.querySelector('#qa-er [data-er-share]')&&!!document.querySelector('#qa-cm [data-fx-act="cm-delete"]')
      &&!!document.querySelector('#qa-cm2 [data-fx-act="cm-accept"]')&&!!document.querySelector('#qa-ar .ar-client')`), 12000);
    await wait(300);
    check('대화 칸 셋과 자동 답장 칸이 가짜 다리로 잴 단추를 그렸다', drawn2, drawn2 ? undefined
      : await js(`({er:document.getElementById('qa-er').textContent.slice(0,400),cm:document.getElementById('qa-cm').textContent.slice(0,400),cm2:document.getElementById('qa-cm2').textContent.slice(0,400),ar:document.getElementById('qa-ar').innerHTML.slice(0,600)})`));

    /* 대화 칸 안의 단추를 실패 답으로 rounds번(기본 두 번) 누른다. 처음에는 실패 글이 새로 서고, 두 번째에는 일하는 동안 앞의 글이 지워지거나
       남은 채로 다시 선다. 누를 때(at), 일하는 동안(during), 실패 글이 선 뒤(done) 단추의 화면 높이를 잰다. fault는 실패 글 상자를 고르는 표식이다 */
    async function dialogFail({name, code, selector, hostId, fault, rounds = 2}) {
      const out = [];
      for (let i = 0; i < rounds; i++) {
        await js(`(()=>{qaFake.hold=${JSON.stringify(name)};qaFake.held=null;qaFake.answers[${JSON.stringify(name)}]={ok:false,code:${JSON.stringify(code)}};return true;})()`);
        const at = await press(selector, hostId);
        const arrived = at.under === true && !at.off && await until(() => js('!!qaFake.held'), 6000);
        if (arrived) await wait(200);
        const during = arrived ? await measure(selector, hostId) : null;
        await js('(()=>{const h=qaFake.held;qaFake.held=null;qaFake.hold=null;if(h)h.release();return true;})()');
        const settled = arrived && await until(() => js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),f=document.querySelector(${JSON.stringify(fault)});return !!el&&!el.disabled&&!!f&&f.textContent.trim().length>0;})()`), 6000);
        await wait(200);
        const done = await measure(selector, hostId);
        const said = await js(`(()=>{const f=document.querySelector(${JSON.stringify(fault)});if(!f)return null;const r=f.getBoundingClientRect();return {text:f.textContent.trim(),height:Math.round(r.height),role:f.getAttribute('role')};})()`);
        out.push({at, arrived, during, settled, done, fault: said});
      }
      return out;
    }
    const dialogs = {};
    // 직원 규칙 「커뮤니티에 공유」 칸의 「올리기」. 막 연 칸도 찍는다(비어 있어도 한 줄을 지킨 글 자리가 어떻게 보이는지 견준다)
    await show('qa-er');
    const erOpen = await js(`(async()=>{const b=document.querySelector('#qa-er [data-er-share]');if(!b)return false;b.click();
      for(let i=0;i<80;i++){const s=document.querySelector('#qa-er [data-er-share-send]');if(s&&!s.disabled)return true;await new Promise(f=>setTimeout(f,50));}return false;})()`);
    await shot('rules-share-open');
    dialogs.rulesShare = erOpen ? await dialogFail({name: 'createPost', code: 'NETWORK', selector: '#qa-er [data-er-share-send]', hostId: 'qa-er', fault: '#qa-er [data-er-share-panel] .er-err'}) : [{erOpen}];
    await shot('rules-share-fail');
    await js(`(()=>{const c=document.querySelector('#qa-er [data-er-share-panel] [data-fx-act="er-share-close"]');if(c)c.click();return true;})()`);
    await until(() => js(`!document.querySelector('#qa-er [data-er-share-panel]')`), 4000);
    // 커뮤니티 내 글의 지우기 확인 칸 「지우기」
    await show('qa-cm');
    const openDelete = () => js(`(async()=>{const b=document.querySelector('#qa-cm [data-fx-act="cm-delete"][data-fx-arg^="post:"]');if(!b)return false;b.click();
      for(let i=0;i<80;i++){if(document.querySelector('#qa-cm [data-cm-modal] [data-fx-act="cm-delete-yes"]'))return true;await new Promise(f=>setTimeout(f,50));}return false;})()`);
    const closeModal = id => js(`(async()=>{const c=document.querySelector('#${id} [data-cm-modal] [data-fx-act="cm-modal-close"]');if(c)c.click();
      for(let i=0;i<80;i++){if(!document.querySelector('#${id} [data-cm-modal]'))return true;await new Promise(f=>setTimeout(f,50));}return false;})()`);
    const DELETE = {name: 'deleteOwn', selector: '#qa-cm [data-cm-modal] [data-fx-act="cm-delete-yes"]', hostId: 'qa-cm', fault: '#qa-cm [data-cm-modal] .cm-err'};
    const deleteOpen = await openDelete();
    await shot('community-delete-open');
    dialogs.communityDelete = deleteOpen ? await dialogFail({...DELETE, code: 'NETWORK'}) : [{deleteOpen}];
    await shot('community-delete-fail');
    // 두 줄로 접히는 긴 실패 글은 한 줄 자리를 넘는다. 새로 연 칸에서 한 번만 눌러 단추가 얼마나 움직이는지 적어 둔다(판정에 넣지 않는다)
    await closeModal('qa-cm');
    const longOpen = await openDelete();
    const longDelete = longOpen ? (await dialogFail({...DELETE, code: 'HAS_UNSETTLED_BOUNTY', rounds: 1}))[0] : {longOpen};
    await closeModal('qa-cm');
    // 크레딧 질문의 채택 확인 칸 「해결로 채택」. 실패 글이 「잠시 뒤 다시 눌러 주세요」라 손님이 같은 자리를 다시 누르는 길이다
    await show('qa-cm2');
    const acceptOpen = await js(`(async()=>{const b=document.querySelector('#qa-cm2 [data-fx-act="cm-accept"]');if(!b)return false;b.click();
      for(let i=0;i<80;i++){if(document.querySelector('#qa-cm2 [data-cm-modal] [data-fx-act="cm-accept-yes"]'))return true;await new Promise(f=>setTimeout(f,50));}return false;})()`);
    dialogs.communityAccept = acceptOpen ? await dialogFail({name: 'acceptComment', code: 'TOO_EARLY_TO_ACCEPT', selector: '#qa-cm2 [data-cm-modal] [data-fx-act="cm-accept-yes"]', hostId: 'qa-cm2', fault: '#qa-cm2 [data-cm-modal] .cm-err'}) : [{acceptOpen}];
    await shot('community-accept-fail');
    await closeModal('qa-cm2');
    // 커뮤니티 공유 칸(12-17 Fable 다시 F1). 미리 보기가 길어 칸 안에서 내려 보는 칸을 맨 아래까지 내린 채 「커뮤니티에 공유하기」를 누르고(초점),
    // 일하는 동안(잠김)과 실패한 뒤를 그린다. 단추는 보던 높이 2px 안, 단추와 그 바로 위의 실패 글은 칸 안에 보여야 한다.
    // 동의 확인란도 내린 채 눌러 다시 그려, 칸이 맨 위로 튀지 않는지 본다
    await show('qa-cm3');
    const publish = await js(`(()=>{const host=document.getElementById('qa-cm3');
      const card=()=>host.querySelector('[data-cm-modal] .cm-card'),go=()=>host.querySelector('[data-fx-act="cm-pub-send"]'),agree=()=>host.querySelector('[data-fx-act="cm-pub-agree"]');
      const box=n=>{if(!n)return null;const r=n.getBoundingClientRect(),c=card().getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),inside:r.top>=c.top-1&&r.bottom<=c.bottom+1};};
      const down=()=>{const c=card();c.scrollTop=c.scrollHeight;return Math.round(c.scrollTop);};
      qaPub.render({});
      const over=card().scrollHeight-card().clientHeight,s0=down();go().focus({preventScroll:true});
      const at={over,scroll:s0,go:box(go()),focused:document.activeElement===go()};
      qaPub.render({busy:'publish',modal:{canSend:false}});
      const during={scroll:Math.round(card().scrollTop),go:box(go())};
      qaPub.render({modal:{error:'인터넷 연결을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'}});
      const done={scroll:Math.round(card().scrollTop),go:box(go()),err:box(host.querySelector('[data-cm-modal] [data-cm-fault] .cm-err')),focused:document.activeElement===go()};
      return {at,during,done};})()`);
    await shot('community-publish-fail');
    const agreeKeep = await js(`(()=>{const host=document.getElementById('qa-cm3');
      const card=()=>host.querySelector('[data-cm-modal] .cm-card'),agree=()=>host.querySelector('[data-fx-act="cm-pub-agree"]');
      qaPub.render({modal:{agree:false,canSend:false}});
      const c=card();c.scrollTop=c.scrollHeight;const s0=Math.round(c.scrollTop);agree().focus({preventScroll:true});
      const at=Math.round(agree().getBoundingClientRect().top);
      qaPub.render({modal:{agree:true}});
      return {scroll:s0,at,after:Math.round(agree().getBoundingClientRect().top),afterScroll:Math.round(card().scrollTop),focused:document.activeElement===agree()};})()`);

    // 내 부서에 넣기 칸(12-17 Fable 다시 검수 F1). 넣을 자리와 넣는 방법은 가로로 넘기는 젤리 줄(.oss-track, overflow-x가 auto라 세로도 auto로 계산된다)이다.
    // 적용 뒤 모습이 길어 칸 안에서 내려 보는 칸을 「넣는 방법」 줄이 칸 위쪽에 오게 내린 채 「이 내용으로 바꾸기」를 누르고 다시 그린다. 젤리 단추는 보던 높이 2px 안,
    // 칸은 누를 때의 자리로 돌아오고 젤리 줄은 구르지 않아야 한다. over면 「넣는 방법」 줄 높이를 1px 줄여 세로로 1px 넘치게 한 채(글꼴 반올림 등) 같은 장면을 잰다
    const importScene = over => js(`(()=>{const host=document.getElementById('qa-cm3');
      const card=()=>host.querySelector('[data-cm-modal] .cm-card'),how=()=>host.querySelector('.cm-import-card .cm-import-mode'),pick=()=>how().querySelector('[data-fx-arg="replace"]');
      const tracks=()=>[...host.querySelectorAll('.cm-import-card .oss-track')].map(t=>({over:t.scrollHeight-t.clientHeight,y:getComputedStyle(t).overflowY,scroll:t.scrollTop}));
      document.getElementById('qa-track-over')?.remove();
      qaImp.render({});
      if(${over}){const s=document.createElement('style');s.id='qa-track-over';
        s.textContent='#qa-cm3 .cm-import-card .oss-track.cm-import-mode{box-sizing:border-box;height:'+(Math.round(how().getBoundingClientRect().height)-1)+'px}';document.head.append(s);}
      const c=card(),over=c.scrollHeight-c.clientHeight;
      c.scrollTop=Math.max(0,Math.min(over,how().getBoundingClientRect().top-c.getBoundingClientRect().top+c.scrollTop-24));
      const b=pick();b.focus({preventScroll:true});
      const at={over:Math.round(over),scroll:Math.round(c.scrollTop),top:Math.round(b.getBoundingClientRect().top),focused:document.activeElement===b,tracks:tracks()};
      qaImp.render({mode:'replace',replaceWarn:true});
      const b2=pick();
      return {at,done:{top:Math.round(b2.getBoundingClientRect().top),scroll:Math.round(card().scrollTop),focused:document.activeElement===b2,pressed:b2.getAttribute('aria-pressed'),tracks:tracks()}};})()`);
    const importKeep = {real: await importScene(false)};
    importKeep.over1 = await importScene(true);
    await shot('community-import-keep');
    await js(`(()=>{document.getElementById('qa-track-over')?.remove();return true;})()`);

    // ⑦ 자동 답장 칸(메일 요약 클라이언트, 12-17 Fable F2): 기능 칸과 클라이언트는 overflow hidden이라 코드로 굴릴 수 있다. 칸 안의 단추, 숨은 줄,
    //    초점을 받는 것, 자세히 칸을 차례로 scrollIntoView(start, center, end, nearest)로 불러와 기능 칸, 클라이언트, 방 칸, 문서가 0인지 본다.
    //    굴렀으면 적고 0으로 되돌린다(하나가 굴러 뒤의 잼을 가리지 않게). 안쪽 목록 칸은 제 스크롤로 움직여도 되고 잰 뒤 0으로 되돌린다
    await show('qa-ar');
    const arRoll = await js(`(()=>{const stage=document.getElementById('qa-stage'),host=document.getElementById('qa-ar'),client=host.querySelector('.ar-client'),page=document.scrollingElement;
      if(!client)return {client:false};
      const out={client:true,hostOver:Math.round(host.scrollHeight-host.clientHeight),clientOver:Math.round(client.scrollHeight-client.clientHeight),tried:0,rolledCount:0,rolled:[]};
      for(const el of host.querySelectorAll('button,.sr,[tabindex],.ar-brief-detail'))for(const block of ['start','center','end','nearest']){el.scrollIntoView({block});out.tried++;
        const s={host:Math.round(host.scrollTop),client:Math.round(client.scrollTop),room:Math.round(stage.scrollTop),page:Math.round(page.scrollTop)};
        if(s.host||s.client||s.room||s.page){out.rolledCount++;if(out.rolled.length<8)out.rolled.push({el:el.className||el.localName,block,...s});host.scrollTop=0;client.scrollTop=0;stage.scrollTop=0;page.scrollTop=0;}}
      for(const n of host.querySelectorAll('*'))if(n.scrollTop)n.scrollTop=0;
      return out;})()`);

    // ⑧ 방 칸은 굴러가지 않는다: 칸마다 끝까지 내린 뒤 맨 끝 단추를 scrollIntoView(start, center, end)로 불러온다. 방들이 그렇게 부르는
    //    길이 있다(자동 답장, 메일 비서, 아이디어 등). 방 칸과 문서의 스크롤이 0이어야 하고, 잰 뒤에는 0으로 되돌려 다음 칸에 남기지 않는다
    const roomRoll = {};
    for (const [id] of HOSTS) {
      await show(id);
      roomRoll[id] = await js(`(()=>{const stage=document.getElementById('qa-stage'),host=document.getElementById(${JSON.stringify(id)}),page=document.scrollingElement;
        const out={over:Math.round(stage.scrollHeight-stage.clientHeight)};host.scrollTop=host.scrollHeight;
        const all=[...host.querySelectorAll('button:not([disabled])')].filter(b=>b.getClientRects().length),last=all[all.length-1];out.button=!!last;
        if(last)for(const block of ['start','center','end']){last.scrollIntoView({block});out[block]={room:Math.round(stage.scrollTop),page:Math.round(page.scrollTop)};stage.scrollTop=0;page.scrollTop=0;}
        host.scrollTop=0;return out;})()`);
    }
    const roomStill = Object.values(roomRoll).every(r => r.button && ['start', 'center', 'end'].every(b => r[b].room === 0 && r[b].page === 0));
    // 그 모습도 찍는다. 넘침이 가장 큰 홈페이지 칸에서 맨 끝 단추를 start로 불러온 그대로 찍고 되돌린다(고치기 전에는 머리 줄이 위로 사라진다)
    await show('qa-hp');
    await js(`(()=>{const host=document.getElementById('qa-hp');host.scrollTop=host.scrollHeight;const all=[...host.querySelectorAll('button:not([disabled])')].filter(b=>b.getClientRects().length);all[all.length-1]?.scrollIntoView({block:'start'});return true;})()`);
    await shot('homepage-room-roll');
    await js(`(()=>{document.getElementById('qa-stage').scrollTop=0;document.scrollingElement.scrollTop=0;document.getElementById('qa-hp').scrollTop=0;return true;})()`);

    const verdicts = {
      competitorsSchedule: judge(cases.competitorsSchedule, ['제목']),
      marketRun: judge(cases.marketRun, ['제목']),
      ossAboutSave: judge(cases.ossAboutSave, ['제목']),
      ossPlanSendFail: judge(cases.ossPlanSendFail, ['#oss-dlg-h']),
      homepageSourceAdd: judge(cases.homepageSourceAdd, ['제목'])};
    for (const [name, v] of Object.entries(verdicts)) check(`「${name}」 일하는 동안 초점은 칸 안에 맡기고 보던 자리는 2px 안, 일이 끝나면 초점이 누른 단추로 돌아오고 위치도 2px 안`, passed(v), {verdict: v, ...cases[name]});
    check('맡기기 칸이 맡겨서 닫히면 초점은 칸 밖으로 빠지지 않고 카드 쪽(고른 줄이나 카드의 맡기기 단추)으로 돌아오며, 고른 줄이 보던 자리 밖이어도 칸을 굴리지 않는다',
      closed && afterClose.inside === true && ['oss-pick', 'oss-plan-open'].includes(afterClose.at) && near(afterClose.scroll, o2.scroll) && o2.outer === 0 && afterClose.outer === 0, cases.ossPlanSendOk);
    check('방 칸은 기능 칸 끝의 단추를 scrollIntoView로 불러와도 굴러가지 않는다(화면 읽기용 숨은 줄이 방의 넘침을 늘려도 머리 줄이 위로 사라지지 않는다)', roomStill, roomRoll);
    // 대화 칸의 단추는 두 번 모두 누를 때, 일하는 동안, 실패 글이 선 뒤의 화면 높이가 2px 안이고, 실패 글은 화면 읽기에 알리는 글 상자로 선다
    const dialogStill = rounds => Array.isArray(rounds) && rounds.length === 2 && rounds.every(r => r.at?.under === true && r.arrived === true && r.settled === true
      && !!r.fault?.text && r.fault.role === 'alert' && near(r.during?.top, r.at.top) && near(r.done?.top, r.at.top));
    for (const [name, rounds] of Object.entries(dialogs)) check(`「${name}」 대화 칸의 단추는 실패 글이 새로 서도, 다시 누른 동안과 다시 실패한 뒤에도 2px 안에 있다`, dialogStill(rounds), rounds);
    check('자동 답장 칸(메일 요약 클라이언트)은 칸 안의 단추, 숨은 줄, 자세히 칸을 scrollIntoView로 불러와도 기능 칸과 클라이언트, 방 칸, 문서가 굴러가지 않는다',
      arRoll.client === true && arRoll.tried > 0 && arRoll.rolledCount === 0, arRoll);
    // 칸이 넘쳐 맨 아래까지 내린 채 눌러야 이 길을 잰 것이다(넘치지 않으면 굴릴 칸이 없다)
    check('미리 보기가 길어 칸 안에서 내려 보는 커뮤니티 공유 칸은 맨 아래에서 「커뮤니티에 공유하기」를 눌러도, 일하는 동안과 실패한 뒤 단추가 보던 높이 2px 안이고 단추와 그 바로 위의 실패 글이 칸 안에 보인다',
      publish.at?.over > 0 && publish.at.scroll > 0 && publish.at.focused === true && near(publish.during?.go?.top, publish.at.go?.top)
      && near(publish.done?.go?.top, publish.at.go?.top) && publish.done.go?.inside === true && publish.done.err?.inside === true && publish.done.focused === true, publish);
    check('커뮤니티 공유 칸을 맨 아래까지 내린 채 동의 확인란을 눌러도 칸이 맨 위로 튀지 않고 확인란이 보던 높이 2px 안에 남는다',
      agreeKeep.scroll > 0 && near(agreeKeep.after, agreeKeep.at) && agreeKeep.focused === true, agreeKeep);
    // 칸이 넘쳐 「넣는 방법」 줄까지 내린 채 눌러야 이 길을 잰 것이다
    const importStill = r => r?.at?.over > 0 && r.at.scroll > 0 && r.at.focused === true && near(r.done?.top, r.at.top) && near(r.done.scroll, r.at.scroll)
      && r.done.focused === true && r.done.pressed === 'true' && r.done.tracks.length === 2 && r.done.tracks.every(t => t.scroll === 0);
    check('적용 뒤 모습이 길어 칸 안에서 내려 보는 내 부서에 넣기 칸에서 「넣는 방법」 젤리를 눌러 다시 그려도, 젤리 단추는 보던 높이 2px 안이고 칸이 누를 때의 자리로 돌아오며 젤리 줄은 구르지 않는다',
      importStill(importKeep.real), importKeep.real);
    check('젤리 줄이 세로로 1px 넘쳐 단추에서 가장 가까운 스크롤 칸이 되어도(가로로 넘기는 줄이라 세로도 auto로 계산된다) 그 줄 대신 칸이 굴러 젤리 단추가 보던 높이 2px 안에 남는다(12-17 Fable 다시 검수 F1)',
      importKeep.over1?.at?.tracks?.some(t => t.over === 1 && t.y === 'auto') === true && importStill(importKeep.over1), importKeep.over1);
    check('이 시험에서 바깥 주소는 하나도 열리지 않았다', toBrowser.length === 0 && asked.length === 0, {toBrowser, asked});
    if (captures) check('일이 끝난 뒤의 모양 다섯 장, 막 연 맡기기 칸, 끝 단추를 불러온 홈페이지 칸, 대화 칸 셋의 막 연 모습 둘과 실패 뒤 모습 셋, 내린 채 실패한 공유 칸, 젤리를 누른 내 부서에 넣기 칸을 이 크기로 찍었다(빈 그림과 거의 검은 그림 없음)',
      shots.length === 14 && shots.every(s => !s.empty && s.size.width > 0 && !s.dark), shots);
    check('이 흐름에 화면 오류가 없다', errors.length === 0, errors);
    win.destroy();
    return {cases, verdicts, dialogs, longDelete, arRoll, publish, agreeKeep, importKeep, sent: sent.map(s => `${s.feature}:${s.action}=${s.reply ?? '?'}`), shots, appRoot: appRoot === root ? 'working' : appRoot};
  }

  app.whenReady().then(run).then(extra => { save(extra || {}); app.exit(0); }, error => { check('시험이 끝까지 돌았다', false, String(error?.stack || error).slice(0, 1500)); save(); app.exit(0); });
}
