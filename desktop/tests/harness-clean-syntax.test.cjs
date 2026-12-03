'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { extractReferences } = require('../src/harness-clean-syntax.cjs');

function sandbox(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'solio-syntax-'));
  t.after(() => {
    assert.equal(path.dirname(root), parent);
    assert.match(path.basename(root), /^solio-syntax-[\w-]+$/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

function analyze(t, name, source) {
  const file = path.join(sandbox(t), name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source);
  return extractReferences(name, fs.readFileSync(file, 'utf8'));
}
const refs = (r, kind) => r.references.filter(ref => ref.kind === kind);
const values = (r, kind) => refs(r, kind).map(ref => ref.value);

test('ESM default and named imports retain provider names and source line', t => {
  const r = analyze(t, 'app.mjs', "\r\nimport def, { tool as local, other } from\n'./lib.js';");
  assert.deepEqual(refs(r, 'module'), [{ kind: 'module', value: './lib.js', line: 3, names: ['default', 'tool', 'other'] }]);
});

test('side-effect import and namespace import retain a file edge', t => {
  const r = analyze(t, 'app.js', "import './register'; import * as tools from './tools';");
  assert.deepEqual(values(r, 'module'), ['./register', './tools']);
  assert.deepEqual(refs(r, 'module')[1].names, ['*']);
});

test('type-only multiline imports and triple slash references retain TS edges', t => {
  const r = analyze(t, 'types.ts', '/// <reference path="./ambient.ts" />\nimport type { A as B,\n C } from "./api";');
  assert.deepEqual(values(r, 'module'), ['./ambient.ts', './api']);
  assert.deepEqual(refs(r, 'module')[1].names, ['A', 'C']);
});

test('CommonJS destructuring, property accesses and resolve retain named consumers', t => {
  const r = analyze(t, 'app.cjs', "const { alpha: a, beta } = require('./utils');\nrequire('./more').part;\nrequire.resolve('./optional');");
  assert.deepEqual(refs(r, 'module').map(ref => ref.names), [['alpha', 'beta'], ['part'], ['*']]);
});

test('number of dependencies is independent of comment contents', t => {
  const r = analyze(t, 'app.js', "// require('./comment')\n/* import './ignored';\n */ require('./used');");
  assert.deepEqual(values(r, 'module'), ['./used']);
  assert.equal(refs(r, 'module')[0].line, 3);
});

test('local named and namespace re-exports preserve the public name', t => {
  const r = analyze(t, 'api.mts', "export { internal as visible } from './lib';\nexport * as data from './data';");
  assert.deepEqual(r.exports.map(e => e.name), ['visible', 'data']);
  assert.deepEqual(refs(r, 'module').map(ref => ref.names), [['internal'], ['*']]);
});

test('export declarations preserve names and declaration lines', t => {
  const r = analyze(t, 'api.ts', 'export default class Main {}\nexport async function work() {}\nexport interface Config {}');
  assert.deepEqual(r.exports, [{ name: 'default', line: 1 }, { name: 'work', line: 2 }, { name: 'Config', line: 3 }]);
});

test('CommonJS property, literal-key, and object exports are reported', t => {
  const r = analyze(t, 'api.cjs', "exports.first = 1;\nmodule.exports['second'] = 2;\nmodule.exports = {nested: {x:1}, run() {return 1}};");
  for (const name of ['first', 'second', 'nested', 'run']) assert.ok(r.exports.some(e => e.name === name));
});

test('literal import calls resolve a static target including import attributes', t => {
  const r = analyze(t, 'app.mjs', 'import("./x.json", {with:{type:"json"}});');
  assert.deepEqual(values(r, 'module'), ['./x.json']);
  assert.equal(refs(r, 'dynamic').length, 0);
});

test('nonliteral require concatenations carry a dynamic exclusion', t => {
  const r = analyze(t, 'loader.cjs', '\nrequire("./plugins/" + process.argv[2])');
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 2 && ref.value === ''));
});

test('constant templates and interpolated loaders stay distinguishable', t => {
  const r = analyze(t, 'loader.mjs', "import(\x60./static.js\x60);\nimport(\x60./plugins/\x24{name}.js\x60);");
  assert.deepEqual(values(r, 'module'), ['./static.js']);
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 2));
});

test('nested template expression can itself import a module', t => {
  const r = analyze(t, 'app.js', "const s = \x60start \x24{\x60nested \x24{require('./tool')}\x60} end\x60;");
  assert.deepEqual(values(r, 'module'), ['./tool']);
  assert.deepEqual(r.warnings, []);
});

test('aliased require and createRequire with a custom binding remain uncertain', t => {
  const r = analyze(t, 'loader.mjs', 'const load = require;\nimport { createRequire } from "node:module";');
  assert.deepEqual([...new Set(refs(r, 'dynamic').map(ref => ref.line))], [1, 2]);
});

test('path references retain non-ASCII characters, spaces, and decoded escapes', t => {
  const r = analyze(t, 'src/도구.js', 'use("도구 폴더/한 글.js", "\\u0067en/file.ts")');
  assert.deepEqual(values(r, 'string'), ['도구 폴더/한 글.js', 'gen/file.ts']);
});

test('BOM and shebang preserve the physical second source line', t => {
  const r = analyze(t, 'cli.cjs', '\ufeff#!/usr/bin/env node\r\nrequire("./run");');
  assert.equal(r.shebang, true);
  assert.equal(refs(r, 'module')[0].line, 2);
});

test('missing delimiters produce uncertainty instead of a confident orphan result', t => {
  const r = analyze(t, 'broken.js', '\nrequire(thing');
  assert.ok(r.warnings.some(w => w.line === 2));
});

test('nested conditional exports, bin aliases, and public main are entry references', t => {
  const r = analyze(t, 'pkg/package.json', '{\n"main":"index.js",\n"bin":{"하네스":"./bin/하 네스.cjs"},\n"exports":{".":{"import":"./esm.mjs","require":"./cjs.cjs"}}\n}');
  assert.deepEqual(values(r, 'entry'), ['index.js', './bin/하 네스.cjs', './esm.mjs', './cjs.cjs']);
  assert.equal(refs(r, 'entry')[1].line, 3);
});

test('string bin field, public types, and browser entry are retained', t => {
  const r = analyze(t, 'package.json', '{"bin":"./cli","types":"public.d.ts","browser":"web.js"}');
  assert.deepEqual(values(r, 'entry'), ['./cli', 'public.d.ts', 'web.js']);
});

test('script declarations retain exact lines and quoted shell argument paths', t => {
  const r = analyze(t, 'package.json', '{\n"scripts": {\n"build": "node \\"도구/빌드 작업.js\\""\n}}');
  assert.deepEqual(r.scripts, [{ name: 'build', line: 3 }]);
  assert.deepEqual(refs(r, 'script-file'), [{ kind: 'script-file', value: '도구/빌드 작업.js', script: 'build', line: 3 }]);
});

test('npm lifecycle shorthand and pnpm/yarn run references retain the calling script', t => {
  const r = analyze(t, 'package.json', JSON.stringify({scripts: {ci: 'npm test && pnpm run build && yarn lint'}}));
  assert.deepEqual(values(r, 'script-call'), ['test', 'build', 'lint']);
  assert.ok(refs(r, 'script-call').every(ref => ref.script === 'ci'));
});

test('extensionless node script, loader option, and inline evaluation are covered', t => {
  const r = analyze(t, 'package.json', JSON.stringify({scripts: {start: 'node --require=./pre.cjs start && node -e "42"'}}));
  assert.ok(values(r, 'script-file').includes('./pre.cjs'));
  assert.ok(values(r, 'script-file').includes('start'));
  assert.ok(r.warnings.length);
});

test('JSON user configuration contains a scheduled command and nested path', t => {
  const r = analyze(t, 'schedules/jobs.json', '{\n"at":"09:00",\n"command":"node jobs/night.mjs",\n"nested":[{"path":"./작업 한 번.ts"}]}');
  assert.ok(refs(r, 'config').some(ref => ref.value === 'jobs/night.mjs' && ref.line === 3));
  assert.ok(values(r, 'config').includes('./작업 한 번.ts'));
});

test('explicit compiler aliases and wildcard public entries guard unmodeled resolutions', t => {
  const r = analyze(t, 'tsconfig.json', '{"compilerOptions":{"paths":{"@tool/*":["src/*"]}}}');
  assert.ok(r.warnings.length);
  const pkg = analyze(t, 'package.json', '{"exports":{"./*":"./src/*.js"}}');
  assert.ok(refs(pkg, 'dynamic').length);
});

test('invalid JSON does not silently erase potential entry points', t => {
  const r = analyze(t, 'package.json', '{"main": }');
  assert.ok(r.warnings.length);
  assert.deepEqual(r.scripts, []);
});

test('CI block commands report the script path and npm script on their actual lines', t => {
  const r = analyze(t, '.github/workflows/ci.yml', "steps:\n - run: |\n     node 'tools/검사 도구.js'\n     npm run check\n");
  assert.ok(refs(r, 'config').some(ref => ref.value === 'tools/검사 도구.js' && ref.line === 3));
  assert.deepEqual(refs(r, 'script-call'), [{ kind: 'script-call', value: 'check', line: 4 }]);
});

test('workflow local action, cron task and a full scalar path survive comments', t => {
  const r = analyze(t, 'scheduled.yaml', 'steps:\n - uses: ./actions/local\n - run: node ./jobs/weekly.ts\nfile: ./도구 한 번.js # 운영 예약');
  for (const target of ['./actions/local', './jobs/weekly.ts', './도구 한 번.js']) assert.ok(values(r, 'config').includes(target));
});

test('shell variables and folded YAML commands guard dynamically assembled paths', t => {
  const r = analyze(t, 'jobs.yml', 'run: >\n  node $TASK\n');
  assert.ok(r.warnings.some(w => w.line === 1));
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 2));
});

test('a long source can describe thousands of modules without recursion', t => {
  const n = 9000;
  const r = analyze(t, 'large.mjs', Array.from({ length: n }, (_, i) => "import './lib" + i + ".mjs';").join('\n'));
  assert.equal(refs(r, 'module').length, n);
  assert.equal(refs(r, 'module').at(-1).line, n);
});


test('YAML inline collection keeps an embedded command from disappearing', t => {
  const r = analyze(t, 'ci.yml', 'steps: [{run: "node tools/live.cjs"}]\n');
  assert.ok(r.warnings.some(w => w.line === 1));
});

test('extensionless paths survive split path.join and executable argument strings', t => {
  const r = analyze(t, 'paths.cjs', "path.join(__dirname,'tools','nightly'); execFile('node',['daily']);");
  assert.deepEqual(values(r, 'string'), ['tools', 'nightly', 'node', 'daily']);
});

test('multiple exported declarations skip nested initializers and ASI boundaries', t => {
  const r = analyze(t, 'exports.mjs', 'export const one = fn(2,3), two = [4,5]\nexport let three = 6, four = 7;');
  assert.deepEqual(r.exports.map(e => e.name), ['one', 'two', 'three', 'four']);
});

test('both orientations of require.main mark a CLI without a dynamic loader', t => {
  for (const cond of ['require.main === module', 'module === require.main']) {
    const r = analyze(t, 'launch.cjs', 'if (' + cond + ') start();');
    assert.equal(r.cli, true);
    assert.equal(refs(r, 'dynamic').length, 0);
  }
});

test('import.meta.glob and a hidden require property signal an uncertain loader', t => {
  const r = analyze(t, 'entry.mjs', "import.meta.glob('./tools/*.js');\nmodule['require'](name);");
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 1));
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 2));
});

test('regexp quotes and ordinary arithmetic cannot mask a later dependency', t => {
  const r = analyze(t, 'regex.js', "const score = n / 2;\nconst q = /[\"']+/g; require('./live');");
  assert.deepEqual(values(r, 'module'), ['./live']);
  assert.deepEqual(r.warnings, []);
});

test('configured npm bin directory and extensionless public files are protected', t => {
  const r = analyze(t, 'package.json', '{"directories":{"bin":"launchers"},"files":["public"]}');
  assert.ok(values(r, 'config').includes('launchers'));
  assert.ok(values(r, 'config').includes('public'));
});

test('preload options preserve the real extensionless Node script', t => {
  const r = analyze(t, 'package.json', '{"scripts":{"start":"node -r ./preload.cjs nightly"}}');
  assert.deepEqual(values(r, 'script-file'), ['./preload.cjs', 'nightly']);
});

test('concatenated filename arguments outside direct loaders cannot prove an orphan', t => {
  const r = analyze(t, 'runner.cjs', "spawn('node',['wor'+'ker.js']);");
  assert.ok(refs(r, 'dynamic').length);
});


test('an arbitrary JS glob implementation cannot turn wildcard targets into orphans', t => {
  const r = analyze(t, 'load.js', "discover('tools/*.mjs');\nfindGlob('**/[a-z]*.js');");
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 1));
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 2));
});

test('directory enumeration protects the implicit working directory and computed roots', t => {
  const r = analyze(t, 'ls.cjs', "fs.readdirSync('./');\nfs.promises.opendir(process.cwd());\nfs.readdirSync('tools');");
  assert.deepEqual(refs(r, 'dynamic').map(ref => ref.line), [1, 2]);
  assert.ok(values(r, 'string').includes('tools'));
});

test('literal shell commands identify both filenames while computed commands stay uncertain', t => {
  const r = analyze(t, 'run.cjs', "cp.execSync('node nightly.js && node jobs/today');\ncp.exec(cmd);\nspawn('node',[selection]);");
  assert.ok(values(r, 'config').includes('nightly.js'));
  assert.ok(values(r, 'config').includes('jobs/today'));
  assert.deepEqual(refs(r, 'dynamic').map(ref => ref.line), [2, 3]);
});

test('cron.d command extraction supports clock fields, aliases, users and source lines', t => {
  const r = analyze(t, 'etc/cron.d/cleanup', '# schedules\n0 8 * * 1 ops node weekly.js\n@daily node "./jobs/한 번.cjs"\nbroken');
  assert.ok(refs(r, 'config').some(ref => ref.line === 2 && ref.value === 'weekly.js'));
  assert.ok(refs(r, 'config').some(ref => ref.line === 3 && ref.value === './jobs/한 번.cjs'));
  assert.ok(r.warnings.some(w => w.line === 4));
});


test('JSX fragments, quoted attributes, text and nested expressions have separate grammars', t => {
  const source = "export const view = () => <><div src='asset.js'>Tina's / text\n{n / 2} {ok ? <b>{require('./live')}</b> : null}</div></>;";
  const r = analyze(t, 'component.tsx', source);
  assert.deepEqual(r.warnings, []);
  assert.ok(values(r, 'string').includes('asset.js'));
  assert.deepEqual(values(r, 'module'), ['./live']);
});

test('ordinary JS math, regex and JSX/TSX markup retain an unrelated orphan in the graph', t => {
  const { scanProject } = require('../src/harness-clean-scan.cjs');
  const root = sandbox(t);
  const files = {
    'package.json': '{"main":"app.cjs"}',
    'app.cjs': "const ratio = cost / 2; const digits = /[0-9/]+/g; require('./view.jsx');",
    'view.jsx': "export const v = () => <div><span>{require('./part.tsx')}</span></div>;",
    'part.tsx': "export const piece = (n: number) => <p>{n / 4}</p>;",
    'old-tool.cjs': 'exports.old = 1;',
  };
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(root, name), content);
  const r = scanProject(root);
  const category = name => r.files.find(f => f.path === name)?.category;
  assert.equal(category('old-tool.cjs'), 'orphan');
  assert.equal(category('view.jsx'), 'reachable');
  assert.equal(category('part.tsx'), 'reachable');
});


test('static HTML script sources and quoted shell script paths report their exact lines', t => {
  const h = analyze(t, 'index.html', '<!doctype html>\n<html><script\n src="ui/부팅 파일.js?v=2"></script></html>');
  assert.deepEqual(h.warnings, []);
  assert.ok(refs(h, 'config').some(ref => ref.value === 'ui/부팅 파일.js' && ref.line === 3 && ref.required));
  const sh = analyze(t, 'deploy.sh', "#!/bin/sh\nset -eu\nnode 'tools/배포 단계.cjs'\n");
  assert.deepEqual(sh.warnings, []);
  assert.ok(refs(sh, 'config').some(ref => ref.value === 'tools/배포 단계.cjs' && ref.line === 3 && ref.required));
});

test('opaque HTML handlers, inline code, templates, and nonliteral shell work stay protected', t => {
  for (const source of ['<script>require(x)</script>', '<button onclick="run()">go</button>', '<script src="{{script}}"></script>']) {
    assert.ok(analyze(t, 'view.htm', source).warnings.length);
  }
  for (const source of ['node "$TOOL"', 'source functions.sh', 'node task.js | bash']) {
    assert.ok(analyze(t, 'go.bash', source).warnings.length);
  }
});

test('package hook commands protect extensionless launchers outside scripts', t => {
  const r = analyze(t, 'package.json', '{\n"simple-git-hooks":{"pre-commit":"node check"},\n"husky":{"hooks":{"pre-push":"node validate"}}}');
  assert.ok(refs(r, 'config').some(ref => ref.value === 'check' && ref.line === 2 && ref.required));
  assert.ok(refs(r, 'config').some(ref => ref.value === 'validate' && ref.line === 3 && ref.required));
});

test('Git hook sources use the shell or JS grammar selected by their interpreter', t => {
  const shell = analyze(t, '.husky/pre-commit', '#!/bin/sh\nnode check');
  assert.ok(refs(shell, 'config').some(ref => ref.value === 'check' && ref.required));
  const js = analyze(t, '.githooks/post-commit', '#!/usr/bin/env node\nrequire("./notify")');
  assert.deepEqual(values(js, 'module'), ['./notify']);
  assert.ok(analyze(t, 'hooks/pre-push', '#!/usr/bin/python\nprint(1)').warnings.length);
});

test('ordinary workflow event arrays and setup-node version metadata leave candidates visible', t => {
  const wf = 'on: [push, pull_request]\njobs:\n  qa:\n    strategy:\n      matrix:\n        node: [20, 22]\n    steps:\n      - uses: actions/setup-node@v4\n        with:\n          node-version: \x24{{ matrix.node }}\n      - run: node verify\n';
  const r = analyze(t, '.github/workflows/ci.yml', wf);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(refs(r, 'dynamic'), []);
  assert.ok(refs(r, 'config').some(ref => ref.value === 'verify'));
  assert.ok(refs(analyze(t, '.github/workflows/ci.yml', wf + '      - run: node \x24{{ matrix.node }}\n'), 'dynamic').length);
  assert.ok(refs(analyze(t, '.github/workflows/ci.yml', wf.replace('actions/setup-node@v4', './custom-action')), 'dynamic').length);
  const custom = 'jobs:\n  one:\n    steps:\n      - uses: ./custom\n        with:\n          matrix:\n            node: [20, 22]';
  assert.ok(analyze(t, '.github/workflows/ci.yml', custom).warnings.length);
  const runBlock = wf + '      - run: |\n          node \x24{{ matrix.node }}';
  assert.ok(refs(analyze(t, '.github/workflows/ci.yml', runBlock), 'dynamic').length);
});

test('bounded TS include patterns retain directory scope and a literal alias base', t => {
  const r = analyze(t, 'pkg/tsconfig.json', '{\n"include":["src/**/*.ts"],\n"files":["extra.d.ts"],\n"exclude":["**/dist/**"],\n"compilerOptions":{"baseUrl":"."}}');
  assert.deepEqual(r.compilerRoots, [{ value: 'src', line: 2 }, { value: 'extra.d.ts', line: 3 }]);
  assert.deepEqual(r.compilerBaseUrl, { value: '.', line: 5 });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(refs(r, 'dynamic'), []);
  assert.deepEqual(analyze(t, 'tsconfig.json', '{"files":[]}').compilerRoots, []);
  const unsafe = analyze(t, 'tsconfig.json', '{"include":["../other/**/*"]}');
  assert.ok(unsafe.warnings.length);
  assert.equal(unsafe.compilerRoots, undefined);
});

test('immutable regexp variables can exec text without hiding unrelated orphans', t => {
  const r = analyze(t, 'entry.cjs', 'const pattern = /alive/g;\nif (pattern.test(text)) pattern.exec(text);\ncp.exec(command);');
  assert.deepEqual(refs(r, 'dynamic').map(ref => ref.line), [3]);
  const shadow = analyze(t, 'shadow.js', 'const pattern=/ok/; function run(pattern){ pattern.exec(command); }');
  assert.ok(refs(shadow, 'dynamic').length);
  const changed = analyze(t, 'changed.js', 'const pattern=/ok/;pattern.exec=cp.exec; pattern.exec(command);');
  assert.ok(refs(changed, 'dynamic').length);
});

test('a quoted Actions run scalar resolves the command before a trailing YAML comment', t => {
  const { scanProject } = require('../src/harness-clean-scan.cjs');
  const root = sandbox(t);
  fs.mkdirSync(path.join(root, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(root, '.github/workflows/ci.yml'), 'steps:\n  - run: "node refresh.cjs" # maintenance\n');
  fs.writeFileSync(path.join(root, 'package.json'), '{"main":"index.js"}');
  for (const name of ['index.js', 'refresh.cjs', 'old.cjs']) fs.writeFileSync(path.join(root, name), 'void 0;');
  const r = scanProject(root);
  const refresh = r.files.find(f => f.path === 'refresh.cjs');
  assert.equal(refresh.category, 'config');
  assert.ok(refresh.evidence.some(e => e.path === '.github/workflows/ci.yml' && e.line === 2));
  assert.equal(r.files.find(f => f.path === 'old.cjs').category, 'orphan');
});

test('literal hashes in quoted YAML filenames survive shell and YAML quote layers', t => {
  const source = [
    '- run: "node \\"tools/job #1.cjs\\"" # maintenance',
    '- run: \'node "tools/오늘 #2.cjs"\' # comment',
    'file: "tools/task #3.js" # outside',
  ].join('\n');
  const r = analyze(t, '.github/workflows/ci.yml', source);
  assert.deepEqual(r.warnings, []);
  for (const file of ['tools/job #1.cjs', 'tools/오늘 #2.cjs', 'tools/task #3.js']) {
    assert.ok(values(r, 'config').includes(file), file);
  }
});

test('inline Node eval and print options in a child argument array veto automatic cleanup', t => {
  const args = ['--eval=require("./refresh.cjs")', '--print=require("./another.cjs")', '-pe', '-e42'];
  for (const flag of args) {
    const src = 'execFileSync(process.execPath, ' + JSON.stringify([flag]) + ');';
    assert.ok(refs(analyze(t, 'boot.cjs', src), 'dynamic').length, flag);
    const pkg = JSON.stringify({ scripts: { run: 'node ' + flag } });
    assert.ok(analyze(t, 'package.json', pkg).warnings.length, flag);
  }
});

test('promise methods following dynamic import do not become consumed export names', t => {
  const r = analyze(t, 'consumer.mjs', 'import("./plugin.mjs").then(mod => mod.run());\nrequire("./other.cjs").run();');
  assert.deepEqual(refs(r, 'module').map(ref => ref.names), [['*'], ['run']]);
});

test('an Actions literal run block keeps static command refs beside a dynamic matrix target', t => {
  const src = ['jobs:', '  qa:', '    steps:', '      - run: | # checks',
    '          node ./tools/check.cjs && npm run lint', '          node "\x24{{ matrix.runner }}"'].join('\n');
  const r = analyze(t, '.github/workflows/ci.yml', src);
  assert.ok(refs(r, 'config').some(ref => ref.line === 5 && ref.value === './tools/check.cjs'));
  assert.ok(refs(r, 'script-call').some(ref => ref.line === 5 && ref.value === 'lint'));
  assert.ok(refs(r, 'dynamic').some(ref => ref.line === 6));
});

test('Actions shell blocks retain matrix executables, npx entry points and copied paths', t => {
  const src = ['jobs:', '  qa:', '    steps:', '      - run: |',
    '          ./scripts/\x24{{ matrix.name }}.mjs',
    '          npx tsx \x24{{ matrix.entry }}',
    '          cp src/tpl.js out/'].join('\n');
  const parsed = analyze(t, '.github/workflows/copy.yml', src);
  for (const line of [5, 6]) assert.ok(refs(parsed, 'dynamic').some(ref => ref.line === line));
  assert.ok(!refs(parsed, 'config').some(ref => ref.value === '}}.mjs'));
  for (const value of ['src/tpl.js', 'out/']) {
    assert.ok(refs(parsed, 'config').some(ref => ref.line === 7 && ref.value === value));
  }
});

test('P1-2: github-script with.script is read as JavaScript with workspace-relative requires and file lines', t => {
  const head = ['jobs:', '  label:', '    steps:', '      - name: Label', '        uses: actions/github-script@v7', '        with:',
    '          github-token: \x24{{ secrets.GITHUB_TOKEN }}'];
  const single = analyze(t, '.github/workflows/a.yml', [...head, "          script: \"return require('./.github/scripts/a.cjs')(github)\""].join('\n'));
  assert.deepEqual(single.warnings, []);
  assert.deepEqual(refs(single, 'module').map(ref => [ref.value, ref.line, ref.base]), [['./.github/scripts/a.cjs', 8, '.']]);
  assert.ok(!values(single, 'config').some(value => value.includes('require')));
  const block = analyze(t, '.github/workflows/b.yml', [...head, '          script: |', '            const { run } = require("./.github/scripts/b.cjs")',
    '', "            await exec.exec('node tools/sync.js')", '      - run: echo done'].join('\n'));
  assert.deepEqual(block.warnings, []);
  assert.deepEqual(refs(block, 'module').map(ref => [ref.value, ref.line]), [['./.github/scripts/b.cjs', 9]]);
  assert.ok(refs(block, 'config').some(ref => ref.value === 'tools/sync.js' && ref.line === 11 && ref.required));
  const folded = analyze(t, '.github/workflows/c.yml', [...head, '          script: >', "            require('./x.cjs')"].join('\n'));
  assert.ok(folded.warnings.some(w => w.line === 8));
  const other = analyze(t, '.github/workflows/d.yml', ['steps:', '  - uses: appleboy/ssh-action@v1', '    with:', '      script: node deploy/remote.js'].join('\n'));
  assert.deepEqual(refs(other, 'module'), []);
  assert.ok(values(other, 'config').includes('deploy/remote.js'));
});

test('P1-2: parentheses split shell words and executor arguments are required only in command contexts', t => {
  const r = analyze(t, '.github/workflows/ci.yml', 'jobs:\n  b:\n    steps:\n      - run: (cd tools && node build.js) || (node -r ./pre.cjs main)\n');
  const required = refs(r, 'config').filter(ref => ref.required).map(ref => ref.value);
  assert.deepEqual(required, ['build.js', './pre.cjs', 'main']);
  assert.ok(!values(r, 'config').some(value => value === 'build.js)' || value === 'main)'));
  const prose = analyze(t, 'action.yml', 'inputs:\n  runtime:\n    description: node version to use\n  tool:\n    description: The node tools/cli.js wrapper\n');
  assert.deepEqual(refs(prose, 'config').filter(ref => ref.required), []);
  assert.deepEqual(prose.warnings, []);
  const scheduled = analyze(t, 'jobs.yaml', 'command: node jobs/rotate.js\nmkdir: mkdir -p dist\n');
  assert.ok(refs(scheduled, 'config').some(ref => ref.value === 'jobs/rotate.js' && ref.required));
  assert.deepEqual(scheduled.warnings, []);
});

test('P1-1: lint-staged and rc parsers keep globs out and commands in', t => {
  const yaml = analyze(t, '.lintstagedrc.yml', '"*.{js,ts}":\n  - eslint --fix\n  - node tools/check.js\n"*.md": node tools/docs.js # docs\n');
  assert.deepEqual(yaml.warnings, []);
  assert.deepEqual(refs(yaml, 'dynamic'), []);
  assert.deepEqual(refs(yaml, 'config').map(ref => [ref.value, ref.line, ref.required]), [['tools/check.js', 3, true], ['tools/docs.js', 4, true]]);
  const pkg = analyze(t, 'package.json', '{"lint-staged":{"*.js":["node tools/check.js"]}}');
  assert.deepEqual(refs(pkg, 'dynamic'), []);
  assert.ok(refs(pkg, 'config').some(ref => ref.value === 'tools/check.js' && ref.required));
  for (const [name, source] of [['.npmrc', 'registry=https://registry.npmjs.org/'], ['.envrc', 'use node'], ['.babelrc', '{ presets: [] }']]) {
    assert.ok(analyze(t, name, source).warnings.length, name);
  }
  const env = analyze(t, '.env.example', '# local\nNODE_OPTIONS="--require ./tools/env-preload.js"\nPORT=3000\n');
  assert.deepEqual(env.warnings, []);
  assert.ok(values(env, 'config').includes('./tools/env-preload.js'));
});

test('P2-4: child_process aliases, command strings and interpolated commands', t => {
  const alias = analyze(t, 'a.cjs', "const { exec: sh, spawn } = require('node:child_process');\nsh('node tools/build.js --prod');\nsh(command);");
  assert.ok(refs(alias, 'config').some(ref => ref.value === 'tools/build.js' && ref.line === 2 && ref.required && !ref.weak));
  assert.deepEqual(refs(alias, 'dynamic').map(ref => ref.line), [3]);
  const imported = analyze(t, 'b.mjs', "import { execSync as run } from 'child_process';\nrun('node tools/x.mjs');");
  assert.ok(refs(imported, 'config').some(ref => ref.value === 'tools/x.mjs' && ref.line === 2));
  for (const source of ["const sh = require('child_process').execSync;\nsh(cmd);", "import cp, { exec as sh } from 'node:child_process';\nsh(cmd);"]) {
    assert.deepEqual(refs(analyze(t, 'f.mjs', source), 'dynamic').map(ref => ref.line), [2], source);
  }
  const zx = analyze(t, 'c.mjs', "await $\x60node scripts/gen.js --out dist\x60;\nconst help = 'node version too old';");
  assert.ok(refs(zx, 'config').some(ref => ref.value === 'scripts/gen.js' && ref.weak && !ref.required));
  assert.deepEqual(refs(zx, 'dynamic'), []);
  assert.deepEqual(zx.warnings, []);
  const template = analyze(t, 'd.js', 'wrap(\x60cd tools && node \x24{name} --fast\x60);\nlog(\x60node \x24{process.version}\x60);');
  assert.deepEqual(refs(template, 'dynamic').map(ref => ref.line), [1, 2]);
  const repeated = analyze(t, 'e.js', "a.split('.'); b.split('.'); c.split('.');");
  assert.deepEqual(refs(repeated, 'string'), [{ kind: 'string', value: '.', line: 1 }]);
});
