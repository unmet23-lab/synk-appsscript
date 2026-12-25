'use strict';
// PC 앱이 켜질 때의 synk-solio: 주소(백업 방 낱말, 웹에서 넣은 견적)와 원격 디버깅 거절(src/solio-launch.cjs), main.cjs · package.cjs의 연결(SOLIO_ONE_CLIENT.md 2.3 · 2.5).
// 레지스트리의 실제 synk-solio 키는 건드리지 않는다. 등록은 포장된 판의 main.cjs만 하고, 여기서는 글자로만 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../src/solio-launch.cjs');

const MAIN = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
const EXE = 'C:\\Users\\x\\AppData\\Local\\Programs\\SYNK Platform Preview\\SYNKPlatformPreview.exe';

test('synk-solio: only the last argument, only backup?topic=<one of the nine words>, letter for letter', () => {
  assert.deepEqual(L.SOLIO_TOPICS, ['status', 'folders', 'changes', 'devices', 'restore', 'space', 'signin', 'update', 'move']);
  for (const topic of L.SOLIO_TOPICS) assert.equal(L.solioTopic([EXE, '--', `synk-solio:backup?topic=${topic}`]), topic);
  for (const bad of [
    'synk-solio:backup?topic=settings', 'synk-solio:backup?topic=start', 'synk-solio:backup?topic=Restore', 'SYNK-SOLIO:backup?topic=restore',
    'synk-solio:backup?topic=restore&x=1', 'synk-solio:backup/?topic=restore', 'synk-solio://backup?topic=restore', 'synk-solio:backup?topic=restore ',
    'synk-solio:backup?topic=', 'synk-solio:backup', 'synk-workbackup:open?topic=restore', 'https://synk.im/?topic=restore', '--office-unhook',
  ]) assert.equal(L.solioTopic([EXE, '--', bad]), null, bad);
  assert.equal(L.solioTopic([EXE, 'synk-solio:backup?topic=restore', '--other']), null, 'not the last argument');
  assert.equal(L.solioTopic([]), null);
  assert.equal(L.solioTopic(null), null);
});

const QUOTE = { industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 2, option: '토퍼', extra: 1000 };
const quoteUrl = (q, head = 'SOLIO-QUOTE-1 ') => 'synk-solio:quote?q=' + encodeURIComponent(head + (typeof q === 'string' ? q : JSON.stringify(q)));
test('synk-solio: 웹에서 넣은 견적은 견적 코드의 칸, 차례, 범위가 모두 맞을 때만 받는다', () => {
  assert.deepEqual(L.solioQuote([EXE, '--', quoteUrl(QUOTE)]), QUOTE);
  const jobOnly = { industry: 'flower', product: '', price: 0, quantity: 1, option: '', extra: 0 };
  assert.deepEqual(L.solioQuote([EXE, '--', quoteUrl(jobOnly)]), jobOnly, '업종만 고른 손님');
  assert.deepEqual(L.solioQuote([EXE, quoteUrl({ ...QUOTE, option: '', extra: 0 })]).option, '');
  // 가장 긴 견적도 주소 한도 안에 들어온다
  const longest = quoteUrl({ industry: 'flower', product: '가'.repeat(60), price: 9999999, quantity: 999, option: '나'.repeat(60), extra: 9999999 });
  assert.ok(longest.length <= 2048, String(longest.length));
  assert.ok(L.solioQuote([EXE, longest]));
  for (const [bad, why] of [
    [{ ...QUOTE, industry: 'bakery' }, '모르는 업종'], [{ ...QUOTE, price: -1 }, '음수 값'], [{ ...QUOTE, price: 1.5 }, '소수'], [{ ...QUOTE, price: 10000000 }, '너무 큰 값'], [{ ...QUOTE, price: '42000' }, '글자로 온 값'],
    [{ ...QUOTE, quantity: 0 }, '수량 0'], [{ ...QUOTE, quantity: 1000 }, '수량 초과'], [{ ...QUOTE, product: ' 딸기' }, '앞 빈칸'], [{ ...QUOTE, product: '가'.repeat(61) }, '긴 이름'], [{ ...QUOTE, product: 7 }, '이름이 숫자'],
    [{ ...QUOTE, product: '딸기\u202e케이크' }, '방향 바꿈 문자'], [{ ...QUOTE, product: '딸기\n케이크' }, '줄바꿈'], [{ ...QUOTE, product: '\ud800' }, '반쪽 글자'],
    [{ ...QUOTE, option: '' }, '이름 없는 추가금'], [{ ...QUOTE, product: '' }, '상품 없이 값'], [{ ...QUOTE, more: 1 }, '모르는 칸'],
    [{ product: '딸기', industry: 'cake', price: 1, quantity: 1, option: '', extra: 0 }, '칸 차례'], ['{"industry": "cake"}', '모양이 다른 글'], ['null', 'null'], ['[]', '목록'], ['', '빈 글'],
  ]) assert.equal(L.solioQuote([EXE, quoteUrl(bad)]), null, why);
  assert.equal(L.solioQuote([EXE, quoteUrl(QUOTE, 'SOLIO-QUOTE-2 ')]), null, '다른 판');
  assert.equal(L.solioQuote([EXE, quoteUrl(QUOTE), '--other']), null, '마지막 인자가 아니다');
  assert.equal(L.solioQuote([EXE, quoteUrl(QUOTE) + '&x=1']), null);
  assert.equal(L.solioQuote([EXE, 'synk-solio:quote?q=%']), null, '풀리지 않는 주소');
  assert.equal(L.solioQuote([EXE, 'synk-solio:quote?q=' + 'a'.repeat(2100)]), null, '너무 긴 주소');
  assert.equal(L.solioQuote([EXE, 'synk-solio:open']), null, '앱만 여는 주소');
  assert.equal(L.solioQuote(null), null);
  assert.equal(L.solioTopic([EXE, '--', quoteUrl(QUOTE)]), null, '백업 방 낱말로 읽히지 않는다');
});

test('debug switches: remote debugging, with -- · - · / heads, before the -- separator; the Node inspector stays for the package QA tools', () => {
  for (const arg of ['--remote-debugging-port=9222', '--remote-debugging-pipe', '-remote-debugging-port=1', '/remote-debugging-port=1', '--REMOTE-DEBUGGING-PORT=1', '--remote-allow-origins=*'])
    assert.equal(L.debugSwitch([EXE, arg]), true, arg);
  for (const arg of ['--inspect', '--inspect-brk=127.0.0.1:0', '--debug=5858'])
    assert.equal(L.debugSwitch([EXE, arg]), false, arg);
  assert.equal(L.debugSwitch([EXE, '--synk-autostart', '--', 'synk-solio:backup?topic=status']), false);
  assert.equal(L.debugSwitch([EXE, '--', '--remote-debugging-port=1']), false, 'after -- it is an argument, not a switch');
  assert.equal(L.debugSwitch([EXE, '--inspector-ui']), false);
  assert.equal(L.debugSwitch([EXE], name => name === 'remote-debugging-port'), true, 'what Chromium itself parsed counts');
  assert.equal(L.debugSwitch([EXE], () => { throw Error('no command line'); }), true, 'a failed check counts as a switch');
});

test('main.cjs: the workbackup-ui and workflow-board-ui schemes before ready, the guard right after the runtime check, synk-solio only in the packaged Windows platform', () => {
  assert.match(MAIN, /protocol\.registerSchemesAsPrivileged\(\[\{scheme:'synk-desktop',privileges:\{standard:true,secure:true,supportFetchAPI:true\}\},\{scheme:'workbackup-ui',privileges:\{standard:true,secure:true\}\},\{scheme:'workflow-board-ui',privileges:\{standard:true,secure:true\}\},\{scheme:'synk-companion',privileges:\{standard:true,secure:true\}\}\]\);/);
  assert.equal((MAIN.match(/registerSchemesAsPrivileged\(/g) || []).length, 1, 'registered once');
  const guard = MAIN.indexOf("if(packaged&&runtime.clientId==='platform'&&debugSwitch(process.argv,app.commandLine?name=>app.commandLine.hasSwitch(name):undefined))process.exit(1);");
  assert.ok(guard > 0, 'the guard is there');
  assert.ok(guard < MAIN.indexOf('const smoke='), 'before anything else is made');
  assert.ok(guard > MAIN.indexOf("throw Error('Invalid desktop runtime configuration')"));
  assert.match(MAIN, /if\(packaged&&!smoke&&process\.platform==='win32'\)\{try\{app\.setAsDefaultProtocolClient\(SOLIO_SCHEME,process\.execPath,\['--'\]\);\}catch\{\}\}/);
  assert.match(MAIN, /const firstScreen=smoke\?null:solioScreenRequest\(process\.argv\);/);
  // second-instance: --office-unhook은 그대로 먼저, 그다음 platform은 synk-solio 인자를 읽는다
  const second = MAIN.match(/app\.on\('second-instance',\(_event,argv\)=>\{([^\n]*)\}\);/)?.[1] || '';
  assert.ok(second.indexOf("argv.includes('--office-unhook'))return;") >= 0 && second.indexOf("argv.includes('--office-unhook'))return;") < second.indexOf('receiveSolioTopic(argv)'), second);
  assert.match(second, /if\(runtime\.clientId==='platform'\)\{if\(!receiveSolioTopic\(argv\)&&!receiveSolioQuote\(argv\)\)requestPlatformWindow\(\);return;\}/);
  // 웹에서 넣은 견적은 앱을 처음 켤 때도 켜 둔 앱과 같은 행동으로 화면에 넘기고, 백업 방 낱말을 읽기 전에 둔다
  const first = MAIN.indexOf("if(firstQuote){pendingDesktopAction={type:'fill-store',quote:firstQuote};autostartHidden=false;}");
  assert.ok(first > 0 && first < MAIN.indexOf('const firstScreen=smoke?'), '첫 실행');
  // 로그인 없이 비상 창을 여는 길은 낱말을 받은 뒤 30분뿐이다
  assert.match(MAIN, /const SOLIO_ASK_FOR=30\*60000;/);
  assert.match(MAIN, /return asked\?solioBackup\(\)\.openWindow\(null,\{anyone:true\}\):\{ok:false,code:'SIGN_IN_REQUIRED'\};/);
  assert.match(MAIN, /step\('backup-door',3,solioDoorService,service=>\{solioDoorService=null;return service\.dispose\(\);\}\)/, 'bye on quit, never a kill');
});

/* 백업 엔진은 번호를 붙여 창 하나를 빌리고, 15초 안에 답이 없으면 제 창을 연다(screen_handoff.rs). 꺼지는 앱이 창을 만들어 주면 그 창은 곧 사라지고 엔진은 답을 받은 줄 안다 */
test('main.cjs: a backup address or a web quote that comes while the app quits goes to the next run, and no window is made for it in the closing app', t => {
  const os = require('node:os'), vm = require('node:vm');
  const text = MAIN.replace(/\r\n/g, '\n'), from = text.indexOf('let solioAsk=null;'), to = text.indexOf('function solioBackupWindow(){');
  const deliver = text.match(/function deliverSolioScreens\(\)\{[\s\S]*?\n\}\n/)[0];
  assert.ok(from > 0 && to > from);
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-screen-'));
  t.after(() => fs.rmSync(appData, { recursive: true, force: true }));
  let n = 0;
  const numbered = () => {
    const id = (++n).toString(16).padStart(32, '0'), pending = path.join(appData, 'SynkWorkBackup', `screen2-status-${id}.pending`);
    fs.mkdirSync(pending, { recursive: true });
    for (const name of ['owner', 'open']) fs.writeFileSync(path.join(pending, name), '');
    return { url: 'synk-solio:backup?topic=status&ack=' + id, pending };
  };
  const call = (url, { leaving = false, ...more } = {}) => {
    const seen = { windows: 0, opened: 0, passed: [] };
    const context = { fs, path, app: { getPath: () => appData, quit() {} }, runtime: { clientId: 'platform' }, smoke: false, solioTopic: L.solioTopic, solioQuote: L.solioQuote, setTimeout: () => ({ unref() {} }),
      window: null, startupAllowed: true, startupGate: null, mainInitialized: true, mainWindowReady: false, quittingRequested: false, creatingWindow: false, pendingDesktopAction: null,
      platformUpdate: { noticeUse: args => { seen.passed.push(args); return leaving; } }, createWindow: () => { seen.windows += 1; }, requestPlatformWindow: action => { seen.opened += 1; seen.action = action; }, ...more };
    vm.createContext(context);
    vm.runInContext(text.slice(from, to) + deliver, context);
    seen.taken = context.receiveSolioTopic([EXE, '--', url]) || context.receiveSolioQuote([EXE, '--', url]);
    seen.owns = vm.runInContext('solioOwnsStartup', context);
    seen.context = context;
    return seen;
  };
  const usual = call(numbered().url);
  assert.deepEqual([usual.taken, usual.windows, usual.owns], [true, 1, 'window'], '켜 둔 앱은 창을 만들어 빌려준다');
  // 앱을 끄며 새 판으로 바꾸려던 참: 주소를 그대로 새 실행에 넘긴다. 받은 폴더는 새 실행이 답하게 그대로 둔다
  const last = numbered(), leaving = call(last.url, { leaving: true, quittingRequested: true });
  assert.deepEqual([leaving.taken, leaving.windows, leaving.opened], [true, 0, 0]);
  assert.deepEqual(structuredClone(leaving.passed), [['--', last.url]]);
  assert.deepEqual(fs.readdirSync(last.pending).sort(), ['open', 'owner']);
  const plain = call('synk-solio:backup?topic=space', { leaving: true, quittingRequested: true });
  assert.deepEqual([plain.taken, plain.windows, plain.opened, structuredClone(plain.passed)], [true, 0, 0, [['--', 'synk-solio:backup?topic=space']]]);
  // 웹에서 넣은 견적도 같다. 켜 둔 앱은 창을 열어 화면에 넘기고, 꺼지는 앱은 주소를 그대로 새 실행에 넘긴다
  const quote = quoteUrl(QUOTE), shown = call(quote), handed = call(quote, { leaving: true, quittingRequested: true });
  assert.deepEqual([shown.taken, shown.opened, structuredClone(shown.action)], [true, 1, { type: 'fill-store', quote: QUOTE }]);
  assert.deepEqual([handed.taken, handed.windows, handed.opened, structuredClone(handed.passed)], [true, 0, 0, [['--', quote]]]);
  // 새 실행을 부르지 못하는 끄기면 바로 거절한다. 엔진이 15초를 기다리지 않고 제 창을 연다. 켜자마자 새 판으로 바꾸느라 꺼지는 실행도 같다
  const closing = numbered(), refused = call(closing.url, { quittingRequested: true });
  assert.deepEqual([refused.taken, refused.windows, refused.owns, fs.existsSync(path.join(closing.pending, 'failed'))], [true, 0, false, true]);
  const cold = numbered(), updating = call(cold.url, { startupAllowed: false });
  assert.deepEqual([updating.windows, fs.existsSync(path.join(cold.pending, 'failed'))], [0, false], '시작 관문이 끝나기를 기다린다');
  updating.context.quittingRequested = true;
  updating.context.deliverSolioScreens();
  assert.deepEqual([updating.windows, fs.existsSync(path.join(cold.pending, 'failed'))], [0, true]);
  // 다른 부름이 창을 만드는 중이면 또 만들지 않고 그 창을 기다린다
  const making = numbered(), waits = call(making.url, { creatingWindow: true });
  assert.deepEqual([waits.taken, waits.windows, waits.owns, fs.existsSync(path.join(making.pending, 'failed'))], [true, 0, false, false]);
});

test('package.cjs: the platform package turns off RunAsNode and NODE_OPTIONS and turns on ASAR integrity fuses; other clients keep their builds', () => {
  const { configFor, PLATFORM_FUSES } = require('../tools/package.cjs');
  assert.deepEqual(PLATFORM_FUSES, {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  });
  for (const mode of ['development', 'release']) {
    assert.deepEqual(configFor('platform', { mode }).electronFuses, PLATFORM_FUSES, mode);
    assert.equal(configFor('world', { mode }).electronFuses, undefined, 'world keeps its packaged smoke tools');
    assert.equal(configFor('messenger', { mode }).electronFuses, undefined);
  }
});

test('build-platform-release.cjs: the release platform build turns off the same fuses as the preview package', () => {
  const { PLATFORM_FUSES } = require('../tools/package.cjs');
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../tools/build-platform-release.cjs'), 'utf8');
  const match = /electronFuses:(\{[^}]*\})/.exec(source);
  assert.ok(match, 'the release config names electronFuses');
  assert.deepEqual(Function(`return (${match[1]})`)(), PLATFORM_FUSES);
});
