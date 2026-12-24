'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), c = require('../tools/conditional-qa/contract.cjs');
const { check } = require('../tools/conditional-qa/guard.cjs');
const { childRun, temporaryEnvironment, profileEnvironment, profileBudget, fileConcurrency, failureLines,
  SOLO_LOCAL_FILES, planProfileBatches, runProfileBatches } = require('../tools/conditional-qa/run.cjs');
const { materialize, write, release, prepare, slotConfigs, slotState, repairCheckout, loadConfig, git: runGit } = require('../tools/conditional-qa/inputs.cjs');
const { extendQueue, nextItem, advanceTurn, acquire, sleptDuring, failureDisposition, due, resumeFinished, markCancelledRuns, republishFailures, diskWaitFor, browserProfileDiskFull, loadUnjudged, runPool, cpuMeter, roomForFirst, roomForAnother, calmGate, trimPassedRun, tick } = require('../tools/conditional-qa/worker.cjs');
const { plan } = require('../tools/conditional-qa/install.cjs');
const github = require('../tools/conditional-qa/github.cjs');
const { wait } = require('../tools/conditional-qa/wait-local.cjs');
const manifest = c.readManifest(root), selected = manifest.cases.filter(row => row.route === 'local');
const commit = 'a'.repeat(40);
const good = () => ({ version: 1, commit, manifestDigest: manifest.digest, expected: selected.length, passed: selected.length,
  ok: true, sourceUnchanged: true, rows: selected.map(row => ({ ...row, status: 'pass' })) });
function scratch(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conditional-qa-test-')); t.after(() => { if (!c.within(os.tmpdir(), dir) || fs.lstatSync(dir).isSymbolicLink()) throw Error('Unsafe test cleanup'); fs.rmSync(dir, { recursive: true, force: true }); }); return dir; }

test('all 113 original cases have one concrete route and a live source file', () => {
  assert.equal(check(root), 474);
  assert.deepEqual(Object.fromEntries(['windows', 'linux', 'local'].map(route => [route, manifest.cases.filter(row => row.route === route).length])), { windows: 253, linux: 17, local: 204 });
});
test('단건 원장 시간 시험은 실행 파일이 설치된 PC의 기본 묶음에 포함한다', () => {
  const row = selected.find(item => item.id === 'S476');
  assert.equal(row.file, 'tests/cortex-cold-times.test.cjs');
  assert.equal(row.profile, 'default');
  assert.equal(row.name, '새 원장 프로세스는 실제 한 건의 전체 시간 안에서만 세부 구간을 측정한다');
  const source = fs.readFileSync(path.join(root, row.file), 'utf8');
  assert.ok(source.includes("test('" + row.name + "',"));
  const omitted = { file: row.file, name: row.name, reason: 'BINARY_NOT_FOUND' };
  assert.deepEqual(c.partitionUnknownSkips(manifest, [omitted], root).blocking, []);
});
test('솔리오 미추적 파일과 강제 실행 경로는 로컬의 고정된 네이티브 검사기로 검증한다', () => {
  const rows = manifest.cases.filter(row => ['S452', 'S453', 'S454', 'S455'].includes(row.id));
  assert.deepEqual(rows.map(row => row.name), [
    'untracked entry points can make tracked helpers runtime dependencies across scan batches',
    'an untracked desktop manifest forces an ignored entry exactly once',
    'parallel runtime layers follow ignored cycles and rebuild reachability after a root changes',
    'runtime and development errors are retained once in order with and without an extra Git root',
  ]);
  assert.ok(rows.every(row => row.file === 'tests/cortex-wave3b-workspace-and-scan.test.mjs' && row.route === 'local' && row.profile === 'default'));
  const names = nativeTestNames(rows[0].file);
  assert.ok(rows.every(row => names.includes(row.name)), '솔리오 검사 이름은 실제 네이티브 시험과 일치해야 한다');
});
function nativeTestNames(file, source = fs.readFileSync(path.join(root, file), 'utf8')) {
  const program = require('acorn').parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const names = [];
  const nativeOptions = new Set(['native', 'gateNative', 'radioNative']);
  function usesNative(option) {
    if (option?.type === 'Identifier') return nativeOptions.has(option.name);
    if (option?.type === 'ConditionalExpression') return usesNative(option.consequent) || usesNative(option.alternate);
    return option?.type === 'ObjectExpression' &&
      option.properties.some(p => p.type === 'SpreadElement' && usesNative(p.argument));
  }
  // Some files name the native option after combining it with a platform check.
  for (const stmt of program.body) {
    if (stmt.type !== 'VariableDeclaration' || stmt.kind !== 'const') continue;
    for (const { id, init } of stmt.declarations) {
      if (id.type === 'Identifier' && usesNative(init)) nativeOptions.add(id.name);
    }
  }
  // Read string expressions and constant for-of values without running the test module.
  function titleOf(node, bindings) {
    if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
    if (node?.type === 'Identifier' && bindings.has(node.name)) return bindings.get(node.name);
    if (node?.type === 'TemplateLiteral') {
      return node.expressions.reduce((s, expr, i) => s + titleOf(expr, bindings) + node.quasis[i + 1].value.cooked, node.quasis[0].value.cooked);
    }
    if (node?.type === 'BinaryExpression' && node.operator === '+') return titleOf(node.left, bindings) + titleOf(node.right, bindings);
    assert.fail(file + '에서 네이티브 시험 이름을 확인할 수 없다. ' + node?.start);
  }
  function visit(node, bindings) {
    if (!node?.type) return;
    if (node.type === 'CallExpression' && ['test', 'it'].includes(node.callee.name) && usesNative(node.arguments[1])) {
      names.push(titleOf(node.arguments[0], bindings));
    }
    // WAL recovery has two pairs of engines and three crash points (S381–S386).
    if (node.type === 'ForOfStatement' && node.left.kind === 'const' && node.right.type === 'ArrayExpression') {
      const pattern = node.left.declarations[0].id;
      const keys = pattern.type === 'ArrayPattern' ? pattern.elements : [pattern];
      const tuples = node.right.elements.map(e => pattern.type === 'ArrayPattern' ? e?.elements : [e]);
      if (keys.every(k => k?.type === 'Identifier') && tuples.length > 0 &&
          tuples.every(t => t?.length === keys.length && t.every(e => typeof e?.value === 'string'))) {
        for (const tuple of tuples) {
          const next = new Map(bindings);
          keys.forEach((key, i) => next.set(key.name, tuple[i].value));
          visit(node.body, next);
        }
        return;
      }
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(item => visit(item, bindings));
      else if (typeof child === 'object') visit(child, bindings);
    }
  }
  visit(program, new Map());
  return names;
}
test('네이티브 시험은 중첩된 선언과 옵션 펼치기도 읽고 알 수 없는 이름은 알린다', () => {
  const source = [
    "await test(\n `a'b`, native, fn);",
    "test('left' + 'right', { ...gateNative, timeout: 100 }, fn);",
    "describe('group', () => { test(\"radio\", radioNative, fn); });",
    "for (const [a, b] of [['x', 'y']]) for (const n of ['1', '2']) test(a + b + n, native, fn);",
    "const windows = process.platform === 'win32' ? native : { skip: 'Windows only' };",
    "for (const name of ['one', 'two']) test('start ' + name, windows, fn);",
    "test('platform only', { skip: process.platform !== 'win32' }, fn);",
    "// test('comment', native, fn);",
  ].join('\n');
  assert.deepEqual(nativeTestNames('fixture', source), ["a'b", 'leftright', 'radio', 'xy1', 'xy2', 'start one', 'start two']);
  assert.throws(() => nativeTestNames('fixture', 'test(variable, native, fn);'), /fixture/);
});
test('코텍스 네이티브 시험이 추가되거나 이름이 바뀌면 로컬 실행 목록도 함께 갱신한다', () => {
  // S365 only checks the Windows platform and has no native option.
  const files = /^tests\/cortex-.*\.test\.mjs$/;
  const expected = selected.filter(row => row.profile === 'default' && files.test(row.file) && row.id !== 'S365')
    .map(row => row.file + ': ' + row.name);
  const found = [];
  for (const name of fs.readdirSync(path.join(root, 'tests'))) {
    const file = 'tests/' + name;
    if (!files.test(file)) continue;
    for (const title of nativeTestNames(file)) found.push(file + ': ' + title);
  }
  assert.ok(expected.length > 0, '코텍스의 로컬 네이티브 시험이 있어야 한다');
  assert.deepEqual(found.sort(), expected.sort(), '코텍스 시험 원문과 로컬 등록 목록의 파일 및 이름이 일치해야 한다');
});
test('한국어 주문 캡처는 실제 Windows 인식기가 있는 로컬에서 검사한다', () => {
  const ocr = manifest.cases.find(row => row.id === 'S451');
  assert.equal(ocr.file, 'desktop/tests/estimate-chat-ocr.test.cjs');
  assert.equal(ocr.name, 'Windows 한국어 OCR이 가상 케이크 문의를 PNG와 JPEG에서 읽는다');
  assert.equal(ocr.route, 'local');
  assert.equal(ocr.profile, 'default');
});
test('Windows queue and Chief path checks have exact routes, including the case-sensitive folder fixture', () => {
  for (const [file, routes] of [
    ['tests/검사대기최적화.test.js', ['windows']],
    ['desktop/tests/solio-chief-runtime-review.test.cjs', ['windows', 'local', 'windows', 'windows']],
  ]) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const names = [...source.matchAll(/^test\('([^']+)',\s*\{skip:\s*(?:!WIN|process\.platform!=='win32')\s*&&\s*'Windows (?:기본 배분 )?전용'/gm)].map(m => m[1]);
    const rows = manifest.cases.filter(row => row.file === file);
    assert.deepEqual(rows.map(row => row.name), names, file);
    assert.deepEqual(rows.map(row => row.route), routes, file);
  }
});
test('the Windows-only shop shortform host and store tests run on hosted Windows with the pinned official FFmpeg', () => {
  // 12-09 the desktop wide-tests bundle stayed red: 19 host tests (NEED_WIN) and 5 store tests skip off Windows but were not registered,
  // and on the hosted Windows runner the host tests would also skip without ffmpeg · ffprobe on PATH.
  // 12-10 six more host tests came with the Solio merge stage 0 wipe path (S339~S344).
  const cases = [
    ['desktop/tests/solio-shortform-host.test.cjs', /^test\('([^']+)', NEED_WIN,/gm, 25],
    ['desktop/tests/solio-shortform-store.test.cjs', /^test\('([^']+)', \{\s*skip:\s*process\.platform !== 'win32'/gm, 5],
  ];
  for (const [file, declaration, count] of cases) {
    const names = [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(declaration)].map(match => match[1]);
    assert.equal(names.length, count, file);
    const registered = manifest.cases.filter(row => row.file === file);
    assert.deepEqual(registered.map(row => row.name).sort(), names.sort(), file);
    for (const row of registered) assert.deepEqual([row.route, row.profile, row.group], ['windows', 'default', 'Windows 전용'], `${row.id} ${file}`);
  }
  assert.deepEqual(manifest.cases.filter(row => /solio-shortform-(?:host|store)\.test\.cjs$/.test(row.file)).map(row => row.id),
    [...Array.from({ length: 24 }, (_, i) => `S${305 + i}`), ...Array.from({ length: 6 }, (_, i) => `S${339 + i}`)]);
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 'utf8');
  const download = workflow.indexOf('node desktop/tools/shortform-ffmpeg-runtime.cjs --download --out="${{ runner.temp }}\\shortform-ffmpeg"');
  const verify = workflow.indexOf('node desktop/tools/shortform-ffmpeg-runtime.cjs --verify --dir="${{ runner.temp }}\\shortform-ffmpeg"');
  const run = workflow.indexOf('node tools/conditional-qa/run.cjs --route');
  assert.ok(download > 0 && verify > download && run > verify, 'conditional-qa.yml must download, then verify the pinned FFmpeg before the registered cases run');
  assert.match(workflow, /key: shortform-ffmpeg-v1-\$\{\{ hashFiles\('desktop\/src\/shortform-ffmpeg-pins\.cjs'\) \}\}/);
  assert.match(workflow, /"\$env:RUNNER_TEMP\\shortform-ffmpeg" \| Out-File -FilePath \$env:GITHUB_PATH -Encoding utf8 -Append/);
  assert.ok(fs.existsSync(path.join(root, 'desktop/tools/shortform-ffmpeg-runtime.cjs')) && fs.existsSync(path.join(root, 'desktop/src/shortform-ffmpeg-pins.cjs')));
  // wide-tests의 desktop 묶음(Linux)은 숏폼 합성 시험(NEED)이 쓰는 ffmpeg를 깔고 31건 누락·건너뜀 없이 통과를 대조한다
  const wideWorkflow = fs.readFileSync(path.join(root, '.github/workflows/wide-tests.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(wideWorkflow, /\[ "\$BUNDLE" = "desktop" \]; then\n\s+bash tools\/ci-install-ffmpeg\.sh/);
  assert.match(wideWorkflow, /verify Solio shortform Linux FFmpeg cases ran without drops or skips[\s\S]*?desktop\/tests\/solio-shortform-host\.test\.cjs[\s\S]*?expected\.length !== 31[\s\S]*?new Set\(expected\)\.size !== expected\.length[\s\S]*?list\.length !== 1/);
  const sfSource = fs.readFileSync(path.join(root, 'desktop/tests/solio-shortform-host.test.cjs'), 'utf8');
  const linuxNames = [...sfSource.matchAll(/^\s*(?:test|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*NEED\b/gm)].map(m => m[2].replace(/\\(.)/g, '$1'));
  assert.equal(linuxNames.length, 31);
  assert.equal(new Set(linuxNames).size, linuxNames.length, 'Linux NEED test names must be unique');
});
test('a red run names every case that did not pass in lines the CI report reads as broken tests', () => {
  // 12-04–05 the hosted Windows job stayed red as 「170/171」 with no case named: the ledger sat in a 70 MB artifact.
  const rows = [['S900', 'tests/a.test.js', 'passes'], ['S901', 'tests/a.test.js', 'breaks'], ['S902', 'tests/b.test.js', 'never ran']]
    .map(([id, file, name]) => ({ id, file, name }));
  const event = (kind, name, file, extra) => ({ event: kind, name, file: path.join(root, file), ...extra });
  const result = c.judge(rows, [event('test:pass', 'passes', 'tests/a.test.js'),
    event('test:fail', 'breaks', 'tests/a.test.js', { error: { message: 'first line\n  second line' } }),
    event('test:fail', 'tests/c.test.js', 'tests/c.test.js', { error: { message: 'Cannot find module' } })], { root, exitCode: 1 });
  const lines = failureLines(result);
  assert.deepEqual(lines, ['✗ 새 실패: tests/a.test.js — S901 fail: breaks', '    first line second line',
    '✗ 새 실패: tests/b.test.js — S902 missing: never ran', '✗ 새 실패: tests/c.test.js — tests/c.test.js', '    Cannot find module']);
  const log = lines.map(line => `hosted (windows-latest, windows)\tverify exact registered cases, with no skips\t2026-12-05T00:00:00.0000000Z ${line}`).join('\n');
  assert.deepEqual(require('../tools/ci빨간불.js').실패읽기(log).시험.map(item => [item.위치, item.이름]), [
    ['tests/a.test.js', 'S901 fail: breaks'], ['tests/b.test.js', 'S902 missing: never ran'], ['tests/c.test.js', 'tests/c.test.js']]);
  assert.deepEqual(failureLines(c.judge(rows.slice(0, 1), [event('test:pass', 'passes', 'tests/a.test.js')], { root, exitCode: 0 })), []);
  assert.deepEqual(failureLines(c.judge(rows.slice(0, 1), [event('test:pass', 'passes', 'tests/a.test.js')], { root, exitCode: 1 })), ['the test process ended with 1']);
});
test('the temp-folder cleanup Windows cases (robocopy, junctions) are exactly the skip-marked tests in their source', () => {
  // 11-10 `171259080` added five Windows-only tests without registering them; Linux skipped them and syntax-check stayed red for 31 runs.
  const rows = manifest.cases.filter(row => row.file === 'tests/tmp자동정리.test.js');
  const source = fs.readFileSync(path.join(root, 'tests/tmp자동정리.test.js'), 'utf8');
  const skipping = [...source.matchAll(/^test\('([^']+)', \{ skip:/gm)].map(match => match[1]);
  assert.deepEqual(rows.map(row => row.name).sort(), skipping.sort());
  for (const row of rows) assert.deepEqual([row.route, row.profile, row.file], ['windows', 'default', 'tests/tmp자동정리.test.js']);
});
test('Windows-only Solio backup, one-click, Electron, tray and billing tests have Windows CI coverage', () => {
  // 11-23 `9bb376d5e` (solio-backup-electron) and the one-click tests put Windows-only tests in unregistered: wide-tests (desktop) stayed red.
  // The Electron test is declared inside an else block with a template literal whose live-run suffix is empty here.
  const declaration = /^ *test\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*\{\s*skip\s*:\s*([^}]+)\}/gm;
  for (const file of ['desktop/tests/solio-backup.test.cjs', 'desktop/tests/solio-oneclick.test.cjs', 'desktop/tests/solio-backup-electron.test.cjs', 'desktop/tests/platform-tray-memory.test.cjs', 'desktop/tests/billing-assistant-local.test.cjs']) {
    const names = [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(declaration)]
      .filter(match => /!==?\s*['"]win32['"]|\bWINDOWS_LOCK\b/.test(match[3]))
      .map(match => match[2].replace(/\$\{[^}]*\}/g, '').replace(/\\(.)/g, '$1'));
    const registered = manifest.cases.filter(row => row.file === file && row.route === 'windows');
    assert.deepEqual(registered.map(row => row.name).sort(), names.sort(), file);
    assert.ok(names.length > 0, file);
  }
});
test('every root test that skips off Windows is registered — on the Windows PC nothing skips, so only this static scan sees it before the push', () => {
  // The Linux guard (`guard.cjs --skips`) reports the skip only after the push, outside TAP (`# fail 0` and a red step). Trodden 11-09 (twice) and 11-10.
  const registered = new Set(manifest.cases.map(row => `${row.file}\n${row.name}`));
  const declaration = /^\s*(?:test|it)\((['"`])((?:\\.|(?!\1).)*)\1\s*,\s*\{\s*skip\s*:\s*([^}]*)\}/;
  const offWindows = /!==?\s*['"]win32['"]|!\s*(?:윈도우|창)(?![\p{L}\p{N}_])|!\s*(?:isWindows|onWindows|WINDOWS|windows)\b/u;
  const missing = [], unreadable = [];
  let seen = 0;
  for (const file of fs.readdirSync(path.join(root, 'tests')).filter(name => /\.test\.(?:js|cjs|mjs)$/.test(name))) {
    fs.readFileSync(path.join(root, 'tests', file), 'utf8').split(/\r?\n/).forEach((line, index) => {
      if (!/skip\s*:/.test(line) || !/^\s*(?:test|it)\(/.test(line) || !offWindows.test(line)) return;
      const match = declaration.exec(line);
      if (!match) { unreadable.push(`tests/${file}:${index + 1}`); return; }
      if (!offWindows.test(match[3])) return;
      seen += 1;
      const name = match[2].replace(/\\(.)/g, '$1');
      if (!registered.has(`tests/${file}\n${name}`)) missing.push(`tests/${file}:${index + 1} ${name}`);
    });
  }
  assert.ok(seen >= 21, `the scan found only ${seen} Windows-only tests — the pattern no longer matches how they are written`);
  assert.deepEqual(unreadable, [], 'write the test name as one plain string literal on the test( line so it can be matched against cases.json');
  assert.deepEqual(missing, [], 'register these in tools/conditional-qa/cases.json with a route that really runs them (README table), or make them run on Linux too');
});
test('a root test whose body opens with `if (process.platform !== \'win32\') { t.skip(...) }` is registered too — the declaration scan above cannot see a skip inside the body', () => {
  // 12-09 `9334210d53` put ten such tests in tests/hidden-run-installers.test.cjs (S329~S338); they passed on the PC and wide-tests (루트) went red on Linux with 0 failures.
  const registered = new Set(manifest.cases.map(row => `${row.file}\n${row.name}`));
  const head = /^(?:test|it)\((['"`])((?:\\.|(?!\1).)*)\1\s*,\s*(?:async\s*)?\(?\s*(\w+)\s*\)?\s*=>\s*\{\s*$/;
  const missing = [];
  let seen = 0;
  for (const dir of ['tests', 'desktop/tests']) {
    for (const file of fs.readdirSync(path.join(root, dir)).filter(name => /\.test\.(?:js|cjs|mjs)$/.test(name))) {
      const lines = fs.readFileSync(path.join(root, dir, file), 'utf8').split(/\r?\n/);
      lines.forEach((line, index) => {
        const match = head.exec(line);
        if (!match) return;
        const skip = new RegExp(`if\\s*\\(\\s*process\\.platform\\s*!==?\\s*['"]win32['"]\\s*\\)\\s*\\{?\\s*(?:return\\s+)?${match[3]}\\.skip\\(`);
        if (!skip.test(lines.slice(index + 1, index + 3).join('\n'))) return;
        seen += 1;
        const name = match[2].replace(/\\(.)/g, '$1');
        if (!registered.has(`${dir}/${file}\n${name}`)) missing.push(`${dir}/${file}:${index + 1} ${name}`);
      });
    }
  }
  assert.ok(seen >= 10, `the scan found only ${seen} body-skipping Windows tests — the pattern no longer matches how they are written`);
  assert.deepEqual(missing, [], 'register these in tools/conditional-qa/cases.json with a route that really runs them (README table), or make them run on Linux too');
});
test('a root test that shares the skip condition of a registered case in the same file is registered too — on this PC the condition holds, so only this static scan sees it before the push', () => {
  // 11-03 S114 (large-backup-receipt) and 11-15 `91f6c271f2` → S144 (보호소스보관) each added one more `{ skip: !crypt }` test beside registered ones;
  // the PC with the crypto module ran it, Linux wide-tests skipped it and the 루트 bundle went red with 0 failures.
  const declaration = /^\s*(?:test|it)\((['"`])((?:\\.|(?!\1).)*)\1\s*,\s*\{\s*skip\s*:\s*([^,}]+?)\s*[,}]/;
  const registered = new Set(manifest.cases.map(row => `${row.file}\n${row.name}`));
  const missing = [];
  let shared = 0;
  for (const file of fs.readdirSync(path.join(root, 'tests')).filter(name => /\.test\.(?:js|cjs|mjs)$/.test(name))) {
    const rows = [];
    fs.readFileSync(path.join(root, 'tests', file), 'utf8').split(/\r?\n/).forEach((line, index) => {
      const match = declaration.exec(line);
      if (match) rows.push({ line: index + 1, name: match[2].replace(/\\(.)/g, '$1'), skip: match[3].replace(/\s+/g, '') });
    });
    const conditions = new Set(rows.filter(row => registered.has(`tests/${file}\n${row.name}`)).map(row => row.skip));
    for (const row of rows.filter(item => conditions.has(item.skip))) {
      shared += 1;
      if (!registered.has(`tests/${file}\n${row.name}`)) missing.push(`tests/${file}:${row.line} ${row.name} (skip: ${row.skip})`);
    }
  }
  assert.ok(shared >= 40, `the scan matched only ${shared} tests beside a registered skip condition — the pattern no longer matches how they are written`);
  assert.deepEqual(missing, [], 'register these in tools/conditional-qa/cases.json on the same route as their registered neighbours (README table), or make them run on Linux too');
});
test('the text checker conditional cases keep their localization inputs and have real local routes', () => {
  const rows = ['S120', 'S121', 'S122'].map(id => manifest.cases.find(row => row.id === id));
  const source = fs.readFileSync(path.join(root, 'tests/글자검사.test.js'), 'utf8');
  const skipping = [...source.matchAll(/^test\('([^']+)', \{ skip:/gm)].map(match => match[1]);
  assert.deepEqual(rows.map(row => row.name).sort(), skipping.sort());
  for (const row of rows) assert.deepEqual([row.route, row.profile, row.file], ['local', 'default', 'tests/글자검사.test.js']);
  const frameCache = manifest.cases.find(row => row.id === 'S245');
  assert.deepEqual([frameCache.route, frameCache.profile, frameCache.file], ['local', 'default', 'tests/기준프레임캐시.test.js']);
  assert.ok(fs.readFileSync(path.join(root, frameCache.file), 'utf8').includes(`test('${frameCache.name}'`));
  const { outsideTestedTree } = require('../tools/conditional-qa/tested-tree.cjs');
  assert.equal(outsideTestedTree('docs/마케팅/현지화/언어프로필.json'), false);
  assert.equal(outsideTestedTree('docs/브랜드_폰트/InterTight/InterTight-Bold.ttf'), false);
});
test('S117–S119 and S128 run on the Linux host with the hash-pinned image libraries, never by skipping', () => {
  // 11-11 `ce56e974c` added the face-light test (S128) without registering it; syntax-check skipped it and stayed red for 33 runs.
  // 11-18 `6b7ff8297` did it again with the colour-look test (S153) — syntax-check went red until it was registered here.
  const rows = ['S117', 'S118', 'S119', 'S128', 'S153', 'S261'].map(id => manifest.cases.find(item => item.id === id));
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /uses: actions\/setup-python@v\d+\n\s+with:\n\s+python-version: '3\.\d+'/);
  for (const library of ['numpy', 'pillow', 'opencv-python-headless', 'scipy']) assert.match(workflow, new RegExp(`\\n\\s+${library}==[\\d.]+ --hash=sha256:[0-9a-f]{64}`));
  assert.match(workflow, /pip install [^\n]*--only-binary=:all: --require-hashes -r /);
  const linuxMediaStep = workflow.split(/^      - name:/m).find(step => /^ +(?:run: )?bash tools\/ci-install-ffmpeg\.sh\s*$/m.test(step));
  assert.match(linuxMediaStep || '', /^ +if: runner\.os == 'Linux'$/m);
  const source = fs.readFileSync(path.join(root, 'tests/컷연속성검사.test.js'), 'utf8');
  for (const row of rows) {
    assert.deepEqual([row.route, row.file], ['linux', 'tests/컷연속성검사.test.js']);
    assert.ok(source.includes(`test('${row.name}'`), 'the registered name must stay the test name');
  }
  // The PC has the libraries, so a new image test passes before push and only skips in syntax-check — register it here first.
  const skipping = [...source.matchAll(/^test\('([^']+)', \{ skip: ![^\n]*그림라이브러리/gm)].map(match => match[1]);
  assert.deepEqual(skipping.sort(), rows.map(row => row.name).sort(), 'every image or video test of the cut continuity checker is registered');
});
test('S116 runs on the Windows host with the pinned restic release, never by skipping', () => {
  const row = manifest.cases.find(item => item.id === 'S116');
  assert.equal(row.route, 'windows');
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /Get-FileHash -Algorithm SHA256 -Path \$zip\)\.Hash -ne '[0-9a-f]{64}'\) \{ throw/);
  assert.match(workflow, /npm ci --prefix experiences\/solo-backup /);
  assert.match(workflow, /SOLO_BACKUP_RESTIC: \$\{\{ runner\.os == 'Windows' && format\('\{0\}\\solo-backup-restic\\restic_0\.19\.1_windows_amd64\.exe', runner\.temp\)/);
  assert.ok(fs.readFileSync(path.join(root, row.file), 'utf8').includes(`test('${row.name}'`), 'the registered name must stay the test name');
});
test('S129–S137 run on the Windows host with the forked engine, the run executable and the planner built from these sources, never by skipping', () => {
  // 11-10 `26d6e9e72` (S135) and the 11-12–13 work backup Stage 1 fork (S129–S134) added these without registering them;
  // wide-tests skipped them on Linux and its experiences bundle stayed red. S136 is 0.5.0's Windows path-rule test, which
  // failed on Linux there (11-13) — skipped off Windows like the fork's copy (S130), and run here. S137 (11-13 `52d029ece`)
  // put `skip:` on the next line, which the one-line scan did not see. S145 (11-16 `a47aec191`) is the 옮겨 오기 test
  // with the real restic; its top-level `skip: !restic` went in unregistered and turned conditional-qa and wide-tests red.
  // S146–S151 are the 옮겨 오기 Windows-file tests (`windowsOnly('…'`, a top-level test that skips off Windows): as
  // subtests of one test (11-16 `079c05b673`) their skips still counted as unregistered in wide-tests.
  // S157–S207 are the 대량 삭제 · 변경 멈춤 tests (`mass-hold.test.cjs`), which read Windows paths as the engine does:
  // from 11-20 `9ddcbeb409` they ran on Linux unregistered and 38 failed in wide-tests (experiences).
  // S223–S240 are the window worker's start (11-25 `12a6a2b40f`), the folders a new backup leaves out, and the first
  // protection range (`first-range.test.cjs`, Windows paths): from 11-25 `00c8649cf` nine of those ran on Linux
  // unregistered and failed in wide-tests (experiences).
  const moveFiles = ['S146', 'S147', 'S148', 'S149', 'S150', 'S151', 'S152'];
  const massHold = Array.from({ length: 51 }, (_, i) => 'S' + (157 + i));
  const firstRange = Array.from({ length: 18 }, (_, i) => 'S' + (223 + i));
  // S243 · S244 are SYNK 솔리오 하나로's ending window worker with the real restic (11-27, `worker-ending.test.cjs`).
  const oneClient = ['S243', 'S244', 'S258'];
  // S267–S277 are the unified recovery kit and secret vault Windows path/junction/subst/NTFS tests (12-05).
  const secretVault = Array.from({ length: 11 }, (_, i) => 'S' + (267 + i));
  // S280–S301 are 12-07 `71b06ccdd2`'s first-range (S280–S297) and range-apply (S298–S301) Windows-only tests,
  // which went in unregistered and counted as unregistered skips in wide-tests.
  const rangeApply = Array.from({ length: 22 }, (_, i) => 'S' + (280 + i));
  const rows = ['S129', 'S130', 'S131', 'S132', 'S133', 'S134', 'S137', 'S145', ...moveFiles, ...massHold, ...firstRange, ...oneClient, ...secretVault, ...rangeApply, 'S457', 'S135', 'S136'].map(id => manifest.cases.find(item => item.id === id));
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /npm ci --prefix experiences\/solo-backup-rust\/engine /);
  // The executables are cached only under a key of every tracked file they are built from; a miss builds them here.
  // The library also reads the 옮겨 오기 app table at build time (`reinstall.rs` include_str!, 11-16): key and copy carry it.
  assert.match(workflow, /path: \$\{\{ runner\.temp \}\}\\work-backup-exes\n\s+key: work-backup-exes-v\d+-\$\{\{ hashFiles\('experiences\/solo-backup-rust\/src-tauri\/\*\*', 'experiences\/solo-backup-rust\/contract\/\*\*', 'experiences\/solo-backup-rust\/inventory\/\*\*', 'experiences\/solo-backup-rust\/engine\/src\/move-apps\.json', 'experiences\/solo-backup-rust\/ui\/\*\*', 'experiences\/solo-backup-rust\/bridge\/\*\*', 'experiences\/solo-backup-rust\/scripts\/stage-ui\.cjs', 'experiences\/solo-backup\/ui\/tray\.png', 'tools\/lib\/브랜드폰트\.js', 'docs\/브랜드_폰트\/SUIT\/\*\*'\) \}\}\n/);
  assert.ok(workflow.includes("Copy-Item -LiteralPath 'experiences/solo-backup-rust/engine/src/move-apps.json'"), 'the build copy has the app table');
  assert.match(workflow, /if: runner\.os == 'Windows' && steps\.work-backup-exes\.outputs\.cache-hit != 'true'\n/);
  assert.match(workflow, /cargo build --locked --bin WorkBackupRun --bin WorkBackup /);
  assert.ok(workflow.includes('node experiences/solo-backup-rust/scripts/stage-ui.cjs'));
  assert.ok(workflow.includes('/experiences/solo-backup/ui/tray.png'));
  assert.ok(workflow.includes('/experiences/solo-backup-rust/engine/src/data-worker.wasm'));
  assert.match(workflow, /cargo build --locked --release --bin WorkBackupPlanner /);
  for (const [name, file] of [['SWB_HOST_EXE', 'WorkBackup.exe'], ['SWB_RUN_EXE', 'WorkBackupRun.exe'], ['SWB_RECOMMENDED_PLANNER', 'WorkBackupPlanner.exe']]) {
    assert.ok(workflow.includes(`${name}: \${{ runner.os == 'Windows' && format('{0}\\work-backup-exes\\${file}', runner.temp) || '' }}`), name);
  }
  assert.ok(workflow.includes(`SWB_RECOMMENDED_RESTIC: \${{ runner.os == 'Windows' && format('{0}\\solo-backup-restic\\restic_0.19.1_windows_amd64.exe', runner.temp) || '' }}`));
  // Every top-level test in the fork that can skip is one of these — on the PC nothing skips, so only this scan sees it before the push.
  // The options object may span lines (`{` here, `skip:` on the next).
  const declaration = /^test\((['"])((?:\\.|(?!\1).)*)\1\s*,\s*\{[^}]*?\bskip\s*:/gm;
  const windowsOnly = /^windowsOnly\((['"])((?:\\.|(?!\1).)*)\1/gm;
  const skipping = [];
  for (const folder of ['experiences/solo-backup-rust/tests', 'experiences/solo-backup-rust/engine/tests']) {
    for (const file of fs.readdirSync(path.join(root, folder)).filter(name => /\.test\.(?:js|cjs|mjs)$/.test(name))) {
      const source = fs.readFileSync(path.join(root, folder, file), 'utf8');
      for (const match of [...source.matchAll(declaration), ...source.matchAll(windowsOnly)]) {
        skipping.push(`${folder}/${file}\n${match[2].replace(/\\(.)/g, '$1')}`);
      }
    }
  }
  assert.deepEqual(skipping.sort(), rows.filter(row => row.file.startsWith('experiences/solo-backup-rust/')).map(row => `${row.file}\n${row.name}`).sort(), 'register every fork test that skips off the Windows host');
  for (const row of rows) {
    assert.deepEqual([row.route, row.profile], ['windows', 'default'], row.id);
    const source = fs.readFileSync(path.join(root, row.file), 'utf8');
    const quoted = `('${row.name.replaceAll("'", "\\'")}'`;
    assert.ok(source.includes(`test${quoted}`) || ((moveFiles.includes(row.id) || rangeApply.includes(row.id)) && source.includes(`windowsOnly${quoted}`)), `${row.id}: the registered name must stay the test name`);
  }
});
test('the local default profile reserves time for homework, client and the final receipt', () => {
  const minute = 60_000;
  assert.equal(profileBudget('local', 'default', 48 * minute), 36 * minute);
  assert.equal(profileBudget('local', 'homework', 12 * minute), 9 * minute);
  assert.equal(profileBudget('local', 'client', 3 * minute), 3 * minute);
  assert.equal(profileBudget('local', 'default', 12 * minute), 0);
  for (const route of ['windows', 'linux', 'all']) assert.equal(profileBudget(route, 'default', 48 * minute), 20 * minute);
});
test('local default isolates timing files once and keeps serial retries and other profiles intact', () => {
  assert.ok(Object.isFrozen(SOLO_LOCAL_FILES));
  assert.deepEqual(SOLO_LOCAL_FILES, [
    'tests/cortex-wave3c-wal-and-memory.test.mjs', 'tests/cortex-wave5-transcript.test.mjs',
    'tests/cortex-wave8b-warmpool.test.mjs', 'desktop/tests/estimate-chat-ocr.test.cjs',
    'tests/hidden-run-installers.test.cjs',
  ]);
  const rows = selected.filter(row => row.profile === 'default');
  const [solo, parallel] = planProfileBatches('local', 'default', rows, 2);
  assert.deepEqual(solo, { concurrency: 1, rows: rows.filter(row => SOLO_LOCAL_FILES.includes(row.file)) });
  assert.deepEqual(parallel, { concurrency: 2, rows: rows.filter(row => !SOLO_LOCAL_FILES.includes(row.file)) });
  for (const id of ['S390', 'S392', 'S412', 'S451']) assert.ok(solo.rows.some(row => row.id === id));
  assert.deepEqual(planProfileBatches('local', 'default', solo.rows, 2), [{ concurrency: 1, rows: solo.rows }]);
  for (const [route, profile, concurrency, selection = rows] of [
    ['local', 'homework', 1], ['local', 'client', 2], ['local', 'homework', 2],
    ['windows', 'default', 2], ['linux', 'default', 2], ['all', 'default', 2],
    ['local', 'default', 2, parallel.rows], ['local', 'default', 2, []],
  ]) assert.deepEqual(planProfileBatches(route, profile, selection, concurrency), [{ concurrency, rows: selection }]);
});

test('serial retries run the same timing files first without losing or duplicating cases', () => {
  const rows = selected.filter(row => row.profile === 'default');
  const [solo, rest] = planProfileBatches('local', 'default', rows, fileConcurrency('local', 'default', true));
  assert.deepEqual(solo, { concurrency: 1, rows: rows.filter(row => SOLO_LOCAL_FILES.includes(row.file)) });
  assert.deepEqual(rest, { concurrency: 1, rows: rows.filter(row => !SOLO_LOCAL_FILES.includes(row.file)) });
  for (const id of ['S333', 'S390', 'S392', 'S412', 'S451']) assert.ok(solo.rows.some(row => row.id === id), id);
  assert.deepEqual([...solo.rows, ...rest.rows].map(row => row.id).sort(), rows.map(row => row.id).sort());
  assert.deepEqual(planProfileBatches('local', 'default', rest.rows, 1), [rest]);
  assert.deepEqual(planProfileBatches('local', 'default', [], 1), [{ concurrency: 1, rows: [] }]);
});

test('both local batches share one deadline and inherit only the last real activity', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 16) });
  const minute = 60_000;
  for (const concurrency of [1, 2]) {
    const input = batchFixture(t);
    const start = Date.now(), calls = [];
    const result = await runProfileBatches({ ...input, concurrency, localDeadline: start + 90 * minute }, (args, options) => {
      calls.push([args[1], options.timeoutMs, options.progressSince]);
      fs.writeFileSync(options.progressFile, '{}\n');
      if (calls.length === 1) t.mock.timers.tick(27 * minute);
      const when = new Date();
      fs.utimesSync(options.progressFile, when, when);
      t.mock.timers.tick(3 * minute);
      return { exitCode: 0, signal: null, timedOut: false };
    });
    assert.deepEqual(calls, [
      ['--test-concurrency=1', 36 * minute, start],
      ['--test-concurrency=' + concurrency, 6 * minute, start + 27 * minute],
    ]);
    assert.equal(result.combinedExecution.timedOut, false);
    assert.equal(result.events.length, 2);
  }
});

test('an empty child report cannot restart the silence limit in the next batch', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const input = batchFixture(t);
  let launches = 0;
  const { events, combinedExecution } = await runProfileBatches({ ...input, concurrency: 1 }, (_, options) => {
    launches++;
    fs.writeFileSync(options.progressFile, '');
    t.mock.timers.tick(20 * 60_000);
    return { exitCode: 0, signal: null, timedOut: false };
  });
  assert.equal(launches, 1);
  assert.equal(combinedExecution.timedOut, true);
  assert.equal(combinedExecution.timeoutReason, 'no-test-events');
  assert.deepEqual(events, []);
});

function batchFixture(t) {
  const dir = scratch(t), folder = path.join(dir, 'out');
  fs.mkdirSync(folder);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return { route: 'local', profile: 'default', root: dir, folder, env, concurrency: 2, localDeadline: Date.now() + 48 * 60_000,
    selected: [{ id: 'S001', name: 'other (pass)', file: 'other.test.cjs' },
      { id: 'S002', name: 'timing [fail]', file: SOLO_LOCAL_FILES[0] }] };
}

test('a failed timing file still runs the next batch and merges real TAP and JSONL in execution order', async t => {
  const input = batchFixture(t);
  const reporter = 'tools/conditional-qa/reporter.cjs';
  fs.mkdirSync(path.dirname(path.join(input.root, reporter)), { recursive: true });
  fs.copyFileSync(path.join(root, reporter), path.join(input.root, reporter));
  fs.mkdirSync(path.join(input.root, 'tests'));
  fs.writeFileSync(path.join(input.root, input.selected[1].file),
    "import test from 'node:test'; test('timing [fail]', () => { throw Error('intentional'); });");
  fs.writeFileSync(path.join(input.root, input.selected[0].file), "require('node:test')('other (pass)', () => {});");
  const calls = [];
  const { events, combinedExecution } = await runProfileBatches(input, (args, options) => {
    calls.push([args[1], path.basename(options.progressFile), path.basename(options.log)]);
    return childRun(args, options);
  });
  assert.deepEqual(calls, [['--test-concurrency=1', 'events.part-0.jsonl', 'process.log'],
    ['--test-concurrency=2', 'events.part-1.jsonl', 'process.log']]);
  assert.deepEqual(combinedExecution, { exitCode: 1, signal: null, timedOut: false });
  const result = c.judge(input.selected, events, { root: input.root, ...combinedExecution });
  assert.deepEqual(result.rows.map(row => row.status), ['pass', 'fail']);
  assert.deepEqual(events.filter(e => e.event !== 'test:summary').map(e => e.name), ['timing [fail]', 'other (pass)']);
  const read = name => fs.readFileSync(path.join(input.folder, name), 'utf8');
  assert.deepEqual(read('events.jsonl').trim().split(/\r?\n/).map(JSON.parse), events);
  assert.match(read('tests.tap'), /timing \[fail\][\s\S]*other \(pass\)/);
  assert.deepEqual(fs.readdirSync(input.folder).sort(), ['events.jsonl', 'process.log', 'tests.tap']);
});

test('a timeout stops immediately and an exhausted deadline between batches keeps the first reports', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const reason of ['no-test-events', 'deadline']) {
    const input = batchFixture(t);
    let launches = 0;
    const event = { event: 'test:fail', name: input.selected[1].name, file: input.selected[1].file };
    const { events, combinedExecution } = await runProfileBatches(input, (_, options) => {
      launches++;
      assert.equal(options.timeoutMs, 36 * 60_000);
      fs.writeFileSync(options.progressFile, JSON.stringify(event) + '\n');
      if (reason === 'no-test-events') return { exitCode: null, signal: 'SIGKILL', timedOut: true, timeoutReason: reason };
      t.mock.timers.tick(36 * 60_000);
      return { exitCode: 7, signal: null, timedOut: false };
    });
    assert.equal(launches, 1);
    assert.deepEqual(events, [event]);
    assert.deepEqual(combinedExecution, { timedOut: true, timeoutReason: reason,
      exitCode: reason === 'deadline' ? 7 : 1, signal: reason === 'deadline' ? null : 'SIGKILL' });
    assert.deepEqual(fs.readdirSync(input.folder).sort(), ['events.jsonl', 'tests.tap']);
  }
  await assert.rejects(runProfileBatches({ ...batchFixture(t), localDeadline: Date.now() }, assert.fail),
    /Local verification budget exhausted before default/);
});

test('completed test events can extend a progressing child, but silence and the absolute deadline stop it', async t => {
  const dir = scratch(t), events = path.join(dir, 'events.jsonl'), release = path.join(dir, 'finished');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  const launch = progressSince => childRun(['-e', `const fs = require('node:fs'); const stop = Date.now() + 15000;
    setInterval(() => { if (fs.existsSync(process.argv[1])) process.exit(0); if (Date.now() > stop) process.exit(2); }, 25)`, release],
    { cwd: dir, env: process.env, log: path.join(dir, 'process.log'), progressFile: events, progressSince, idleTimeoutMs: 4000, timeoutMs: 7000 });
  const event = () => {
    fs.appendFileSync(events, '{"event":"test:pass"}\n');
    const now = new Date();
    fs.utimesSync(events, now, now);
  };
  const makingProgress = launch();
  t.mock.timers.tick(3000); event(); t.mock.timers.tick(1500);
  fs.writeFileSync(release, 'done');
  const good = await makingProgress;
  assert.equal(good.exitCode, 0); assert.equal(good.timedOut, false);

  fs.unlinkSync(release); fs.unlinkSync(events);
  const stalled = launch();
  fs.appendFileSync(path.join(dir, 'process.log'), 'still printing\n');
  t.mock.timers.tick(4000);
  assert.equal((await stalled).timeoutReason, 'no-test-events');

  // The second process inherits the previous silence once, then gets full event windows.
  const inherited = launch(Date.now() - 3000);
  t.mock.timers.tick(1000);
  assert.equal((await inherited).timeoutReason, 'no-test-events');
  const renewed = launch(Date.now() - 3000);
  t.mock.timers.tick(500); event(); t.mock.timers.tick(2500);
  fs.writeFileSync(release, 'done');
  const resumed = await renewed;
  assert.equal(resumed.exitCode, 0); assert.equal(resumed.timedOut, false);
  fs.unlinkSync(release); fs.unlinkSync(events);
  const expired = launch();
  t.mock.timers.tick(3000); event(); t.mock.timers.tick(1500);
  t.mock.timers.tick(1500); event(); t.mock.timers.tick(1000);
  assert.equal((await expired).timeoutReason, 'deadline');
});
test('every route owns a real temporary path instead of an inherited 8.3 or virtual alias', t => {
  const dir = scratch(t), env = temporaryEnvironment(dir);
  assert.equal(env.TEMP, fs.realpathSync.native(path.join(dir, 'temp')));
  assert.equal(env.TMP, env.TEMP);
  assert.ok(fs.statSync(env.TEMP).isDirectory());
});
test('each QA profile confines WAL telemetry to its output even with a context override', t => {
  const dir = scratch(t);
  const override = { env: { SYNK_CORTEX_TELEMETRY_DIR: path.join(dir, 'outside') } };
  for (const profile of ['default', 'homework', 'client']) {
    const folder = path.join(dir, profile);
    for (const context of [undefined, override]) {
      const env = profileEnvironment(folder, profile, context);
      assert.equal(env.NODE_TEST_CONTEXT, undefined);
      assert.equal(env.SYNK_CORTEX_TELEMETRY_DIR, path.join(folder, 'cortex-telemetry'));
      assert.ok(fs.statSync(env.SYNK_CORTEX_TELEMETRY_DIR).isDirectory());
    }
  }
  assert.ok(!fs.existsSync(override.env.SYNK_CORTEX_TELEMETRY_DIR));
});
test('manifest binding is stable across checkout line endings, but not across dropped cases', t => {
  const dir = scratch(t), file = path.join(dir, 'tools/conditional-qa/cases.json'); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, fs.readFileSync(path.join(root, 'tools/conditional-qa/cases.json'), 'utf8').replace(/\r?\n/g, '\r\n'));
  assert.equal(c.readManifest(dir).digest, manifest.digest);
  // S010만 2026-12-24에 허락을 받고 뺐다. 나머지 112건은 하나라도 빠지면 멈춘다.
  for (let n = 1; n <= 113; n++) {
    const id = `S${String(n).padStart(3, '0')}`;
    if (id === 'S010') { assert.ok(!manifest.cases.some(row => row.id === id)); continue; }
    const changed = { ...manifest, cases: manifest.cases.filter(row => row.id !== id), expectedCount: manifest.expectedCount - 1 };
    fs.writeFileSync(file, JSON.stringify(changed)); assert.throws(() => c.readManifest(dir), /original conditional case is missing/, id);
  }
});
test('a saved receipt cannot cover another commit, manifest, a missing case or duplicate', () => {
  const options = { commit, digest: manifest.digest, cases: selected };
  assert.ok(c.coverage(good(), options));
  for (const patch of [{ commit: 'b'.repeat(40) }, { manifestDigest: 'wrong' }, { candidate: true }, { sourceUnchanged: false }, { passed: 77 }]) assert.equal(c.coverage({ ...good(), ...patch }, options), false);
  const missing = good(); missing.rows.pop(); assert.equal(c.coverage(missing, options), false);
  const duplicate = good(); duplicate.rows[1] = duplicate.rows[0]; assert.equal(c.coverage(duplicate, options), false);
  const skipped = good(); skipped.rows[0].status = 'skipped'; assert.equal(c.coverage(skipped, options), false);
});
test('real node:test events reject skips, todo, duplicate names and file-level failures', async t => {
  const dir = scratch(t), file = path.join(dir, 'cases.test.cjs'), log = path.join(dir, 'events.jsonl');
  fs.writeFileSync(file, `const t=require('node:test');t('pass',()=>{});t('skip',{skip:'missing prerequisite'},()=>{});t('todo',{todo:true},()=>{});t('twice',()=>{});t('twice',()=>{});`);
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const result = await childRun(['--test', `--test-reporter=${pathToFileURL(path.join(root, 'tools/conditional-qa/reporter.cjs')).href}`, `--test-reporter-destination=${log}`, file], { cwd: dir, env, log: path.join(dir, 'process.log') });
  const events = fs.readFileSync(log, 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  const rows = ['pass', 'skip', 'todo', 'twice', 'missing'].map(name => ({ id: name, name, file: 'cases.test.cjs' }));
  assert.deepEqual(c.judge(rows, events, { root: dir, ...result }).rows.map(row => row.status), ['pass', 'skipped', 'skipped', 'duplicate', 'missing']);
  assert.equal(c.judge(rows.slice(0, 1), events, { root: dir, ...result, timedOut: true }).ok, false);
  assert.equal(c.judge(rows.slice(0, 1), [...events, { event: 'test:fail', file, name: 'file died' }], { root: dir, ...result }).ok, false);
});
test('an unregistered future skip fails even if an older failure baseline allows the file', () => {
  const row = manifest.cases[0];
  assert.equal(c.unknownSkips(manifest, [{ 파일: row.file, 시험: row.name, 종류: 'test' }], root).length, 0);
  assert.equal(c.unknownSkips(manifest, [{ 파일: row.file, 시험: 'new conditional test', 종류: 'test' }], root).length, 1);
  assert.equal(c.unknownSkips(manifest, [{ 파일: row.file, 시험: row.name + ' renamed', 종류: 'test' }], root).length, 1);
  // 12-01 워크플로우 다이어트: 미등록 skip 즉시 빨강은 핵심 제품/보안/관문 계약(닫힌 기본값)으로 두고, 내부 도구 전용 시험만 경고로 내린다
  const split = c.partitionUnknownSkips(manifest, [
    { 파일: row.file, 시험: 'core backup skip', 종류: 'test' },
    { 파일: 'experiences/synk-world-app/sample.test.mjs', 시험: 'product skip', 종류: 'test' },
    { 파일: 'tests/Code.test.js', 시험: 'root product skip', 종류: 'test' },
    { 파일: 'tests/수집제품/Code.test.js', 시험: 'nested product skip', 종류: 'test' },
    { 파일: 'tests/수집_Code.test.js', 시험: 'prefixed product skip', 종류: 'test' },
    { 파일: 'tests/ci넓은시험.test.js', 시험: 'gate skip', 종류: 'test' },
    { 파일: 'tests/수집_보안.test.js', 시험: 'security override skip', 종류: 'test' },
    { 파일: 'tests/음악층.test.js', 시험: 'internal tool skip', 종류: 'test' },
    { 파일: 'tests/수집.test.js', 시험: 'collection tool skip', 종류: 'test' },
    { 파일: 'tools/field-cards-hook/install.test.cjs', 시험: 'windows-only hook installer skip', 종류: 'test' },
    { 파일: 'tools/field-cards-hook/other.test.cjs', 시험: 'neighbour skip', 종류: 'test' },
  ], root);
  assert.equal(split.blocking.length, 8);
  assert.equal(split.advisory.length, 3);
  assert.deepEqual(split.advisory.map(x => x.file), ['tests/음악층.test.js', 'tests/수집.test.js', 'tools/field-cards-hook/install.test.cjs']);
});
test('private inputs are hash-checked, cannot escape, and cannot replace tracked source', t => {
  const dir = scratch(t), state = path.join(dir, 'private'), target = path.join(dir, 'checkout');
  fs.mkdirSync(path.join(state, 'blobs'), { recursive: true }); fs.mkdirSync(target);
  const bytes = Buffer.from('audited fixture'), sha256 = c.sha256(bytes), row = { area: 'app', file: 'fixture.js', sha256 };
  fs.writeFileSync(path.join(state, 'blobs', sha256), bytes);
  assert.equal(materialize(state, [row], target).length, 1);
  fs.writeFileSync(path.join(target, row.file), 'current source');
  assert.equal(materialize(state, [row], target, { tracked: new Set([row.file]) }).length, 0);
  assert.throws(() => materialize(state, [row], target), /changed/);
  assert.throws(() => materialize(state, [{ ...row, file: '../escape' }], target), /Invalid/);
  fs.writeFileSync(path.join(state, 'blobs', sha256), 'changed'); assert.throws(() => materialize(state, [row], target), /mismatch/);
});
function candidateState(dir) {
  const state = path.join(dir, 'candidate'), app = path.join(state, 'workspace/SYNK-appsscript'), talk = path.join(state, 'workspace/SYNK-talk');
  const homework = path.join(state, 'homework/SYNK-talk'), shared = path.join(dir, 'worker-blobs');
  const put = (file, text = 'x') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const git = args => require('node:child_process').execFileSync('git', args, { cwd: app, windowsHide: true, stdio: 'ignore' });
  write(path.join(state, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state });
  put(path.join(app, 'tracked.js')); put(path.join(app, '.gitignore'), 'node_modules/\nrender/\n');
  git(['init', '-q']); git(['add', '.']); git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base']);
  put(path.join(app, 'tracked.js'), 'overlay'); put(path.join(app, 'node_modules/dep/index.js'));
  const pinned = [put(path.join(app, 'pinned.bin')), put(path.join(app, 'render/full.mp4')), put(path.join(talk, 'lib/town-scope.js')),
    put(path.join(homework, 'lib/a.js')), put(path.join(state, 'tools/caddy.exe'))].map(file => ({ file, sha256: c.sha256('x') }));
  put(path.join(app, 'out/result.txt')); put(path.join(app, 'render/note.txt')); put(path.join(talk, 'data/log.txt')); put(path.join(talk, 'node_modules/y.js'));
  fs.mkdirSync(path.join(state, 'empty-hooks')); put(path.join(shared, 'blob'));
  fs.symlinkSync(shared, path.join(state, 'blobs'), 'junction'); fs.symlinkSync(app, path.join(state, 'homework/SYNK-appsscript'), 'junction');
  write(path.join(state, 'context.json'), { version: 1, root: app, candidate: true, pinned });
  return { state, app, shared };
}
test('a finished candidate releases its rebuildable checkout, keeps unexplained files and never enters shared links', t => {
  const { state, shared } = candidateState(scratch(t));
  const receipt = release(state);
  for (const name of ['workspace', 'homework', 'tools', 'empty-hooks', 'blobs', 'workspace.releasing']) assert.equal(fs.existsSync(path.join(state, name)), false, name);
  assert.equal(fs.readFileSync(path.join(shared, 'blob'), 'utf8'), 'x');
  assert.deepEqual([...receipt.kept].sort(), ['workspace/SYNK-appsscript/out/result.txt', 'workspace/SYNK-appsscript/render/note.txt',
    'workspace/SYNK-appsscript/tracked.js', 'workspace/SYNK-talk/data/log.txt']);
  assert.equal(fs.readFileSync(path.join(state, 'kept/workspace/SYNK-appsscript/tracked.js'), 'utf8'), 'overlay');
  assert.deepEqual(receipt.left, []); assert.ok(receipt.bytes > 0);
  assert.deepEqual(release(state), receipt);
  const config = { state, root: path.join(state, 'workspace/SYNK-appsscript') };
  assert.throws(() => prepare(config, 'a'.repeat(40)), /released/);
});
test('a changed pinned file is kept, a linked top folder is never walked, and an interrupted deletion finishes without git', t => {
  const dir = scratch(t);
  { // GPT GA1 — a pinned path whose bytes changed cannot be rebuilt from its blob
    const { state, app } = candidateState(path.join(dir, 'a'));
    fs.writeFileSync(path.join(app, 'render/full.mp4'), 'new take');
    assert.ok(release(state).kept.includes('workspace/SYNK-appsscript/render/full.mp4'));
    assert.equal(fs.readFileSync(path.join(state, 'kept/workspace/SYNK-appsscript/render/full.mp4'), 'utf8'), 'new take');
  }
  { // GPT GA2 — tools as a junction to someone else's folder: left alone, its files stay where they are
    const { state } = candidateState(path.join(dir, 'b')), shared = path.join(dir, 'shared-tools');
    fs.rmSync(path.join(state, 'tools'), { recursive: true }); fs.mkdirSync(shared); fs.writeFileSync(path.join(shared, 'memo.txt'), 'theirs');
    fs.symlinkSync(shared, path.join(state, 'tools'), 'junction');
    assert.ok(!release(state).kept.some(rel => rel.startsWith('tools/')));
    assert.equal(fs.readFileSync(path.join(shared, 'memo.txt'), 'utf8'), 'theirs');
  }
  { // GPT r2 GA2 — the checkout slot is a junction to another repository: nothing of it is scanned or moved
    const { state, app } = candidateState(path.join(dir, 'd')), other = path.join(dir, 'other-repo');
    fs.renameSync(app, other); fs.writeFileSync(path.join(other, 'memo.txt'), 'theirs');
    fs.symlinkSync(other, app, 'junction');
    assert.ok(!release(state).kept.some(rel => rel.startsWith('workspace/SYNK-appsscript/')));
    assert.equal(fs.readFileSync(path.join(other, 'memo.txt'), 'utf8'), 'theirs'); assert.ok(fs.existsSync(path.join(other, '.git')));
  }
  { // GPT GA3 · r2 GA1 — stopped after kept/ was written and .git was already deleted; tools was not renamed yet and gained a file
    const { state } = candidateState(path.join(dir, 'c'));
    for (const name of ['workspace', 'homework', 'empty-hooks']) {
      fs.renameSync(path.join(state, name), path.join(state, `${name}.releasing`)); fs.writeFileSync(path.join(state, `${name}.releasing`, '.cqa-scanned'), 'x');
    }
    fs.mkdirSync(path.join(state, 'kept')); fs.writeFileSync(path.join(state, 'kept/earlier'), 'kept before the stop');
    fs.writeFileSync(path.join(state, 'tools/memo.txt'), 'after the stop');
    fs.rmSync(path.join(state, 'workspace.releasing/SYNK-appsscript/.git'), { recursive: true, force: true });
    const receipt = release(state);
    assert.deepEqual(receipt.kept, ['earlier', 'tools/memo.txt']); assert.deepEqual(receipt.left, []);
    assert.equal(fs.readFileSync(path.join(state, 'kept/tools/memo.txt'), 'utf8'), 'after the stop');
    for (const name of ['workspace.releasing', 'homework.releasing', 'tools.releasing', 'releasing.lock']) assert.equal(fs.existsSync(path.join(state, name)), false, name);
  }
  { // GPT r3 GA1 — tools was scanned and deleted before the stop; a new tools/ made afterwards is still scanned
    const { state } = candidateState(path.join(dir, 'e'));
    fs.rmSync(path.join(state, 'tools'), { recursive: true });
    for (const name of ['workspace', 'homework', 'empty-hooks']) {
      fs.renameSync(path.join(state, name), path.join(state, `${name}.releasing`)); fs.writeFileSync(path.join(state, `${name}.releasing`, '.cqa-scanned'), 'x');
    }
    fs.mkdirSync(path.join(state, 'kept/tools'), { recursive: true }); fs.writeFileSync(path.join(state, 'kept/tools/memo.txt'), 'kept before the stop');
    fs.mkdirSync(path.join(state, 'tools')); fs.writeFileSync(path.join(state, 'tools/memo.txt'), 'new');
    assert.deepEqual(release(state).kept, ['tools/memo.txt', 'tools/memo.txt.2']); // GPT r4 GA1 — the earlier kept file is not overwritten
    assert.equal(fs.readFileSync(path.join(state, 'kept/tools/memo.txt'), 'utf8'), 'kept before the stop');
    assert.equal(fs.readFileSync(path.join(state, 'kept/tools/memo.txt.2'), 'utf8'), 'new');
  }
  { // Fable F2 · F3 — a refused retry puts back only what it renamed itself; a live lock refuses, a dead one is taken over
    const { state } = candidateState(path.join(dir, 'f'));
    fs.renameSync(path.join(state, 'homework'), path.join(state, 'homework.releasing')); fs.writeFileSync(path.join(state, 'homework.releasing/.cqa-scanned'), 'x');
    fs.writeFileSync(path.join(state, 'releasing.lock'), String(process.pid));
    assert.throws(() => release(state), /Another release/);
    fs.writeFileSync(path.join(state, 'releasing.lock'), '999999');
    if (process.platform === 'win32') {
      const held = fs.openSync(path.join(state, 'tools/caddy.exe'), 'r');
      try { assert.throws(() => release(state), /still in use/); } finally { fs.closeSync(held); }
      assert.ok(fs.existsSync(path.join(state, 'homework.releasing')) && !fs.existsSync(path.join(state, 'homework')), 'resumed folder stays resumed');
      assert.ok(fs.existsSync(path.join(state, 'workspace')) && !fs.existsSync(path.join(state, 'workspace.releasing')), 'own rename is put back');
    }
    assert.deepEqual(release(state).left, []); assert.equal(fs.existsSync(path.join(state, 'releasing.lock')), false);
  }
  { // Fable F1 — prepare() stopped before its context: the provisional context and inputs.json still free it
    const { state, app } = candidateState(path.join(dir, 'g'));
    const pinned = JSON.parse(fs.readFileSync(path.join(state, 'context.json'))).pinned;
    write(path.join(state, 'inputs.json'), { version: 1, files: [{ area: 'app', file: 'pinned.bin', sha256: c.sha256('x') }, { area: 'app', file: 'render/full.mp4', sha256: c.sha256('x') },
      { area: 'talk', file: 'lib/town-scope.js', sha256: c.sha256('x') }, { area: 'homework', file: 'lib/a.js', sha256: c.sha256('x') }, { area: 'tools', file: 'caddy.exe', sha256: c.sha256('x') }] });
    write(path.join(state, 'context.json'), { version: 1, root: app, candidate: true, incomplete: true, pinned: [] });
    assert.equal(pinned.length, 5);
    assert.deepEqual(release(state).kept, ['workspace/SYNK-appsscript/out/result.txt', 'workspace/SYNK-appsscript/render/note.txt',
      'workspace/SYNK-appsscript/tracked.js', 'workspace/SYNK-talk/data/log.txt']);
    assert.throws(() => prepare({ state, root: app }, 'a'.repeat(40)), /released/);
  }
  { // Fable F5 — prepare() refuses a state whose release was interrupted, and the next release finishes it
    const { state, app } = candidateState(path.join(dir, 'h'));
    fs.renameSync(path.join(state, 'tools'), path.join(state, 'tools.releasing')); fs.writeFileSync(path.join(state, 'tools.releasing', '.cqa-scanned'), 'x');
    assert.throws(() => prepare({ state, root: app }, 'a'.repeat(40)), /being released/); // Fable F5
    assert.deepEqual(release(state).left, []); assert.ok(fs.existsSync(path.join(state, 'released.json')));
  }
});
test('the scheduled worker state, a non-candidate and a candidate still in use are never released', async t => {
  const dir = scratch(t), { state, app } = candidateState(dir);
  const busy = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { cwd: app, windowsHide: true, stdio: 'ignore' });
  const exited = new Promise(resolve => busy.once('exit', resolve));
  try {
    await new Promise(resolve => setTimeout(resolve, 300));
    if (process.platform === 'win32') {
      assert.throws(() => release(state), /still in use/);
      assert.ok(fs.existsSync(path.join(app, 'tracked.js'))); assert.equal(fs.existsSync(path.join(state, 'workspace.releasing')), false);
    }
  } finally { busy.kill(); await exited; }
  fs.writeFileSync(path.join(state, 'queue.json'), '{}'); assert.throws(() => release(state), /never the scheduled worker/);
  fs.rmSync(path.join(state, 'queue.json'));
  write(path.join(state, 'context.json'), { ...JSON.parse(fs.readFileSync(path.join(state, 'context.json'))), candidate: false });
  assert.throws(() => release(state), /Only a candidate/);
  assert.ok(fs.existsSync(path.join(app, 'tracked.js')));
});
test('queue preserves every discovered commit and a live worker cannot be replaced', t => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40), state = { seen: a, items: [{ commit: a, status: 'passed' }] };
  extendQueue(state, b, [a, b]); assert.deepEqual(state.items.map(row => row.commit), [a, b]);
  assert.throws(() => extendQueue(state, 'master', []), /SHA/);
  const release = acquire(scratch(t));
  // Same directory is intentionally reused; the owner is this still-live process.
  const lockDir = scratch(t), unlock = acquire(lockDir); assert.throws(() => acquire(lockDir), /already running/); unlock(); release();
});
test('the scheduled worker runs at normal priority, and only a logged sleep turns a failed run into a retry', t => {
  const dir = scratch(t), state = path.join(dir, 'state'), ops = path.join(dir, 'ops'), pythonw = path.join(dir, 'pythonw.exe');
  for (const file of [pythonw, path.join(ops, 'tools/숨김실행.py'), path.join(ops, 'tools/conditional-qa/worker.cjs')]) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
  write(path.join(state, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state });
  write(path.join(state, 'config.json'), { version: 1, repo: github.REPO, state, root: path.join(state, 'workspace/SYNK-appsscript') });
  assert.match(plan({ state, ops, pythonw }).script, /New-ScheduledTaskSettingsSet [^\n]* -Priority 4\n/);
  const scheduled = plan({ state, ops, pythonw });
  assert.match(scheduled.script, /-RepetitionInterval \(New-TimeSpan -Minutes 10\)/);
  assert.match(scheduled.script, /-MultipleInstances IgnoreNew/);
  assert.match(scheduled.args, /--idle-only/);
  const after = 'a'.repeat(40), through = 'b'.repeat(40);
  write(path.join(state, 'queue.json'), {items: [{commit: after}, {commit: through}]});
  const { install } = require('../tools/conditional-qa/install.cjs');
  assert.throws(() => install({state, ops, pythonw}), /Existing queue/);
  assert.match(install({state, ops, pythonw, after, through}).args, new RegExp('--idle-only --catch-up '+after+' '+through));
  assert.throws(() => plan({state, ops, pythonw, after}), /two full SHA/);
  assert.throws(() => plan({state, ops, pythonw, after: through, through: after}), /catch-up order/);
  assert.equal(localStatus.STALL_MS, 14 * 3600_000);
  const asked = [], run = (command, args) => { asked.push(args.join(' ')); return asked.length === 1 ? "<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System/></Event>" : ''; };
  assert.equal(sleptDuring('2026-11-01T12:55:27.726Z', '2026-11-01T13:12:00.909Z', { platform: 'win32', run }), true);
  assert.match(asked[0], /Microsoft-Windows-Kernel-Power'\] and \(EventID=42 or EventID=107\) and TimeCreated\[@SystemTime>='2026-11-01T12:55:27\.726Z' and @SystemTime<='2026-11-01T13:12:00\.909Z'\]/);
  assert.equal(sleptDuring(0, 1, { platform: 'win32', run }), false);
  assert.equal(sleptDuring(0, 1, { platform: 'win32', run: () => { throw Error('event log unavailable'); } }), false);
  assert.equal(sleptDuring(0, 1, { platform: 'linux', run: () => assert.fail('no event log off Windows') }), false);
  assert.deepEqual(['queued', 'running', 'publish-pending', 'passed', 'failed'].map(status => due({ status })), [true, true, true, false, false]);
  assert.equal(due({ status: 'retry', retryAt: Date.now() + 60_000 }), false); assert.equal(due({ status: 'retry', retryAt: Date.now() - 1 }), true);
});
test('observed sleep or OS disk exhaustion is pending; a test failure remains red', () => {
  const from = '2026-11-02T13:01:39.573Z', now = new Date('2026-11-02T13:13:35.839Z');
  for (const [code, loggedSleep, expectedStatus, expectedPublication] of [
    ['TEST_FAILURE', true, 'retry', 'pending'], ['TEST_FAILURE', false, 'failed', 'failure'],
    ['LOAD_UNJUDGED', true, 'retry', 'pending'],
    ['EIO', true, 'retry', 'failure'], ['ENOSPC', false, 'retry', 'pending'], [undefined, false, 'retry', 'failure'],
  ]) {
    let asked = 0;
    const error = Object.freeze({ code, message: 'original failure' });
    const result = failureDisposition(error, from, { now, slept: (start, end) => {
      asked++; assert.equal(start, from); assert.equal(end, now); return loggedSleep;
    } });
    assert.equal(asked, code === 'TEST_FAILURE' ? 1 : 0);
    assert.equal(result.interrupted, code === 'TEST_FAILURE' && loggedSleep);
    assert.equal(result.status, expectedStatus); assert.equal(result.publicationState, expectedPublication);
    assert.notEqual(result.status, 'passed'); assert.notEqual(result.publicationState, 'success');
    assert.equal(error.message, 'original failure');
  }
});

test('local homework and registered retries run one file at a time while other work keeps two slots', () => {
  assert.equal(fileConcurrency('local', 'homework', false), 1);
  assert.equal(fileConcurrency('local', 'default', true), 1);
  assert.equal(fileConcurrency('local', 'client', true), 1);
  assert.equal(fileConcurrency('local', 'default', false), 2);
  for (const route of ['windows', 'linux', 'all']) assert.equal(fileConcurrency(route, 'homework', true), 2);
});

test('a requested registered commit gets one local verification and keeps the scheduled turn', () => {
  const oldest = 'b'.repeat(40), target = 'c'.repeat(40), recent = 'd'.repeat(40);
  const queue = { nextTurn: 'recent', items: [
    { commit: oldest, status: 'queued' },
    { commit: target, status: 'retry', retryRequest: 'receipt', retryAt: 30 },
    { commit: recent, status: 'queued' },
  ] };
  const unchanged = structuredClone(queue);
  assert.equal(nextItem(queue, recent, new Set(), 31, target), queue.items[1]);
  assert.equal(nextItem(queue, recent, new Set(), 29, target), undefined);
  assert.equal(nextItem(queue, recent, new Set([target]), 31, target), undefined);
  assert.deepEqual(queue, unchanged);
  assert.equal(nextItem(queue, recent, new Set(), 31), queue.items[2]);
  queue.nextTurn = 'oldest';
  assert.equal(nextItem(queue, recent, new Set(), 31), queue.items[0]);
  for (const status of ['queued', 'running', 'publish-pending']) {
    queue.items[1].status = status;
    assert.equal(nextItem(queue, recent, new Set(), 31, target), queue.items[1]);
  }
  queue.items[1].status = 'failed';
  assert.throws(() => nextItem(queue, recent, new Set(), 31, target), /retry\.cjs/);
  assert.equal(nextItem(queue, recent, new Set([target]), 31, target), undefined);
  queue.items[1].status = 'passed';
  assert.equal(nextItem(queue, recent, new Set(), 31, target), undefined);
  assert.throws(() => nextItem(queue, recent, new Set(), 31, 'e'.repeat(40)), /registered/);
  queue.items.push({ ...queue.items[1] });
  assert.throws(() => nextItem(queue, recent, new Set(), 31, target), /registered/);
});

test('a requested verification leaves an existing lock for the scheduled worker', t => {
  const dir = scratch(t), file = path.join(dir, 'worker.lock');
  const lock = JSON.stringify({ pid: 2147483646, createdAt: '2026-01-01T00:00:00Z' });
  fs.writeFileSync(file, lock);
  assert.throws(() => acquire(dir, { reclaimDead: false }), /already running/);
  assert.equal(fs.readFileSync(file, 'utf8'), lock);
});

test('storage pressure preserves the selected verification and lets an already verified receipt publish', () => {
  const stateDir = '/registered/qa', need = 15 * 1024 ** 3;
  const capacity = available => (target, options) => {
    assert.equal(target, stateDir); assert.deepEqual(options, { bigint: true });
    return { bsize: 4096n, bavail: BigInt(available / 4096) };
  };
  const queue = { nextTurn: 'oldest', items: [{ commit: 'b'.repeat(40), status: 'queued' }, { commit, status: 'retry', retryAt: 0 }] };
  const before = structuredClone(queue), oldest = nextItem(queue, commit);
  assert.deepEqual(diskWaitFor(oldest, stateDir, capacity(need - 4096)), { availableBytes: need - 4096, requiredBytes: need });
  assert.equal(diskWaitFor(oldest, stateDir, capacity(need)), null);
  assert.deepEqual(queue, before); assert.equal(nextItem(queue, commit), oldest);
  assert.equal(diskWaitFor({ status: 'publish-pending' }, stateDir, () => assert.fail('a sealed result can publish')), null);
  assert.throws(() => diskWaitFor(oldest, stateDir, () => { throw Error('unreadable volume'); }), /unreadable volume/);
});

test('only the current Edge profile exhausting storage can interrupt an otherwise intact browser verification', () => {
  const output = 'C:\\qa\\runs\\original-123', row = { file: 'qa/browser.test.mjs', name: 'subscribe', status: 'fail' };
  const message = ['browserType.launch: Target closed', 'Failed to create cache directory: ' + output + '\\default\\temp\\playwright_chromiumdev_profile-abc\\GPUPersistentCache: (0x70)', 'Failed to create initial profile'].join('\n');
  const failure = { file: row.file, name: row.name, error: { message } };
  const phase = { profile: 'default', ok: false, rows: [row, { status: 'missing' }], unexpectedFailures: [failure] };
  const receipt = { platform: 'win32', candidate: false, sourceUnchanged: true, inputsUnchanged: true, phases: [phase, { ok: true }] };
  assert.ok(browserProfileDiskFull(receipt, output));
  assert.equal(browserProfileDiskFull(receipt, output + '-other'), false);
  for (const altered of [message.replace('0x70', '0x05'), message.replace('Failed to create initial profile', 'Cache disabled'), 'actual assertion failed']) {
    assert.equal(browserProfileDiskFull({ ...receipt, phases: [{ ...phase, unexpectedFailures: [{ ...failure, error: { message: altered } }] }] }, output), false);
  }
  assert.equal(browserProfileDiskFull({ ...receipt, phases: [...receipt.phases, { ok: false, unexpectedFailures: [] }] }, output), false);
  assert.equal(browserProfileDiskFull({ ...receipt, phases: [{ ...phase, rows: [row, { ...row, name: 'other' }], unexpectedFailures: [failure, { ...failure, name: 'other', error: { message: 'assertion failed' } }] }] }, output), false);
  assert.equal(browserProfileDiskFull({ ...receipt, inputsUnchanged: false }, output), false);
  assert.equal(browserProfileDiskFull({ ...receipt, phases: [] }, output), false);
});

test('only timing targets left unjudged under load can account for every skipped row', t => {
  const output = scratch(t), file = 'tests/timing.test.mjs';
  const log = path.join(output, 'default/events.jsonl');
  fs.mkdirSync(path.dirname(log));
  const skip = 'startup not judged in a loaded run: loaded, before cpu 12%, fsync 1.0 ms, during cpu 100%, after cpu 9%';
  const first = { event: 'test:pass', file: pathToFileURL(path.join(root, file)).href, name: 'startup', skip };
  const second = { ...first, name: 'shutdown', file };
  const record = (...events) => fs.writeFileSync(log, events.map(e => JSON.stringify(e)).join('\n') + '\n');
  const timings = { profile: 'default', ...c.judge([
    { id: 'S390', file, name: first.name }, { id: 'S391', file, name: second.name },
  ], [first, second], { root, exitCode: 0 }) };
  const other = { profile: 'client', exitCode: 0, timedOut: false, unexpectedFailures: [],
    rows: [{ id: 'S072', file: 'tests/client.test.cjs', name: 'client', status: 'pass' }] };
  const receipt = { candidate: false, inputsUnchanged: true, sourceUnchanged: true, touchedOutside: [],
    expected: 3, rows: [...timings.rows, ...other.rows], phases: [timings, other] };
  assert.equal(loadUnjudged(receipt, output), false, 'missing event log');
  record(first, second);
  assert.equal(loadUnjudged(receipt, output), true);
  assert.equal(loadUnjudged(receipt, output, output), false, 'file URL belongs to another checkout');
  for (const change of [{ candidate: true }, { inputsUnchanged: false }, { sourceUnchanged: false },
    { touchedOutside: ['docs/other.md'] }, { touchedOutside: undefined }, { expected: 4 },
    { phases: [timings] }, { phases: [timings, { ...other, rows: [{ ...other.rows[0], name: 'different' }] }] },
    { expected: 1, rows: other.rows, phases: [other] }]) {
    assert.equal(loadUnjudged({ ...receipt, ...change }, output), false);
  }
  for (const status of ['fail', 'missing', 'duplicate']) {
    const rows = [{ ...other.rows[0], status }];
    assert.equal(loadUnjudged({ ...receipt, rows: [...timings.rows, ...rows], phases: [timings, { ...other, rows }] }, output), false, status);
  }
  for (const change of [{ timedOut: true }, { exitCode: 1 }, { unexpectedFailures: [{}] }, { unexpectedFailures: undefined }]) {
    assert.equal(loadUnjudged({ ...receipt, phases: [timings, { ...other, ...change }] }, output), false);
  }
  for (const change of [{ skip: 'tool unavailable' }, { skip: true }, { skip: false, todo: true }, { todo: true },
    { skip: skip.replace('loaded, before', 'standalone, before') }, { event: 'test:fail' }, { file: 'tests/other.test.mjs' }, { name: 'other' }]) {
    record(first, { ...second, ...change });
    assert.equal(loadUnjudged(receipt, output), false, JSON.stringify(change));
  }
  record(first, second, { ...first, file });
  assert.equal(loadUnjudged(receipt, output), false, 'duplicate with a relative path');
  record(first, second);
  fs.appendFileSync(log, '{"event":');
  assert.equal(loadUnjudged(receipt, output), false, 'truncated event log');
});

test('the newest commit runs before the backlog; historical entries and failed proof are preserved', () => {
  const commits = ['a', 'b', 'c', 'd', 'e'].map(x => x.repeat(40));
  const queue = { seen: commits[2], items: [
    { commit: commits[0], status: 'queued' }, { commit: commits[1], status: 'failed' },
    { commit: commits[2], status: 'queued' },
  ] };
  const attempted = new Set(), before = JSON.stringify(queue);
  assert.equal(nextItem(queue, commits[2], attempted).commit, commits[2]);
  assert.equal(JSON.stringify(queue), before, 'selection does not change old results');
  attempted.add(commits[2]);
  assert.equal(nextItem(queue, commits[2], attempted).commit, commits[0]);
  attempted.add(commits[0]);
  extendQueue(queue, commits[3], [commits[3]]);
  assert.equal(nextItem(queue, commits[3], attempted).commit, commits[3], 'a push during verification gets priority next');
  queue.items.push({ commit: commits[4], status: 'publish-pending' });
  assert.equal(nextItem(queue, commits[3], attempted).commit, commits[4]);
  queue.items[4].status = 'retry'; queue.items[4].retryAt = 200;
  assert.equal(nextItem(queue, commits[4], attempted, 100).commit, commits[3], 'future retry does not spin or bury another recent commit');
  assert.equal(nextItem(queue, commits[4], attempted, 200).commit, commits[4]);
  assert.equal(queue.items[1].status, 'failed');
});

test('after the newest commit passes, recent and historical commits alternate without dropping any item', () => {
  const items = ['a', 'b', 'c', 'd'].map(x => ({ commit: x.repeat(40), status: 'queued' }));
  items[3].status = 'passed';
  const queue = { items }, attempted = new Set(), order = [];
  for (let item; (item = nextItem(queue, items[3].commit, attempted));) { order.push(item.commit); attempted.add(item.commit); }
  assert.deepEqual(order, [items[2].commit, items[0].commit, items[1].commit]);
  assert.deepEqual(items.map(item => item.status), ['queued', 'queued', 'queued', 'passed']);
});

test('continuous new pushes cannot starve older pending commits or automatically retry failed proof', () => {
  const old = ['a', 'b'].map(x => x.repeat(40)), failed = 'f'.repeat(40);
  const queue = { items: [...old.map(commit => ({ commit, status: 'queued' })), { commit: failed, status: 'failed', output: 'original-proof' }] };
  const attempted = new Set(), order = [];
  for (let n = 1; n <= 6; n++) {
    const head = String(n).repeat(40);
    extendQueue(queue, head, [head]);
    const item = nextItem(queue, head, attempted);
    order.push(item.commit); attempted.add(item.commit);
  }
  assert.deepEqual(order.slice(0, 4), ['1'.repeat(40), old[0], '3'.repeat(40), old[1]]);
  assert.equal(order.includes(failed), false);
  assert.deepEqual(queue.items[2], { commit: failed, status: 'failed', output: 'original-proof' });
});

test('the oldest turn survives a restart even when only one verification fits in each tick', () => {
  const old = 'a'.repeat(40), first = 'b'.repeat(40), next = 'c'.repeat(40);
  let queue = { items: [{ commit: old, status: 'queued' }, { commit: first, status: 'queued' }], nextTurn: 'recent' };
  assert.equal(nextItem(queue, first).commit, first);
  advanceTurn(queue); queue.items[1].status = 'passed';
  queue = JSON.parse(JSON.stringify(queue));
  extendQueue(queue, next, [next]);
  assert.equal(nextItem(queue, next, new Set()).commit, old, 'a new tick cannot reset the pending historical turn');
  const original = JSON.stringify(queue.items);
  advanceTurn(queue); assert.equal(JSON.stringify(queue.items), original, 'only the scheduling turn changes');
  assert.equal(nextItem(JSON.parse(JSON.stringify(queue)), next).commit, next);
  assert.throws(() => advanceTurn({ nextTurn: 'invalid' }), /Invalid queue turn/);
});

test('remote local-status evidence is exact and malformed requests never reach the API', () => {
  const value = { state: 'success', description: github.description(78, manifest.digest) };
  assert.ok(github.accepted(value, 78, manifest.digest)); assert.equal(github.accepted(value, 78, 'b'.repeat(64)), false);
  assert.equal(github.accepted({ state: 'success', description: 'passed' }, 78, manifest.digest), false);
  assert.throws(() => github.status('master', () => assert.fail('no network request allowed')), /SHA/);
  assert.throws(() => github.status(commit, () => ({ sha: 'b'.repeat(40), statuses: [] })), /bound/);
});
test('the registration job is read-only and leaves waiting PC results pending', async () => {
  const base = { root, commit, retryPauseMs: 1, write: () => assert.fail('no writes'), cancel: () => assert.fail('no cancellation') };
  const manifest = c.readManifest(root), count = manifest.cases.filter(r => r.route === 'local').length;
  const pass = { state: 'success', description: github.description(count, manifest.digest) };
  assert.equal(await wait({ ...base, read: () => pass }), 'passed');
  assert.equal(await wait({ ...base, read: () => ({ state: 'pending', description: 'NOT RUN: not a pass' }) }), 'not-run');
  for (const description of ['WAIT', 'Running']) {
    assert.equal(await wait({ ...base, read: () => ({ state: 'pending', description }) }), 'pending');
  }
  let reads = 0;
  assert.equal(await wait({ ...base, read: () => { if (++reads === 1) throw Error('500'); return pass; } }), 'passed');
  assert.equal(reads, 2);
  await assert.rejects(wait({ ...base, read: () => null }), /No conditional-qa/);
  await assert.rejects(wait({ ...base, read: () => { throw Error('HTTP 500'); } }), /HTTP 500/);
  await assert.rejects(wait({ ...base, read: () => ({ state: 'failure' }) }), /not passed/);
  await assert.rejects(wait({ ...base, read: () => ({ state: 'success', description: 'PASS 1/1 manifest=another' }) }), /does not match/);
});

test('a delayed queue notice never overwrites a result and can recover from a failed post', () => {
  const { registerPending } = require('../tools/conditional-qa/worker.cjs');
  const rows = ['passed', 'failed', 'running', 'retry', 'not-run', 'queued', 'queued']
    .map((status, i) => ({ commit: String(i), status, registrationPending: true }));
  const posts = [];
  assert.equal(registerPending(rows, () => { throw Error('HTTP 503'); }), 0);
  assert.equal(registerPending(rows, (...args) => posts.push(args), 1), 1);
  rows[6].status = 'passed';
  assert.equal(registerPending(rows, (...args) => posts.push(args)), 0);
  assert.deepEqual(posts, [['5', 'pending', 'WAIT local verification queued on the PC']]);
  assert.equal(rows[5].resumePending, true);
  const fresh = ['a', 'b', 'c'].map(commit => ({ commit, status: 'queued', registrationPending: true }));
  assert.equal(registerPending(fresh, id => { if (id === 'a') throw Error('503'); }, 2), 1);
  assert.deepEqual(fresh.map(row => !!row.registrationPending), [true, true, false]);
  const seen = [];
  assert.equal(registerPending(fresh, id => seen.push(id), 4), 2);
  assert.deepEqual(seen, ['b', 'a']);
});

// Older workflow revisions used local-coverage and explicit cancellation.
test('resumeWaitingWorkflow wakes a waiting or cancelled run and leaves a real failure red', () => {
  const { resumeWaitingWorkflow } = require('../tools/conditional-qa/github.cjs');
  const commit = 'a'.repeat(40), hosted = conclusion => ({ name: 'hosted (ubuntu-24.04, linux)', conclusion }), local = conclusion => ({ name: 'local-coverage', conclusion });
  const rerun = ['repos/unmet23-lab/synk-appsscript/actions/runs/7/rerun-failed-jobs'];
  const resume = (conclusion, jobs, { status = 'completed', localPassed, registrationOnly, attempt, createdAt, now } = {}) => {
    const posts = [];
    const settled = resumeWaitingWorkflow(commit, { localPassed, registrationOnly, now, api: (endpoint, body) => { if (body) { posts.push(endpoint); return null; } return { jobs }; }, list: () => [{ databaseId: 7, status, conclusion, attempt, createdAt }] });
    return { settled, posts };
  };
  for (const conclusion of ['cancelled', 'failure', 'timed_out']) {
    const { settled, posts } = resume(conclusion === 'timed_out' ? 'failure' : conclusion, [hosted('success'), local(conclusion)]);
    assert.deepEqual(posts, rerun, conclusion);
    assert.equal(settled, false, conclusion);
  }
  assert.deepEqual(resume('failure', [hosted('success'), { name: 'local-registration', conclusion: 'failure' }]).posts, rerun);
  const queued = { localPassed: false, registrationOnly: true };
  const registration = { name: 'local-registration', conclusion: 'failure' };
  assert.deepEqual(resume('failure', [hosted('success'), registration], queued).posts, rerun);
  assert.deepEqual(resume('failure', [hosted('failure'), registration], queued).posts, []);
  assert.deepEqual(resume('failure', [hosted('success'), local('failure')], queued).posts, []);
  assert.deepEqual(resume('cancelled', [hosted('cancelled')], queued).posts, []);
  // Hosted jobs cancelled by hand never verified this commit, so they run again with it.
  assert.deepEqual(resume('cancelled', [hosted('cancelled'), local('cancelled')]).posts, rerun);
  assert.deepEqual(resume('failure', [hosted('cancelled'), local('failure')]).posts, rerun);
  // A real hosted failure stays red, whatever the run's conclusion says.
  assert.deepEqual(resume('failure', [hosted('failure'), local('skipped')]).posts, []);
  assert.deepEqual(resume('failure', [hosted('timed_out'), local('failure')]).posts, []);
  assert.deepEqual(resume('cancelled', [hosted('failure'), local('cancelled')]).posts, []);
  // A failed local result wakes a run that still waits, and the red run it leaves is settled instead of being woken every tick.
  assert.deepEqual(resume('cancelled', [hosted('success'), local('cancelled')], { localPassed: false }).posts, rerun);
  const red = resume('failure', [hosted('success'), local('failure')], { localPassed: false });
  assert.deepEqual(red.posts, []); assert.equal(red.settled, true);
  // A re-run that keeps ending the same way stops.
  assert.deepEqual(resume('cancelled', [hosted('success'), local('cancelled')], { attempt: 5 }).posts, rerun);
  const spent = resume('cancelled', [hosted('success'), local('cancelled')], { attempt: 6 });
  assert.deepEqual(spent.posts, []); assert.equal(spent.settled, true);
  // GitHub refuses a re-run a month after the run started, so that run settles instead of being tried forever.
  const now = Date.parse('2026-12-31T00:00:00Z'), day = 24 * 60 * 60_000;
  assert.deepEqual(resume('cancelled', [hosted('success'), local('cancelled')], { now, createdAt: new Date(now - 29 * day).toISOString() }).posts, rerun);
  const expired = resume('cancelled', [hosted('success'), local('cancelled')], { now, createdAt: new Date(now - 31 * day).toISOString() });
  assert.deepEqual(expired.posts, []); assert.equal(expired.settled, true);
  assert.deepEqual(resume('success', [hosted('success'), local('success')]).posts, []);
  assert.equal(resume('success', [hosted('success'), local('success')]).settled, true);
  assert.equal(resume(null, [hosted('success'), local(null)], { status: 'in_progress' }).settled, false);
  assert.equal(resumeWaitingWorkflow(commit, { list: () => [], api: () => assert.fail('no runs, no request') }), true, 'a commit without a run has nothing to wake');
  assert.equal(require('../tools/conditional-qa/github.cjs').cancelRun, undefined);
});
const localStatus = require('../tools/conditional-qa/local-status.cjs');
const statusRow = (id, state, description, createdAt = '2026-11-04T00:00:00Z', committedAt = '2026-11-03T23:00:00Z') => ({ commit: id.repeat(40), committedAt, manifest: { count: 79, digest: manifest.digest }, status: state ? { state, description, createdAt } : null });
const statusPass = github.description(79, manifest.digest), statusNow = Date.parse('2026-11-04T00:30:00Z');
test('a commit passes only with the exact PASS of its own manifest; pending, absent and offline never pass', () => {
  const result = localStatus.judge([statusRow('a', 'success', statusPass), statusRow('b', 'pending', 'Running the registered local conditional tests'), statusRow('c', 'pending', 'WAIT 79 local tests manifest=x'), statusRow('d', null)], { now: statusNow });
  assert.deepEqual([result.ok, result.passed, result.waiting, result.oldest], [true, 1, 3, 'd'.repeat(40)]);
  const wrong = localStatus.judge([statusRow('a', 'success', github.description(78, manifest.digest))], { now: statusNow });
  assert.equal(wrong.ok, false); assert.equal(wrong.passed, 0); assert.equal(wrong.invalid, 1);
  assert.match(localStatus.report(result), /stay pending/); assert.doesNotMatch(localStatus.report(result), /not ok/);
});
test('a stopped worker and an overdue backlog turn red; a queue that is still moving does not', () => {
  const waiting = statusRow('b', null), last = statusRow('a', 'success', statusPass);
  const after = ms => Date.parse(last.status.createdAt) + ms;
  assert.equal(localStatus.judge([waiting, last], { now: after(localStatus.STALL_MS - 1) }).ok, true);
  assert.match(localStatus.judge([waiting, last], { now: after(localStatus.STALL_MS + 1) }).problems.join(), /no new result/);
  // local-coverage's own WAIT mark is not worker activity: a PC that never answered cannot look alive.
  assert.match(localStatus.judge([statusRow('b', 'pending', 'WAIT 79 local tests manifest=x', '2026-11-04T00:29:00Z')], { now: statusNow }).problems.join(), /no new result/);
  assert.equal(localStatus.judge([last], { now: after(localStatus.STALL_MS * 10) }).ok, true, 'nothing waiting is not a stall');
  const old = statusRow('b', null, undefined, undefined, new Date(statusNow - localStatus.OVERDUE_MS - 1).toISOString());
  assert.match(localStatus.judge([statusRow('a', 'success', statusPass, '2026-11-04T00:29:00Z'), old], { now: statusNow }).problems.join(), /older than the limit/);
  assert.match(localStatus.judge([last], { now: statusNow, reachedFirst: false }).problems.join(), /window ended/);
});
// 12-02 the worker's schedule was switched off until there are customers. Its watchdog would then stay red for a state someone chose.
test('while paused.json says the worker is switched off, its silence, backlog age and short read are no alerts; a new failure and a wrong pass still are', () => {
  const paused = { since: '2026-11-03T00:00:00.000Z', reason: 'schedule off' };
  const last = statusRow('a', 'success', statusPass), late = Date.parse(last.status.createdAt) + localStatus.STALL_MS * 10;
  const old = statusRow('b', null, undefined, undefined, new Date(statusNow - localStatus.OVERDUE_MS - 1).toISOString());
  const marking = statusRow('c', 'pending', 'NOT RUN: tested paths unchanged; not a pass', new Date(late - localStatus.STALL_MS - 1).toISOString());
  const rows = [marking, old, last];
  assert.equal(localStatus.judge(rows, { now: late, reachedFirst: false }).problems.length, 4, 'the same rows are four alerts while the worker is meant to run');
  const quiet = localStatus.judge(rows, { now: late, reachedFirst: false, paused });
  assert.deepEqual([quiet.ok, quiet.passed, quiet.waiting, quiet.notRun], [true, 1, 1, 1], 'a waiting commit is still not a pass');
  assert.match(localStatus.report(quiet), /switched off since 2026-11-03T00:00:00\.000Z: schedule off\n  while it is off: the 1 waiting commits among the newest read are not verified/);
  assert.doesNotMatch(localStatus.report(localStatus.judge([last], { now: statusNow })), /switched off/);
  const failed = statusRow('d', 'failure', 'FAIL 78/79: S070', new Date(late - 1).toISOString());
  assert.match(localStatus.judge([failed, ...rows], { now: late, paused }).problems.join(), /local verification failed/);
  assert.equal(localStatus.judge([statusRow('e', 'success', github.description(78, manifest.digest)), ...rows], { now: late, paused }).ok, false, 'a pass that does not match its manifest stays red');
  const range = { cases: ['S070'], from: 'b'.repeat(40), fixedBy: 'z'.repeat(40), cause: 'x' };
  assert.match(localStatus.judge(rows, { now: late, paused, diagnosed: [range] }).problems.join(), /not on the master line/, 'a broken diagnosed range stays red');
  // The read: every commit waits, so no settled run ends it. Off, it stops at the newest commits and that is not an alert.
  const nodes = Array.from({ length: 800 }, (_, n) => ({ oid: String(n).padStart(40, 'a'), committedDate: new Date(late - n * 60_000).toISOString(), parents: { nodes: [{ oid: String(n + 1).padStart(40, 'a') }] }, file: { oid: 'blob' }, status: null }));
  let pages = 0; const query = (text, { after }) => { const from = Number(after || 0), end = from + Number(text.match(/history\(first:(\d+)/)[1]); pages++; return { data: { repository: { object: { history: { pageInfo: { hasNextPage: end < nodes.length, endCursor: String(end) }, nodes: nodes.slice(from, end) } } } } }; };
  const bytes = fs.readFileSync(path.join(root, 'tools/conditional-qa/cases.json')), api = () => ({ content: bytes.toString('base64') });
  const off = localStatus.check({ now: late, query, api, diagnosed: [], paused });
  assert.deepEqual([off.ok, off.waiting, off.passed, pages], [true, localStatus.PAUSED_COMMITS, 0, localStatus.PAUSED_COMMITS / 100]);
  pages = 0;
  const on = localStatus.check({ now: late, query, api, diagnosed: [], paused: null });
  assert.equal(on.waiting, 800); assert.match(on.problems.join(), /no new result.*window ended/);
});
test('paused.json is off only with a past time and a reason; null or no file means the worker is meant to run', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cqa-paused-')), file = path.join(dir, 'paused.json'), now = Date.parse('2026-12-02T00:00:00Z');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = record => { fs.writeFileSync(file, JSON.stringify(record)); return localStatus.readPaused(file, now); };
  assert.equal(localStatus.readPaused(file, now), null, 'no file');
  assert.equal(read({ version: 1, since: null }), null);
  assert.deepEqual(read({ version: 1, since: '2026-12-01T20:12:41Z', reason: ' why ' }), { since: '2026-12-01T20:12:41.000Z', reason: 'why' });
  for (const record of [{ version: 2, since: null }, { version: 1 }, { version: 1, since: '2026-12-03T00:00:00Z', reason: 'later' }, { version: 1, since: 'soon', reason: 'x' }, { version: 1, since: 1, reason: 'x' }, { version: 1, since: '2026-12-01T00:00:00Z', reason: ' ' }, { version: 1, since: '2026-12-01T00:00:00Z' }])
    assert.throws(() => read(record), /Invalid paused record/, JSON.stringify(record));
  // The repository's own record must read, whichever way it is set.
  const own = localStatus.readPaused();
  assert.ok(own === null || (Date.parse(own.since) <= Date.now() && own.reason));
});
test('a commit the worker did not run is neither passed nor waiting, and a worker that only marks commits turns red after a day', () => {
  const untouched = 'NOT RUN: tested paths unchanged; not a pass', later = `NOT RUN: later master ${'a'.repeat(12)} passed in full; not a pass`;
  const old = new Date(statusNow - localStatus.OVERDUE_MS - 1).toISOString();
  const rows = [statusRow('a', 'success', statusPass, '2026-11-04T00:20:00Z'), statusRow('b', 'pending', untouched, '2026-11-04T00:10:00Z', old), statusRow('c', 'pending', later, '2026-11-04T00:10:00Z', old)];
  const result = localStatus.judge(rows, { now: statusNow });
  assert.deepEqual([result.ok, result.passed, result.notRun, result.waiting, result.oldest], [true, 1, 2, 0, null], 'an old not-run commit is no overdue backlog');
  assert.match(localStatus.report(result), /1 passed, 2 not run, 0 waiting, 0 failed/);
  for (const text of ['NOT RUN tested paths unchanged', 'not run: tested paths unchanged']) assert.equal(localStatus.judge([statusRow('b', 'pending', text, '2026-11-04T00:10:00Z', old)], { now: statusNow }).waiting, 1, 'only the exact prefix marks a commit not run');
  assert.equal(localStatus.judge([statusRow('b', 'success', untouched)], { now: statusNow }).invalid, 1, 'a not-run line is never a pass');
  const day = localStatus.VERDICT_MS, verdict = statusRow('a', 'success', statusPass, new Date(statusNow - day - 2).toISOString());
  const marking = statusRow('b', 'pending', untouched, new Date(statusNow - 1).toISOString());
  assert.match(localStatus.judge([marking, verdict], { now: statusNow }).problems.join(), /completed no verification within 24 hours/);
  assert.equal(localStatus.judge([marking, { ...verdict, status: { ...verdict.status, createdAt: new Date(statusNow - day + 1).toISOString() } }], { now: statusNow }).ok, true);
  const failedRecently = statusRow('a', 'failure', 'Local verification incomplete', new Date(statusNow - localStatus.FAILURE_RED_MS - 1).toISOString());
  assert.equal(localStatus.judge([marking, failedRecently], { now: statusNow }).ok, true, 'a failure is a completed verification too');
});
test('the status read treats a not-run line as settled, so it can end past the alert horizon', () => {
  const now = Date.parse('2026-11-08T00:00:00Z'), hour = 3600_000;
  const nodes = Array.from({ length: 200 }, (_, n) => ({ oid: String(n).padStart(40, 'a'), committedDate: new Date(now - n * hour).toISOString(), parents: { nodes: [{ oid: String(n + 1).padStart(40, 'a') }] }, file: { oid: 'blob' },
    status: { contexts: [{ context: 'conditional-qa/local', state: n % 2 ? 'PENDING' : 'SUCCESS', description: n % 2 ? 'NOT RUN: tested paths unchanged; not a pass' : 'PASS', createdAt: new Date(now - n * hour).toISOString() }] } }));
  const query = (text, { after }) => { const from = Number(after || 0), end = from + Number(text.match(/history\(first:(\d+)/)[1]); return { data: { repository: { object: { history: { pageInfo: { hasNextPage: end < nodes.length, endCursor: String(end) }, nodes: nodes.slice(from, end) } } } } }; };
  assert.deepEqual((({ complete, line }) => [complete, line.length])(localStatus.fetchHistory({ query, first: 'f'.repeat(40), now })), [true, 150]);
});
test('each new failure is named for the alert, and an old one stays listed without burying the next', () => {
  const failed = statusRow('a', 'failure', 'Local verification incomplete');
  const fresh = localStatus.judge([failed], { now: statusNow });
  assert.equal(fresh.ok, false);
  const { 실패읽기 } = require('../tools/ci빨간불.js');
  const log = localStatus.report(fresh).split('\n').map(line => `status\tread\t2026-11-04T00:00:00.0000000Z ${line}`).join('\n');
  assert.deepEqual(실패읽기(log).시험.map(row => row.이름), [`local verification failed at ${failed.commit}`]);
  const older = localStatus.judge([failed], { now: Date.parse(failed.status.createdAt) + localStatus.FAILURE_RED_MS + 1 });
  assert.equal(older.ok, true); assert.deepEqual(older.failed, [failed.commit]); assert.match(localStatus.report(older), /kept until a retry passes/);
});
test('the status read walks first parents down to the activation commit and binds each manifest', () => {
  const [head, side, parent, first, below] = ['1', '2', '3', '4', '5'].map(x => x.repeat(40));
  const node = (oid, parents) => ({ oid, committedDate: '2026-11-04T00:00:00Z', parents: { nodes: parents.map(row => ({ oid: row })) }, file: { oid: 'blob' }, status: null });
  const pages = [{ pageInfo: { hasNextPage: true, endCursor: 'next' }, nodes: [node(head, [parent, side]), node(side, [first])] }, { pageInfo: { hasNextPage: true, endCursor: 'more' }, nodes: [node(parent, [first]), node(first, [below]), node(below, [])] }];
  const asked = [], query = (text, { ref, after }) => {
    assert.match(text, /object\(expression:\$ref\)/);
    asked.push([ref, after]); return { data: { repository: { object: { history: pages.shift() } } } };
  };
  const { line, reachedFirst } = localStatus.fetchHistory({ query, first });
  assert.deepEqual(line.map(row => row.oid), [head, parent, first]); assert.equal(reachedFirst, true);
  assert.deepEqual(asked, [['master', undefined], [head, 'next']], 'the next page stays on the first head if master moves');
  const bytes = fs.readFileSync(path.join(root, 'tools/conditional-qa/cases.json')), cache = new Map(); let reads = 0;
  const api = () => { reads++; return { content: bytes.toString('base64') }; };
  for (let n = 0; n < 2; n++) assert.deepEqual(localStatus.manifestAt('blob', { api, cache }), { count: selected.length, digest: manifest.digest });
  assert.equal(reads, 1);
});
// 11-06 00:28 the line since activation passed the old 1000-commit window and every run turned red with nothing broken.
test('the status read ends at a settled run past the alert horizon, and an old commit that still waits or failed afresh keeps it going', () => {
  const now = Date.parse('2026-11-08T00:00:00Z'), hour = 3600_000, ok = (at) => ({ contexts: [{ context: 'conditional-qa/local', state: 'SUCCESS', description: 'PASS', createdAt: at }] });
  // 300 commits an hour apart, newest first. The activation commit is never reached.
  const build = (status) => Array.from({ length: 300 }, (_, n) => ({ oid: String(n).padStart(40, 'a'), committedDate: new Date(now - n * hour).toISOString(),
    parents: { nodes: [{ oid: String(n + 1).padStart(40, 'a') }] }, file: { oid: 'blob' }, status: status(n) }));
  const reader = nodes => { let pages = 0; return { query: (text, { after }) => {
    const from = Number(after || 0), end = from + Number(text.match(/history\(first:(\d+)/)[1]); pages++;
    return { data: { repository: { object: { history: { pageInfo: { hasNextPage: end < nodes.length, endCursor: String(end) }, nodes: nodes.slice(from, end) } } } } }; }, pages: () => pages }; };
  const settled = reader(build(n => ok(new Date(now - n * hour).toISOString())));
  const read = localStatus.fetchHistory({ query: settled.query, first: 'f'.repeat(40), now });
  // The 50 settled commits (100..149 h old) hit the original horizon halfway through the second page.
  assert.deepEqual([read.complete, read.reachedFirst, read.line.length, settled.pages()], [true, false, 150, 2]);
  const waiting = reader(build(n => (n === 120 ? null : ok(new Date(now - n * hour).toISOString()))));
  const kept = localStatus.fetchHistory({ query: waiting.query, first: 'f'.repeat(40), now });
  assert.deepEqual([kept.complete, kept.line.length], [true, 200], 'the waiting commit 120 stays in the rows and the run starts after it');
  assert.match(localStatus.judge(kept.line.map(node => localStatus.toRow(node, { count: 79, digest: 'x' })), { now, reachedFirst: kept.complete }).problems.join(), /older than the limit/);
  const fresh = reader(build(n => ok(new Date(now - n * hour).toISOString())).map((node, n) => n === 130 ? { ...node, status: { contexts: [{ context: 'conditional-qa/local', state: 'FAILURE', description: 'FAIL 78/79: S070', createdAt: new Date(now - hour).toISOString() }] } } : node));
  assert.equal(localStatus.fetchHistory({ query: fresh.query, first: 'f'.repeat(40), now }).line.length, 200, 'a retry that failed an hour ago is read and alerts');
  const capped = localStatus.fetchHistory({ query: reader(build(() => null)).query, first: 'f'.repeat(40), now, limit: 1000 });
  assert.deepEqual([capped.complete, capped.line.length], [false, 300], 'nothing settled: the read runs out without completing');
  const pending = build(() => null);
  pending[148].parents.nodes = [{ oid: pending[150].oid }];
  const cappedAtMerge = localStatus.fetchHistory({ query: reader(pending).query, first: pending[150].oid, now, limit: 150 });
  assert.deepEqual([cappedAtMerge.complete, cappedAtMerge.line.length], [false, 149], 'the prefetched parent is outside the scan limit');
});
test('a failed full page retries its cursor in smaller pages and a lasting error fails the status read', () => {
  const head = '1'.repeat(40), middle = '2'.repeat(40), calls = [], waits = [];
  const query = (text, { ref, after }) => {
    calls.push([ref, after, Number(text.match(/history\(first:(\d+)/)[1])]);
    if (calls.length === 2) throw Error('HTTP 502');
    const oid = after === 'next' ? middle : after === 'last' ? localStatus.FIRST_COMMIT : head;
    const parent = oid === head ? middle : localStatus.FIRST_COMMIT;
    const node = { oid, parents: { nodes: [{ oid: parent }] }, file: null, status: null };
    const pageInfo = { hasNextPage: oid !== localStatus.FIRST_COMMIT, endCursor: oid === head ? 'next' : 'last' };
    return { data: { repository: { object: { history: { pageInfo, nodes: [node] } } } } };
  };
  assert.equal(localStatus.fetchHistory({ query, pause: ms => waits.push(ms) }).reachedFirst, true);
  assert.deepEqual(calls, [['master', undefined, 100], [head, 'next', 100], [head, 'next', 50], [head, 'last', 50]]);
  assert.equal(waits.length, 1);
  assert.throws(() => localStatus.fetchHistory({ query: () => { throw Error('HTTP 502'); }, pause: () => {} }), /502/);
});
test('no conditional job polls the PC; the status check is read-only', () => {
  const yml = name => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8').replace(/\r\n/g, '\n');
  const push = yml('conditional-qa.yml'), status = yml('conditional-qa-local.yml');
  assert.match(push, /local-registration:\n\s+needs: hosted/); assert.doesNotMatch(push, /timeout-minutes: 160/);
  assert.doesNotMatch(push, /(?:actions|statuses): write/);
  assert.match(status, /group: conditional-local-status\n  queue: max/);
  assert.doesNotMatch(push, /cancel-in-progress: true/, 'a running hosted verification is never cut off');
  assert.match(status,/workflow_run:\n\s+workflows: \[conditional-qa\]\n\s+types: \[completed\]\n\s+branches: \[master\]/, 'a delayed schedule cannot be the only trigger');
  assert.match(status, /schedule:\n\s+- cron: '23 1,13 \* \* \*'/, '12-01 워크플로우 다이어트: 30분 cron을 하루 2회(12시간) 뒷받침으로 축소'); assert.doesNotMatch(status, /\*\/30/, '30분 cron은 두지 않는다'); assert.doesNotMatch(status, /^on:\n\s+push:/m, 'a push trigger would make 원격ci wait on it'); assert.match(status, /timeout-minutes: 10/); assert.doesNotMatch(status, /: write/);
  const { 판정하기 } = require('../tools/ci빨간불.js');
  const seen = 판정하기([{ workflowName: 'conditional-qa-local', event: 'workflow_run', status: 'completed', conclusion: 'failure', createdAt: '2026-11-04T00:00:00Z', headSha: 'a', databaseId: 1 }]);
  assert.equal(seen[0].상태, '빨강', 'the alert reads this trigger');
});
// 12-03 GitHub diet: a records-only push no longer starts Windows + Linux runners, one daily run backs the filter up,
// and bursts queue behind the running commit.
test('the hosted run skips only records pushes, queues bursts per branch and runs daily', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 'utf8').replace(/\r\n/g, '\n');
  const { 푸시필터, 걸리나 } = require('../tools/원격ci.js');
  const filter = 푸시필터(workflow);
  assert.equal(filter.종류, 'paths-ignore', 'tools/원격ci.js reads the filter, so a skipped push carries the last hosted verdict');
  assert.deepEqual(filter.패턴, ['docs/_ops/트랙.md', 'docs/_ops/결정.md', 'docs/_ops/보관/**', 'docs/_ops/*.jsonl', `docs/_ops/${'관문_자동화'}.md`, // 조각으로 적는다: 그대로 적으면 그 문서를 고칠 때마다 이 시험이 붙는다(12-22)
    'docs/현장노트/**', 'docs/현장카드/**', 'docs/마케팅/기획장부/*.md', 'docs/마케팅/기획장부/보관/**',
    'docs/마케팅/기획장부/손글씨이름_후보.json', 'docs/마케팅/채널성과.md', 'docs/마케팅/*/게시/게시결과.json', 'docs/마케팅/*/게시/작업실.json',
    'docs/마케팅/*/게시/오디오청취.json', 'docs/마케팅/*/게시/화면글검사.json',
    'docs/SHIFT/*.md', 'docs/SHIFT/AI바우처_등록준비_20261204/*.md',
    'docs/참고카드/**', 'docs/지원사업/**', 'docs/오리진/**',
    'docs/AI_계정과_크레딧.md', 'docs/AI_운영원칙.md', 'docs/문서_지도.md', 'AGENTS.md', 'DESIGN.md', 'GEMINI.md', 'CLAUDE.md',
    'tools/argon-schedules/README.md', 'tools/argon-schedules/configuration/paused.json'], 'only records and operating notes; a new entry needs a read trace of the hosted tests first');
  const hosted = [...new Set(manifest.cases.filter(row => row.route !== 'local').map(row => row.file))];
  assert.equal(hosted.length, 65);
  const own = fs.readdirSync(path.join(root, 'tools/conditional-qa')).map(name => `tools/conditional-qa/${name}`);
  // tests/판본글잇기.test.js (linux) probes every docs/마케팅/<folder>/ for these two files, the planning ledger included (12-03 read trace).
  const probed = ['판본렌더.mjs', '판본지도.json'].map(name => `docs/마케팅/기획장부/${name}`);
  for (const file of [...hosted, ...own, ...probed, '.github/workflows/conditional-qa.yml', 'tools/원격ci.js', 'tools/argon-schedules/configuration/docs.json', 'docs/_ops/prism_접점등록.json'])
    assert.equal(걸리나(filter, [file]), true, `${file} still starts the hosted run`);
  assert.equal(걸리나(filter, ['docs/_ops/트랙.md', 'docs/_ops/결정.md', 'docs/현장노트/git_줄끝_잠금.md', 'docs/_ops/보관/트랙_2026-11.md', 'docs/마케팅/기획장부/제작절차.md', 'AGENTS.md']), false, 'a records-only push skips it');
  assert.equal(걸리나(filter, ['docs/_ops/트랙.md', hosted[0]]), true, 'a records push that also touches a registered test runs it');
  assert.match(workflow, /\n  schedule:\n    - cron: '45 18 \* \* \*'/, 'the daily 03:45 KST run checks the newest master after filtered or replaced pushes');
  assert.match(workflow, /\nconcurrency:\n  group: >-\n    conditional-batch-/);
  assert.doesNotMatch(workflow, /github\.sha \}\}\n  cancel-in-progress/, 'a group per commit let every push start its own runners');
  // Every trigger reaches local-registration, and wait-local has to trust each one, or that run turns red without reading the PC.
  const events = [...workflow.split('\non:\n')[1].split(/\n(?=\S)/)[0].matchAll(/^  ([a-z_]+):/gm)].map(match => match[1]);
  assert.deepEqual(events, ['push', 'schedule', 'workflow_dispatch']);
  const coverage = workflow.split('\n  local-registration:\n')[1];
  assert.doesNotMatch(coverage.split('\n    runs-on:')[0], /event_name/, 'the daily run also reads the separate PC status');
  const { TRUSTED_EVENTS } = require('../tools/conditional-qa/wait-local.cjs');
  for (const event of events) assert.ok(TRUSTED_EVENTS.includes(event), event);
});
test('wait-local trusts only master runs of this repository started by a push, by hand or by the daily schedule', () => {
  const { trusted } = require('../tools/conditional-qa/wait-local.cjs');
  const env = event => ({ GITHUB_REPOSITORY: github.REPO, GITHUB_REF: 'refs/heads/master', GITHUB_EVENT_NAME: event });
  for (const event of ['push', 'workflow_dispatch', 'schedule']) assert.equal(trusted(env(event)), true, event);
  for (const event of ['pull_request', 'pull_request_target', 'workflow_run', 'repository_dispatch', '', undefined]) assert.equal(trusted(env(event)), false, String(event));
  assert.equal(trusted({ ...env('schedule'), GITHUB_REF: 'refs/heads/other' }), false);
  assert.equal(trusted({ ...env('schedule'), GITHUB_REPOSITORY: 'someone/fork' }), false);
  // The script refuses before it reads or writes anything, so an untrusted run never publishes or cancels.
  const child = require('node:child_process').spawnSync(process.execPath, [path.join(root, 'tools/conditional-qa/wait-local.cjs')],
    { encoding: 'utf8', env: { ...process.env, ...env('pull_request'), GITHUB_SHA: commit, GITHUB_RUN_ID: '1' } });
  assert.notEqual(child.status, 0); assert.match(child.stderr, /restricted to the trusted master branch/);
});

test('a failed NOT RUN publication keeps the pending registration repair until it is posted', () => {
  const { publishNotRun } = require('../tools/conditional-qa/worker.cjs');
  const item = { commit, status: 'not-run-pending', notRun: { reason: 'untouched' }, resumePending: true };
  const queue = { items: [item] };
  assert.equal(publishNotRun(queue, () => { throw Error('offline'); }), 0);
  let wakes = 0;
  resumeFinished(queue, () => { wakes++; return true; });
  assert.equal(wakes, 0);
  assert.equal(item.resumePending, true);
  assert.equal(publishNotRun(queue, () => {}), 1);
  resumeFinished(queue, (sha, options) => { if (sha === commit && options.registrationOnly) wakes++; return true; });
  assert.equal(wakes, 1);
  assert.equal(item.resumePending, false);
});

test('a commit whose hosted run waits for its registration is posted before a long list of older NOT RUN lines', () => {
  const { publishNotRun } = require('../tools/conditional-qa/worker.cjs');
  const line = (commit, extra) => ({ commit, status: 'not-run-pending', notRun: { reason: 'untouched' }, ...extra });
  const queue = { items: [line('old-1'), line('old-2'), line('old-3'), line('new-1', { registrationPending: true }), line('new-2', { registrationPending: true })] };
  const posted = [], publish = id => { posted.push(id); };
  assert.equal(publishNotRun(queue, publish, 3), 3);
  assert.deepEqual(posted, ['new-2', 'new-1', 'old-1']);
  assert.deepEqual(queue.items.map(row => row.status), ['not-run', 'not-run-pending', 'not-run-pending', 'not-run', 'not-run']);
  assert.deepEqual(queue.items.map(row => [!!row.registrationPending, !!row.resumePending]), [[false, false], [false, false], [false, false], [false, true], [false, true]]);
  assert.equal(publishNotRun(queue, publish, 3), 2);
  assert.deepEqual(posted.slice(3), ['old-2', 'old-3'], 'the older lines still go oldest first and none is left out');
});

test('a finished commit stays flagged until its runs settle, and one cancelled after that is found again', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(letter => letter.repeat(40));
  const queue = { items: [{ commit: a, status: 'passed', resumePending: true, resumeError: 'old' }, { commit: b, status: 'failed', resumePending: true }, { commit: c, status: 'passed', resumePending: true }, { commit: d, status: 'passed' }] };
  const asked = [];
  resumeFinished(queue, (commit, { localPassed }) => { asked.push([commit, localPassed]); if (commit === c) throw Error('network'); return commit === a; });
  assert.deepEqual(asked, [[a, true], [b, false], [c, true]]);
  assert.equal(queue.items[0].resumePending, false); assert.equal(queue.items[0].resumeError, undefined);
  assert.equal(queue.items[1].resumePending, true, 'a run still in progress is looked at again');
  assert.equal(queue.items[2].resumePending, true); assert.equal(queue.items[2].resumeError, 'network');
  const many = { items: Array.from({ length: 12 }, () => ({ commit: a, status: 'passed', resumePending: true })) };
  let calls = 0; resumeFinished(many, () => { calls++; return true; }); assert.equal(calls, 10);
  // Ten commits that cannot settle never keep the next one from being looked at.
  const stuck = { items: Array.from({ length: 12 }, (_, i) => ({ commit: String(i), status: 'passed', resumePending: true })) };
  const tried = []; resumeFinished(stuck, commit => { tried.push(commit); throw Error('refused'); }, 1);
  assert.deepEqual(tried, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  tried.length = 0; resumeFinished(stuck, commit => { tried.push(commit); return commit === '11'; }, 2);
  assert.deepEqual(tried.slice(0, 2), ['10', '11']); assert.equal(stuck.items[11].resumePending, false);

  const sweep = { items: [{ commit: a, status: 'passed' }, { commit: b, status: 'failed' }, { commit: c, status: 'queued' }, { commit: d, status: 'passed' }] };
  markCancelledRuns(sweep, new Map([[a, '1:1'], [b, '2:1'], [c, '3:1']]));
  assert.deepEqual(sweep.items.map(row => row.resumePending), [true, true, undefined, undefined], 'no local result yet means the run keeps waiting');
  sweep.items[0].resumePending = false;
  markCancelledRuns(sweep, new Map([[a, '1:1']])); assert.equal(sweep.items[0].resumePending, false, 'a run that was left alone is not looked at every tick');
  markCancelledRuns(sweep, new Map([[a, '1:2']])); assert.equal(sweep.items[0].resumePending, true, 'a new attempt cancelled again is');
  const unpublished = { items: [{ commit: a, status: 'failed', publicationError: true }, { commit: b, status: 'passed', publicationError: true }] };
  markCancelledRuns(unpublished, new Map([[a, '1:1'], [b, '2:1']]));
  assert.equal(unpublished.items[0].resumePending, undefined, 'an unpublished failure still reads as running'); assert.equal(unpublished.items[1].resumePending, true);
  // It is published again, then woken; one that still cannot be published stays flagged, and nothing else is written.
  const owed = { items: [{ commit: a, status: 'failed', publicationError: true }, { commit: b, status: 'failed', publicationError: true }, { commit: c, status: 'retry', publicationError: true }, { commit: d, status: 'failed' }] };
  const sent = []; republishFailures(owed, (commit, state, text) => { if (commit === b) throw Error('HTTP 500'); sent.push([commit, state, text]); });
  assert.equal(sent.length, 1); assert.equal(sent[0][0], a); assert.equal(sent[0][1], 'failure'); assert.match(sent[0][2], /incomplete/);
  assert.equal(owed.items[0].publicationError, undefined); assert.equal(owed.items[0].resumePending, true);
  assert.equal(owed.items[1].publicationError, true); assert.equal(owed.items[1].resumePending, undefined);
  markCancelledRuns(owed, new Map([[a, '1:1'], [b, '2:1']]));
  assert.equal(owed.items[0].resumePending, true); assert.equal(owed.items[1].resumePending, undefined);

  const pages = [Array.from({ length: 100 }, (_, i) => ({ id: i, run_attempt: 1, head_sha: i ? `sha${i}` : a })), [{ id: 500, run_attempt: 3, head_sha: a }, { id: 501, run_attempt: 1, head_sha: b }]], asks = [];
  const found = github.cancelledRuns(endpoint => { asks.push(endpoint); return { workflow_runs: pages[asks.length - 1] }; });
  assert.equal(found.get(a), '0:1', 'the newest run of a commit counts'); assert.equal(found.get(b), '501:1'); assert.equal(asks.length, 2);
  assert.match(asks[0], /conditional-qa\.yml\/runs\?branch=master&status=cancelled&per_page=100&page=1$/);
  assert.equal(github.cancelledRuns(() => ({ workflow_runs: pages[0] }), 1).size, 100);
});

const turn = () => new Promise(resolve => setImmediate(resolve));
async function until(check) { for (let n = 0; n < 2000; n++) { if (check()) return; await turn(); } assert.fail('never happened'); }
test('every checkout verifies a different commit at once, and no checkout or commit is used twice at a time', async () => {
  const queue = ['a', 'b', 'c', 'd', 'e'], busy = new Set(), seen = []; let widest = 0, finished = 0;
  await runPool({ slots: ['main', 'two'], pick: () => queue.shift(), finished: () => finished++, run: async (item, slot) => {
    assert.equal(busy.has(slot), false, 'one verification per checkout'); busy.add(slot); widest = Math.max(widest, busy.size); seen.push(item);
    await turn(); busy.delete(slot);
  } });
  assert.equal(widest, 2); assert.deepEqual([...seen].sort(), ['a', 'b', 'c', 'd', 'e']); assert.ok(finished >= 1);
  let alone = 0; const single = ['a', 'b', 'c'];
  await runPool({ slots: ['main'], pick: () => single.shift(), run: async () => { alone++; assert.equal(alone, 1); await turn(); alone--; } });
  assert.equal(single.length, 0);
});
test('a busy PC holds the first verification until it has stayed calm', async () => {
  const queue = ['a'], started = []; let open = false, asked = 0;
  const pool = runPool({ slots: ['main'], pick: () => queue.shift(), recheckMs: 1, mayOpenFirst: () => { asked++; return open; }, run: async item => { started.push(item); } });
  await until(() => asked >= 3);
  assert.deepEqual(started, [], 'waiting is not the end of the tick'); assert.deepEqual(queue, ['a']);
  open = true; await pool; assert.deepEqual(started, ['a']);
  let at = 0;
  const gate = calmGate(reading => reading !== null && reading < 85, { now: () => at, calmMs: 100 });
  const read = reading => { gate.observe(reading); return gate.calm(); };
  assert.equal(read(null), false, 'no reading yet is no room');
  assert.equal(read(80), false, 'one reading under the limit is not calm'); at = 99; assert.equal(read(80), false);
  at = 100; assert.equal(read(80), true, 'calm for the whole stretch');
  at = 101; assert.equal(read(85), false, 'a reading at the limit starts it over');
  at = 110; assert.equal(read(10), false); at = 209; assert.equal(read(10), false); at = 210; assert.equal(read(10), true);
  at = 10_000; assert.equal(read(100), false, 'no matter how long it has been waiting, a saturated PC stays held');
  at = 10_100; assert.equal(read(10), false); at = 10_200; assert.equal(read(10), true);
  gate.reset(); assert.equal(gate.calm(), false, 'a verification just opened: the stretch starts over');
  at = 10_250; assert.equal(read(10), false); at = 10_350; assert.equal(read(10), true);
});
test('a held pool with a failure ends, and an error while choosing never leaves a running verification behind', async () => {
  const none = []; await assert.rejects(runPool({ slots: ['main'], pick: () => assert.fail('held'), run: async () => {}, recheckMs: 1, mayOpenFirst: () => { throw Error('load unreadable'); } }), /load unreadable/); assert.deepEqual(none, []);
  let finishSlow, ended = false, settled = false, picks = 0;
  const slow = new Promise(resolve => { finishSlow = resolve; });
  const pool = runPool({ slots: ['main', 'two'], recheckMs: 1, pick: () => { if (++picks === 2) throw Error('disk unreadable'); return 'slow'; }, run: async () => { await slow; ended = true; } }).catch(error => { settled = error.message; });
  for (let n = 0; n < 50; n++) await turn();
  assert.equal(settled, false); finishSlow(); await pool;
  assert.equal(settled, 'disk unreadable'); assert.equal(ended, true);
});
test('another verification waits until the PC has room', async () => {
  const queue = ['a', 'b'], started = []; let room = false, asked = 0, finishFirst;
  const first = new Promise(resolve => { finishFirst = resolve; });
  const pool = runPool({ slots: ['main', 'two'], pick: () => queue.shift(), recheckMs: 1, mayOpenAnother: () => { asked++; return room; },
    run: async (item, slot) => { started.push([item, slot]); if (item === 'a') await first; } });
  await until(() => asked >= 3);
  assert.deepEqual(started, [['a', 'main']], 'held, and the commit stays in the queue');
  assert.deepEqual(queue, ['b']);
  room = true; await until(() => started.length === 2);
  assert.deepEqual(started[1], ['b', 'two']);
  finishFirst(); await pool;
});
test('a failure opens nothing new, and the pool outlives the verification still running', async () => {
  const queue = ['bad', 'slow', 'never'], started = []; let finishSlow, slowEnded = false, settled = false;
  const slow = new Promise(resolve => { finishSlow = resolve; });
  const pool = runPool({ slots: ['main', 'two'], pick: () => queue.shift(), recheckMs: 1, run: async item => {
    started.push(item);
    if (item === 'bad') { await turn(); throw Error('worker failure'); }
    await slow; slowEnded = true;
  } }).catch(error => { settled = error.message; });
  for (let n = 0; n < 50; n++) await turn();
  assert.equal(settled, false, 'the lock must outlive the running verification');
  finishSlow(); await pool;
  assert.equal(settled, 'worker failure'); assert.equal(slowEnded, true); assert.deepEqual(started, ['bad', 'slow']); assert.deepEqual(queue, ['never']);
  const late = ['a', 'b'], ran = [];
  await assert.rejects(runPool({ slots: ['main'], pick: () => late.shift(), recheckMs: 1, finished: () => { throw Error('fetch failed'); }, run: async item => { ran.push(item); await turn(); } }), /fetch failed/);
  assert.deepEqual(ran, ['a'], 'a failed refresh opens nothing on a stale queue');
});
test('a checkout that fails outside the tests stops for this tick and the others carry on', async () => {
  const queue = ['a', 'b', 'c'], used = [];
  await runPool({ slots: ['main', 'two'], pick: () => queue.shift(), recheckMs: 1, run: async (item, slot) => { used.push([item, slot]); await turn(); return { retireSlot: slot === 'main' }; } });
  assert.equal(used.filter(row => row[1] === 'main').length, 1); assert.equal(queue.length, 0);
  const left = ['a', 'b', 'c'], tried = [];
  await runPool({ slots: ['main', 'two'], pick: () => left.shift(), recheckMs: 1, run: async item => { tried.push(item); await turn(); return { retireSlot: true }; } });
  assert.deepEqual(tried, ['a', 'b']); assert.deepEqual(left, ['c'], 'the rest stay queued instead of failing one after another');
});
test('the load reading covers a real window and stays unknown until then', () => {
  let at = 0, idle = 1000, busy = 0;
  const meter = cpuMeter({ now: () => at, windowMs: 20, cpus: () => [{ times: { user: busy, nice: 0, sys: 0, irq: 0, idle } }] });
  assert.equal(meter(), null);
  at = 10; busy = 500; assert.equal(meter(), null, 'too short a window is no reading');
  at = 20; idle = 1100; busy = 400; assert.equal(meter(), 80);
  at = 25; idle = 2000; assert.equal(meter(), 80, 'the last reading stands until the next window ends');
  at = 40; assert.equal(meter(), 0);
  const plenty = 32 * 1024 ** 3;
  for (const room of [roomForFirst, roomForAnother]) assert.equal(room(null, plenty), false, 'no reading is no room');
  assert.equal(roomForFirst(84, plenty), true); assert.equal(roomForFirst(85, plenty), false);
  assert.equal(roomForFirst(10, 3 * 1024 ** 3), true); assert.equal(roomForFirst(10, 3 * 1024 ** 3 - 1), false);
  assert.equal(roomForAnother(69, plenty), true); assert.equal(roomForAnother(70, plenty), false);
  assert.equal(roomForAnother(10, 6 * 1024 ** 3), true); assert.equal(roomForAnother(10, 6 * 1024 ** 3 - 1), false);
});
test('a passed run keeps its receipt, TAP and events and drops the rest without following links', t => {
  const dir = scratch(t), output = path.join(dir, 'run'), outside = path.join(dir, 'outside');
  const put = (file, text = 'x') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  for (const file of ['result.json', 'started.json', 'runner.log', 'profile-watchdog.json']) put(path.join(output, file));
  for (const profile of ['default', 'client']) for (const file of ['tests.tap', 'events.jsonl', 'process.log']) put(path.join(output, profile, file));
  put(path.join(output, 'client/database/base/1'), 'row'); put(path.join(output, 'client/server.log')); put(path.join(output, 'default/synk_speaking_qa_out/result.json')); put(path.join(output, 'default/temp/cv_debug.log'));
  put(path.join(outside, 'theirs.txt'), 'theirs');
  fs.symlinkSync(outside, path.join(output, 'default/linked'), 'junction');
  trimPassedRun(output);
  for (const file of ['result.json', 'started.json', 'runner.log', 'profile-watchdog.json', 'default/tests.tap', 'default/events.jsonl', 'default/process.log', 'client/tests.tap', 'client/events.jsonl', 'client/process.log']) assert.ok(fs.existsSync(path.join(output, file)), file);
  for (const file of ['client/database', 'client/server.log', 'default/synk_speaking_qa_out', 'default/temp', 'default/linked']) assert.equal(fs.existsSync(path.join(output, file)), false, file);
  assert.equal(fs.readFileSync(path.join(outside, 'theirs.txt'), 'utf8'), 'theirs');
});
test('only a provisioned slot is used, it follows the registered inputs, and it is never released as a candidate', t => {
  const dir = scratch(t), state = path.join(dir, 'state'), repo = github.REPO;
  const owned = at => { write(path.join(at, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state: at }); write(path.join(at, 'config.json'), { version: 1, repo, state: at, root: path.join(at, 'workspace/SYNK-appsscript') }); };
  owned(state); write(path.join(state, 'inputs.json'), { version: 1, files: ['current'] });
  assert.deepEqual(slotConfigs(state), [], 'no slots folder is the single checkout');
  const [two, three, four] = [2, 3, 4].map(n => slotState(state, n));
  owned(two); write(path.join(two, 'slot.json'), { version: 1, number: 2 }); write(path.join(two, 'inputs.json'), { version: 1, files: ['stale'] });
  owned(three);
  write(path.join(four, 'slot.json'), { version: 1, number: 4 }); write(path.join(four, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state });
  const logged = t.mock.method(console, 'error', () => {});
  assert.deepEqual(slotConfigs(state).map(row => row.state), [two], 'unfinished and foreign slots stay out');
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(two, 'inputs.json'))).files, ['current']);
  write(path.join(two, 'context.json'), { version: 1, root: path.join(two, 'workspace/SYNK-appsscript'), candidate: false, pinned: [] });
  assert.throws(() => release(two), /Only a candidate/);
  assert.ok(fs.existsSync(path.join(two, 'slot.json')));
});
// 11-24 the state folder went to another drive behind a junction. Node loaded run.cjs from the real folder, the context still named the junction,
// and run.cjs refused every commit with "Local QA requires an explicitly prepared, isolated workspace". The worker now hands on the real folder.
test('a worker state moved behind a junction hands on its real folder, and another folder is still refused', t => {
  const dir = scratch(t), moved = path.join(dir, 'moved/state'), state = path.join(dir, 'state'), repo = github.REPO;
  fs.mkdirSync(moved, { recursive: true }); fs.symlinkSync(moved, state, 'junction');
  const owned = at => { write(path.join(at, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state: at }); write(path.join(at, 'config.json'), { version: 1, repo, state: at, root: path.join(at, 'workspace/SYNK-appsscript') }); };
  owned(state); write(path.join(state, 'inputs.json'), { version: 1, files: [] });
  const two = slotState(state, 2); owned(two); write(path.join(two, 'slot.json'), { version: 1, number: 2 });
  const real = fs.realpathSync(state);
  assert.notEqual(real, path.resolve(state));
  const config = loadConfig(state);
  assert.equal(config.state, real); assert.equal(config.root, path.join(real, 'workspace/SYNK-appsscript'));
  // run.cjs compares context.root with the root of its own real path: a module under the junction must load from config.root.
  const probe = path.join(state, 'workspace/SYNK-appsscript/tools/conditional-qa/probe.cjs');
  fs.mkdirSync(path.dirname(probe), { recursive: true }); fs.writeFileSync(probe, "module.exports = require('node:path').resolve(__dirname, '../..');\n");
  assert.equal(require(probe), config.root);
  assert.deepEqual(slotConfigs(state).map(row => [row.state, row.root]), [[path.join(real, 'slots', '2'), path.join(real, 'slots', '2', 'workspace/SYNK-appsscript')]]);
  const other = path.join(dir, 'other');
  write(path.join(other, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state });
  write(path.join(other, 'config.json'), { version: 1, repo, state, root: path.join(state, 'workspace/SYNK-appsscript') });
  assert.throws(() => loadConfig(other), /not owned by this worker/);
  write(path.join(state, 'config.json'), { version: 1, repo, state, root: path.join(dir, 'elsewhere/workspace/SYNK-appsscript') });
  assert.throws(() => loadConfig(state), /Invalid worker configuration/);
});

// The whole tick on two checkouts, with git, GitHub and the test run replaced and the receipts, queue file and lock real.
// A tick's disk room is injected: GitHub runners sit near the 15 GiB limit, so reading the real disk failed nine tests whenever one dipped below it (2026-11-05).
test('evenly distributed public workflow queues per ref preserve pending pushes and keep retries in their lane', () => {
  for (const [name, key] of [['conditional-qa','conditional'], ['syntax-check','syntax'], ['wide-tests','wide']]) {
    const text = fs.readFileSync(path.join(root, '.github/workflows', name + '.yml'), 'utf8').replace(/\r/g, '');
    const policy = text.split('\nconcurrency:\n')[1].split('\njobs:')[0].trim().replace(/\s+/g, ' ');
    // One bucket per final digit, paired five apart for the two-platform conditional job.
    const lanes = key === 'conditional' ? 5 : 10;
    const labels = 'abcdefghij'.slice(0, lanes);
    const branches = [...labels.slice(0, -1)].map((label, i) => {
      const digit = n => "endsWith(github.run_number, '" + n + "')";
      const match = lanes === 10 ? digit(i) : '(' + digit(i) + ' || ' + digit(i + lanes) + ')';
      return match + " && '" + label + "' || ";
    });
    assert.equal(policy, 'group: >- ' + key + '-batch-${{ github.ref }}-${{ ' +
      "github.event.repository.private != false && 'private' || " +
      branches.join('') + "'" + labels.at(-1) + "'" +
      " }} cancel-in-progress: false queue: max", name);
  }
});

const roomyDisk = () => ({ bsize: 4096n, bavail: 1n << 30n });
function tickFixture(t, commits, { slot = true } = {}) {
  const dir = scratch(t), state = path.join(dir, 'state'), repo = github.REPO, head = commits.at(-1);
  const owned = at => { write(path.join(at, 'owner.json'), { version: 1, purpose: 'synk-conditional-qa', state: at }); write(path.join(at, 'config.json'), { version: 1, repo, state: at, root: path.join(at, 'workspace/SYNK-appsscript') }); };
  owned(state); write(path.join(state, 'inputs.json'), { version: 1, files: [] });
  for (let number = 2; number <= (slot === true ? 2 : Number(slot)); number++) {
    const dir = slotState(state, number); owned(dir); write(path.join(dir, 'slot.json'), { version: 1, number });
  }
  write(path.join(state, 'queue.json'), { version: 1, seen: head, nextTurn: 'recent', items: commits.map(commit => ({ commit, status: 'queued' })) });
  const published = [], bytes = fs.readFileSync(path.join(root, 'tools/conditional-qa/cases.json'), 'utf8');
  const hub = { ...github, publish: (commit, stateName, text) => { published.push([commit, stateName, text]); }, resumeWaitingWorkflow: () => true, cancelledRuns: () => new Map() };
  const runGit = (cwd, args) => { if (args[0] === 'rev-parse') return head; if (args[0] === 'rev-list') return ''; if (args[0] === 'show') return bytes; return ''; };
  const receiptFor = commit => ({ version: 1, commit, manifestDigest: manifest.digest, expected: selected.length, passed: selected.length, ok: true, candidate: false, sourceUnchanged: true, inputsUnchanged: true, rows: selected.map(row => ({ ...row, status: 'pass' })) });
  const queue = () => JSON.parse(fs.readFileSync(path.join(state, 'queue.json'))).items;
  return { state, published, queue, receiptFor, deps: { hub, runGit, cloneRoot: config => config.root, first: reading => reading !== null && reading < 85, room: () => true, meter: () => 10, recheckMs: 1, warmUpMs: 0, calmMs: 0, slept: () => false, statfs: roomyDisk } };
}
const tickCommits = n => Array.from({ length: n }, (_, i) => String(i + 1).repeat(40).slice(0, 40));
test('install rejects omitted, duplicated or glued catch-up arguments before planning a scheduled action', () => {
  const installer = require.resolve('../tools/conditional-qa/install.cjs');
  for (const args of [['--after'], ['--through'], ['--through', '--after'], ['--after=abc'], ['--through=x'], ['--after','a','--after','b']]) {
    const res = require('node:child_process').spawnSync(process.execPath, [installer, ...args], { encoding: 'utf8', windowsHide: true });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Missing or duplicate option|separate arguments/);
  }
});

test('idle schedule with no pushes after the protected head still runs that head', async t => {
  t.mock.method(os, 'freemem', () => 12 * 1024 ** 3);
  const commits = tickCommits(2), f = tickFixture(t, commits);
  const done = await tick(f.state, { ...f.deps, idleOnly: true, interval: commits, fullRunEveryMs: 60000,
    verifyCommit: async (config, commit, output) => {
      assert.equal(commit, commits[1]);
      write(path.join(output, 'result.json'), f.receiptFor(commit));
      return { count: selected.length, digest: manifest.digest };
    } });
  assert.equal(done.slots, 1);
  assert.deepEqual(f.queue().map(row => row.status), ['queued', 'passed']);
});

test('idle schedule requires sustained spare CPU and memory and refuses incomplete readings', () => {
  const { idleRoom } = require('../tools/conditional-qa/worker.cjs');
  const enough = 8 * 1024 ** 3;
  for (const value of [null, undefined, NaN, -1, 45, 100]) assert.equal(idleRoom(value, enough), false);
  assert.equal(idleRoom(44, enough - 1), false);
  assert.equal(idleRoom(44, enough), true);
  let clock = 0;
  const guard = calmGate(busy => idleRoom(busy, enough), { now: () => clock });
  guard.observe(10); clock += 119999; assert.equal(guard.calm(), false);
  guard.observe(45); clock++; guard.observe(10); assert.equal(guard.calm(), false);
  clock += 120000; guard.observe(10); assert.equal(guard.calm(), true);
});

test('idle catch-up opens at most one wave on distinct checkouts under sustained spare capacity', async t => {
  let memory = 0;
  t.mock.method(os, 'freemem', () => memory * 1024 ** 3);
  for (const [cpu, ram, disk, expected, warmUpMs = 0] of [
    [10, 16, 25, 3], [25, 16, 25, 2], [35, 16, 25, 1], [10, 15, 25, 2],
    [10, 11, 25, 1], [10, 16, 24, 2], [10, 16, 19, 1], [10, 16, 25, 1, 60000],
  ]) {
    memory = ram;
    const commits = tickCommits(6), f = tickFixture(t, commits, { slot: 3 });
    const running = new Set(), seen = [];
    let peak = 0, samples = 0;
    const { promise, resolve } = Promise.withResolvers();
    // Let each checkout see fresh samples before the first one can finish, even on a slow host.
    const meter = () => { if (++samples === 5) resolve(); return cpu; };
    const stats = await tick(f.state, { ...f.deps, meter, warmUpMs,
      statfs: () => ({ bsize: 1n << 30n, bavail: BigInt(disk) }),
      idleOnly: true, interval: [commits[0], commits[5]],
      verifyCommit: async (config, commit, output) => {
        seen.push(commit); running.add(config.root); peak = Math.max(peak, running.size);
        await promise;
        assert.ok(fs.existsSync(path.join(f.state, 'worker.lock')));
        running.delete(config.root);
        write(path.join(output, 'result.json'), f.receiptFor(commit));
        return { count: selected.length, digest: manifest.digest };
      } });
    assert.equal(stats.slots, 3);
    assert.equal(peak, expected, [cpu, ram, disk, warmUpMs].join('/'));
    assert.deepEqual(seen, [commits[5], commits[1], commits[4]].slice(0, expected));
    assert.equal(f.queue().filter(row => row.status === 'passed').length, expected);
    assert.equal(f.queue().filter(row => row.status === 'queued').length, commits.length - expected);
    assert.equal(fs.existsSync(path.join(f.state, 'worker.lock')), false);
  }
});

test('idle schedule protects every catch-up commit from a newer full pass and leaves earlier records alone', async t => {
  t.mock.method(os, 'freemem', () => 12 * 1024 ** 3);
  const commits = tickCommits(6), f = tickFixture(t, commits, { slot: false }), seen = [];
  const before = f.queue().slice(0, 2);
  const options = { ...f.deps, idleOnly: true, interval: [commits[1], commits[3]], fullRunEveryMs: 6 * 3600000,
    verifyCommit: async (config, commit, output) => {
      seen.push(commit);
      write(path.join(output, 'result.json'), f.receiptFor(commit));
      return { count: selected.length, digest: manifest.digest };
    } };
  const busy = await tick(f.state, { ...options, meter: () => 45, holdTickMs: 1 });
  assert.ok(busy.roomHeld > 0); assert.deepEqual(seen, []);
  const done = await tick(f.state, options);
  assert.equal(done.slots, 1);
  assert.deepEqual(seen, [commits[5]]);
  assert.equal(fs.existsSync(path.join(f.state, 'worker.lock')), false);
  for (const count of [2, 3]) {
    await tick(f.state, options);
    assert.equal(seen.length, count);
    assert.equal(fs.existsSync(path.join(f.state, 'worker.lock')), false);
  }
  assert.deepEqual(new Set(seen), new Set([commits[2], commits[3], commits[5]]));
  assert.deepEqual(f.queue().slice(0, 2), before);
  assert.deepEqual(f.queue().slice(2).map(i => i.status), ['passed','passed','not-run','passed']);
  await assert.rejects(tick(f.state, { ...options, requestedCommits: [commits[0]] }), /Scheduled options/);
  await assert.rejects(tick(f.state, { ...options, interval: [commits[0], 'a'.repeat(40)] }), /boundary/);
});

test('a tick below the disk limit keeps its place and opens nothing', async t => {
  const commits = tickCommits(2), f = tickFixture(t, commits);
  const summary = await tick(f.state, { ...f.deps, statfs: () => ({ bsize: 4096n, bavail: 1024n }), verifyCommit: () => assert.fail('no room on the disk') });
  assert.equal(summary.diskWait.requiredBytes, 15 * 1024 ** 3);
  assert.deepEqual(f.queue().map(row => row.status), ['queued', 'queued']);
});
test('a tick verifies on both checkouts at once, keeps each receipt to its commit and trims only what passed', async t => {
  const commits = tickCommits(5), f = tickFixture(t, commits), busy = new Set(), seen = []; let widest = 0, bothOpened;
  const both = new Promise(resolve => { bothOpened = resolve; });
  const summary = await tick(f.state, { ...f.deps, verifyCommit: async (config, commit, output) => {
    assert.equal(busy.has(config.state), false, 'one verification per checkout'); busy.add(config.state); widest = Math.max(widest, busy.size); seen.push(commit);
    if (busy.size === 2) bothOpened();
    write(path.join(output, 'result.json'), f.receiptFor(commit)); write(path.join(output, 'default/tests.tap'), {}); write(path.join(output, 'default/temp/scratch.json'), {});
    await both; await turn(); busy.delete(config.state);
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(widest, 2); assert.equal(summary.slots, 2);
  assert.deepEqual([...seen].sort(), [...commits].sort(), 'every commit once');
  assert.equal(seen[0], commits[4], 'the newest turn first'); assert.equal(seen[1], commits[0], 'then the oldest');
  const items = f.queue();
  assert.ok(items.every(row => row.status === 'passed' && row.count === selected.length && row.digest === manifest.digest));
  assert.deepEqual([...new Set(items.map(row => row.slot))].sort(), [1, 2]);
  for (const commit of commits) {
    assert.deepEqual(f.published.filter(row => row[0] === commit).map(row => row[1]), ['pending', 'success']);
    const output = items.find(row => row.commit === commit).output;
    assert.equal(JSON.parse(fs.readFileSync(path.join(output, 'result.json'))).commit, commit);
    assert.ok(fs.existsSync(path.join(output, 'default/tests.tap'))); assert.equal(fs.existsSync(path.join(output, 'default/temp')), false);
  }
  assert.equal(fs.existsSync(path.join(f.state, 'worker.lock')), false);
});
test('a failed test stays failed with its evidence, an incomplete receipt never publishes success, and the other commits still run', async t => {
  const commits = tickCommits(4), [red, wrong] = commits, f = tickFixture(t, commits), woken = [];
  await tick(f.state, { ...f.deps, hub: { ...f.deps.hub, resumeWaitingWorkflow: (commit, { localPassed }) => { woken.push([commit, localPassed]); return true; } }, verifyCommit: async (config, commit, output) => {
    await turn();
    write(path.join(output, 'default/temp/evidence.json'), {});
    if (commit === red) { write(path.join(output, 'result.json'), { ...f.receiptFor(commit), ok: false, passed: selected.length - 1 }); throw Object.assign(Error('Local tests incomplete'), { code: 'TEST_FAILURE' }); }
    write(path.join(output, 'result.json'), commit === wrong ? f.receiptFor(commits[3]) : f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  const items = f.queue(), byCommit = commit => items.find(row => row.commit === commit);
  assert.equal(byCommit(red).status, 'failed'); assert.deepEqual(woken.filter(row => row[0] === red), [[red, false]], 'its waiting run is woken to turn red');
  assert.ok(fs.existsSync(path.join(byCommit(red).output, 'default/temp/evidence.json')), 'failure evidence stays');
  assert.deepEqual(f.published.filter(row => row[0] === red).map(row => row[1]), ['pending', 'failure']);
  assert.equal(byCommit(wrong).status, 'publish-pending', 'a receipt of another commit is no proof');
  assert.equal(f.published.some(row => row[0] === wrong && row[1] === 'success'), false);
  assert.ok(fs.existsSync(path.join(byCommit(wrong).output, 'default/temp/evidence.json')));
  assert.equal(byCommit(commits[2]).status, 'passed'); assert.equal(byCommit(commits[3]).status, 'passed');
});
test('a file held for a moment is written after a short wait, and any other error is not waited for', t => {
  const dir = scratch(t), file = path.join(dir, 'state.json'), rename = fs.renameSync; let tries = 0, code = 'EPERM', blocked = 2;
  const mocked = t.mock.method(fs, 'renameSync', (from, to) => {
    if (String(to) === file && (tries++, blocked-- > 0)) throw Object.assign(Error(`${code}: rename`), { code });
    return rename(from, to);
  });
  write(file, { saved: 1 });
  assert.equal(tries, 3); assert.equal(JSON.parse(fs.readFileSync(file)).saved, 1, 'the third try went through');
  tries = 0; blocked = 99;
  assert.throws(() => write(file, { saved: 2 }), /EPERM/, 'a file that stays held still fails');
  assert.equal(tries, 6); assert.equal(JSON.parse(fs.readFileSync(file)).saved, 1, 'the old contents stay whole');
  tries = 0; blocked = 1; code = 'EIO';
  assert.throws(() => write(file, { saved: 3 }), /EIO/); assert.equal(tries, 1, 'only a held file is waited for');
  mocked.mock.restore();
});
test('a queue that cannot be saved never turns a passing commit into a failure', async t => {
  // A tick saves queue.json at 1 refresh and 2 settle, then for this commit at 3 running, 4 publish-pending and 5 passed.
  const rename = fs.renameSync; t.mock.method(console, 'error', () => {});
  for (const held of [1, 2, 3, 4, 5]) {
    const commits = tickCommits(1), f = tickFixture(t, commits, { slot: false }); let saves = 0;
    const mocked = t.mock.method(fs, 'renameSync', (from, to) => {
      if (String(to).endsWith('queue.json') && ++saves === held) throw Object.assign(Error('EIO: i/o error, rename'), { code: 'EIO' });
      return rename(from, to);
    });
    const summary = await tick(f.state, { ...f.deps, verifyCommit: async (config, commit, output) => {
      write(path.join(output, 'result.json'), f.receiptFor(commit));
      return { count: selected.length, digest: manifest.digest };
    } });
    mocked.mock.restore();
    assert.deepEqual(f.published.map(row => row[1]), ['pending', 'success'], `save ${held}: the pass stays a pass`);
    assert.equal(f.queue()[0].status, 'passed', `save ${held}: a later save catches up`);
    assert.match(summary.queueNotSaved, /EIO/, `save ${held}: the summary says why`);
  }
});
test('unjudged timing targets stay pending and the same checkout takes the next commit', async t => {
  const commits = tickCommits(2), f = tickFixture(t, commits, { slot: false }), seen = [], before = Date.now();
  await tick(f.state, { ...f.deps, verifyCommit: async (config, commit) => {
    seen.push([commit, config.root]);
    throw Object.assign(Error('Local tests incomplete'), { code: 'LOAD_UNJUDGED' });
  } });
  assert.deepEqual(seen.map(row => row[0]), [commits[1], commits[0]]);
  assert.equal(seen[0][1], seen[1][1]);
  for (const item of f.queue()) {
    assert.equal(item.status, 'retry');
    assert.ok(item.retryAt >= before + 15 * 60_000 && item.retryAt <= Date.now() + 15 * 60_000);
    const posts = f.published.filter(row => row[0] === item.commit);
    assert.deepEqual(posts.map(row => row[1]), ['pending', 'pending']);
    assert.equal(posts[1][2], 'PC load left timing targets unjudged; awaiting a fresh complete run');
  }
});
test('a checkout that breaks outside the tests hands back its commit for a retry and leaves the rest to the other', async t => {
  const commits = tickCommits(4), f = tickFixture(t, commits), byCheckout = {}; let bothOpened;
  const both = new Promise(resolve => { bothOpened = resolve; });
  await tick(f.state, { ...f.deps, verifyCommit: async (config, commit, output) => {
    (byCheckout[path.basename(config.state)] ||= []).push(commit);
    if (Object.keys(byCheckout).length === 2) bothOpened();
    await both;
    if (config.state !== f.state) throw Error('Validation checkout has modified tracked files');
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(byCheckout['2'].length, 1, 'the broken checkout stops after one commit');
  const items = f.queue(), broken = items.find(row => row.commit === byCheckout['2'][0]);
  assert.equal(broken.status, 'retry'); assert.ok(broken.retryAt > Date.now());
  assert.equal(items.filter(row => row.status === 'passed').length, 3);
  assert.equal(fs.existsSync(path.join(f.state, 'worker.lock')), false);
});
test('no room means one verification at a time, and a requested commit stays on the scheduled checkout', async t => {
  const commits = tickCommits(3), f = tickFixture(t, commits); let busy = 0, widest = 0;
  const verifyCommit = async (config, commit, output) => {
    busy++; widest = Math.max(widest, busy); await turn(); await turn(); busy--;
    assert.equal(config.state, f.state);
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  };
  const summary = await tick(f.state, { ...f.deps, room: () => false, verifyCommit });
  assert.equal(widest, 1); assert.ok(f.queue().every(row => row.status === 'passed')); assert.ok(summary.roomHeld > 0);
  const g = tickFixture(t, commits), before = JSON.parse(fs.readFileSync(path.join(g.state, 'queue.json'))).nextTurn; const asked = [];
  const result = await tick(g.state, { ...g.deps, meter: () => 100, requestedCommit: commits[1], verifyCommit: async (config, commit, output) => {
    asked.push([path.basename(config.state), commit]); write(path.join(output, 'result.json'), g.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.deepEqual(asked, [[path.basename(g.state), commits[1]]]); assert.equal(result.slots, 1); assert.equal(result.requested.status, 'passed');
  assert.equal(JSON.parse(fs.readFileSync(path.join(g.state, 'queue.json'))).nextTurn, before);
});
test('another verification waits until the reading can cover the one just opened', async t => {
  const commits = tickCommits(2), f = tickFixture(t, commits), asked = []; let busy = 0, widest = 0, finishFirst;
  const warmUpMs = 40, opened = [];
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const meter = () => { if (busy) now += 10; return 10; };
  const first = new Promise(resolve => { finishFirst = resolve; });
  const summary = await tick(f.state, { ...f.deps, warmUpMs, meter, room: reading => { asked.push(reading); return true; }, verifyCommit: async (config, commit, output) => {
    busy++; widest = Math.max(widest, busy);
    opened.push(Date.now());
    if (busy === 1) await first; else finishFirst();
    busy--;
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(opened.length, 2);
  assert.ok(opened[1] - opened[0] >= warmUpMs, 'second checkout must wait for a full warm-up');
  assert.equal(widest, 2, 'it does open once the reading covers the running one'); assert.ok(summary.roomHeld > 0); assert.equal(asked.length >= 1, true);
  assert.ok(f.queue().every(row => row.status === 'passed'));
});
test('a held tick opens nothing, ends so the next one can look again, and says once an hour that it is waiting', async t => {
  const commits = tickCommits(3), [oldest, middle, newest] = commits, f = tickFixture(t, commits);
  const queueFile = path.join(f.state, 'queue.json'), saved = JSON.parse(fs.readFileSync(queueFile));
  saved.items[2].status = 'passed'; write(queueFile, saved);
  const held = { ...f.deps, meter: () => 100, holdTickMs: 5, verifyCommit: () => assert.fail('nothing opens on a saturated PC') };
  const summary = await tick(f.state, held);
  assert.ok(summary.roomHeld > 0); assert.equal(summary.holdingAtCpu, 100);
  assert.deepEqual(f.queue().map(row => row.status), ['queued', 'queued', 'passed'], 'every commit keeps its place');
  assert.deepEqual(f.published, [[middle, 'pending', 'Waiting for room on the local PC; not verified yet']], 'the newest unverified commit, never one with a result');
  assert.equal(f.published.some(row => row[0] === newest || row[1] === 'success'), false);
  const noticedAt = JSON.parse(fs.readFileSync(queueFile)).heldNoticeAt;
  assert.ok(noticedAt > 0);
  await tick(f.state, held);
  assert.equal(f.published.length, 1, 'not again within the hour');
  const later = JSON.parse(fs.readFileSync(queueFile)); later.heldNoticeAt = Date.now() - 61 * 60_000; write(queueFile, later);
  await tick(f.state, held);
  assert.equal(f.published.length, 2, 'again after an hour, well before the 155 minute stall alarm');
  // An unavailable API does not end anything worse than a held tick, and the next one tries again.
  const later2 = JSON.parse(fs.readFileSync(queueFile)); later2.heldNoticeAt = 0; write(queueFile, later2);
  const logged = t.mock.method(console, 'error', () => {});
  await tick(f.state, { ...held, hub: { ...f.deps.hub, publish: () => { throw Error('HTTP 502'); } } });
  assert.equal(logged.mock.callCount(), 1); assert.equal(JSON.parse(fs.readFileSync(queueFile)).heldNoticeAt, 0);
  // The stopped-PC alarm reads this notice as the worker being alive.
  const activity = '2026-11-04T00:29:00Z', notice = statusRow('b', 'pending', 'Waiting for room on the local PC; not verified yet', activity);
  assert.equal(localStatus.judge([notice], { now: statusNow }).ok, true);
  assert.equal(localStatus.judge([notice], { now: Date.parse(activity) + localStatus.STALL_MS + 1 }).ok, false, 'a notice that stops coming still turns red');
});
test('an unattended registered verification waits for sustained room and keeps its place while held', async t => {
  const commits = tickCommits(3), target = commits[1], f = tickFixture(t, commits), attempts = [];
  const queueFile = path.join(f.state, 'queue.json');
  const original = JSON.parse(fs.readFileSync(queueFile)), step = 30_000;
  let now = Date.now(), cpu = 100, readings = [], samples = 0;
  t.mock.method(Date, 'now', () => now);
  const options = {
    ...f.deps, requestedCommit: target, waitForRoom: true, calmMs: 120_000, holdTickMs: 900_000,
    meter: () => { now += step; samples++; return readings.shift() ?? cpu; },
    verifyCommit: async (checkout, commit, output) => {
      attempts.push({ commit, atSample: samples });
      write(path.join(output, 'result.json'), f.receiptFor(commit));
      return { count: selected.length, digest: manifest.digest };
    },
  };
  const held = await tick(f.state, options);
  assert.deepEqual(held.requested, { commit: target, status: 'queued', attempted: false });
  assert.equal(held.holdingAtCpu, 100);
  assert.ok(held.roomHeld > 0);
  assert.deepEqual(attempts, []);
  assert.deepEqual(f.published, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(queueFile)), original);

  samples = 0; readings = [80, 80, 100]; cpu = 80;
  const done = await tick(f.state, options);
  assert.deepEqual(done.requested, { commit: target, status: 'passed', attempted: true });
  assert.equal(done.slots, 1);
  assert.deepEqual(attempts, [{ commit: target, atSample: 8 }], 'the hot sample restarted the two-minute wait');
  assert.equal(JSON.parse(fs.readFileSync(queueFile)).nextTurn, original.nextTurn);

  cpu = 100;
  const saved = await tick(f.state, options);
  assert.deepEqual(saved.requested, { commit: target, status: 'passed', attempted: false });
  assert.equal(saved.roomHeld, 0);
  assert.equal(attempts.length, 1);
});
test('the first verification needs a calm stretch, and another needs its own after it', async t => {
  const commits = tickCommits(2), f = tickFixture(t, commits), opened = [], readings = [90, 80, 80, 80, 80]; let now = Date.now(), finishFirst;
  t.mock.method(Date, 'now', () => now);
  const first = new Promise(resolve => { finishFirst = resolve; });
  await tick(f.state, { ...f.deps, calmMs: 30, room: reading => reading < 70, meter: () => { now += 10; return readings.shift() ?? 10; }, verifyCommit: async (config, commit, output) => {
    opened.push({ at: now, left: readings.length });
    if (opened.length === 1) await first; else finishFirst();
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(opened.length, 2);
  assert.equal(opened[0].left, 0, 'the 90 started the stretch over, and 80 had to last the whole of it');
  assert.ok(opened[1].at - opened[0].at >= 30, 'another does not borrow the calm measured before the first opened');
});
test('a PC that stayed calm through a verification opens the next at once, and one that filled up during it waits', async t => {
  const commits = tickCommits(3), f = tickFixture(t, commits, { slot: false }), opened = [];
  let now = Date.now(), reading = 10, looks = 0, finish = () => {}, calmEnd, fullEnd;
  t.mock.method(Date, 'now', () => now);
  // The pool looks at the meter on every turn, so this script runs the three verifications without any real waiting.
  const meter = () => {
    now += 10; looks++;
    const during = looks - (opened.at(-1)?.look ?? looks);
    if (opened.length === 1 && during === 6) { calmEnd = now; finish(); }
    if (opened.length === 2 && during === 6) reading = 100;
    if (opened.length === 2 && during === 8) { reading = 10; fullEnd = now; finish(); }
    if (opened.length === 3 && during === 1) finish();
    return reading;
  };
  await tick(f.state, { ...f.deps, calmMs: 30, meter, verifyCommit: async (config, commit, output) => {
    opened.push({ at: now, look: looks });
    await new Promise(resolve => { finish = resolve; });
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(opened.length, 3);
  assert.ok(opened[1].at - calmEnd <= 20, 'no second calm stretch after one that lasted through the run');
  assert.ok(opened[2].at - fullEnd >= 30, 'readings during the run count: it waits for a new stretch');
});
test('a saturated PC waits before the first verification but not before publishing a saved result', async t => {
  const commits = tickCommits(1), f = tickFixture(t, commits); let opened = 0;
  const readings = [100, 100, 40]; const meter = () => readings.shift() ?? 40;
  await tick(f.state, { ...f.deps, meter, verifyCommit: async (config, commit, output) => {
    opened++; assert.equal(readings.length, 0, 'opens only after the reading comes down');
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(opened, 1);
  const g = tickFixture(t, commits);
  const queueFile = path.join(g.state, 'queue.json'), saved = JSON.parse(fs.readFileSync(queueFile)), output = path.join(g.state, 'runs/saved');
  write(path.join(output, 'result.json'), g.receiptFor(commits[0]));
  Object.assign(saved.items[0], { status: 'publish-pending', output, count: selected.length, digest: manifest.digest }); write(queueFile, saved);
  await tick(g.state, { ...g.deps, meter: () => 100, verifyCommit: () => assert.fail('nothing to verify') });
  assert.equal(g.queue()[0].status, 'passed');
});
test('a checkout left half-written is repaired and recorded, and a clean one is left alone', t => {
  const dir = scratch(t), repo = path.join(dir, 'repo'), state = path.join(dir, 'state'), file = path.join(repo, 'tracked.txt');
  fs.mkdirSync(repo); fs.mkdirSync(state);
  runGit(repo, ['init', '-q']); fs.writeFileSync(file, 'committed\n'); fs.writeFileSync(path.join(repo, 'fixture.bin'), 'pinned');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'fixture.bin\n');
  runGit(repo, ['add', 'tracked.txt', '.gitignore']); runGit(repo, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base']);
  const log = path.join(state, 'checkout-repairs.jsonl');
  assert.equal(repairCheckout(repo, state), false); assert.equal(fs.existsSync(log), false, 'nothing to record');
  fs.writeFileSync(file, 'half written\n'); fs.writeFileSync(path.join(repo, '.git/index.lock'), '');
  assert.equal(repairCheckout(repo, state), true);
  assert.equal(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), 'committed\n'); assert.equal(fs.existsSync(path.join(repo, '.git/index.lock')), false);
  assert.equal(runGit(repo, ['status', '--porcelain', '--untracked-files=no']), '');
  assert.equal(fs.readFileSync(path.join(repo, 'fixture.bin'), 'utf8'), 'pinned', 'a pinned input outside git stays');
  assert.match(JSON.parse(fs.readFileSync(log, 'utf8')).files[0], /tracked\.txt/);
});
test('a fixed manual list uses the registered pool without advancing the scheduled queue or covering earlier entries', async t => {
  const commits = tickCommits(6), [earlier, b, c, other, untouched, head] = commits;
  const f = tickFixture(t, commits), queueFile = path.join(f.state, 'queue.json');
  const initial = JSON.parse(fs.readFileSync(queueFile)), order = [c, head, b], seen = [], woken = [];
  initial.items[3].status = 'not-run-pending'; initial.items[3].notRun = { reason: 'untouched' };
  initial.items[4].status = 'failed'; initial.items[4].resumePending = true;
  initial.items[5].fullRun = initial.fullRunSlot = '2026-12-01T12:00:00.000Z';
  write(queueFile, initial);
  const deps = { ...f.deps, fullRunEveryMs: 1000, requestedCommits: order, waitForRoom: true };
  deps.hub.resumeWaitingWorkflow = commit => { woken.push(commit); return true; };
  const busy = new Set();
  let second;
  const concurrent = new Promise(resolve => { second = resolve; });
  const result = await tick(f.state, { ...deps, verifyCommit: async (config, commit, output) => {
    seen.push(commit); busy.add(config.state);
    if (seen.length === 2) second();
    write(path.join(output, 'result.json'), f.receiptFor(commit)); await concurrent;
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.equal(busy.size, 2); assert.deepEqual(seen, order);
  assert.deepEqual(result.batch, order.map(commit => ({ commit, status: 'passed', attempted: true })));
  assert.deepEqual(woken.sort(), [...order].sort());
  assert.deepEqual(f.published.filter(row => row[1] === 'success').map(row => row[0]).sort(), [...order].sort());
  const saved = JSON.parse(fs.readFileSync(queueFile));
  assert.equal(saved.nextTurn, initial.nextTurn); assert.equal(saved.fullRunSlot, initial.fullRunSlot);
  for (const commit of [earlier, other, untouched]) {
    assert.deepEqual(saved.items.find(x => x.commit === commit), initial.items.find(x => x.commit === commit));
    assert.ok(!f.published.some(row => row[0] === commit));
  }
  const again = await tick(f.state, { ...deps, verifyCommit: () => assert.fail('already passed') });
  assert.ok(again.batch.every(row => !row.attempted && row.status === 'passed'));
  const first = saved.items.find(row => row.commit === c);
  write(path.join(first.output, 'result.json'), f.receiptFor(b));
  const { batchExit } = require('../tools/conditional-qa/worker.cjs');
  const broken = await tick(f.state, { ...deps, hub: { ...deps.hub, cancelledRuns: () => new Map([[c, 42]]) } });
  assert.equal(broken.batch[0].status, 'invalid-receipt');
  assert.match(broken.batch[0].error, /Saved local proof is incomplete/);
  assert.equal(batchExit(broken.batch), 1); assert.equal(batchExit(again.batch), 0);
  assert.equal(f.queue().find(row => row.commit === c).status, 'passed');
  assert.equal(woken.filter(commit => commit === c).length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.state, 'last-run.json'))).batch, broken.batch);
});
test('a manual list rejects ambiguous, missing, repeated and not-run targets before publication', async t => {
  const commits = tickCommits(3), f = tickFixture(t, commits);
  const items = f.queue(); items[1].status = 'not-run';
  write(path.join(f.state, 'queue.json'), { version: 1, seen: commits.at(-1), nextTurn: 'recent', items });
  const tooMany = Array.from({ length: 301 }, (_, i) => i.toString(16).padStart(40, '0'));
  for (const [requestedCommits, reason] of [
    [[], /1-300/], [tooMany, /1-300/], [[commits[0], commits[0]], /distinct/],
    [[commits[0], 'invalid'], /full commit/], [[commits[0], 'f'.repeat(40)], /already registered/], [commits, /not-run entry/],
  ]) await assert.rejects(tick(f.state, { ...f.deps, requestedCommits }), reason);
  await assert.rejects(tick(f.state, { ...f.deps, requestedCommit: commits[0], requestedCommits: [commits[0]] }), /without a single target/);
  assert.deepEqual(f.published, []); assert.deepEqual(f.queue(), items);
});
test('a manual list respects load, preserves failures and resumes only the outstanding work', async t => {
  const commits = tickCommits(3), f = tickFixture(t, commits);
  const deps = { ...f.deps, requestedCommits: commits, room: () => false, waitForRoom: true };
  const blocked = await tick(f.state, { ...deps, statfs: () => ({ bsize: 1n, bavail: 1n }) });
  const { batchExit } = require('../tools/conditional-qa/worker.cjs');
  assert.ok(blocked.diskWait); assert.ok(blocked.batch.every(x => !x.attempted)); assert.equal(batchExit(blocked.batch), 2);
  const seen = [], out = await tick(f.state, { ...deps, verifyCommit: async (config, commit, output) => {
    seen.push(commit);
    if (commit === commits[1]) throw Object.assign(Error('local test failed'), { code: 'TEST_FAILURE' });
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.deepEqual(seen, commits); assert.deepEqual(out.batch.map(x => x.status), ['passed', 'failed', 'passed']);
  const again = await tick(f.state, { ...deps, verifyCommit: () => assert.fail('no automatic retry') });
  assert.equal(batchExit(again.batch), 1); assert.equal(again.batch[1].attempted, false); assert.equal(again.batch[1].status, 'failed');
  assert.deepEqual(f.published.filter(([c]) => c === commits[1]).map(x => x[1]), ['pending', 'failure']);
});

test('only idle triggers defer on a live recent worker lock without changing its receipts, queue or status', async t => {
  const commits = tickCommits(2), f = tickFixture(t, commits), options = { ...f.deps, idleOnly: true, interval: commits };
  const lock = path.join(f.state, 'worker.lock'), last = path.join(f.state, 'last-run.json');
  const unlock = acquire(f.state), owner = fs.readFileSync(lock, 'utf8'), before = f.queue();
  write(last, { active: true });
  assert.deepEqual(await tick(f.state, options), { deferred: 'worker-busy' });
  await assert.rejects(tick(f.state, f.deps), /already running/);
  await assert.rejects(tick(f.state, { ...f.deps, requestedCommits: commits }), /already running/);
  assert.equal(fs.readFileSync(lock, 'utf8'), owner);
  assert.deepEqual(f.queue(), before);
  assert.deepEqual(JSON.parse(fs.readFileSync(last, 'utf8')), { active: true });
  assert.equal(f.published.length, 0);
  const cli = (...args) => require('node:child_process').spawnSync(process.execPath,
    [require.resolve('../tools/conditional-qa/worker.cjs'), '--state', f.state, ...args],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  const idle = cli('--idle-only', '--catch-up', ...commits);
  assert.equal(idle.status, 0, idle.stderr);
  assert.deepEqual(JSON.parse(idle.stdout), { deferred: 'worker-busy' });
  assert.equal(cli('--registered-commit', commits[0]).status, 1);
  write(lock, { pid: process.pid, createdAt: new Date(Date.now() - 7200000).toISOString() });
  await assert.rejects(tick(f.state, options), /already running/);
  for (const createdAt of ['invalid', new Date(Date.now() + 60000).toISOString()]) {
    write(lock, { pid: 2147483646, createdAt });
    await assert.rejects(tick(f.state, options), /Invalid worker lock timestamp/);
    assert.equal(JSON.parse(fs.readFileSync(lock)).createdAt, createdAt);
  }
  for (const pid of [0, -1, '999999', 1.5, 2147483648]) {
    write(lock, { pid, createdAt: new Date().toISOString() });
    await assert.rejects(tick(f.state, options), /Invalid worker lock PID/);
    assert.equal(JSON.parse(fs.readFileSync(lock)).pid, pid);
  }
  fs.writeFileSync(lock, owner);
  unlock();
});

test('manual resumption keeps the lock rule, retries interrupted work after release and ignores new arrivals', async t => {
  const [interrupted, other, arrival] = tickCommits(3), f = tickFixture(t, [interrupted, other]);
  const lock = path.join(f.state, 'worker.lock'), file = path.join(f.state, 'queue.json');
  const queue = JSON.parse(fs.readFileSync(file)); queue.items[0].status = 'running'; write(file, queue);
  const deps = { ...f.deps, requestedCommits: [interrupted] };
  write(lock, { pid: 2147483646, createdAt: new Date().toISOString() });
  await assert.rejects(tick(f.state, deps), /already running/);
  assert.equal(JSON.parse(fs.readFileSync(lock)).pid, 2147483646);
  fs.unlinkSync(lock); // fixture owner released it
  let done = false;
  const result = await tick(f.state, { ...deps, runGit: (cwd, args) => {
    if (done && args[0] === 'rev-parse') return arrival;
    if (done && args[0] === 'rev-list') return arrival;
    return f.deps.runGit(cwd, args);
  }, verifyCommit: async (config, commit, output) => {
    assert.equal(commit, interrupted); done = true;
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.deepEqual(result.batch, [{ commit: interrupted, attempted: true, status: 'passed' }]);
  assert.deepEqual(f.queue().slice(1), [{ commit: other, status: 'queued' },
    { commit: arrival, status: 'queued', registrationPending: true }]);
  assert.ok(f.published.every(([commit]) => commit === interrupted), 'only a scheduled tick may register other arrivals');
});
test('the manual CLI reads the list before touching state and refuses mixed modes', t => {
  const dir = scratch(t), list = path.join(dir, 'batch.txt');
  fs.writeFileSync(list, tickCommits(2).join('\r\n') + '\r\n' + tickCommits(1)[0]);
  const invoke = (...args) => require('node:child_process').spawnSync(process.execPath,
    [path.join(root, 'tools/conditional-qa/worker.cjs'), '--state', dir, ...args], { windowsHide: true, encoding: 'utf8' });
  for (const [args, expected, code = 1] of [
    [['--registered-list', list], /distinct/, 3],
    [['--registered-list', list, '--registered-commit', commit], /without other targets/],
    [['--registered-list', list, '--initialize'], /without other targets/],
    [['--registered-list', list, '--wait-for-room'], /always waits/],
    [['--registered-list'], /Missing registered list/],
    [['--registered-list=' + list], /followed by a file/]
  ]) {
    const result = invoke(...args); assert.equal(result.status, code); assert.match(result.stderr, expected);
  }
  assert.deepEqual(fs.readdirSync(dir), ['batch.txt']);
});

test('a failed workflow wake stays visible separately from the saved PC pass until resumption succeeds', async t => {
  const { batchExit } = require('../tools/conditional-qa/worker.cjs');
  const requestedCommits = tickCommits(1), f = tickFixture(t, requestedCommits);
  let attempts = 0;
  const deps = { ...f.deps, requestedCommits, verifyCommit: async (config, commit, output) => {
    attempts++;
    write(path.join(output, 'result.json'), f.receiptFor(commit));
    return { count: selected.length, digest: manifest.digest };
  } };
  f.deps.hub.resumeWaitingWorkflow = () => { throw Error('workflow unreachable'); };
  const down = await tick(f.state, deps);
  assert.equal(down.batch[0].status, 'passed'); assert.equal(batchExit(down.batch), 2);
  assert.equal(down.batch[0].resumePending, true); assert.match(down.batch[0].resumeError, /unreachable/);
  f.deps.hub.resumeWaitingWorkflow = () => false;
  assert.equal(batchExit((await tick(f.state, deps)).batch), 2);
  f.deps.hub.resumeWaitingWorkflow = () => true;
  assert.equal(batchExit((await tick(f.state, deps)).batch), 0);
  assert.equal(attempts, 1);
});

test('a manual batch isolates corrupt pending receipts and keeps fresh commits ahead of retries', async t => {
  const { batchExit } = require('../tools/conditional-qa/worker.cjs');
  const requestedCommits = tickCommits(3), [retry, broken, fresh] = requestedCommits;
  const f = tickFixture(t, requestedCommits, { slot: false }), file = path.join(f.state, 'queue.json');
  const queue = JSON.parse(fs.readFileSync(file));
  Object.assign(queue.items[0], { status: 'retry', retryAt: 0 });
  const output = path.join(f.state, 'runs', broken + '-1');
  Object.assign(queue.items[1], { status: 'publish-pending', output, count: selected.length, digest: manifest.digest });
  write(path.join(output, 'result.json'), f.receiptFor(fresh)); write(file, queue);
  const attempts = [];
  const result = await tick(f.state, { ...f.deps, requestedCommits, verifyCommit: async (_, commit, folder) => {
    attempts.push(commit);
    write(path.join(folder, 'result.json'), { ...f.receiptFor(commit), inputsUnchanged: commit !== retry });
    return { count: selected.length, digest: manifest.digest };
  } });
  assert.deepEqual(attempts, [fresh, retry]);
  assert.deepEqual(result.batch.map(row => row.status), ['invalid-receipt', 'invalid-receipt', 'passed']);
  assert.equal(batchExit(result.batch), 1);
  assert.equal(batchExit([...result.batch, { status: 'queued' }]), 2);
  assert.equal(batchExit([{ status: 'passed', resumePending: true }]), 2);
  assert.equal(batchExit([{ status: 'failed', publicationError: 'outage' }]), 2);
  assert.deepEqual(f.published.filter(([id]) => id !== fresh), [[retry, 'pending', 'Running the registered local conditional tests']]);
  const again = await tick(f.state, { ...f.deps, requestedCommits });
  assert.ok(again.batch.every(row => !row.attempted));
  assert.equal(again.batchDigest, c.sha256(JSON.stringify(requestedCommits)));
});
