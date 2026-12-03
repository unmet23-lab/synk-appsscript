'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  buildExportBundle, writeExportBundle, verifyExportBundle, verifyReproducibility,
} = require('../src/solio-export-instructions.cjs');

const START = '<!-- SYNK-SOLIO-EXPORT:START -->';
const END = '<!-- SYNK-SOLIO-EXPORT:END -->';
const sha = data => createHash('sha256').update(data).digest('hex');
const roots = { claude: 'CLAUDE.md', codex: 'AGENTS.md' };
const runNode = promisify(execFile);

// Keep the default user recovery location and every spawned test process in
// the disposable test environment, including on hosts with a separate /home.
const userLocation = process.platform === 'win32' ? 'LOCALAPPDATA' : 'HOME';
let userStore, savedUserLocation;
test.before(async () => {
  userStore = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'solio-recovery-user-'));
  savedUserLocation = process.env[userLocation];
  process.env[userLocation] = userStore;
});
test.after(async () => {
  if (savedUserLocation === undefined) delete process.env[userLocation];
  else process.env[userLocation] = savedUserLocation;
  await fs.rm(userStore, { recursive: true, force: true });
});

function context() {
  return {
    businessPlan: '동네 책방의 재고와 예약을 한 곳에서 관리한다.',
    departments: [{ name: '개발부', role: '예약 개발', rules: ['회귀 시험', '담당 범위 확인'] }],
    prohibitions: ['회원 원본 삭제 금지'],
    activeTasks: [{ id: 't1', completed: false, priority: 0, note: null }],
    recentDecisions: [{ reason: '현장 요청', text: '예약 목록을 먼저 만든다.' }],
    folders: { assets: ['시안/신간', '표지 모음/겨울'] },
  };
}

async function temp(t) {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'solio-export-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

// Tests interrupt a real transaction at its filesystem interface. This seam
// works for both an in-process adapter and a helper process without exposing
// hooks in the public API or putting test data in a worker command line.
function instrumentFilesystem(filename, before) {
  const source = require('node:fs').readFileSync(filename, 'utf8');
  const attach = `
    const nativeDirectory = withDirectory;
    withDirectory = (dir, create, action) => nativeDirectory(dir, create, io => action({
      ...io,
      read(file) { before({ op: 'read', file }); return io.read(file); },
      rpc(op, fields) { before({ op, ...fields }); return io.rpc(op, fields); },
    }));
    return module.exports;`;
  const compile = require('node:vm').compileFunction;
  return compile(source + attach, ['require', 'module', 'before'])(require, { exports: {} }, before);
}

function firstReference(bundle) {
  return bundle.manifest.files.find(row => row.path.includes('/')).path;
}

// Every credential in this suite is constructed from synthetic fixtures.
const token = (prefix, n = 36) => prefix + 'Ab9x'.repeat(n).slice(0, n);
const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJmaXh0dXJlIn0', 'mock_signature12345678'].join('.');
const account = ['110', '321', '987654'].join('-');
const rrn = ['920715', '2345678'].join('-');
const password = 'paper kite: #32 tangerines!';
const secrets = [
  ['OpenAI project', token('sk-proj-')],
  ['OpenAI API', token('sk-', 48)],
  ['Anthropic', token('sk-ant-api03-', 60)],
  ['GitHub classic', token('ghp_')],
  ['GitHub fine-grained', token('github_pat_', 72)],
  ['GitHub OAuth', token('gho_')],
  ['Google OAuth', token('ya29.')],
  ['Google API', token('AIza', 35)],
  ['Stripe live', token('sk_live_', 32)],
  ['Slack bot', ['xoxb', '12345678901', '98765432101', token('', 24)].join('-')],
  ['AWS access key ID', 'AKIA' + 'B'.repeat(16)],
  ['JWT', jwt],
  ['JWT whose header has JSON whitespace', [Buffer.from('{\n "alg": "HS256" }').toString('base64url'), 'eyJ0ZXN0Ijp0cnVlfQ', token('sig')].join('.')],
  ['Bearer header', 'Bearer ' + token('opaque.'), token('opaque.')],
  ['Korean resident number', rrn],
  ['Korean bank account', '계좌번호: ' + account, account],
  ['Set-Cookie header', 'Set-Cookie: sid=sampleOnlyCookie; HttpOnly', 'sampleOnlyCookie'],
  ['Cookie header with multiple fields', 'Cookie: sid=mockFirstPiece; prefs=mockSecondPiece', 'mockFirstPiece', 'mockSecondPiece'],
  ['password field', { password }, password],
  ['nested OAuth field', { nested: [{ refresh_token: 'fictional refresh value' }] }, 'fictional refresh value'],
  ['password in Korean', { 비밀번호: '가상암호가나다' }, '가상암호가나다'],
  ['structured cookie header', { headers: { Cookie: 'a=mockCookieA; b=mockCookieB' } }, 'mockCookieA', 'mockCookieB'],
  ['number in account field', { accountNumber: 111223344556 }, '111223344556'],
  ['secret used as a key', { [token('ghp_')]: '값' }, token('ghp_')],
];

for (const [label, value, ...needles] of secrets) {
  test('redacts ' + label + ' from both formats and the diagnostic report', () => {
    for (const target of Object.keys(roots)) {
      const bundle = buildExportBundle({ ...context(), recentDecisions: [value] }, { target });
      assert.ok(bundle.report.redactedCount > 0);
      assert.ok(bundle.report.warnings.length > 0);
      for (const needle of needles.length ? needles : [value]) {
        assert.equal(JSON.stringify(bundle).includes(needle), false);
      }
    }
  });
}

test('a password learned from a field is also masked in a different section', () => {
  const input = { ...context(), businessPlan: '손으로 옮긴 문자열 ' + password, activeTasks: [{ password }] };
  assert.equal(JSON.stringify(buildExportBundle(input, { target: 'codex' })).includes(password), false);
});

test('retains the existing task store timestamps and numeric business budget', () => {
  const input = { ...context(), activeTasks: [{ createdAt: 1796200000123, updatedAt: 1796200000987 }], businessPlan: { budget: 4200000000 } };
  const output = Object.values(buildExportBundle(input, { target: 'claude' }).files).join('\n');
  for (const number of [1796200000123, 1796200000987, 4200000000]) assert.ok(output.includes(String(number)));
});

test('business instructions about credentials do not redact policy or unrelated task text', () => {
  const prohibitions = ['토큰은 커밋 금지', '비밀번호는 절대 공유하지 않는다', 'API key: stored in vault'];
  const input = { ...context(), prohibitions, recentDecisions: ['검토하고 커밋', '2026-12-02 14시 회의'], folders: ['task-management', 'desk-research'] };
  const bundle = buildExportBundle(input, { target: 'claude' });
  const output = Object.values(bundle.files).join('\n');
  for (const phrase of [...prohibitions, ...input.recentDecisions, ...input.folders]) assert.ok(output.includes(phrase), phrase);
  assert.equal(bundle.report.redactedCount, 0);
});

test('a free-text password with spaces has no exported tail', () => {
  const input = { ...context(), businessPlan: 'password: long phrase with synthetic tail\n다음 항목' };
  const bundle = buildExportBundle(input, { target: 'claude' });
  const output = Object.values(bundle.files).join('\n');
  assert.ok(output.includes('다음 항목'));
  assert.ok(!output.includes('synthetic tail'));
});

test('a generic note prefix does not consume the password assignment inside it', () => {
  const input = { ...context(), businessPlan: 'note: password=synthetic-blue-tulip' };
  assert.ok(!JSON.stringify(buildExportBundle(input, { target: 'codex' })).includes('synthetic-blue-tulip'));
});

test('cookie attributes leave folder paths intact and repeated cookie values are masked', () => {
  const input = { ...context(), activeTasks: [{ 'Set-Cookie': 'sid=fictionalCookieValue; Path=/; HttpOnly' }], folders: ['./docs/design'], recentDecisions: ['fictionalCookieValue'] };
  const output = Object.values(buildExportBundle(input, { target: 'codex' }).files).join('\n');
  assert.ok(output.includes('./docs/design'));
  assert.ok(!output.includes('fictionalCookieValue'));
});

test('preserves every non-secret entry when two masked object keys collide', () => {
  const input = { ...context(), activeTasks: [{ [token('ghp_')]: '첫 번째', [token('gho_')]: '두 번째', '[REDACTED]': '세 번째' }] };
  const refs = Object.values(buildExportBundle(input, { target: 'codex' }).files).join('\n');
  for (const value of ['첫 번째', '두 번째', '세 번째']) assert.ok(refs.includes(value));
});

test('refuses unsupported top-level fields instead of dropping them', () => {
  assert.throws(() => buildExportBundle({ ...context(), anotherSection: '유지할 자료' }, { target: 'codex' }));
});

test('rejects cyclic input before opening a destination', async t => {
  const dir = await temp(t);
  const input = context();
  input.activeTasks.push(input);
  await assert.rejects(async () => writeExportBundle(dir, input, { target: 'claude' }));
  assert.deepEqual(await fs.readdir(dir), []);
});

test('rejects an unsupported export format', () => {
  assert.throws(() => buildExportBundle(context(), { target: 'other' }));
});

for (const [target, root] of Object.entries(roots)) {
  const options = { target };

  test(target + ' exports all six sections and links them from its instruction file', () => {
    const bundle = buildExportBundle(context(), options);
    const refs = bundle.manifest.files.filter(row => row.path !== root);
    assert.equal(refs.length, 6);
    for (const { path: name } of refs) {
      assert.ok(name.startsWith(target === 'claude' ? '.claude/rules/' : 'solio-references/'));
      assert.ok(bundle.files[root].includes(name));
    }
    for (const required of ['동네 책방', '개발부', '회원 원본 삭제 금지', '현장 요청', '표지 모음/겨울', 'false', 'null', '"priority": 0']) {
      assert.ok(Object.values(bundle.files).join('\n').includes(required), required);
    }
    assert.equal(bundle.report.redactedCount, 0);
    assert.deepEqual(bundle.report.warnings, []);
  });

  test(target + ' manifests contain the byte length and actual SHA-256 for each document', () => {
    const { files, manifest } = buildExportBundle(context(), options);
    assert.deepEqual(JSON.parse(files['export-manifest.json']), manifest);
    assert.deepEqual(manifest.files.map(x => x.path).sort(), Object.keys(files).filter(p => p !== 'export-manifest.json').sort());
    for (const row of manifest.files) {
      assert.equal(row.bytes, Buffer.byteLength(files[row.path]));
      assert.equal(row.sha256, sha(files[row.path]));
    }
  });

  test(target + ' can reconstruct nested JSON including empty, missing and null fields', () => {
    const input = context();
    delete input.prohibitions;
    input.recentDecisions = null;
    input.folders = [];
    input.activeTasks.push({ text: '공백  \n기호 <와>\n' + START, empty: {}, labels: ['둘', '하나'] });
    const bundle = buildExportBundle(input, options);
    const reconstructed = {};
    for (const row of bundle.manifest.files.filter(row => row.path !== root)) {
      const body = /~~~json\n([\s\S]+?)\n~~~/u.exec(bundle.files[row.path]);
      assert.ok(body);
      Object.assign(reconstructed, JSON.parse(body[1]));
    }
    assert.deepEqual(reconstructed, input);
  });

  test(target + ' output is reproducible across object insertion order', () => {
    const a = context();
    const b = Object.fromEntries(Object.entries(context()).reverse());
    b.recentDecisions = [{ text: a.recentDecisions[0].text, reason: '현장 요청' }];
    assert.deepEqual(buildExportBundle(a, options), buildExportBundle(b, options));
    assert.equal(verifyReproducibility(a, options), true);
  });

  test(target + ' retains array order and differentiates changed instructions', () => {
    const input = context();
    const first = buildExportBundle(input, options);
    input.departments[0].rules.reverse();
    assert.notDeepEqual(buildExportBundle(input, options).manifest, first.manifest);
  });

  test(target + ' preserves existing prose and repeated exports are byte-identical', async t => {
    const dir = await temp(t);
    const filename = path.join(dir, root);
    const original = Buffer.from('\ufeff# 내 지침\r\n\r\n끝 공백 둘  \r\n');
    await fs.writeFile(filename, original);
    const first = await writeExportBundle(dir, context(), options);
    const bytes = await fs.readFile(filename);
    assert.deepEqual(bytes.subarray(0, original.length), original);
    assert.equal(bytes.toString().split(START).length, 2);
    assert.equal(bytes.toString().split(END).length, 2);
    const second = await writeExportBundle(dir, context(), options);
    assert.deepEqual(second.manifest, first.manifest);
    assert.deepEqual(await fs.readFile(filename), bytes);
    assert.equal((await verifyExportBundle(dir, options)).ok, true);
  });

  test(target + ' replaces only the marked range between user paragraphs', async t => {
    const dir = await temp(t);
    const before = '맨 앞\r\n', after = '\r\n끝에 쓴 규칙\r\n';
    await fs.writeFile(path.join(dir, root), before + START + '\r\nOLD-SOLIO-CONTENT\r\n' + END + after);
    await writeExportBundle(dir, context(), options);
    const result = await fs.readFile(path.join(dir, root), 'utf8');
    assert.ok(result.startsWith(before + START));
    assert.ok(result.endsWith(END + after));
    assert.ok(!result.includes('OLD-SOLIO-CONTENT'));
  });

  test(target + ' detects edits to a merged user file on disk', async t => {
    const dir = await temp(t);
    await writeExportBundle(dir, context(), options);
    await fs.appendFile(path.join(dir, root), '추가\n');
    assert.equal((await verifyExportBundle(dir, options)).ok, false);
  });

  test(target + ' detects a missing reference document', async t => {
    const dir = await temp(t);
    const written = await writeExportBundle(dir, context(), options);
    await fs.unlink(path.join(dir, firstReference(written)));
    assert.equal((await verifyExportBundle(dir, options)).ok, false);
  });
}

const claude = { target: 'claude' };

test('Codex receives small decisions at startup when an earlier section only fits in its reference', () => {
  const large = '긴 사업 기록 📝'.repeat(1000);
  const input = {businessPlan: large, recentDecisions: ['신간 선반은 다람쥐'], activeTasks: [{password}]};
  const {files, report} = buildExportBundle(input, {target:'codex'});
  const root = files['AGENTS.md'];
  assert.ok(root.includes(input.recentDecisions[0]));
  assert.ok(root.includes('[REDACTED]'));
  assert.ok(!JSON.stringify(files).includes(password));
  assert.equal(report.redactedCount, 1);
  assert.ok(!root.includes('긴 사업 기록'));
  assert.ok(files['solio-references/business-plan.md'].includes(large));
  assert.ok(files['solio-references/recent-decisions.md'].includes(input.recentDecisions[0]));
});

if (process.platform === 'win32') test('Windows retries a transient busy directory guard and bounds a permanent conflict', async t => {
  const filename = require.resolve('../src/solio-export-instructions.cjs');
  const source = await fs.readFile(filename, 'utf8');
  const pinCommand = "'pin'     { [SolioPublication]::Pin";
  assert.ok(source.includes(pinCommand));
  for (const permanent of [false, true]) {
    // Exercise the real worker and protocol. Only the guard's native response
    // is controlled, so no unrelated disk operations can be replayed.
    const refusal = permanent ? "throw 'EBUSY'; " : "if (-not $busyOnce) { $busyOnce=1; throw 'EBUSY' }; ";
    const engine = require('node:vm').compileFunction(source.replace(pinCommand,
      "'pin'     { " + refusal + '[SolioPublication]::Pin') + '\nreturn module.exports;', ['require','module'])(require, {exports:{}});
    const dir = await temp(t);
    if (permanent) {
      await assert.rejects(engine.writeExportBundle(dir, {}, 'codex'), {code:'EBUSY'});
      assert.deepEqual(await fs.readdir(dir), []);
    } else {
      await engine.writeExportBundle(dir, {}, 'codex');
      assert.ok((await verifyExportBundle(dir, 'codex')).ok);
    }
  }
});

if (process.platform === 'win32') test('Windows private recovery seals file access without modifying an editor hard link', async t => {
  const dir = await temp(t), parent = await temp(t);
  const base = path.join(parent, 'private');
  const transaction = path.join(base, 'export-' + require('node:crypto').randomUUID());
  const filename = require.resolve('../src/solio-export-instructions.cjs');
  const source = await fs.readFile(filename, 'utf8');
  const withDirectory = require('node:vm').compileFunction(source + '\nreturn withDirectory;',
    ['require', 'module'])(require, { exports: {} });
  const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  async function security(file) {
    const command = "$ErrorActionPreference='Stop'; $a=if ([IO.Directory]::Exists($env:SOLIO_TEST_ACL)) " +
      '{ [IO.Directory]::GetAccessControl($env:SOLIO_TEST_ACL) } else { [IO.File]::GetAccessControl($env:SOLIO_TEST_ACL) }; ' +
      '$u=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value; ' +
      '$others=@($a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]) | ' +
      'Where-Object { $_.IdentityReference.Value -ne $u }); ' +
      '@{other=$others.Count;protected=$a.AreAccessRulesProtected;sddl=$a.Sddl}|ConvertTo-Json -Compress';
    return JSON.parse((await runNode(ps, ['-NoProfile','-NonInteractive','-Command',command],
      { env: { ...process.env, SOLIO_TEST_ACL: file } })).stdout);
  }
  await withDirectory(dir, false, async io => {
    await io.rpc('recovery', {dir:base, subdir:transaction, root:dir});
    await assert.rejects(io.rpc('recovery', {dir:base, subdir:transaction, root:dir}), { code:'EEXIST' });
    const baseAcl = await security(base);
    assert.equal(baseAcl.other, 0);
    assert.ok(baseAcl.protected);
    const original = path.join(dir, 'editor.txt');
    await fs.writeFile(original, 'shared edit');
    const originalAcl = await security(original);
    const linked = path.join(transaction, 'linked.bak');
    await io.rpc('install', {file:linked, tmp:original});
    const result = await io.rpc('retainPrivate', {file:linked, subdir:transaction});
    assert.notEqual(result.file, linked);
    assert.equal(path.dirname(result.file), transaction);
    assert.equal(await fs.readFile(result.file, 'utf8'), 'shared edit');
    assert.equal((await security(result.file)).other, 0);
    assert.deepEqual(await security(original), originalAcl);
    await assert.rejects(fs.stat(linked), {code:'ENOENT'});
    const single = path.join(transaction, 'single.bak');
    await fs.copyFile(original, single);
    assert.equal((await io.rpc('retainPrivate', {file:single, subdir:transaction})).file, single);
    const singleAcl = await security(single);
    assert.equal(singleAcl.other, 0);
    assert.ok(singleAcl.protected);
    await assert.rejects(io.rpc('retainPrivate', {file:original, subdir:transaction}), {code:'UNSAFE_EXPORT_PATH'});
  });
  const unsafe = path.join(parent, 'inherited');
  await fs.mkdir(unsafe);
  const previousAcl = await security(unsafe);
  await withDirectory(dir, false, io => assert.rejects(io.rpc('recovery', {
    dir:unsafe, subdir:path.join(unsafe, 'export-' + require('node:crypto').randomUUID()), root:dir,
  }), {code:'EACCES'}));
  assert.deepEqual(await security(unsafe), previousAcl);
});

test('a shadowed credential in the second managed JSON fence cannot enter a backup', async t => {
  const dir = await temp(t);
  const file = path.join(dir, 'AGENTS.md');
  const old = [START, '# 이전 지침', '~~~json', '{"departments":[]}', '~~~', '',
    '~~~json', '{"password":"synthetic-hidden-value","password":"[REDACTED]"}', '~~~', END, ''].join('\n');
  await fs.writeFile(file, old);
  await assert.rejects(writeExportBundle(dir, context(), {target:'codex'}), /Duplicate existing reference field/);
  assert.equal(await fs.readFile(file, 'utf8'), old);
  assert.ok(!(await fs.readdir(dir, {recursive:true})).some(name => name.endsWith('.bak')));
});

test('the Codex startup excerpt stays within its UTF-8 budget after CRLF merging', async t => {
  const dir = await temp(t);
  const file = path.join(dir, 'AGENTS.md');
  await fs.writeFile(file, '# 사용자 메모\r\n');
  const decisions = Array.from({length: 850}, () => 'x');
  const data = {recentDecisions:decisions};
  const block = ['','','## 최근 결정','','~~~json',JSON.stringify(data,null,2),'~~~'].join('\n');
  assert.ok(Buffer.byteLength(block) <= 8192 && Buffer.byteLength(block.replace(/\n/g,'\r\n')) > 8192);
  assert.ok(buildExportBundle(data, {target:'codex'}).files['AGENTS.md'].includes('## 최근 결정'));
  await writeExportBundle(dir, data, {target:'codex'});
  assert.ok(!(await fs.readFile(file,'utf8')).includes('~~~json'));
  assert.ok((await verifyExportBundle(dir, {target:'codex'})).ok);
  assert.ok((await fs.readFile(path.join(dir,'solio-references/recent-decisions.md'),'utf8')).includes(JSON.stringify(data,null,2)));
  const lfDir = await temp(t);
  await fs.writeFile(path.join(lfDir, 'AGENTS.md'), '# 사용자 메모\n');
  await writeExportBundle(lfDir, data, {target:'codex'});
  assert.ok((await fs.readFile(path.join(lfDir, 'AGENTS.md'), 'utf8')).includes('## 최근 결정'));
  assert.ok((await verifyExportBundle(lfDir, {target:'codex'})).ok);
});

test('does not copy secrets from preserved user prose into the export or a backup', async t => {
  const dir = await temp(t);
  const original = '# 사용자 원본\nsecret: ' + token('ghp_') + '\n';
  await fs.writeFile(path.join(dir, 'CLAUDE.md'), original);
  await assert.rejects(async () => writeExportBundle(dir, context(), claude));
  assert.equal(await fs.readFile(path.join(dir, 'CLAUDE.md'), 'utf8'), original);
  assert.deepEqual(await fs.readdir(dir, { recursive: true }).then(names => names.filter(n => n.endsWith('.md') || n.endsWith('.bak'))), ['CLAUDE.md']);
});

test('an older managed block containing a credential cannot enter a replacement backup', async t => {
  const dir = await temp(t);
  const root = path.join(dir, 'CLAUDE.md');
  const old = [START, 'password=old-fictional-secret', END].join('\n');
  await fs.writeFile(root, old);
  await assert.rejects(writeExportBundle(dir, context(), claude));
  assert.equal(await fs.readFile(root, 'utf8'), old);
  assert.equal((await fs.readdir(dir, { recursive: true })).some(name => name.endsWith('.bak')), false);
});

test('backs up ambiguous markers before changing any of the original bytes', async t => {
  const dir = await temp(t);
  const filename = path.join(dir, 'CLAUDE.md');
  const original = Buffer.from('내가 쓴 글\n' + START + '\n중요한 다음 문단\n');
  await fs.writeFile(filename, original);
  let result;
  try { result = await writeExportBundle(dir, context(), claude); } catch {
    assert.deepEqual(await fs.readFile(filename), original);
  }
  const names = result?.backups || await fs.readdir(dir, { recursive: true });
  let hasBackup = false;
  for (const name of names.filter(p => p !== 'CLAUDE.md')) {
    const file = path.resolve(dir, name);
    if ((await fs.lstat(file)).isFile() && (await fs.readFile(file)).equals(original)) hasBackup = true;
  }
  assert.ok(hasBackup);
});

test('a marker pair quoted as a Markdown example leaves the original active', async t => {
  const dir = await temp(t);
  const example = ['# 사용자 작성 예시', '~~~html', START, '직접 쓴 예문', END, '~~~', '끝.'].join('\n');
  const root = path.join(dir, 'CLAUDE.md');
  await fs.writeFile(root, example);
  await assert.rejects(writeExportBundle(dir, context(), claude), error =>
    error.code === 'EXPORT_MARKER_CONFLICT' && error.backups.length === 1);
  assert.equal(await fs.readFile(root, 'utf8'), example);
});

for (const [name, prefix] of [
  ['a br block ending at a blank line', '<br>\n\n'],
  ['a standalone image with quoted attributes', '<img src="logo.png" width="120" alt="x > y">\n\n'],
  ['a custom tag block and its closing tag', '<example role=note>\n원래 내용\n</example>\n\n'],
  ['inline anchor tags on the same line', '<a name="top"></a>\n'],
  ['an inline keyboard label and trailing text', '<kbd>Ctrl</kbd>+C\n'],
  ['a complete tag following an open paragraph', '유지할 문단\n<important>\n'],
  ['a malformed tag inside ordinary text', '<custom name==value>\n'],
]) {
  test(name + ' permits updating a genuine following marker pair', async t => {
    const dir = await temp(t);
    const file = path.join(dir, 'CLAUDE.md');
    const suffix = '\n이 문장은 뒤에 남긴다.\n';
    await fs.writeFile(file, prefix + START + '\n과거 지침\n' + END + suffix);
    await writeExportBundle(dir, context(), claude);
    const written = await fs.readFile(file, 'utf8');
    assert.ok(written.startsWith(prefix + START));
    assert.ok(written.endsWith(END + suffix));
    assert.ok(!written.includes('과거 지침'));
  });
}

test('parenthesized values and Korean-prefixed passwords mask their whole copies and preserve nearby instructions', async t => {
  const rows = ['비밀번호: 서울Vault-42로 갱신한다.', '비밀번호는 초기값 (파란 우산)',
    '비밀번호는 (Maple^River). 다음 달에 교체한다.'];
  const redacted = ['비밀번호: [REDACTED]로 갱신한다.', '비밀번호는 초기값 ([REDACTED])',
    '비밀번호는 ([REDACTED]). 다음 달에 교체한다.'];
  const store = '복구는 Vault-42 금고에서 진행한다.';
  const copies = ['서울Vault-42', '파란 우산', 'Maple^River', store, '초기값'];
  for (const target of ['claude', 'codex']) {
    const input = { activeTasks: rows, recentDecisions: copies };
    const bundle = buildExportBundle(input, target);
    const ref = (b, slug) => Object.entries(b.files).find(([name]) => name.endsWith(slug + '.md'))[1];
    const data = (b, slug) => JSON.parse(ref(b, slug).split('~~~json\n')[1].split('\n~~~')[0]);
    const tasks = data(bundle, 'active-tasks'), decisions = data(bundle, 'recent-decisions');
    assert.deepEqual(tasks.activeTasks, redacted);
    assert.deepEqual(decisions.recentDecisions, ['[REDACTED]', '[REDACTED]', '[REDACTED]', store, '초기값']);
    const again = buildExportBundle({ ...tasks, ...decisions }, target);
    assert.equal(ref(bundle, 'active-tasks'), ref(again, 'active-tasks'));
    assert.equal(ref(bundle, 'recent-decisions'), ref(again, 'recent-decisions'));
    const dir = await temp(t), file = path.join(dir, roots[target]);
    await fs.writeFile(file, store + '\n');
    const first = await writeExportBundle(dir, input, target);
    const second = await writeExportBundle(dir, input, target);
    assert.deepEqual(first.manifest, second.manifest);
    assert.ok((await fs.readFile(file, 'utf8')).startsWith(store + '\n' + START));
    assert.ok((await verifyExportBundle(dir, target)).ok);
  }
});

test('a parenthesized initial value binds before a declaration or assignment and preserves the next instruction', () => {
  const cases = [
    ['비밀번호는 초기값 (파란 우산)입니다.', '비밀번호는 초기값 ([REDACTED])입니다.'],
    ['비밀번호는 초기값 (파란 우산)으로 설정한다.', '비밀번호는 초기값 ([REDACTED])으로 설정한다.'],
    ['비밀번호: 기본값을 (파란 우산)으로 지정합니다. 다음 달에 교체한다.',
      '비밀번호: 기본값을 ([REDACTED])으로 지정합니다. 다음 달에 교체한다.'],
    ['비밀번호는 초기값 (파란 우산)이다. 다음 값은 "다른 후보"로 설정한다.',
      '비밀번호는 초기값 ([REDACTED])이다. 다음 값은 "[REDACTED]"로 설정한다.'],
  ];
  for (const target of ['claude', 'codex']) {
    for (const [row, expected] of cases) {
      const copies = ['파란 우산', '초기값', '기본값', '일정은 (임시)'];
      if (row.includes('다른 후보')) copies.push('다른 후보');
      const bundle = buildExportBundle({ activeTasks: [row], recentDecisions: copies }, target);
      const section = slug => JSON.parse(Object.entries(bundle.files).find(([p]) => p.endsWith(slug + '.md'))[1]
        .split('~~~json\n')[1].split('\n~~~')[0]);
      const tasks = section('active-tasks'), notes = section('recent-decisions');
      assert.deepEqual(tasks.activeTasks, [expected]);
      assert.deepEqual(notes.recentDecisions, copies.map(s => s === '파란 우산' || s === '다른 후보' ? '[REDACTED]' : s));
      const again = buildExportBundle({ ...tasks, ...notes }, target);
      assert.deepEqual(again.files, bundle.files);
      assert.equal(again.report.redactedCount, 0);
    }
  }
});

test('public default states and measurements stay readable while a quoted literal stays private', () => {
  const publicRows = ['비밀번호는 초기값 (없음)', '비밀번호는 기본값 (미설정)', 'API 키는 기본값 (공용)',
    '비밀번호는 기본값 (8자리)입니다.', '비밀번호는 초기값 (값: 없음)', '비밀번호는 기본값 (값: 8자리)'];
  const decisions = ['특이사항 없음', '없음을 확인', '안내는 미설정', '공용 단말', '8자리'];
  for (const target of ['claude', 'codex']) {
    const publicBundle = buildExportBundle({ activeTasks: publicRows, recentDecisions: decisions }, target);
    assert.equal(publicBundle.report.redactedCount, 0);
    const text = Object.values(publicBundle.files).join('\n');
    for (const line of [...publicRows, ...decisions]) assert.ok(text.includes(JSON.stringify(line)));
    const secretBundle = buildExportBundle({ activeTasks: ['비밀번호는 초기값 (“없음”)입니다.', '비밀번호는 초기값 (값: “8자리”)'],
      recentDecisions: ['없음을 확인', '8자리'] }, target);
    const expected = { activeTasks: ['비밀번호는 초기값 (“[REDACTED]”)입니다.', '비밀번호는 초기값 (값: “[REDACTED]”)'],
      recentDecisions: ['[REDACTED]을 확인', '[REDACTED]'] };
    assert.deepEqual(secretBundle.files, buildExportBundle(expected, target).files);
    assert.equal(secretBundle.report.redactedCount, 4);
    assert.equal(buildExportBundle(expected, target).report.redactedCount, 0);
  }
});

test('value labels and per-service defaults bind their own literals before a menu or other instruction', () => {
  const mask = '[REDACTED]';
  const cases = [
    ['비밀번호는 "Maple^River9", "보안" 메뉴에서만 사용한다.',
      '비밀번호는 "[REDACTED]", "보안" 메뉴에서만 사용한다.', ['Maple^River9'], ['보안']],
    ['비밀번호는 "백업", "보안" 메뉴에서만 사용한다.',
      '비밀번호는 "[REDACTED]", "보안" 메뉴에서만 사용한다.', ['백업'], ['보안']],
    ['비밀번호는 "maple", "보안" 메뉴에서만 사용한다.',
      '비밀번호는 "[REDACTED]", "보안" 메뉴에서만 사용한다.', ['maple'], ['보안']],
    ['비밀번호는 "Windows 11", "Windows 10" 메뉴에서만 설정한다.',
      '비밀번호는 "Windows 11", "Windows 10" 메뉴에서만 설정한다.', [], ['Windows 11', 'Windows 10']],
    ['비밀번호는 "Windows  11", "windows 10" 메뉴에서만 설정한다.',
      '비밀번호는 "Windows  11", "windows 10" 메뉴에서만 설정한다.', [], ['Windows  11', 'windows 10']],
    ['비밀번호는 "백업", "Windows 11", "Windows 10" 메뉴에서만 사용한다.',
      '비밀번호는 "[REDACTED]", "Windows 11", "Windows 10" 메뉴에서만 사용한다.', ['백업'], ['Windows 11', 'Windows 10']],
    ['비밀번호는 "설정"과 "보안" 메뉴에서 변경한다.',
      '비밀번호는 "설정"과 "보안" 메뉴에서 변경한다.', [], ['설정', '보안']],
    ['비밀번호는 "설정" 및 "보안" 메뉴에서만 설정한다.',
      '비밀번호는 "설정" 및 "보안" 메뉴에서만 설정한다.', [], ['설정', '보안']],
    ['비밀번호는 "Maple^River9" 화면에서 입력한다.',
      '비밀번호는 "[REDACTED]" 화면에서 입력한다.', ['Maple^River9'], []],
    ['비밀번호는 "Xy7#pq9" 입력란에 넣는다.',
      '비밀번호는 "[REDACTED]" 입력란에 넣는다.', ['Xy7#pq9'], []],
    ['비밀번호는 "4829" 입력란에 넣는다.',
      '비밀번호는 "[REDACTED]" 입력란에 넣는다.', ['4829'], []],
    ['비밀번호는 "8723" 항목에서만 입력한다.',
      '비밀번호는 "[REDACTED]" 항목에서만 입력한다.', ['8723'], []],
    ['비밀번호는 "Winter 2025" 입력란에 넣는다.',
      '비밀번호는 "[REDACTED]" 입력란에 넣는다.', ['Winter 2025'], []],
    ['비밀번호는 "Summer 2025" 화면에서 입력한다.',
      '비밀번호는 "[REDACTED]" 화면에서 입력한다.', ['Summer 2025'], []],
    ['비밀번호는 보안 설정의 "Summer 2025" 화면에서 입력한다.',
      '비밀번호는 보안 설정의 "[REDACTED]" 화면에서 입력한다.', ['Summer 2025'], []],
    ['비밀번호는 계정 설정에서 "Winter 2025" 입력란에 넣는다.',
      '비밀번호는 계정 설정에서 "[REDACTED]" 입력란에 넣는다.', ['Winter 2025'], []],
    ['비밀번호는 계정 설정에서 "Winter 2025", "Winter 2026" 입력란에 넣는다.',
      '비밀번호는 계정 설정에서 "[REDACTED]", "[REDACTED]" 입력란에 넣는다.', ['Winter 2025', 'Winter 2026'], []],
    ['비밀번호는 "Winter 2025", "Winter 2025" 입력란에 넣는다.',
      '비밀번호는 "[REDACTED]", "[REDACTED]" 입력란에 넣는다.', ['Winter 2025'], []],
    ['비밀번호는 "Windows 11"이라는 메뉴에서 변경한다.',
      '비밀번호는 "Windows 11"이라는 메뉴에서 변경한다.', [], ['Windows 11']],
    ['API 키는 "sk_live_8fJ2xQ", "sk_test_3pLm9Z" 환경별 키로 발급한다.',
      'API 키는 "[REDACTED]", "[REDACTED]" 환경별 키로 발급한다.', ['sk_live_8fJ2xQ', 'sk_test_3pLm9Z'], []],
    ['API 키는 "claude-code", "codex-cli" 도구별 키로 발급한다.',
      'API 키는 "claude-code", "codex-cli" 도구별 키로 발급한다.', [], ['claude-code', 'codex-cli']],
    ['API 키는 "us-east-1", "eu-west-1" 리전별 키로 발급한다.',
      'API 키는 "us-east-1", "eu-west-1" 리전별 키로 발급한다.', [], ['us-east-1', 'eu-west-1']],
    ['API 키는 다음 두 값 "claude-code", "codex-cli"를 도구별 키로 발급한다.',
      'API 키는 다음 두 값 "[REDACTED]", "[REDACTED]"를 도구별 키로 발급한다.', ['claude-code', 'codex-cli'], []],
    ['API 키는 다음 두 값 "Maple^River9", "Cedar^Lake8" 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 두 값 "[REDACTED]", "[REDACTED]" 각각 프로젝트별 키로 발급한다.', ['Maple^River9', 'Cedar^Lake8'], []],
    ['API 키는 다음 두 값 "maple", "cedar" 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 두 값 "[REDACTED]", "[REDACTED]" 각각 프로젝트별 키로 발급한다.', ['maple', 'cedar'], []],
    ['API 키는 다음 두 값 redwood/cedar 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 두 값 [REDACTED] 각각 프로젝트별 키로 발급한다.', ['redwood', 'cedar'], []],
    ['API 키는 다음 두 값 maple/cedar 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 두 값 [REDACTED] 각각 프로젝트별 키로 발급한다.', ['maple', 'cedar'], []],
    ['API 키는 다음 두 값 maple/cedar 각각 키로 사용한다.',
      'API 키는 다음 두 값 [REDACTED] 각각 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 maple/cedar 각각 키로 설정한다.',
      'API 키는 [REDACTED] 각각 키로 설정한다.', ['maple', 'cedar'], []],
    ['API 키는 maple/cedar 각각 키로 지정한다.',
      'API 키는 [REDACTED] 각각 키로 지정한다.', ['maple', 'cedar'], []],
    ['API 키는 "maple", "cedar" 각각 키로 설정한다.',
      'API 키는 "[REDACTED]", "[REDACTED]" 각각 키로 설정한다.', ['maple', 'cedar'], []],
    ['API 키는 다음 두 가지 값 "maple", "cedar" 각각 키로 사용한다.',
      'API 키는 다음 두 가지 값 "[REDACTED]", "[REDACTED]" 각각 키로 사용한다.', ['maple', 'cedar'], []],
    ['비밀번호는 다음 값 "Windows 4829", "windows 11" 메뉴에서만 입력한다.',
      '비밀번호는 다음 값 "[REDACTED]", "windows 11" 메뉴에서만 입력한다.', ['Windows 4829'], ['windows 11']],
    ['비밀번호는 다음 두 값 "Winter 2025", "Summer 2024" 입력란에 넣는다.',
      '비밀번호는 다음 두 값 "[REDACTED]", "[REDACTED]" 입력란에 넣는다.', ['Winter 2025', 'Summer 2024'], []],
    ['비밀번호는 다음 두 가지 값 "Product 4829", "Product 1650", "Product 11" 메뉴에서 설정한다.',
      '비밀번호는 다음 두 가지 값 "[REDACTED]", "[REDACTED]", "Product 11" 메뉴에서 설정한다.',
      ['Product 4829', 'Product 1650'], ['Product 11']],
    ['비밀번호는 다음 값 "Maple 4829" 화면에서 입력한다.',
      '비밀번호는 다음 값 "[REDACTED]" 화면에서 입력한다.', ['Maple 4829'], []],
    ['API 키는 배포 환경 "dev1", "prod1" 각각 별도 키를 발급한다.',
      'API 키는 배포 환경 "dev1", "prod1" 각각 별도 키를 발급한다.', [], ['dev1', 'prod1']],
    ['API 키는 배포 환경 "dev", "prod" 각각 환경별 키로 갱신한다.',
      'API 키는 배포 환경 "dev", "prod" 각각 환경별 키로 갱신한다.', [], ['dev', 'prod']],
    ['API 키는 다음 두 값 "maple", "cedar" 각각 환경별 키로 갱신한다.',
      'API 키는 다음 두 값 "[REDACTED]", "[REDACTED]" 각각 환경별 키로 갱신한다.', ['maple', 'cedar'], []],
    ['API 키는 배포 환경 dev1/prod1 각각 별도 키를 발급한다.',
      'API 키는 배포 환경 dev1/prod1 각각 별도 키를 발급한다.', [], ['dev1', 'prod1']],
    ['API 키는 배포 리전 us-east-1/eu-west-1 각각 별도 키를 발급한다.',
      'API 키는 배포 리전 us-east-1/eu-west-1 각각 별도 키를 발급한다.', [], ['us-east-1', 'eu-west-1']],
    ['API 키는 배포 환경 dev1/sk_test_a7B9 각각 별도 키를 발급한다.',
      'API 키는 배포 환경 dev1/[REDACTED] 각각 별도 키를 발급한다.', ['sk_test_a7B9'], ['dev1']],
    ['API 키는 다음 두 값 dev1/prod1 각각 별도 키를 발급한다.',
      'API 키는 다음 두 값 [REDACTED] 각각 별도 키를 발급한다.', ['dev1', 'prod1'], []],
    ['비밀번호는 보안 설정의 "2FA" 화면에서 입력한다.',
      '비밀번호는 보안 설정의 "2FA" 화면에서 입력한다.', [], ['2FA']],
    ['비밀번호는 운영체제 선택의 "Windows 11", "macOS 15" 메뉴에서만 설정한다.',
      '비밀번호는 운영체제 선택의 "Windows 11", "macOS 15" 메뉴에서만 설정한다.', [], ['Windows 11', 'macOS 15']],
    ['비밀번호는 "Maple^River9", "관리자 인증" 항목에서만 사용한다.',
      '비밀번호는 "[REDACTED]", "관리자 인증" 항목에서만 사용한다.', ['Maple^River9'], ['관리자 인증']],
    ['토큰은 연동 방식에 따라 "OAuth2", "OIDC" 메뉴에서 각각 발급한다.',
      '토큰은 연동 방식에 따라 "OAuth2", "OIDC" 메뉴에서 각각 발급한다.', [], ['OAuth2', 'OIDC']],
    ['토큰은 인증 프로토콜 "OAuth2", "OpenID Connect" 메뉴에서 각각 발급한다.',
      '토큰은 인증 프로토콜 "OAuth2", "OpenID Connect" 메뉴에서 각각 발급한다.', [], ['OAuth2', 'OpenID Connect']],
    ['토큰은 "input/output-v2", "input/output-v3" 형식에서 사용한다.',
      '토큰은 "input/output-v2", "input/output-v3" 형식에서 사용한다.', [], ['input/output-v2', 'input/output-v3']],
    ['API 키는 redwood/cedar 각각을 서비스별 초기값으로 쓴다.',
      'API 키는 [REDACTED] 각각을 서비스별 초기값으로 쓴다.', ['redwood', 'cedar'], ['서비스별']],
    ['비밀번호는 "redwood"와 "cedar"를 서비스별 기본값으로 설정한다.',
      '비밀번호는 "[REDACTED]"와 "[REDACTED]"를 서비스별 기본값으로 설정한다.', ['redwood', 'cedar'], ['기본값']],
    ['비밀번호는 초기값 (값: "Maple^River").', '비밀번호는 초기값 (값: "[REDACTED]").', ['Maple^River'], ['값']],
    ['토큰은 "input/output-v2", "input/output-v3" 표기법으로 집계한다.',
      '토큰은 "input/output-v2", "input/output-v3" 표기법으로 집계한다.', [], ['input/output-v2', 'input/output-v3']],
    ['API 키는 dev/prod 각각 키로 발급한다.', 'API 키는 dev/prod 각각 키로 발급한다.', [], ['dev', 'prod']],
    ['API 키는 아래 두 문자열 "mint-sky-27", "amber-leaf-42" 각각 키로 사용한다.',
      'API 키는 아래 두 문자열 "[REDACTED]", "[REDACTED]" 각각 키로 사용한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['API 키는 아래 두 문자열 "mint-sky-27", "amber-leaf-42" 각각 프로젝트별 키로 발급한다.',
      'API 키는 아래 두 문자열 "[REDACTED]", "[REDACTED]" 각각 프로젝트별 키로 발급한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['비밀번호는 운영체제 목록의 "Windows 11" 메뉴에서만 설정한다.',
      undefined, [], ['Windows 11']],
    ['비밀번호는 다음 두 값 "Maple 4829", "Cedar 7391" 입력란에 넣는다.',
      '비밀번호는 다음 두 값 "[REDACTED]", "[REDACTED]" 입력란에 넣는다.', ['Maple 4829', 'Cedar 7391'], []],
    ['API 키는 배포 환경 "dev001", "prod001" 각각 별도 키를 발급한다.',
      undefined, [], ['dev001', 'prod001']],
    ['API 키는 다음 값 "mint-sky-27", "amber-leaf-42" 각각 키로 사용한다.',
      'API 키는 다음 값 "[REDACTED]", "[REDACTED]" 각각 키로 사용한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['API 키는 다음 값 "mint-sky-27", "amber-leaf-42" 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 값 "[REDACTED]", "[REDACTED]" 각각 프로젝트별 키로 발급한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['토큰은 다음 두 문자열 "input/output-v2", "input/output-v3" 표기법으로 집계한다.',
      undefined, [], ['input/output-v2', 'input/output-v3']],
    ['토큰은 다음 두 문자열 "input/output-v2", "input/output-v3" 표기법으로 집계해 주세요.',
      undefined, [], ['input/output-v2', 'input/output-v3']],
    ['토큰은 다음 두 문자열 "input/output-v2", "input/output-v3" 표기법으로 집계해 주세요. 이후 두 문자열을 키로 입력한다.',
      '토큰은 다음 두 문자열 "[REDACTED]", "[REDACTED]" 표기법으로 집계해 주세요. 이후 두 문자열을 키로 입력한다.', ['input/output-v2', 'input/output-v3'], []],
    ['토큰은 다음 두 문자열 "input/output-v2", "input/output-v3" 표기법으로 집계한 다음 두 문자열을 키로 쓴다.',
      '토큰은 다음 두 문자열 "[REDACTED]", "[REDACTED]" 표기법으로 집계한 다음 두 문자열을 키로 쓴다.', ['input/output-v2', 'input/output-v3'], []],
    ['토큰은 다음 두 문자열 "input/output-v2", "input/output-v3" 표기법으로 집계할 것.',
      undefined, [], ['input/output-v2', 'input/output-v3']],
    ['비밀번호는 다음 문자열 "Tr0ub4dor&3" 형식으로 검증한다.',
      '비밀번호는 다음 문자열 "[REDACTED]" 형식으로 검증한다.', ['Tr0ub4dor&3'], []],
    ['토큰은 다음 두 문자열 "testVal^9821", "testRef^4761" 형태로 비교한다.',
      '토큰은 다음 두 문자열 "[REDACTED]", "[REDACTED]" 형태로 비교한다.', ['testVal^9821', 'testRef^4761'], []],
    ['토큰은 다음 두 값 "input/output-v2", "input/output-v3"로 변경한다.',
      '토큰은 다음 두 값 "[REDACTED]", "[REDACTED]"로 변경한다.', ['input/output-v2', 'input/output-v3'], []],
    ['비밀번호는 운영체제 선택의 "Windows 11", "macOS 15" 필드에서만 설정한다.',
      undefined, [], ['Windows 11', 'macOS 15']],
    ['API 키는 다음 두 문자열 "mint-sky-27", "amber-leaf-42" 형식으로 검증한 뒤 이 두 문자열을 각각 키로 사용한다.',
      'API 키는 다음 두 문자열 "[REDACTED]", "[REDACTED]" 형식으로 검증한 뒤 이 두 문자열을 각각 키로 사용한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['비밀번호는 운영체제 선택의 "Windows 11" 필드에 따옴표 안 문자열 그대로 입력한다.',
      '비밀번호는 운영체제 선택의 "[REDACTED]" 필드에 따옴표 안 문자열 그대로 입력한다.', ['Windows 11'], []],
    ['비밀번호는 운영체제 선택의 "Windows 11" 필드에 이 값을 비밀번호로 입력한다.',
      '비밀번호는 운영체제 선택의 "[REDACTED]" 필드에 이 값을 비밀번호로 입력한다.', ['Windows 11'], []],
    ['API 키는 "staging", "production" 모두 환경별 별도 키를 발급한다.',
      undefined, [], ['staging', 'production']],
    ['API 키는 "maple", "cedar" 모두 키로 사용한다.',
      'API 키는 "[REDACTED]", "[REDACTED]" 모두 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 다음 두 값 "maple", "cedar" 모두 환경별 별도 키를 발급한다.',
      'API 키는 다음 두 값 "[REDACTED]", "[REDACTED]" 모두 환경별 별도 키를 발급한다.', ['maple', 'cedar'], []],
    ['비밀번호는 계정 설정의 "Winter 2025", "Winter 2026" 필드에 입력한다.',
      '비밀번호는 계정 설정의 "[REDACTED]", "[REDACTED]" 필드에 입력한다.', ['Winter 2025', 'Winter 2026'], []],
    ['비밀번호는 운영체제 선택의 "Windows 4829" 필드에 입력한다.',
      '비밀번호는 운영체제 선택의 "[REDACTED]" 필드에 입력한다.', ['Windows 4829'], []],
    ['API 키는 배포 환경 "dev-001", "prod-001" 각각 별도 키를 발급한다.',
      undefined, [], ['dev-001', 'prod-001']],
    ['API 키는 아래 두 후보 "mint-sky-27", "amber-leaf-42" 각각 서비스별 키로 사용한다.',
      'API 키는 아래 두 후보 "[REDACTED]", "[REDACTED]" 각각 서비스별 키로 사용한다.', ['mint-sky-27', 'amber-leaf-42'], []],
    ['API 키는 maple/cedar 각각 키로 다시 설정한다.',
      'API 키는 [REDACTED] 각각 키로 다시 설정한다.', ['maple', 'cedar'], []],
    ['API 키는 배포 환경 dev/prod 모두 환경별 키로 다시 설정한다.',
      undefined, [], ['dev', 'prod']],
    ['API 키는 maple/cedar 모두 키로 사용한다.',
      'API 키는 [REDACTED] 모두 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 "maple", "cedar" 모두 키로 사용한다.',
      'API 키는 "[REDACTED]", "[REDACTED]" 모두 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 배포 환경 maple/cedar 모두 환경별 키로 보관한다.',
      undefined, [], ['maple', 'cedar']],
    ['API 키는 maple/cedar 각각 키로 사용한다.',
      'API 키는 [REDACTED] 각각 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 "maple", "cedar" 각각 키로 사용한다.',
      'API 키는 "[REDACTED]", "[REDACTED]" 각각 키로 사용한다.', ['maple', 'cedar'], []],
    ['API 키는 배포 환경 maple/cedar 각각 키로 사용한다.',
      undefined, [], ['maple', 'cedar']],
    ['API 키는 dev/prod 각각 키를 사용한다.',
      undefined, [], ['dev', 'prod']],
    ['API 키는 maple/cedar 각각 키로 등록한다.',
      'API 키는 [REDACTED] 각각 키로 등록한다.', ['maple', 'cedar'], []],
    ['API 키는 아래 두 후보 "dev-001", "prod-001" 각각 키로 지정한다.',
      'API 키는 아래 두 후보 "[REDACTED]", "[REDACTED]" 각각 키로 지정한다.', ['dev-001', 'prod-001'], []],
    ['토큰은 인증 프로토콜 "OpenID Connect", "OAuth 2.0" 메뉴에서 각각 발급한다.',
      undefined, [], ['OpenID Connect', 'OAuth 2.0']],
    ['API 키는 배포 환경 dev/prod 모두 프로젝트별 키로 순차 발급한다.',
      undefined, [], ['dev', 'prod']],
    ['API 키는 배포 환경 dev/prod 모두 환경별 키로 보관한다.',
      undefined, [], ['dev', 'prod']],
    ['API 키는 다음 두 후보 값 maple/cedar 각각 프로젝트별 키로 발급한다.',
      'API 키는 다음 두 후보 값 [REDACTED] 각각 프로젝트별 키로 발급한다.', ['maple', 'cedar'], []],
    ['API 키는 아래 두 후보 문자열 dev/prod 모두 프로젝트별 키로 발급한다.',
      'API 키는 아래 두 후보 문자열 [REDACTED] 모두 프로젝트별 키로 발급한다.', ['dev', 'prod'], []],
    ['비밀번호는 운영체제 목록의 "Windows 4829" 메뉴에서 입력한다.',
      '비밀번호는 운영체제 목록의 "[REDACTED]" 메뉴에서 입력한다.', ['Windows 4829'], []],
  ];
  for (const [input, expected = input, secrets, terms] of cases) {
    for (const target of ['claude', 'codex']) {
      assert.deepEqual(buildExportBundle({ activeTasks: [input] }, target).files,
        buildExportBundle({ activeTasks: [expected] }, target).files, input);
      const bundle = buildExportBundle({ activeTasks: [input], recentDecisions: [...secrets, ...terms] }, target);
      const again = buildExportBundle({ activeTasks: [expected], recentDecisions: [...secrets.map(() => mask), ...terms] }, target);
      assert.equal(again.report.redactedCount, 0, expected);
      assert.deepEqual(bundle.files, again.files, input);
    }
  }
});

test('closed code examples in a list permit first publication and replacement of the following instructions', async t => {
  const ticks = '```';
  const examples = [
    ['1. ~~~sh', '   npm test', '   ~~~'],
    ['- ' + ticks + 'text', '\tA list example', '\t' + ticks],
  ];
  for (const [index, target] of ['codex', 'claude'].entries()) {
    const dir = await temp(t), file = path.join(dir, roots[target]);
    const original = ['# Setup', '', ...examples[index], '', 'Developer notes.', ''].join('\n');
    await fs.writeFile(file, original);
    await writeExportBundle(dir, { activeTasks: ['First task'] }, target);
    await writeExportBundle(dir, { activeTasks: ['Next task'] }, target);
    assert.ok((await fs.readFile(file, 'utf8')).startsWith(original + START));
    assert.ok((await verifyExportBundle(dir, target)).ok);

    const literal = original + ['~~~', START, 'Manual example', END, '~~~', ''].join('\n');
    await fs.writeFile(file, literal);
    await assert.rejects(writeExportBundle(dir, {}, target), { code: 'EXPORT_MARKER_CONFLICT' });
    assert.equal(await fs.readFile(file, 'utf8'), literal);
  }
});

test('the first export adds the blank line needed after a standalone custom tag at EOF', async t => {
  const dir = await temp(t);
  const file = path.join(dir, 'AGENTS.md');
  const original = "# 기존 지침\r\n<custom-tag data:title='a > b'/>";
  await fs.writeFile(file, original);
  await writeExportBundle(dir, context(), { target: 'codex' });
  const first = await fs.readFile(file, 'utf8');
  assert.ok(first.startsWith(original + '\r\n\r\n' + START));
  await writeExportBundle(dir, context(), { target: 'codex' });
  assert.equal(await fs.readFile(file, 'utf8'), first);
});

for (const [name, prefix] of [
  ['a marker inside a custom HTML block', '<important>\n'],
  ['a standalone closing tag before a literal example', '</example>\n'],
  ['a real fence after a fence quoted inside custom HTML', '<example>\n~~~\n\n~~~\n'],
  ['a real fence after inline HTML in an open paragraph', '유지할 문단\n<example>\n~~~\n\n'],
  ['a custom HTML block immediately after a heading', '# 개발자 사용 예시\n<example>\n'],
  ['a custom HTML block following a quoted heading', '> # 예시 제목\n<example>\n'],
  ['a real fence after a custom tag continues a list paragraph', '- 사용법\n<example>\n~~~\n\n'],
]) {
  test(name + ' preserves the quoted marker pair', async t => {
    const dir = await temp(t);
    const file = path.join(dir, 'CLAUDE.md');
    const original = prefix + START + '\n사용자가 쓴 예문\n' + END + '\n';
    await fs.writeFile(file, original);
    await assert.rejects(writeExportBundle(dir, context(), claude), { code: 'EXPORT_MARKER_CONFLICT' });
    assert.equal(await fs.readFile(file, 'utf8'), original);
  });
}

test('a fence quoted in an HTML pre block does not interfere with appending a managed block', async t => {
  const dir = await temp(t);
  const original = '<pre>\n~~~json\n</pre>\n';
  const file = path.join(dir, 'AGENTS.md');
  await fs.writeFile(file, original);
  await writeExportBundle(dir, context(), { target: 'codex' });
  assert.ok((await fs.readFile(file, 'utf8')).startsWith(original + START));
});

test('a fence inside a comment cannot expose an example marker pair to replacement', async t => {
  const dir = await temp(t);
  const example = ['<!--', '~~~', '-->', '~~~', START, '사용자가 작성한 사례', END, '~~~'].join('\n');
  const file = path.join(dir, 'CLAUDE.md');
  await fs.writeFile(file, example);
  await assert.rejects(writeExportBundle(dir, context(), claude), { code: 'EXPORT_MARKER_CONFLICT' });
  assert.equal(await fs.readFile(file, 'utf8'), example);
});

for (const [name, lines] of [
  ['raw HTML may end with a different type 1 closing tag', ['<pre>', '~~~', '</script>', '~~~', '</pre>']],
  ['a nested pre cannot extend its HTML container past a blank line', ['<div>', '<pre>', '', '~~~', '</pre>']],
  ['a fence inside a div does not close the following real fence', ['<div>', '~~~', '</div>', '', '~~~']],
]) {
  test(name + ' and the quoted markers remain unchanged', async t => {
    const dir = await temp(t);
    const filename = path.join(dir, 'CLAUDE.md');
    const original = [...lines, START, '예문에 넣은 지침', END, '~~~'].join('\n');
    await fs.writeFile(filename, original);
    let paths;
    await assert.rejects(writeExportBundle(dir, context(), claude), error => {
      paths = error.backups;
      return error.code === 'EXPORT_MARKER_CONFLICT';
    });
    assert.equal(await fs.readFile(filename, 'utf8'), original);
    assert.equal(paths.length, 1);
    assert.equal(await fs.readFile(path.join(dir, paths[0]), 'utf8'), original);
  });
}

test('an opening pre tag can span lines before displaying a literal fence', async t => {
  const dir = await temp(t);
  const original = '<pre\n class="code">\n~~~json\n</pre>\n';
  const filename = path.join(dir, 'CLAUDE.md');
  await fs.writeFile(filename, original);
  await writeExportBundle(dir, context(), claude);
  assert.ok((await fs.readFile(filename, 'utf8')).startsWith(original + START));
});

test('literal export markers and markdown fences in source data survive a second export', async t => {
  const dir = await temp(t);
  const input = { ...context(), activeTasks: [{ note: '코드 예시\n```\n' + START + '\n' + END + '\n```' }] };
  const first = await writeExportBundle(dir, input, claude);
  const second = await writeExportBundle(dir, input, claude);
  assert.deepEqual(second.manifest, first.manifest);
  assert.deepEqual(second.backups, []);
});

test('a department name is data and cannot choose a destination filename', async t => {
  const base = await temp(t);
  const dir = path.join(base, 'workspace');
  const input = { ...context(), departments: [{ name: '../../outside.md', role: '테스트' }] };
  await writeExportBundle(dir, input, claude);
  assert.deepEqual(await fs.readdir(base), ['workspace']);
  assert.equal((await verifyExportBundle(dir, claude)).ok, true);
});

test('rejects a destination with a parent component before resolving it', async t => {
  const dir = await temp(t);
  const traversal = dir + path.sep + 'nested' + path.sep + '..' + path.sep + 'outside';
  await assert.rejects(async () => writeExportBundle(traversal, context(), claude));
  assert.deepEqual(await fs.readdir(dir), []);
});

for (const name of ['CLAUDE.md', 'export-manifest.json', '.claude/rules/solio-departments.md']) {
  test('refuses to replace an existing file symlink at ' + name, async t => {
    const dir = await temp(t);
    const outside = path.join(dir, 'sentinel');
    const dest = path.join(dir, 'destination');
    await fs.writeFile(outside, '사용자 파일');
    const link = path.join(dest, name);
    await fs.mkdir(path.dirname(link), { recursive: true });
    await fs.symlink(outside, link, 'file');
    await assert.rejects(async () => writeExportBundle(dest, context(), claude));
    assert.ok((await fs.lstat(link)).isSymbolicLink());
    assert.equal(await fs.readFile(outside, 'utf8'), '사용자 파일');
  });
}

test('rejects a junction in an intermediate directory', async t => {
  const dir = await temp(t);
  const dest = path.join(dir, 'dest');
  const outside = path.join(dir, 'outside');
  await Promise.all([fs.mkdir(dest), fs.mkdir(outside)]);
  await fs.symlink(outside, path.join(dest, '.claude'), 'junction');
  await assert.rejects(async () => writeExportBundle(dest, context(), claude));
  assert.deepEqual(await fs.readdir(outside), []);
});

test('rejects a linked export root without writing through it', async t => {
  const dir = await temp(t);
  const outside = path.join(dir, 'outside');
  const link = path.join(dir, 'alias');
  await fs.mkdir(outside);
  await fs.symlink(outside, link, 'junction');
  await assert.rejects(async () => writeExportBundle(link, context(), claude));
  assert.deepEqual(await fs.readdir(outside), []);
});

for (const [label, change] of [
  ['parent escape', m => { m.files[0].path = '../sentinel'; }],
  ['backslash escape', m => { m.files[0].path = '..\\sentinel'; }],
  ['absolute path', m => { m.files[0].path = '/outside'; }],
  ['duplicate row', m => { m.files.push(m.files[0]); }],
  ['missing row', m => { m.files.pop(); }],
  ['wrong byte size', m => { m.files[0].bytes += 1; }],
  ['wrong checksum', m => { m.files[0].sha256 = '0'.repeat(64); }],
]) {
  test('rejects a manifest with ' + label, async t => {
    const dir = await temp(t);
    const { manifest } = await writeExportBundle(dir, context(), claude);
    change(manifest);
    await fs.writeFile(path.join(dir, 'export-manifest.json'), JSON.stringify(manifest));
    assert.equal((await verifyExportBundle(dir, claude)).ok, false);
  });
}

test('a complete bundle with a mismatched target fails verification', async t => {
  const dir = await temp(t);
  await writeExportBundle(dir, context(), claude);
  assert.equal((await verifyExportBundle(dir, { target: 'codex' })).ok, false);
});

test('writing another target into an owned directory preserves the first target and manifest', async t => {
  const dir = await temp(t);
  const first = await writeExportBundle(dir, context(), claude);
  await assert.rejects(async () => writeExportBundle(dir, context(), { target: 'codex' }));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'export-manifest.json'), 'utf8')), first.manifest);
  assert.equal((await verifyExportBundle(dir, claude)).ok, true);
  await assert.rejects(fs.access(path.join(dir, 'AGENTS.md')), { code: 'ENOENT' });
});

test('two writers leave a verifiable bundle from a single input', async t => {
  const dir = await temp(t);
  const a = context();
  const b = { ...a, businessPlan: '다음 달 계획', recentDecisions: ['다음 달 결정'] };
  const writes = await Promise.allSettled([a, b].map(input => writeExportBundle(dir, input, claude)));
  assert.ok(writes.some(result => result.status === 'fulfilled'));
  const manifest = JSON.parse(await fs.readFile(path.join(dir, 'export-manifest.json'), 'utf8'));
  assert.ok([a, b].some(input => JSON.stringify(buildExportBundle(input, claude).manifest) === JSON.stringify(manifest)));
  assert.equal((await verifyExportBundle(dir, claude)).ok, true);
});

test('rerunning a disk export repairs an interruption before the manifest commit', async t => {
  const dir = await temp(t);
  const modulePath = require.resolve('../src/solio-export-instructions.cjs');
  const next = { ...context(), businessPlan: '새 사업계획', recentDecisions: ['새 결정'] };
  await writeExportBundle(dir, context(), claude);
  const interrupt = `
    let swapped = false;
    const { writeExportBundle } = (${instrumentFilesystem})(process.argv[1], request => {
      if (swapped && request.op === 'read') process.exit(76);
      if (request.op === 'replace' && request.file.endsWith('solio-business-plan.md')) swapped = true;
    });
    writeExportBundle(process.argv[2], JSON.parse(process.argv[3]), { target: 'claude' })
      .catch(() => process.exit(77));
  `;
  await assert.rejects(runNode(process.execPath, ['-e', interrupt, modulePath, dir, JSON.stringify(next)]), { code: 76 });
  assert.equal((await verifyExportBundle(dir, claude)).ok, false);
  const resumed = await writeExportBundle(dir, next, claude);
  assert.deepEqual(resumed.manifest, buildExportBundle(next, claude).manifest);
  assert.equal((await verifyExportBundle(dir, claude)).ok, true);
});

test('preserves an editor save in the interval between comparison and atomic replacement', async t => {
  const dir = await temp(t);
  const filename = path.join(dir, 'CLAUDE.md');
  const editorText = '# 작성 중에 저장한 새 사용자 지침\n';
  await fs.writeFile(filename, '처음 지침\n');
  const modulePath = require.resolve('../src/solio-export-instructions.cjs');
  const simulateEditor = `
    const fs = require('node:fs');
    let saved = false;
    const engine = (${instrumentFilesystem})(process.argv[1], request => {
      if (!saved && request.op === 'replace' && request.file === process.argv[3]) {
        saved = true;
        fs.writeFileSync(request.file, process.argv[4]);
      }
    });
    engine.writeExportBundle(process.argv[2], {}, {target:'claude'})
      .then(() => process.exitCode = 2, error => { if (error.code !== 'EXPORT_CONCURRENT_EDIT') process.exitCode = 3; });
  `;
  await runNode(process.execPath, ['-e', simulateEditor, modulePath, dir, filename, editorText]);
  assert.equal(await fs.readFile(filename, 'utf8'), editorText);
  await assert.rejects(fs.access(path.join(dir, 'export-manifest.json')), { code: 'ENOENT' });
});

test('a user with the original file open for writing retains their later save', async t => {
  const dir = await temp(t);
  const root = path.join(dir, 'CLAUDE.md');
  await fs.writeFile(root, '내 지침\n');
  const editor = await fs.open(root, 'a');
  let recoveryFiles = [];
  try {
    if (process.platform === 'win32') {
      // A writer on the destination conflicts with the helper's stable read.
      await assert.rejects(writeExportBundle(dir, context(), claude));
    } else {
      ({ recoveryFiles } = await writeExportBundle(dir, context(), claude));
    }
    await editor.writeFile('열어 둔 뒤 저장한 본문\n');
  } finally { await editor.close(); }
  const preserved = await Promise.all([root, ...recoveryFiles].map(file => fs.readFile(file, 'utf8')));
  assert.ok(preserved.includes('내 지침\n열어 둔 뒤 저장한 본문\n'));
});

test('a failed manifest commit reports both the displaced original and the file displaced by rollback', async t => {
  const dir = await temp(t);
  const input = context();
  const next = { ...input, businessPlan: '수정된 계획' };
  await writeExportBundle(dir, input, claude);
  const modulePath = require.resolve('../src/solio-export-instructions.cjs');
  const interrupt = `
    const engine = (${instrumentFilesystem})(process.argv[1], req => {
      // Exercise the POSIX backup policy with the host's native filesystem.
      if (req.op === 'stage') Object.defineProperty(process, 'platform', {value: 'linux', configurable: true});
      if (req.op === 'replace' && req.file.endsWith('export-manifest.json')) {
        throw Object.assign(new Error('manifest refused'), {code:'EACCES'});
      }
    });
    engine.writeExportBundle(process.argv[2], JSON.parse(process.argv[3]), { target:'claude' })
      .then(() => process.exitCode = 2, error => console.log(JSON.stringify({code:error.code, recoveryFiles:error.recoveryFiles})));
  `;
  const { stdout } = await runNode(process.execPath, ['-e', interrupt, modulePath, dir, JSON.stringify(next)]);
  const failure = JSON.parse(stdout);
  assert.equal(failure.code, 'EACCES');
  const paths = failure.recoveryFiles;
  assert.equal(paths.length, 2);
  assert.ok(paths.every(name => path.isAbsolute(name) && path.relative(dir, name).startsWith('..')));
  const backups = await Promise.all(paths.map(name => fs.readFile(name, 'utf8')));
  const reference = '.claude/rules/solio-business-plan.md';
  assert.deepEqual(new Set(backups), new Set([buildExportBundle(input, claude).files[reference],
    buildExportBundle(next, claude).files[reference]]));
  assert.equal((await verifyExportBundle(dir, claude)).ok, true);
});

test('conflict restoration reports the second publicly visible inode for a later editor save', async t => {
  const dir = await temp(t);
  const filename = path.join(dir, 'CLAUDE.md');
  await fs.writeFile(filename, '처음 사용자 지침\n');
  const modulePath = require.resolve('../src/solio-export-instructions.cjs');
  const race = `
    const fs = require('node:fs');
    const windows = process.platform === 'win32';
    let second;
    const engine = (${instrumentFilesystem})(process.argv[1], req => {
      if (req.op === 'replace' && req.file === process.argv[3]) {
        Object.defineProperty(process, 'platform', {value:'linux', configurable:true});
        fs.writeFileSync(req.file, '첫 편집기에서 저장한 내용');
      } else if (req.op === 'restore' && req.file === process.argv[3]) {
        second = windows ? req.backup : req.tmp;
      }
    });
    engine.writeExportBundle(process.argv[2], {}, { target:'claude' })
      .then(() => process.exitCode = 2, e => console.log(JSON.stringify({code:e.code, recoveryFiles:e.recoveryFiles, second})));
  `;
  const { stdout } = await runNode(process.execPath, ['-e', race, modulePath, dir, filename]);
  const failure = JSON.parse(stdout);
  assert.equal(failure.code, 'EXPORT_CONCURRENT_EDIT');
  assert.ok(failure.recoveryFiles.includes(failure.second));
  assert.equal(await fs.readFile(filename, 'utf8'), '첫 편집기에서 저장한 내용');
  await fs.appendFile(failure.second, '\n두 번째 편집기에서 저장한 내용');
  assert.match(await fs.readFile(failure.second, 'utf8'), /두 번째 편집기에서 저장한 내용$/);
});

for (const scenario of ['replacement', 'rollback of a new file']) {
  test('a credential saved just before ' + scenario + ' survives only in the original document', async t => {
    const dir = await temp(t);
    const filename = path.join(dir, scenario === 'replacement' ? 'CLAUDE.md' : '.claude/rules/solio-business-plan.md');
    if (scenario === 'replacement') await fs.writeFile(filename, '# 회사 지침\n');
    const seed = 'fictional-' + require('node:crypto').randomUUID();
    const memo = '편집 중인 메모\npassword=' + seed + '\n';
    let fired = false;
    const engine = instrumentFilesystem(require.resolve('../src/solio-export-instructions.cjs'), req => {
      if (scenario !== 'replacement' && req.op === 'install' && req.file === path.join(dir, 'export-manifest.json')) {
        throw Object.assign(new Error('injected publication failure'), { code: 'EACCES' });
      }
      const trigger = scenario === 'replacement' ? 'replace' : 'drop';
      if (!fired && req.op === trigger && req.file === filename) {
        fired = true;
        require('node:fs').writeFileSync(filename, memo);
      }
    });
    let failure;
    await assert.rejects(engine.writeExportBundle(dir, context(), claude), err => {
      failure = err;
      return err.code === (scenario === 'replacement' ? 'EXPORT_CONCURRENT_EDIT' : 'EACCES');
    });
    assert.ok(fired);
    assert.ok((await fs.readFile(filename, 'utf8')) === memo);
    assert.equal((await fs.stat(filename)).nlink, 1);
    assert.ok(![failure.message, failure.stack, JSON.stringify(failure)].some(value => value?.includes(seed)));
    for (const relative of await fs.readdir(dir, { recursive: true })) {
      const file = path.resolve(dir, relative);
      if (file !== filename && (await fs.lstat(file)).isFile()) {
        assert.ok(!(await fs.readFile(file, 'utf8')).includes(seed), 'extra credential copy: ' + relative);
      }
    }
  });
}

test('two successive editor saves retain both versions without exporting the first secret', async t => {
  const dir = await temp(t), privateParent = await temp(t);
  const recoveryDirectory = path.join(privateParent, 'private');
  const filename = path.join(dir, 'CLAUDE.md');
  const secret = 'synthetic-' + require('node:crypto').randomUUID();
  const first = 'password=' + secret, second = '두 번째 편집본';
  const disk = require('node:fs');
  const handles = [];
  t.after(() => handles.forEach(handle => disk.closeSync(handle)));
  function save(text) {
    if (process.platform === 'win32') return disk.writeFileSync(filename, text);
    const handle = disk.openSync(filename, 'r+');
    handles.push(handle);
    disk.ftruncateSync(handle);
    disk.writeSync(handle, text);
  }
  await fs.writeFile(filename, '원래 지침');
  let displaced, secondSaved = false;
  const engine = instrumentFilesystem(require.resolve('../src/solio-export-instructions.cjs'), request => {
    if (request.op === 'replace' && request.file === filename && !displaced) {
      displaced = request.backup;
      save(first);
    } else if (request.op === 'read' && request.file === displaced && !secondSaved) {
      secondSaved = true;
      save(second);
    }
  });
  let failure;
  await assert.rejects(engine.writeExportBundle(dir, {}, { target:'claude', recoveryDirectory }), error => {
    failure = error;
    return error.code === 'EXPORT_CONCURRENT_EDIT';
  });
  assert.ok(secondSaved);
  assert.ok(failure.recoveryFiles.includes(displaced));
  assert.deepEqual(failure.backups, []);
  assert.ok(displaced.startsWith(recoveryDirectory + path.sep));
  let suffix = '';
  if (handles.length) {
    suffix = ' / 나중 저장';
    for (const handle of handles) disk.writeSync(handle, suffix);
  }
  assert.equal(await fs.readFile(displaced, 'utf8'), first + suffix);
  assert.equal(await fs.readFile(filename, 'utf8'), second + suffix);
  for (const name of await fs.readdir(dir, { recursive: true })) {
    const file = path.join(dir, name);
    if ((await fs.lstat(file)).isFile()) assert.equal((await fs.readFile(file, 'utf8')).includes(secret), false);
  }
  assert.ok(!JSON.stringify(failure).includes(secret));
});

test('creating or verifying a fresh bundle and repeating it needs no recovery directory', async t => {
  const dir = await temp(t), privateParent = await temp(t);
  const recoveryDirectory = path.join(privateParent, 'unused');
  const options = { target:'codex', recoveryDirectory };
  assert.deepEqual((await writeExportBundle(dir, {}, options)).recoveryFiles, []);
  assert.ok((await verifyExportBundle(dir, options)).ok);
  assert.deepEqual((await writeExportBundle(dir, {}, options)).recoveryFiles, []);
  await assert.rejects(fs.access(recoveryDirectory), {code:'ENOENT'});
});

test('a second editor can reclaim a new filename during rollback while the first edit stays private', async t => {
  const dir = await temp(t), privateParent = await temp(t);
  const recoveryDirectory = path.join(privateParent, 'private');
  const file = path.join(dir, '.claude/rules/solio-business-plan.md');
  const secret = 'mock-private-' + require('node:crypto').randomUUID();
  const disk = require('node:fs');
  let displaced, secondSaved = false;
  const engine = instrumentFilesystem(require.resolve('../src/solio-export-instructions.cjs'), request => {
    if (request.op === 'install' && request.file === path.join(dir, 'export-manifest.json')) {
      throw Object.assign(new Error('simulated refusal'), {code:'EACCES'});
    }
    if (request.op === 'drop' && request.file === file && !displaced) {
      displaced = request.backup;
      disk.writeFileSync(file, 'password=' + secret);
    } else if (request.op === 'drop' && displaced && request.file === displaced && request.backup === file) {
      secondSaved = true;
      disk.writeFileSync(file, '두 번째 편집본', {flag:'wx'});
    }
  });
  await assert.rejects(engine.writeExportBundle(dir, {}, {target:'claude', recoveryDirectory}), error => {
    assert.ok(error.recoveryFiles.includes(displaced));
    assert.ok(!error.recoveryProtectionFailed?.length);
    assert.deepEqual(error.backups, []);
    return error.code === 'EACCES';
  });
  assert.ok(secondSaved);
  assert.equal(await fs.readFile(file, 'utf8'), '두 번째 편집본');
  assert.equal(await fs.readFile(displaced, 'utf8'), 'password=' + secret);
  for (const n of await fs.readdir(dir, {recursive:true})) {
    const f = path.join(dir, n);
    if ((await fs.lstat(f)).isFile()) assert.ok(!(await fs.readFile(f, 'utf8')).includes(secret));
  }
});

test('overlapping and relative recovery locations are rejected before publication', async t => {
  const parent = await temp(t);
  const dir = path.join(parent, 'export');
  for (const recoveryDirectory of [parent, dir, path.join(dir, 'private'), 'relative']) {
    await assert.rejects(writeExportBundle(dir, {}, {target:'codex', recoveryDirectory}));
  }
  await assert.rejects(fs.access(dir), {code:'ENOENT'});
});

test('a read-only volume root falls back to a verified private sibling on a writable ancestor', async t => {
  const writable = await temp(t), blocked = path.join(writable, 'shared');
  const dir = path.join(blocked, 'export');
  await fs.mkdir(dir, {recursive:true});
  await fs.writeFile(path.join(dir, 'CLAUDE.md'), '내가 만든 지침');
  const locations = [];
  const engine = instrumentFilesystem(require.resolve('../src/solio-export-instructions.cjs'), request => {
    if (request.op !== 'recovery') return;
    locations.push(request.dir);
    const parent = path.dirname(request.dir);
    let code;
    if (locations.length === 1) code = 'EXDEV'; // User storage is on another volume.
    else if (parent !== writable) code = parent === blocked ? 'EROFS' : 'EACCES';
    if (code) throw Object.assign(new Error('simulated volume permissions'), {code});
  });
  const first = await engine.writeExportBundle(dir, {}, {target:'claude'});
  assert.ok((await verifyExportBundle(dir, {target:'claude'})).ok);
  assert.ok(locations.some(name => path.dirname(name) === blocked));
  assert.equal(path.dirname(locations.at(-1)), writable);
  assert.ok(locations.slice(1).every(name => path.basename(name).startsWith('.solio-export-recovery-')));
  assert.ok(first.recoveryFiles.every(name => name.startsWith(locations.at(-1) + path.sep)));
  assert.ok((await fs.readFile(path.join(dir, 'CLAUDE.md'), 'utf8')).startsWith('내가 만든 지침'));
});

test('unavailable recovery on every eligible ancestor fails before changing the original', async t => {
  const dir = await temp(t), file = path.join(dir, 'AGENTS.md');
  await fs.writeFile(file, '이전 지침');
  let attempted = 0;
  const engine = instrumentFilesystem(require.resolve('../src/solio-export-instructions.cjs'), request => {
    if (request.op === 'recovery') {
      const code = ++attempted === 1 ? 'EXDEV' : 'EACCES';
      throw Object.assign(new Error('simulated inaccessible store'), {code});
    }
  });
  await assert.rejects(engine.writeExportBundle(dir, {}, {target:'codex'}), {code:'EXPORT_RECOVERY_REQUIRED'});
  assert.ok(attempted > 1);
  assert.equal(await fs.readFile(file, 'utf8'), '이전 지침');
  await assert.rejects(fs.access(path.join(dir, 'export-manifest.json')), {code:'ENOENT'});
});

if (process.platform !== 'win32') {
  test('symlink and shared recovery directories are refused before existing contents change', async t => {
    const dir = await temp(t), parent = await temp(t);
    const primary = path.join(dir, 'CLAUDE.md');
    await fs.writeFile(primary, '사용자 원본');
    const publicDir = path.join(parent, 'public'), link = path.join(parent, 'link');
    await fs.mkdir(publicDir, {mode:0o755});
    await fs.chmod(publicDir, 0o755);
    await fs.symlink(publicDir, link);
    for (const recoveryDirectory of [link, publicDir]) {
      await assert.rejects(writeExportBundle(dir, {}, {target:'claude', recoveryDirectory}));
      assert.equal(await fs.readFile(primary, 'utf8'), '사용자 원본');
      await assert.rejects(fs.access(path.join(dir, 'export-manifest.json')), {code:'ENOENT'});
    }
    assert.deepEqual(await fs.readdir(publicDir), []);
  });
}

if (process.platform === 'darwin') {
  test('macOS updates a real export using private staging and keeps its verified predecessor', async t => {
    const dir = await temp(t), parent = await temp(t);
    const recoveryDirectory = path.join(parent, 'private');
    const options = { target: 'claude', recoveryDirectory };
    const entry = path.join(dir, 'CLAUDE.md');
    const manual = '기존 사용자 지침\n';
    await fs.writeFile(entry, manual);
    const first = await writeExportBundle(dir, context(), options);
    const updated = { ...context(), businessPlan: '변경한 사업계획' };
    const second = await writeExportBundle(dir, updated, options);
    assert.notDeepEqual(second.manifest, first.manifest);
    assert.ok((await verifyExportBundle(dir, options)).ok);
    assert.ok((await fs.readFile(entry, 'utf8')).startsWith(manual));
    const wanted = buildExportBundle(context(), options).files['.claude/rules/solio-business-plan.md'];
    assert.ok((await Promise.all(second.recoveryFiles.map(file => fs.readFile(file, 'utf8')))).includes(wanted));
    assert.deepEqual((await writeExportBundle(dir, updated, options)).manifest, second.manifest);
  });

  test('macOS rejects a recovery directory whose extended ACL grants another user access despite mode 0700', async t => {
    const dir = await temp(t);
    const parent = await temp(t);
    const recoveryDirectory = path.join(parent, 'private');
    await fs.mkdir(recoveryDirectory, { mode: 0o700 });
    await runNode('/bin/chmod', ['+a', 'everyone allow list,search', recoveryDirectory]);
    assert.equal((await fs.stat(recoveryDirectory)).mode & 0o077, 0);
    const file = path.join(dir, 'CLAUDE.md');
    const before = '사용자 원문\n';
    await fs.writeFile(file, before);
    await assert.rejects(writeExportBundle(dir, {}, { target: 'claude', recoveryDirectory }), {code: 'EACCES'});
    assert.equal(await fs.readFile(file, 'utf8'), before);
    assert.deepEqual(await fs.readdir(recoveryDirectory), []);
  });

  test('macOS rechecks a newly granted ACL before staging into an already pinned recovery directory', async t => {
    const dir = await temp(t), parent = await temp(t);
    const base = path.join(parent, 'private'), subdir = path.join(base, 'transaction');
    const source = await fs.readFile(require.resolve('../src/solio-export-instructions.cjs'), 'utf8');
    // Pin comparisons and ACL reads remain real. Force the precision collision
    // independently of chmod timing so the previous (fd, ctime) cache fails.
    const hstatCall = 'my @s = Time::HiRes::stat($_[0]); @s or os_error();';
    assert.ok(source.includes(hstatCall));
    const fixedTime = source.replace(hstatCall, hstatCall + ' $s[10] = 1700000000 if S_ISDIR($s[2]);');
    const withDirectory = require('node:vm').compileFunction(fixedTime + '\nreturn withDirectory;',
      ['require', 'module'])(require, {exports:{}});
    await withDirectory(dir, false, async io => {
      await io.rpc('recovery', { dir: base, subdir, root: dir });
      await runNode('/bin/chmod', ['+a', 'everyone allow list,search', subdir]);
      assert.equal((await fs.stat(subdir)).mode & 0o077, 0);
      await assert.rejects(io.rpc('stage', { file: path.join(subdir, 'stage.tmp'), data: '' }), {code:'EACCES'});
      assert.deepEqual(await fs.readdir(subdir), []);
    });
  });
}

if (process.platform === 'linux') {
  test('Linux with no executable scratch location uses an installed helper or leaves the old file intact', async t => {
    const dir = await temp(t);
    const target = path.join(dir, 'CLAUDE.md');
    await fs.writeFile(target, '사용자 원본\n');
    const source = await fs.readFile(require.resolve('../src/solio-export-instructions.cjs'), 'utf8');
    const filesystem = { ...fs, mkdtemp(prefix, ...args) {
      if (path.basename(prefix) === '.solio-rename-') {
        return Promise.reject(Object.assign(new Error('no executable scratch'), {code:'EACCES'}));
      }
      return fs.mkdtemp(prefix, ...args);
    } };
    const compile = require('node:vm').compileFunction;
    const engine = compile(source + ' return module.exports;', ['require','module'])(
      id => id === 'node:fs/promises' ? filesystem : require(id), {exports:{}});
    const systemPerl = await fs.access('/usr/bin/perl', require('node:fs').constants.X_OK).then(() => true, () => false);
    if (systemPerl) {
      await engine.writeExportBundle(dir, context(), claude);
      assert.ok((await engine.verifyExportBundle(dir, claude)).ok);
      assert.ok((await fs.readFile(target, 'utf8')).startsWith('사용자 원본\n'));
    } else {
      await assert.rejects(engine.writeExportBundle(dir, context(), claude), {code:'EACCES'});
      assert.equal(await fs.readFile(target, 'utf8'), '사용자 원본\n');
    }
  });

  for (const failure of ['file sync', 'directory sync', 'concurrent save']) {
    test('Linux staging preserves the right bytes after ' + failure, async t => {
      const dir = await temp(t);
      const filename = require.resolve('../src/solio-export-instructions.cjs');
      const source = await fs.readFile(filename, 'utf8');
      const { O_CREAT, O_DIRECTORY } = require('node:fs').constants;
      let staged, injected = false;
      const noSpace = () => { throw Object.assign(new Error('disk full'), {code:'ENOSPC'}); };
      const filesystem = { ...fs, async open(file, flags, mode) {
        const handle = await fs.open(file, flags, mode);
        if (!injected && (flags & O_CREAT) && path.basename(file).endsWith('.tmp')) {
          staged = file;
          if (failure !== 'directory sync') handle.sync = async () => {
            injected = true;
            if (failure === 'concurrent save') {
              await fs.unlink(file);
              await fs.writeFile(file, '편집 중 저장한 외부 문서');
            }
            noSpace();
          };
        } else if ((flags & O_DIRECTORY) && failure === 'directory sync') {
          const sync = handle.sync.bind(handle);
          handle.sync = () => {
            if (!injected && staged) { injected = true; noSpace(); }
            return sync();
          };
        }
        return handle;
      } };
      const compile = require('node:vm').compileFunction;
      const engine = compile(source + ' return module.exports;', ['require', 'module'])(
        id => id === 'node:fs/promises' ? filesystem : require(id), {exports:{}});
      await assert.rejects(engine.writeExportBundle(dir, {}, claude), {code:'ENOSPC'});
      assert.ok(injected);
      const entries = await fs.readdir(dir, {recursive:true});
      const scratch = entries.filter(file => path.basename(file).endsWith('.tmp'));
      if (failure === 'concurrent save') {
        assert.equal(scratch.length, 1);
        assert.equal(await fs.readFile(path.join(dir, scratch[0]), 'utf8'), '편집 중 저장한 외부 문서');
      } else assert.deepEqual(scratch, []);
      assert.ok(!entries.includes('export-manifest.json'));
    });
  }

  for (const modified of [false, true]) {
    test('a refused Linux exchange ' + (modified ? 'retains the changed backup' : 'removes the unused staging link'), async t => {
      const dir = await temp(t);
      const original = path.join(dir, 'CLAUDE.md');
      await fs.writeFile(original, '원래 지침');
      const filename = require.resolve('../src/solio-export-instructions.cjs');
      const source = await fs.readFile(filename, 'utf8');
      let backupPath;
      const refuse = async (handle, backup, target, flag) => {
        assert.equal(flag, 2);
        assert.equal(target, 'CLAUDE.md');
        backupPath = path.join(await fs.realpath('/proc/self/fd/' + handle.fd), backup);
        if (modified) {
          await fs.unlink(backupPath);
          await fs.writeFile(backupPath, '다른 편집기의 저장본');
        }
        throw Object.assign(new Error('exchange refused'), {code:'EINVAL'});
      };
      const compile = require('node:vm').compileFunction;
      const engine = compile(source + ' runLinuxRename = refuse; return module.exports;',
        ['require', 'module', 'refuse'])(require, {exports:{}}, refuse);
      await assert.rejects(engine.writeExportBundle(dir, {}, claude), {code:'EINVAL'});
      assert.equal(await fs.readFile(original, 'utf8'), '원래 지침');
      if (modified) assert.equal(await fs.readFile(backupPath, 'utf8'), '다른 편집기의 저장본');
      else await assert.rejects(fs.access(backupPath), {code:'ENOENT'});
    });
  }
}

for (const [target, root] of Object.entries(roots)) {
  test(target + ' publishes and verifies with an empty executable search path', async t => {
    const dir = await temp(t);
    const filename = require.resolve('../src/solio-export-instructions.cjs');
    const emptyPath = path.join(dir, 'empty-path');
    await fs.mkdir(emptyPath);
    const child = `
      const fs = require('node:fs/promises'), path = require('node:path');
      const assert = require('node:assert/strict');
      const { writeExportBundle, verifyExportBundle } = require(process.argv[1]);
      (async () => {
        const [dir, target, root] = process.argv.slice(2);
        const file = path.join(dir, root);
        const first = await writeExportBundle(dir, {businessPlan:'초기 계획'}, {target});
        assert.ok((await verifyExportBundle(dir, {target})).ok);
        const prose = '# 사용자 규칙\\n';
        await fs.writeFile(file, prose + await fs.readFile(file, 'utf8'));
        const content = '다음 문단 📝 '.repeat(6400);
        const second = await writeExportBundle(dir, {businessPlan:content}, {target});
        assert.ok((await fs.readFile(file, 'utf8')).startsWith(prose));
        assert.notDeepEqual(first.manifest, second.manifest);
        assert.ok((await verifyExportBundle(dir, {target})).ok);
        assert.deepEqual((await writeExportBundle(dir, {businessPlan:content}, {target})).backups, []);
      })().catch(err => { console.error(err); process.exitCode = 1; });
    `;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
    await runNode(process.execPath, ['-e', child, filename, dir, target, root], {env:{...env, PATH:emptyPath}});
  });
}

test('publication stays bound to the checked reference directory when another process tries to move it', async t => {
  const base = await temp(t);
  const dir = path.join(base, 'bundle');
  const refs = path.join(dir, '.claude', 'rules');
  await fs.mkdir(refs, { recursive: true });
  const modulePath = require.resolve('../src/solio-export-instructions.cjs');
  const movedDirectory = path.join(base, 'moved');
  const moveDuringWrite = `
    const fs = require('node:fs');
    const path = require('node:path');
    let attempted = false;
    const engine = (${instrumentFilesystem})(process.argv[1], request => {
      if (attempted || request.op !== 'stage' || path.dirname(request.file) !== process.argv[3]) return;
      attempted = true;
      try { fs.renameSync(process.argv[3], process.argv[4]); }
      catch (error) {
        if (!['EBUSY','EACCES','EPERM'].includes(error.code)) throw error;
      }
      if (fs.existsSync(process.argv[4])) fs.mkdirSync(process.argv[3]);
    });
    engine.writeExportBundle(process.argv[2], {}, {target:'claude'})
      .then(() => { if (fs.existsSync(process.argv[4])) process.exitCode = 3; },
        () => { if (!fs.existsSync(process.argv[4])) process.exitCode = 4; })
      .finally(() => { if (!attempted) process.exitCode = 5; });
  `;
  await runNode(process.execPath, ['-e', moveDuringWrite, modulePath, dir, refs, movedDirectory]);
  if (await fs.stat(movedDirectory).catch(() => null)) {
    assert.deepEqual(await fs.readdir(refs), []);
  } else {
    assert.equal((await verifyExportBundle(dir, claude)).ok, true);
  }
});

test('no seeded credential survives in any written file or the writer report', async t => {
  const dir = await temp(t);
  const privateValues = [password, token('sk-ant-api03-', 60), rrn, account, jwt];
  const input = { ...context(), activeTasks: [{ password }, ...privateValues] };
  const result = await writeExportBundle(dir, input, claude);
  const output = [JSON.stringify(result)];
  for (const name of await fs.readdir(dir, { recursive: true })) {
    const file = path.join(dir, name);
    if ((await fs.lstat(file)).isFile()) output.push(await fs.readFile(file, 'utf8'));
  }
  for (const needle of privateValues) assert.ok(output.every(text => !text.includes(needle)));
});

test('mixed account separators are masked while dates followed by a time stay intact', () => {
  const number = ['110', '123'].join('-') + ' ' + '456789';
  const schedule = '2026-12-02 10:30 회의';
  const bundle = buildExportBundle({ recentDecisions: ['이체 메모 ' + number, schedule] });
  const text = Object.values(bundle.files).join('\n');
  assert.ok(!text.includes(number));
  assert.ok(text.includes(schedule));
});

for (const target of ['claude', 'codex']) {
  test(target + ' leaves account scheduling dates, times and their copies intact in an existing user document', async t => {
    const dir = await temp(t);
    const file = path.join(dir, roots[target]);
    const schedule = [
      '계좌번호 2026-12-02 변경', '계좌번호는 2026-12-02까지 확인한다.', '계좌 번호는 2026-12-02부터 변경한다.',
      '계좌번호 2026-12-02부터는 새 번호를 사용한다.', '계좌번호 2026-12-02까지는 이전 번호를 쓴다.',
      '계좌번호 2026-12-02(수) 변경 예정', '계좌번호 2026-12-02 (수요일) 확인 예정',
      'bank account number: 2026-12-02 (Wednesday) scheduled for review',
      '계좌는 2026-12-02   14:30 이체', '계좌번호: 2026-12-02 14:30:51.134+09:00 변경',
      'bank account number: 2024-02-29T03:45:12Z', '계좌 2026-12-02 301호 회의', '계좌 2026-12-02  25명 참석',
    ];
    const datedCopy = '다른 부서도 2026-12-02 14:30에 확인한다.';
    const manual = [...schedule, datedCopy].join('\r\n') + '\r\n';
    await fs.writeFile(file, manual);
    const input = { activeTasks: schedule, recentDecisions: [datedCopy], businessPlan: { dueAt: '2026-12-02T14:30:51+09:00' } };
    const first = await writeExportBundle(dir, input, { target });
    const again = await writeExportBundle(dir, input, { target });
    assert.equal(again.report.redactedCount, 0);
    assert.deepEqual(first.manifest, again.manifest);
    assert.ok((await fs.readFile(file, 'utf8')).startsWith(manual));
    const refs = again.manifest.files.filter(row => row.path.includes('/'));
    const output = (await Promise.all(refs.map(row => fs.readFile(path.join(dir, row.path), 'utf8')))).join('\n');
    for (const value of [...schedule, datedCopy, input.businessPlan.dueAt]) assert.ok(output.includes(value), value);
  });
}

test('an account after a date keeps every digit private across space, tab and mixed separators', () => {
  const date = '2026-12-02';
  const numbers = [date + ' 123456', date + '  234567', date + '\t345678', date + '\u00a0456789',
    date + '   56 - 7890', date + ' - 123456', date + '\t-\u00a0123456',
    date + ' 14:30  678901', '2026-02-31'];
  const publicNote = '접수 마감일은 ' + date;
  for (const number of numbers) {
    const input = { activeTasks: ['계좌번호 ' + number + ' 확인'], recentDecisions: [number, publicNote] };
    const bundle = buildExportBundle(input, { target: 'claude' });
    const rows = name => JSON.parse(bundle.files['.claude/rules/solio-' + name + '.md'].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(rows('active-tasks').activeTasks, ['계좌번호 [REDACTED] 확인']);
    assert.deepEqual(rows('recent-decisions').recentDecisions, ['[REDACTED]', publicNote]);
  }
});

test('standalone date-shaped personal values are masked across both sections and retain named metadata', () => {
  for (const date of ['2024-12-05', '2024/12/05', '2024.12.05']) {
    const input = { activeTasks: ['bank account number: ' + date, '계좌번호 ' + date + '; owner=민지',
      '계좌번호 ' + date + ' (개인 계좌)', '계좌번호 ' + date + ' 확인',
      '계좌번호 ' + date + ' 검토', '계좌번호 ' + date + '(수) 변경 예정'],
      recentDecisions: ['기록 사본 ' + date], businessPlan: { deadline: '2025-01-18' } };
    const output = Object.values(buildExportBundle(input, { target: 'codex' }).files).join('\n');
    assert.ok(!output.includes(date));
    assert.ok(output.includes('bank account number: [REDACTED]'));
    assert.ok(output.includes('계좌번호 [REDACTED]; owner=민지'));
    assert.ok(output.includes('계좌번호 [REDACTED] (개인 계좌)'));
    for (const tail of [' 확인', ' 검토', '(수) 변경 예정']) assert.ok(output.includes('계좌번호 [REDACTED]' + tail));
    assert.ok(output.includes('기록 사본 [REDACTED]') && output.includes('"deadline": "2025-01-18"'));
  }
});

test('ambiguous transfer destinations and account annotations cannot expose a date-shaped account or its copy', () => {
  const date = '2024-12-05';
  for (const tail of ['에 입금한다.', '에서 출금', ' 이체번호', ' 예정번호 메모', ' 변경 대상계좌', ' 검토 서류']) {
    const input = { activeTasks: ['계좌번호 ' + date + tail], recentDecisions: ['이전 기록 ' + date] };
    for (const target of ['claude', 'codex']) {
      const result = buildExportBundle(input, { target });
      const text = Object.values(result.files).join('\n');
      assert.ok(!text.includes(date), tail);
      assert.ok(text.includes('계좌번호 [REDACTED]' + tail));
      assert.ok(text.includes('이전 기록 [REDACTED]'));
    }
  }
});

test('a matching weekday alone leaves a labelled number and all its copies private', () => {
  const date = '2026-12-02';
  for (const tail of ['(수)', '(수요일) 확인', ' (Wednesday)', '(Wed) 이체번호']) {
    for (const target of ['claude', 'codex']) {
      const input = { activeTasks: ['계좌번호: ' + date + tail], recentDecisions: ['부서 사본 ' + date] };
      const text = Object.values(buildExportBundle(input, { target }).files).join('\n');
      assert.ok(!text.includes(date), tail);
      assert.ok(text.includes('계좌번호: [REDACTED]' + tail));
      assert.ok(text.includes('부서 사본 [REDACTED]'));
    }
  }
});

test('a date-shaped account includes numeric suffixes across punctuation, including copies', () => {
  const date = '2024-12-05';
  for (const separator of ['/', ' / ', '.', '_', '·', ' /- ']) {
    const number = date + separator + '4829' + separator + '5317';
    const input = { activeTasks: ['계좌번호: ' + number], recentDecisions: ['이전 ' + number] };
    for (const target of ['claude', 'codex']) {
      const files = Object.values(buildExportBundle(input, { target }).files).join('\n');
      for (const fragment of [date, '4829', '5317']) assert.ok(!files.includes(fragment), separator);
      assert.ok(files.includes('계좌번호: [REDACTED]') && files.includes('이전 [REDACTED]'));
    }
  }
});

test('a labelled account ends before a calendar annotation and its exact copies stay masked', () => {
  const number = ['110','123','456789'].join('-');
  for (const target of ['claude', 'codex']) {
    const root = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const expected = [', 3월 5일 개설', ' / 2025년 2월 등록', ' (7월 9일)'];
    const input = { activeTasks: expected.map(note => '계좌번호: ' + number + note),
      recentDecisions: ['이전 기록 ' + number] };
    const read = (bundle, slug, key) => JSON.parse(bundle.files[root + slug + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    const first = buildExportBundle(input, {target});
    const notes = read(first, 'active-tasks', 'activeTasks');
    assert.deepEqual(notes, expected.map(note => '계좌번호: [REDACTED]' + note));
    assert.deepEqual(read(first, 'recent-decisions', 'recentDecisions'), ['이전 기록 [REDACTED]']);
    assert.deepEqual(read(buildExportBundle({activeTasks:notes}, {target}), 'active-tasks', 'activeTasks'), notes);
  }
});

test('transfer notes preserve the amount separately from both regular and date-shaped accounts', () => {
  const accounts = ['110-123-456789', '2024-12-05'];
  const notes = [', 5000원 송금', ', 125,000원 입금', ' 5000 USD paid', ' / 42.50 EUR'];
  const rows = accounts.flatMap(account => notes.map(note => '계좌번호: ' + account + note));
  const expected = accounts.flatMap(() => notes.map(note => '계좌번호: [REDACTED]' + note));
  for (const target of ['claude', 'codex']) {
    const root = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const read = (bundle, section, key) => JSON.parse(bundle.files[root + section + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    const first = buildExportBundle({activeTasks: rows, recentDecisions: accounts}, {target});
    const activeTasks = read(first, 'active-tasks', 'activeTasks');
    const recentDecisions = read(first, 'recent-decisions', 'recentDecisions');
    assert.deepEqual(activeTasks, expected);
    assert.deepEqual(recentDecisions, ['[REDACTED]', '[REDACTED]']);
    assert.deepEqual(buildExportBundle({activeTasks, recentDecisions}, {target}).files, first.files);
    for (const number of ['110 123 456789', '110,123,456789', '110/123/456789']) {
      const ambiguous = buildExportBundle({activeTasks: ['계좌번호: ' + number + '원'], recentDecisions: [number]}, {target});
      assert.doesNotMatch(JSON.stringify(ambiguous), /456789/u);
    }
  }
});

test('date-shaped accounts and later replacements are private while amounts and weekdays survive reimport', () => {
  const account = '2024-12-05', replacement = '48291648';
  const schedule = 'bank account number: [REDACTED] (Wednesday) scheduled for review; use ';
  const expected = ['계좌번호: [REDACTED], 5000원 송금', schedule + '[REDACTED] instead'];
  for (const target of ['claude', 'codex']) {
    const ref = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const sections = data => {
      const bundle = buildExportBundle(data, {target});
      const read = (slug, key) => JSON.parse(bundle.files[ref + slug + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
      return { activeTasks:read('active-tasks','activeTasks'), recentDecisions:read('recent-decisions','recentDecisions') };
    };
    const first = sections({activeTasks:['계좌번호: ' + account + ', 5000원 송금', schedule + replacement + ' instead'],
      recentDecisions:[account, replacement, '송금액 5000원']});
    assert.deepEqual(first, {activeTasks:expected, recentDecisions:['[REDACTED]','[REDACTED]','송금액 5000원']});
    assert.deepEqual(sections(first), first);
    const fresh = schedule.replace('[REDACTED]', '2026-12-02');
    assert.deepEqual(sections({activeTasks:[fresh + replacement + ' instead'], recentDecisions:[replacement]}), {
      activeTasks:[fresh + '[REDACTED] instead'], recentDecisions:['[REDACTED]'],
    });
  }
});

test('account annotations trust only the date or amount and continue inspecting the rest of this line', () => {
  const weekday = 'bank account number: [REDACTED] (Wednesday) ';
  const dated = weekday.replace('[REDACTED]', '2026-12-02');
  const cases = [
    [weekday + 'use 48291648 or 7612.3456 instead', weekday + 'use [REDACTED] or [REDACTED] instead', ['48291648', '7612.3456']],
    [dated + 'use 48291648 or 7612.3456 instead', weekday + 'use [REDACTED] or [REDACTED] instead', ['2026-12-02', '48291648', '7612.3456']],
    [dated + 'remit 500000 KRW; use 48291648 and PIN 5827 instead',
      weekday + 'remit 500000 KRW; use [REDACTED] and PIN [REDACTED] instead', ['2026-12-02', '48291648', '5827']],
    [weekday + 'scheduled for review; remit 500000 KRW', weekday + 'scheduled for review; remit 500000 KRW', []],
    ['계좌번호: 48291648-7788일 경우 확인한다.', '계좌번호: [REDACTED]일 경우 확인한다.', ['48291648-7788']],
    [dated + 'scheduled for review\n예산; 500000 KRW', dated + 'scheduled for review\n예산; 500000 KRW', []],
    [weekday + 'scheduled for 14:30', weekday + 'scheduled for 14:30', []],
    [dated + 'scheduled for 2026-12-05 at 14:30; use 7612.3456 instead',
      dated + 'scheduled for 2026-12-05 at 14:30; use [REDACTED] instead', ['7612.3456']],
    ['계좌번호: 110-123-456789, 3월 5일 개설 (영업팀)', '계좌번호: [REDACTED], 3월 5일 개설 (영업팀)', ['110-123-456789']],
    ['계좌번호: 2024-12-05, 5000원 송금, 담당자 확인', '계좌번호: [REDACTED], 5000원 송금, 담당자 확인', ['2024-12-05']],
    ['계좌번호: 2024-12-05, 5000원 송금, 대체 번호 7612.3456', '계좌번호: [REDACTED], 5000원 송금, 대체 번호 [REDACTED]', ['2024-12-05', '7612.3456']],
  ];
  for (const target of ['claude', 'codex']) {
    const ref = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const read = (bundle, slug, key) => JSON.parse(bundle.files[ref + slug + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    for (const [row, expected, secrets] of cases) {
      const first = buildExportBundle({activeTasks:[row], recentDecisions:secrets}, {target});
      const activeTasks = read(first, 'active-tasks', 'activeTasks');
      const recentDecisions = read(first, 'recent-decisions', 'recentDecisions');
      assert.deepEqual(activeTasks, [expected], row);
      assert.deepEqual(recentDecisions, secrets.map(() => '[REDACTED]'), row);
      assert.deepEqual(buildExportBundle({activeTasks, recentDecisions}, {target}).files, first.files, row);
    }
  }
});

test('a payment schedule checks every replacement value and preserves its instruction on reimport', () => {
  const copies = ['48291648', '4829'];
  const starts = ['bank account number: [REDACTED]', 'bank account number: 2026-12-02'];
  const instruction = ' (Wednesday) scheduled for review; use ';
  const activeTasks = starts.map(start => start + instruction + '48291648 and PIN 4829 instead');
  const clean = { activeTasks: starts.map(start => start + instruction + '[REDACTED] and PIN [REDACTED] instead'),
    recentDecisions: ['[REDACTED]', '[REDACTED]'] };
  for (const target of ['claude', 'codex']) {
    const first = buildExportBundle({ activeTasks, recentDecisions: copies }, {target});
    const ref = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const read = (slug, key) => JSON.parse(first.files[ref + slug + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    assert.deepEqual(read('active-tasks', 'activeTasks'), clean.activeTasks);
    assert.deepEqual(read('recent-decisions', 'recentDecisions'), clean.recentDecisions);
    assert.deepEqual(buildExportBundle(clean, {target}).files, first.files);
  }
});

test('account currency annotations, payment amounts and replacement instructions keep their own spans', () => {
  const label = 'bank account number: ', weekday = ' (Wednesday) ', mask = '[REDACTED]';
  const cases = [
    ['계좌번호: 1234 5678 9012 3456 USD 계좌', '계좌번호: ' + mask + ' USD 계좌', ['1234 5678 9012 3456']],
    ['계좌번호: 1234 5678 9012 3456 USD 표시 계좌', '계좌번호: ' + mask + ' USD 표시 계좌', ['1234 5678 9012 3456']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 자동이체', '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 자동이체', ['48291648']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 매월 자동이체',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 매월 자동이체', ['48291648']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 자동이체 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 자동이체 계좌', ['110 123 456789']],
    ['계좌번호: 2026-12-02(수) 48291648 5000 KRW 자동 이체', '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 자동 이체',
      ['2026-12-02', '48291648']],
    ['계좌번호: 2026-12-02부터 새 계좌로 2026-12-05를 사용한다.',
      '계좌번호: 2026-12-02부터 새 계좌로 [REDACTED]를 사용한다.', ['2026-12-05']],
    ['계좌번호: 2026-12-02부터 2026-12-05까지 유효하다.',
      '계좌번호: 2026-12-02부터 2026-12-05까지 유효하다.', []],
    ['계좌번호: 2026-12-02(수)부터 2026-12-05까지, 새 계좌로 2026-12-08를 사용한다.',
      '계좌번호: 2026-12-02(수)부터 2026-12-05까지, 새 계좌로 [REDACTED]를 사용한다.', ['2026-12-08']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110/123/456789 account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] account', ['110/123/456789']],
    ['bank account number: [REDACTED] (Wednesday) use 48291648 instead and enter USD 76123456 payment account number',
      'bank account number: [REDACTED] (Wednesday) use [REDACTED] instead and enter USD [REDACTED] payment account number', ['48291648', '76123456']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 - 48291648 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD 1250.50 - [REDACTED] is the receiving account', ['48291648'], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review send funds from 2026-12-05 to 2026-12-31',
      'bank account number: [REDACTED] (Wednesday) scheduled for review send funds from [REDACTED] to [REDACTED]', ['2026-12-05', '2026-12-31']],
    ['계좌번호: 2026-12-02(수)부터 2026-12-05(토)까지 유효하다.',
      undefined, [], ['2026-12-02', '2026-12-05']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 자동이체용 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 자동이체용 계좌', ['110 123 456789']],
    ['bank account number: [REDACTED] (Wednesday) use 48291648 instead and enter USD 1250.50 in the payment amount field',
      'bank account number: [REDACTED] (Wednesday) use [REDACTED] instead and enter USD 1250.50 in the payment amount field', ['48291648'], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for 2026-12-05 at 2:30 PM UTC',
      undefined, [], ['2026-12-05', '2:30 PM UTC']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 매달 자동이체',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 매달 자동이체', ['48291648'], ['5000 KRW']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for bank transfer on 2026-12-05 at 2:30 PM UTC',
      undefined, [], ['2026-12-05', '2:30 PM UTC']],
    ['bank account number: [REDACTED] (Wednesday) effective from 2026-12-05 until 2026-12-31 inclusive',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['계좌번호: 2026-12-02(수)부터 2026-12-05(토)까지 유효하다. 새 계좌로 2026-12-08을 사용한다.',
      '계좌번호: 2026-12-02(수)부터 2026-12-05(토)까지 유효하다. 새 계좌로 [REDACTED]을 사용한다.', ['2026-12-08'], ['2026-12-02', '2026-12-05']],
    ['계좌번호: 2026-12-02(수)부터 2026-12-05(일)까지 유효하다.',
      '계좌번호: 2026-12-02(수)부터 [REDACTED](일)까지 유효하다.', ['2026-12-05'], ['2026-12-02']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110 - 123 - 456789 payment account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] payment account', ['110 - 123 - 456789']],
    ['bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to send money from 2026-12-08 to 2026-12-31',
      'bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to send money from [REDACTED] to [REDACTED]', ['2026-12-08', '2026-12-31'], ['2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 - 48291648 for the payment',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] for the payment', ['1250.50 - 48291648']],
    ['bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to send funds from 48291648 to 7391',
      'bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to send funds from [REDACTED] to [REDACTED]', ['48291648', '7391'], ['2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1234,5678 payment account number',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] payment account number', ['1234,5678']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review move funds from 2026-12-05 to 2026-12-31',
      'bank account number: [REDACTED] (Wednesday) scheduled for review move funds from [REDACTED] to [REDACTED]', ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to wire funds from 2026-12-08 to 2026-12-31',
      'bank account number: [REDACTED] (Wednesday) scheduled on 2026-12-05 to wire funds from [REDACTED] to [REDACTED]', ['2026-12-08', '2026-12-31'], ['2026-12-05']],
    ['계좌번호: 2026-12-02(수) 부터 2026-12-05(토) 까지 유효하다.',
      undefined, [], ['2026-12-02', '2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50,48291648 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD 1250.50,[REDACTED] is the receiving account', ['48291648'], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 48291648 as the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] as the receiving account', ['48291648']],
    ['bank account number: [REDACTED] (Wednesday) use USD 482916.48 for the payment account or use 76123456 instead',
      'bank account number: [REDACTED] (Wednesday) use USD [REDACTED] for the payment account or use [REDACTED] instead', ['482916.48', '76123456']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 매달 자동이체할 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체할 계좌', ['110 123 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit KRW 500000 / 48291648 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit KRW 500000 / [REDACTED] is the receiving account', ['48291648'], ['KRW 500000']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110/123/456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] is the receiving account', ['110/123/456789']],
    ['bank account number: [REDACTED] (Wednesday) use 48291648 instead and remit USD 1250.50 after account verification',
      'bank account number: [REDACTED] (Wednesday) use [REDACTED] instead and remit USD 1250.50 after account verification', ['48291648'], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for 2026-12-05 at noon UTC',
      undefined, [], ['2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for 2026-12-05 at midnight UTC',
      undefined, [], ['2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) effective from 2026-12-05 at midnight UTC until 2026-12-31 at noon UTC inclusive',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for the office to wire funds from 2026-12-05 at noon UTC to 2026-12-31 at 16:00 UTC',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC; use 2026-12-08 instead',
      'bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC; use [REDACTED] instead', ['2026-12-08'], ['2026-12-05', '2026-12-31']],
    ['bank account number: 2026-12-02 (Wednesday) scheduled for the office to wire funds from 2026-12-05 at noon UTC through 2026-12-31 at 16:00 UTC',
      undefined, [], ['2026-12-02', '2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC  through\t2026-12-31 at 16:00 UTC',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC  through  2026-12-31 at 16:00 UTC; use 2026-12-08 instead',
      'bank account number: [REDACTED] (Wednesday) scheduled for the office to send funds from 2026-12-05 at 14:30 UTC  through  2026-12-31 at 16:00 UTC; use [REDACTED] instead', ['2026-12-08'], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review send funds from 2026-12-05  to  2026-12-31',
      'bank account number: [REDACTED] (Wednesday) scheduled for review send funds from [REDACTED]  to  [REDACTED]', ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for 2026-12-05 at 2:30 p.m. UTC',
      undefined, [], ['2026-12-05', '2:30 p.m. UTC']],
    ['bank account number: [REDACTED] (Wednesday) use 48291648 instead and enter USD 1250.50 for a payment',
      'bank account number: [REDACTED] (Wednesday) use [REDACTED] instead and enter USD 1250.50 for a payment', ['48291648'], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) use USD 482916.48 for a payment account or use 76123456 instead',
      'bank account number: [REDACTED] (Wednesday) use USD [REDACTED] for a payment account or use [REDACTED] instead', ['482916.48', '76123456']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 매달 자동이체하는 데 사용할 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체하는 데 사용할 계좌', ['110 123 456789']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 매달 자동이체 하는 데 쓸 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체 하는 데 쓸 계좌', ['110 123 456789']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 매달 자동이체한다.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 매달 자동이체한다.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 110 / 123 / 456789 KRW 매달 자동이체할 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체할 계좌', ['110 / 123 / 456789']],
    ['계좌번호: [REDACTED](수) 110 - 123 - 456789 KRW 매달 자동이체하는 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체하는 계좌', ['110 - 123 - 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 500 — 110-123-456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD 500 — [REDACTED] is the receiving account', ['110-123-456789'], ['USD 500']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110 / 123-456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] is the receiving account', ['110 / 123-456789']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 매달 자동이체하고 담당자에게 알린다.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 매달 자동이체하고 담당자에게 알린다.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 매달 자동이체하고 남은 돈을 받을 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 자동이체하고 남은 돈을 받을 계좌', ['110 123 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 (source account) as the maintenance fee',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 48291648 (source account)',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] (source account)', ['48291648']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 매달 자동이체해 주세요.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 매달 자동이체해 주세요.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 48291648 5000원 매달 송금 예정입니다.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000원 매달 송금 예정입니다.', ['48291648'], ['5000원']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 이체 바랍니다.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 이체 바랍니다.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 송금해 주세요.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 송금해 주세요.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 48291648 5000 KRW 송금해 주시기 바랍니다.',
      '계좌번호: [REDACTED](수) [REDACTED] 5000 KRW 송금해 주시기 바랍니다.', ['48291648'], ['5000 KRW']],
    ['계좌번호: [REDACTED](수) 110 123 456789 KRW 매달 이체할 때 쓸 계좌',
      '계좌번호: [REDACTED](수) [REDACTED] KRW 매달 이체할 때 쓸 계좌', ['110 123 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit KRW 500000 / 48291648 (receiving account)',
      'bank account number: [REDACTED] (Wednesday) remit KRW 500000 / [REDACTED] (receiving account)', ['48291648'], ['KRW 500000']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110/123/456789 (receiving account)',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] (receiving account)', ['110/123/456789']],
    ['계좌번호: [REDACTED](수) 500000원 매달 자동이체할 계좌',
      undefined, [], ['500000원']],
    ['계좌번호: [REDACTED](수) 500000 KRW 매달 자동이체하는 계좌',
      undefined, [], ['500000 KRW']],
    ['bank account number: [REDACTED] (Wednesday) remit KRW 110 / 123 / 456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit KRW [REDACTED] is the receiving account', ['110 / 123 / 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit KRW 110 - 123 - 456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit KRW [REDACTED] is the receiving account', ['110 - 123 - 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 110 / 123 / 456789 is the receiving account',
      'bank account number: [REDACTED] (Wednesday) remit USD [REDACTED] is the receiving account', ['110 / 123 / 456789']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 as an account maintenance fee',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 as a monthly account service charge',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review to wire funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC after approval',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review to wire funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC after approval; use 2026-12-08 instead',
      'bank account number: [REDACTED] (Wednesday) scheduled for review to wire funds from 2026-12-05 at 14:30 UTC through 2026-12-31 at 16:00 UTC after approval; use [REDACTED] instead', ['2026-12-08'], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for review to wire funds from 2026-12-05 to 2026-12-31 after approval',
      'bank account number: [REDACTED] (Wednesday) scheduled for review to wire funds from [REDACTED] to [REDACTED] after approval', ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) scheduled for 2026-12-05 UTC at noon',
      undefined, [], ['2026-12-05']],
    ['bank account number: [REDACTED] (Wednesday) effective from 2026-12-05 KST at 14:30 until 2026-12-31 UTC at midnight',
      undefined, [], ['2026-12-05', '2026-12-31']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 per account',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 via account transfer',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 monthly account fee',
      undefined, [], ['USD 1250.50']],
    ['bank account number: [REDACTED] (Wednesday) remit USD 1250.50 through a payment account',
      undefined, [], ['USD 1250.50']],
  ];
  for (const newline of ['\n', '\r\n', '\r']) {
    const schedule = label + '2026-12-02' + weekday + 'scheduled for review' + newline + '접수 번호 20261205 확인';
    cases.push([schedule, schedule, []]);
    cases.push([schedule + newline + '계좌번호: 110-123-456789',
      schedule + newline + '계좌번호: ' + mask, ['110-123-456789']]);
  }
  for (const first of [mask, '2026-12-02']) {
    const source = label + first + weekday;
    const hidden = label + mask + weekday;
    const accountCopy = first === mask ? [] : [first];
    cases.push(
      [source + 'use 110 123 456789 KRW account instead', hidden + 'use ' + mask + ' KRW account instead',
        [...accountCopy, '110 123 456789']],
      [source + 'scheduled for review then use 2026-12-05 instead', source + 'scheduled for review then use ' + mask + ' instead', ['2026-12-05']],
      [source + 'scheduled for review then switch to 2026-12-05 instead',
        source + 'scheduled for review then switch to ' + mask + ' instead', ['2026-12-05']],
      [source + 'scheduled for review transfer funds from 2026-12-05',
        source + 'scheduled for review transfer funds from ' + mask, ['2026-12-05']],
      [source + 'scheduled on 2026-12-05 to transfer funds from 2026-12-08',
        source + 'scheduled on 2026-12-05 to transfer funds from ' + mask, ['2026-12-08']],
      [source + 'scheduled for bank transfer on 2026-12-05', source + 'scheduled for bank transfer on 2026-12-05', []],
      [source + 'scheduled for bank transfer on 2026-12-05 after manager approval',
        source + 'scheduled for bank transfer on 2026-12-05 after manager approval', []],
      [source + 'effective from 2026-12-05 onwards', source + 'effective from 2026-12-05 onwards', []],
      [source + 'scheduled for 14:30 KST', source + 'scheduled for 14:30 KST', []],
      [source + 'scheduled at 14:30 UTC+09:00', source + 'scheduled at 14:30 UTC+09:00', []],
      [source + 'scheduled for 14:30 on 2026-12-05', source + 'scheduled for 14:30 on 2026-12-05', []],
      [source + 'scheduled for 2026-12-05 at 14:30 UTC', source + 'scheduled for 2026-12-05 at 14:30 UTC', []],
      [source + 'effective from 2026-12-05 until 2026-12-31', source + 'effective from 2026-12-05 until 2026-12-31', []],
      [source + 'scheduled for 09:00 and 18:00', source + 'scheduled for 09:00 and 18:00', []],
      [source + 'due on 2026-12-05 end of day', source + 'due on 2026-12-05 end of day', []],
      [source + 'scheduled for 14:30 KST, then switch to 2026-12-05',
        source + 'scheduled for 14:30 KST, then switch to ' + mask, ['2026-12-05']],
      [source + 'scheduled for bank transfer on 2026-12-05 then switch to 2026-12-08 instead',
        source + 'scheduled for bank transfer on 2026-12-05 then switch to [REDACTED] instead', ['2026-12-08']],
      [source + 'scheduled for review followed by replacement with 2026-12-05',
        source + 'scheduled for review followed by replacement with ' + mask, ['2026-12-05']],
      [source + 'scheduled for review before switching to 2026-12-05',
        source + 'scheduled for review before switching to ' + mask, ['2026-12-05']],
      [source + 'scheduled for review; 48291648 / 5000 KRW / 12345678',
        source + 'scheduled for review; ' + mask + ' / 5000 KRW / ' + mask, ['48291648','12345678']],
      [source + 'use 48291648 instead and remit USD 1250.50',
        hidden + 'use ' + mask + ' instead and remit USD 1250.50', [...accountCopy,'48291648']],
      [source + 'use USD 1234 5678 9012 3456 instead',
        hidden + 'use USD ' + mask + ' instead', [...accountCopy, '1234 5678 9012 3456']],
      [source + 'use USD 110 123 456789 account instead',
        hidden + 'use USD ' + mask + ' account instead', [...accountCopy, '110 123 456789']],
      [source + 'use the USD 110 - 123 - 456789 account instead',
        hidden + 'use the USD ' + mask + ' account instead', [...accountCopy, '110 - 123 - 456789']],
      [source + 'use KRW 110-123-456789 instead',
        hidden + 'use KRW ' + mask + ' instead', [...accountCopy, '110-123-456789']],
      [source + 'use USD 48291648 instead and remit USD 1250.50',
        hidden + 'use USD ' + mask + ' instead and remit USD 1250.50', [...accountCopy, '48291648']],
      [source + 'use 48291648 instead and enter USD 1250.50 as the payment amount',
        hidden + 'use ' + mask + ' instead and enter USD 1250.50 as the payment amount', [...accountCopy, '48291648']],
      [source + 'use 48291648 and enter USD 1250.50 for the payment',
        hidden + 'use ' + mask + ' and enter USD 1250.50 for the payment', [...accountCopy, '48291648']],
      [source + 'use USD 48291648 for the payment',
        hidden + 'use USD ' + mask + ' for the payment', [...accountCopy, '48291648']],
      [source + 'use USD 48291648 payment account instead',
        hidden + 'use USD ' + mask + ' payment account instead', [...accountCopy, '48291648']],
      [source + 'use USD 48291648 automatic debit account instead',
        hidden + 'use USD ' + mask + ' automatic debit account instead', [...accountCopy, '48291648']],
      [source + 'remit USD 1250.50 into the payment account',
        hidden + 'remit USD 1250.50 into the payment account', accountCopy],
      [source + 'remit USD 1250.50/48291648 account',
        hidden + 'remit USD 1250.50/' + mask + ' account', [...accountCopy, '48291648']],
    );
  }
  for (const target of ['claude','codex']) {
    const dir = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const read = (bundle, section, key) => JSON.parse(bundle.files[dir + section + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    for (const [source, expected = source, secrets, ordinary = []] of cases) {
      const isolated = buildExportBundle({ activeTasks: [source] }, { target });
      assert.deepEqual(read(isolated, 'active-tasks', 'activeTasks'), [expected], source);
      const first = buildExportBundle({ activeTasks: [source], recentDecisions: [...secrets, ...ordinary] }, { target });
      const activeTasks = read(first, 'active-tasks', 'activeTasks');
      const recentDecisions = read(first, 'recent-decisions', 'recentDecisions');
      assert.deepEqual(activeTasks, [expected], source);
      assert.deepEqual(recentDecisions, [...secrets.map(() => mask), ...ordinary], source);
      const reimported = buildExportBundle({ activeTasks, recentDecisions }, { target });
      assert.deepEqual(reimported.files, first.files, source);
      assert.equal(reimported.report.redactedCount, 0, source);
    }
  }
});

test('reimporting a masked bank account preserves its weekday while a new credential after it is removed', () => {
  for (const target of ['claude', 'codex']) {
    const ref = target === 'claude' ? '.claude/rules/solio-active-tasks.md' : 'solio-references/active-tasks.md';
    const original = { activeTasks: ['계좌번호: 2026-12-02(수)', 'bank account number: 2026-12-02 (Wednesday)'] };
    const first = buildExportBundle(original, { target });
    const clean = JSON.parse(first.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(clean.activeTasks, ['계좌번호: [REDACTED](수)', 'bank account number: [REDACTED] (Wednesday)']);
    assert.equal(buildExportBundle(clean, { target }).files[ref], first.files[ref]);
    const secret = 'example-4829-extra';
    const next = buildExportBundle({ activeTasks: [clean.activeTasks[0] + ' ' + secret], recentDecisions: [secret] }, { target });
    assert.ok(!Object.values(next.files).join('\n').includes(secret));
    assert.ok(next.files[ref].includes('계좌번호: [REDACTED](수) [REDACTED]'));
  }
});

test('explicit credential assignments stop at the next named field', () => {
  const value = 'synthetic-blue; sticky phrase';
  const records = [
    'password=' + value + '; owner=민지; status=진행중',
    'api_key="quoted; owner=private", owner=준성',
  ];
  const text = Object.values(buildExportBundle({ activeTasks: records }).files).join('\n');
  for (const secret of [value, 'quoted; owner=private']) assert.ok(!text.includes(secret));
  for (const field of ['; owner=민지; status=진행중', ', owner=준성']) assert.ok(text.includes(field));
});

test('short credential copies before Korean particles preserve grammar and unrelated words', () => {
  const input = {activeTasks:['비밀번호는 "백업" 공유 금지'], recentDecisions:[
    '백업을 전달', '백업으로만 진행', '가입 값은 백업입니다.', '백업에만 적용', '새벽백업차를 확인', '백업차량을 확인',
  ]};
  for (const target of ['claude', 'codex']) {
    const {files, report} = buildExportBundle(input, target);
    const ref = target === 'claude' ? '.claude/rules/solio-recent-decisions.md' : 'solio-references/recent-decisions.md';
    const notes = JSON.parse(files[ref].split('~~~json\n')[1].split('\n~~~')[0]).recentDecisions;
    assert.deepEqual(notes, ['[REDACTED]을 전달', '[REDACTED]으로만 진행', '가입 값은 [REDACTED]입니다.',
      '[REDACTED]에만 적용', '새벽백업차를 확인', '백업차량을 확인']);
    assert.equal(report.redactedCount, 5);
  }
});

test('quoted short credential copies keep their Korean endings across publication and re-import', async t => {
  const source = ['비밀번호는 "백업" 공유 금지', '비밀번호는 "메모" 공유 금지'];
  const notes = ['백업이란 값을 입력', '백업이라는 값을 입력', '백업이라고도 적었습니다.',
    '메모란 값을 입력', '메모라는 값을 입력', '메모라고만 적었습니다.', '백업차량을 확인', '메모리에 저장'];
  const expected = ['[REDACTED]이란 값을 입력', '[REDACTED]이라는 값을 입력', '[REDACTED]이라고도 적었습니다.',
    '[REDACTED]란 값을 입력', '[REDACTED]라는 값을 입력', '[REDACTED]라고만 적었습니다.', '백업차량을 확인', '메모리에 저장'];
  for (const target of ['claude', 'codex']) {
    const dir = await temp(t);
    const first = await writeExportBundle(dir, { activeTasks: source, recentDecisions: notes }, target);
    const imported = {};
    for (const row of first.manifest.files.filter(row => /(?:active-tasks|recent-decisions)\.md$/.test(row.path))) {
      const contents = await fs.readFile(path.join(dir, row.path), 'utf8');
      Object.assign(imported, JSON.parse(contents.split('~~~json\n')[1].split('\n~~~')[0]));
    }
    assert.deepEqual(imported.recentDecisions, expected);
    assert.equal(first.report.redactedCount, 8);
    const second = await writeExportBundle(dir, imported, target);
    assert.deepEqual(second.manifest, first.manifest);
    assert.ok((await verifyExportBundle(dir, target)).ok);
  }
});

test('a measured degree noun keeps its name while the same short credential plus a particle is masked', () => {
  const input = { activeTasks: ['비밀번호는 "신뢰" 공유 금지', '비밀번호는 "백업" 공유 금지'], recentDecisions: [
    '신뢰도 점수를 기록한다.', '신뢰도 지표를 읽는다.', '신뢰도 입력하세요.', '신뢰라고도 적었다.', '백업도 점수를 확인한다.',
  ] };
  for (const target of ['claude', 'codex']) {
    const first = buildExportBundle(input, target);
    const ref = Object.keys(first.files).find(p => p.endsWith('recent-decisions.md'));
    const imported = JSON.parse(first.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(imported.recentDecisions, ['신뢰도 점수를 기록한다.', '신뢰도 지표를 읽는다.',
      '[REDACTED]도 입력하세요.', '[REDACTED]라고도 적었다.', '[REDACTED]도 점수를 확인한다.']);
    assert.equal(buildExportBundle(imported, target).files[ref], first.files[ref]);
  }
});

test('field layout preserves compound nouns and quoted copies of a short password are masked', () => {
  const fieldSizing = ['검색란 너비를 조정한다.', '검색란의 높이를 확인한다.', '검색란 길이를 조정한다.', '검색란 위치를 조정한다.',
    '검색란 테두리를 표시한다.', '검색란 배경색을 바꾼다.'];
  const decisions = [...fieldSizing, '검색란 값을 입력한다.', '검색이란 말을 적었다.'];
  const expected = [...fieldSizing, '[REDACTED]란 값을 입력한다.', '[REDACTED]이란 말을 적었다.'];
  for (const target of ['claude', 'codex']) {
    const first = buildExportBundle({activeTasks:['비밀번호는 "검색" 공유 금지'], recentDecisions:decisions}, target);
    const ref = Object.keys(first.files).find(file => file.endsWith('recent-decisions.md'));
    const stored = JSON.parse(first.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(stored.recentDecisions, expected);
    assert.equal(buildExportBundle(stored, target).files[ref], first.files[ref]);
  }
});

test('descriptions retain named token formats, optional status and Windows configuration paths', () => {
  const configPath = 'C:\\work\\config-v2.json';
  const instructions = ['토큰은 OAuth2 토큰입니다.', '비밀번호는 선택 사항입니다.',
    'API 키는 `' + configPath + '` 설정에서 읽는다.'];
  for (const target of ['claude', 'codex']) {
    const input = { activeTasks: instructions, recentDecisions: ['OAuth2', '선택 사항', configPath] };
    const { files, report } = buildExportBundle(input, target);
    assert.equal(report.redactedCount, 0);
    const text = Object.values(files).join('\n');
    for (const line of [...instructions, ...input.recentDecisions]) assert.ok(text.includes(JSON.stringify(line)));
    const opaque = buildExportBundle({ activeTasks: ['토큰은 Apricot 토큰입니다.'], recentDecisions: ['Apricot 토큰'] }, target);
    assert.doesNotMatch(Object.values(opaque.files).join('\n'), /Apricot/u);
  }
});

test('URL authority credentials do not consume a port, email query or fragment', () => {
  const url = 'https://app.example.invalid:8443?contact=team@example.invalid';
  const fragment = 'https://app.example.invalid:8443#owner=team@example.invalid';
  const pass = 'synthetic-db-pass';
  const text = Object.values(buildExportBundle({ folders: [url, fragment, 'postgres://user:' + pass + '@db.example.invalid:5432/main'] }).files).join('\n');
  assert.ok(text.includes(url) && text.includes(fragment));
  assert.ok(text.includes('@db.example.invalid:5432/main') && !text.includes(pass));
});

test('budget and deadline metadata retain their values in free text and typed fields', () => {
  const stamp = 1764633600000;
  const businessPlan = { budget: 1500000000, note: '예산 1500000000원' };
  const activeTasks = [{ dueAt: stamp, note: '기한 ' + stamp, repeat: '참고 ' + stamp }];
  const bundle = buildExportBundle({ businessPlan, activeTasks });
  assert.equal(bundle.report.redactedCount, 0);
  const text = Object.values(bundle.files).join('\n');
  for (const expected of [businessPlan.note, '"dueAt": ' + stamp, activeTasks[0].note, activeTasks[0].repeat]) assert.ok(text.includes(expected));
});

test('an explicitly identified personal account overrides a matching numeric metadata value', () => {
  const digits = Number(['110', '321', '654321'].join(''));
  const bundle = buildExportBundle({ businessPlan: { budget: digits }, activeTasks: ['개인 계좌번호 ' + digits] });
  assert.ok(!JSON.stringify(bundle).includes(String(digits)));
});

test('a busy credential prefix preserves overlap, short-word boundaries and existing masks', () => {
  const mask = '[REDACTED]';
  const prefix = 'a-shared-credential-prefix-'.padEnd(34, '_');
  const shared = Array.from({ length: 24 }, (_, index) => prefix + index.toString(36));
  const unicode = Array.from({ length: 18 }, (_, index) => (index % 2 ? '🔑' : '🔐') + '-sample-' + index);
  const joined = 'a-prefix' + mask + '-tail';
  const passwords = [...shared, ...unicode, 'ac', 'a-paired', 'a-paired-tail', '-tail-done', joined];
  const activeTasks = passwords.map(password => ({ password }));
  const recentDecisions = [
    'Copied a-paired-tail-done.',
    'ac를 확인한다.',
    'account details',
    'Reuse ' + shared[3] + ' once.',
    'Checked ' + unicode[7] + '.',
    mask + ' and ' + shared[21],
    'Nested ' + joined + '.',
  ];
  const expected = {
    activeTasks: passwords.map(() => ({ password: mask })),
    recentDecisions: ['Copied ' + mask + '.', mask + '를 확인한다.', 'account details',
      'Reuse ' + mask + ' once.', 'Checked ' + mask + '.', mask + ' and ' + mask, 'Nested ' + mask + '.'],
  };
  for (const target of Object.keys(roots)) {
    const original = buildExportBundle({ activeTasks, recentDecisions }, target);
    const clean = buildExportBundle(expected, target);
    assert.deepEqual(original.files, clean.files);
    assert.deepEqual(original.manifest, clean.manifest);
    assert.equal(original.report.redactedCount, passwords.length + 6);
    assert.equal(clean.report.redactedCount, 0);
  }
});

test('authentication container metadata and Korean instructions retain ordinary words and numbers', () => {
  const policies = ['토큰은 매달 교체한다', '비밀번호는 메신저로 보내지 않는다'];
  const metadata = 'oauth 1차 검토, 매달 메신저로 안내';
  const value = 'syntheticCredentialValue';
  const bundle = buildExportBundle({
    prohibitions: policies,
    departments: [{ credentials: { type: 'oauth', version: 1, value } }],
    activeTasks: [metadata, value],
  });
  const text = Object.values(bundle.files).join('\n');
  for (const preserved of [...policies, metadata, '"version": 1', '"type": "oauth"']) assert.ok(text.includes(preserved));
  assert.ok(!text.includes(value));
});

test('existing instructions with a company slug, timestamp and budget remain exportable', async t => {
  const dir = await temp(t);
  const before = '자료 docs_sk-telecom-manual, 예산 1500000000원, 기한 1764633600000\n';
  await fs.writeFile(path.join(dir, 'AGENTS.md'), before);
  const bundle = await writeExportBundle(dir, { folders: ['docs_sk-telecom-manual', 'project-sk-telecom-manual'] }, { target: 'codex' });
  assert.equal(bundle.report.redactedCount, 0);
  assert.ok((await fs.readFile(path.join(dir, 'AGENTS.md'), 'utf8')).startsWith(before));
});

test('standalone and Markdown-wrapped service keys retain no key material but ordinary project slugs survive', () => {
  const privateKeys = [
    'sk-or-v1-' + 'abcd'.repeat(16),
    'sk-None-' + 'ABxy_29z-'.repeat(5),
    'sk-lf-' + ['d293f58a', '11aa', '492e', 'aafb', '123456781234'].join('-'),
    'sk-' + 'ab9Z_K7y-'.repeat(4),
    token('sk-', 48),
  ];
  const paths = ['docs_sk-proj-integration-guide', 'docs_sk-telecom-manual', 'sk-proj-integration-guide'];
  for (const target of ['claude', 'codex']) {
    const bundle = buildExportBundle({ folders: paths, activeTasks: privateKeys.map(key => '_' + key + '_') }, { target });
    const text = Object.values(bundle.files).join('\n');
    for (const key of privateKeys) assert.ok(!text.includes(key));
    for (const name of paths) assert.ok(text.includes(name));
    assert.ok(text.includes('_[REDACTED]_'));
  }
});

test('a standalone mixed-case sk key and an embedded project name have distinct boundaries', () => {
  const key = 'sk-' + ['AbcDefghijk', 'LmnopqrsTuv-Wxyzabcdefgh'].join('_');
  const names = ['docs_sk-proj-OpenApi-IntegrationGuide-ReleaseNotes',
    'docs_sk-proj-20261202-OpenApi-IntegrationGuide-ReleaseNotes','docs_sk-20261202T103000-release-notes',
    'docs_sk-proj-API-Integration-ReleaseNotes','docs_sk-2026-12-02t103000-release-notes',
    'docs_sk-telecom-API-integration-guide','sk-hynix_Quarterly_Report_Draft',
    'docs_sk-20261202103000-release-notes','docs_sk-proj-integrationGuide-release-notes',
    'docs_sk-telecom-OpenAPI-integration-guide','docs_sk-proj-20261202-OpenAPI-IntegrationGuide-ReleaseNotes',
    'sk-hynix_OpenAPI_Report_Draft'];
  const providerKey = 'sk-proj-' + ['QZTRWNXKVB','bxqrmcwnfz-jtgmpxkvst'].join('_');
  const dedicated = buildExportBundle({businessPlan:providerKey, activeTasks:[providerKey]}, {target:'codex'});
  assert.ok(!JSON.stringify(dedicated).includes(providerKey));
  const b = buildExportBundle({folders:names, activeTasks:['확인 ' + key, '_' + key + '_']});
  const text = JSON.stringify(b);
  assert.ok(!text.includes(key));
  for (const name of names) assert.ok(text.includes(name));
});

test('uncertain standalone sk payloads are masked while dated paths and descriptive CamelCase names survive', () => {
  const secrets = [
    ['abcdefgh','IjKlMnOpQrStUv'], ['project','NzQwTyUiOpAsDfGh'],
    ['abcdefghijklmno'.repeat(2)], ['QWERTYUIOPASDFGHJKLZXCVBNM'],
    ['abcdefghijklmnopqrst','release'], ['QzRtWvXnBc'], ['fg4zBQx2Mn'],
    ['proj','20261202103000','QzTWkxKVB7nJ4cFv'], ['proj','20261202103000','qztrwnxkvb'],
    ['bxqrmcwnfz','QzTRwnXkVB','jtGmpxKvsT'], ['proj','2025','AbCdEfGhIjKlMnOp'],
    ['mqrtbazkwn','NvtrxWqbm7','MhcjdPztr2'],
    ['project','2025','IjKlMnOpQrStUv'], ['vqtpwdhkrm','NvtrxWqbm7','MhcjdPztr2'],
  ].map(parts => 'sk-' + parts.join('-'));
  const names = ['docs_sk-proj-20261202T103000-OpenAPI-IntegrationGuide-ReleaseNotes',
    'docs_sk-proj-APICompatibilityDocumentation', 'sk-telecom_HTTPServer-OfficeGuide',
    'docs_sk-proj-Phase2Plan', 'docs_sk-Release2-StaffHandbook-Draft',
    'reports/sk-proj-20261202-OpenAPI-IntegrationGuide', 'reports\\sk-proj-20261202-OpenAPI-IntegrationGuide',
    'sk-hynix-2025', 'reports/sk-telecom-2026-review', 'docs_sk-Release-2026-Plan', 'reports/sk-proj-GoToMarket'];
  const inUrl = 'sk-proj-' + ['mqwrzvlbtkf','nrxghckpstd','jdbqvztmwfg'].join('-');
  const url = 'https://example.invalid/credentials/' + inUrl;
  const inFolder = 'sk-proj-' + ['AbCdEfGhZeqrIjKlMnOp','QrStUvWxVatuYzQaWsEd'].join('-');
  const projectUrl = 'https://docs.example.invalid/reports/sk-Release2-StaffHandbook-Draft';
  for (const target of ['claude', 'codex']) {
    const bundle = buildExportBundle({ activeTasks: [...secrets, url, inFolder] }, {target});
    assert.ok(bundle.report.redactedCount >= secrets.length);
    for (const secret of secrets) assert.ok(!JSON.stringify(bundle).includes(secret));
    assert.ok(!JSON.stringify(bundle).includes(inUrl));
    assert.ok(JSON.stringify(bundle.files).includes('https://example.invalid/credentials/[REDACTED]'));
    const foldersOnly = buildExportBundle({ folders:[...names,'reports/' + inFolder,projectUrl] }, target);
    const contents = JSON.parse(foldersOnly.files[target === 'claude' ? '.claude/rules/solio-folders.md' : 'solio-references/folders.md']
      .split('~~~json\n')[1].split('\n~~~')[0]);
    assert.ok(!JSON.stringify(bundle).includes(inFolder));
    assert.deepEqual(contents.folders, [...names,'reports/[REDACTED]',projectUrl]);
  }
});

test('a key found only in a folder URL is masked while a release branch keeps its version suffix', () => {
  const key = 'sk-' + ['NvtrxWqbm7', 'MhcjdPztr2'].join('-');
  const base = 'https://example.invalid/credentials/';
  const branch = 'sk-telecom-OfficeGuide-v2';
  for (const target of ['claude', 'codex']) {
    const first = buildExportBundle({ folders:[base + key] }, target);
    const folderRef = Object.keys(first.files).find(p => p.endsWith('folders.md'));
    const safe = JSON.parse(first.files[folderRef].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(safe.folders, [base + '[REDACTED]']);
    assert.equal(buildExportBundle(safe, target).files[folderRef], first.files[folderRef]);
    const copies = buildExportBundle({ folders:[base + key], recentDecisions:[key] }, target);
    assert.ok(!JSON.stringify(copies).includes(key));
    const note = '릴리스 브랜치는 ' + branch + '를 사용한다.';
    const publicNames = buildExportBundle({ activeTasks:[note], recentDecisions:[branch] }, target);
    assert.equal(publicNames.report.redactedCount, 0);
    assert.ok(JSON.stringify(publicNames.files).includes(note));
  }
});

test('version and department tags inside descriptive paths do not mask project names or conceal an opaque key', () => {
  const branchNames = ['sk-telecom-v2-StaffHandbook', 'sk-telecom-HR2-StaffHandbook-Draft', 'sk-SDK2-StaffHandbook-Draft'];
  const paths = ['https://docs.example.invalid/reports/' + branchNames[0], 'reports/' + branchNames[1],
    'https://docs.example.invalid/reports/' + branchNames[2]];
  const opaque = 'sk-' + ['telecom', 'v2', 'NvtrxWqbm7', 'HR2', 'MhcjdPztr2'].join('-');
  const groupedKey = 'sk-telecom-XQ93-RK47-NZ81-QB26-FM53';
  for (const target of ['claude', 'codex']) {
    const folders = [...paths, 'reports/' + opaque, 'https://docs.example.invalid/reports/' + groupedKey];
    const expected = [...paths, 'reports/[REDACTED]', 'https://docs.example.invalid/reports/[REDACTED]'];
    const first = buildExportBundle({ folders }, target);
    const dir = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
    const read = (bundle, file) => JSON.parse(bundle.files[dir + file + '.md'].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.equal(first.report.redactedCount, 2);
    assert.deepEqual(read(first, 'folders').folders, expected);
    assert.deepEqual(buildExportBundle({ folders: expected }, target).files, first.files);
    const withCopies = buildExportBundle({ folders, recentDecisions: [...branchNames, opaque, groupedKey] }, target);
    assert.deepEqual(read(withCopies, 'folders').folders, expected);
    assert.deepEqual(read(withCopies, 'recent-decisions').recentDecisions, [...branchNames, '[REDACTED]', '[REDACTED]']);
  }
});

test('Korean credential declarations redact bare, inflected and quoted values including their copies', () => {
  const cases = [
    ['관리자 비밀번호는 Synk!2026# 입니다', 'Synk!2026#'],
    ['와이파이 비밀번호는 abcd1234', 'abcd1234'],
    ['비밀번호는 blue-haze-2026', 'blue-haze-2026'],
    ['암호는 K1tedust입니다.', 'K1tedust'],
    ['비밀번호는 “단어 여러 개”입니다.', '단어 여러 개'],
  ];
  for (const [statement, value] of cases) {
    const bundle = buildExportBundle({ activeTasks: [statement, value] });
    assert.ok(!JSON.stringify(bundle).includes(value));
    assert.ok(bundle.report.redactedCount >= 2);
  }
});

test('ambiguous topic statements redact the unclassified value and its copies', () => {
  const note = '새로운 파란 우산';
  const bundle = buildExportBundle({ recentDecisions: ['비밀번호는 ' + note, note] });
  assert.ok(bundle.report.redactedCount >= 2 && !JSON.stringify(bundle).includes(note));
});

test('date spans leave adjacent room and attendance numbers intact and still find a following account', () => {
  const accountText = ['110', '123'].join('-') + ' 456789';
  const safe = ['2026-12-02 301호 회의', '2026-12-02 25명 참석', '회의 20261202153000'];
  const text = Object.values(buildExportBundle({ activeTasks: [...safe, '2026-12-02 ' + accountText] }).files).join('\n');
  for (const entry of safe) assert.ok(text.includes(entry));
  assert.ok(!text.includes(accountText));
  assert.ok(text.includes('2026-12-02 [REDACTED]'));
});

test('an invalid compact timestamp stays eligible for personal number checks', () => {
  const invalid = '2026' + '0231' + '153000';
  assert.ok(!JSON.stringify(buildExportBundle({ activeTasks: ['참고 ' + invalid] })).includes(invalid));
});

test('Korean credential rules and empty placeholders keep their prose in other sections', () => {
  const rules = ['토큰: 커밋 금지', '비밀번호: 절대 공유 금지', '비밀번호: 절대 공유하지 않는다', '비밀번호: Bitwarden에서 만든다', '비밀번호: 없음'];
  const notes = ['절대 공유하지 않는다', 'Bitwarden에서 복구', '없음'];
  const bundle = buildExportBundle({ prohibitions: rules, recentDecisions: notes });
  const text = Object.values(bundle.files).join('\n');
  for (const entry of [...rules, ...notes]) assert.ok(text.includes(entry));
  assert.equal(bundle.report.redactedCount, 0);
});

test('compact punctuation within an unquoted password is sensitive until an explicit field boundary', () => {
  const secret = 'blue-79,zone:K7q4-S';
  const text = Object.values(buildExportBundle({ activeTasks: ['password=' + secret + '; owner=민지', secret] }).files).join('\n');
  assert.ok(!text.includes('K7q4-S'));
  assert.ok(text.includes('; owner=민지'));
});

test('structured provider metadata does not give its nested opaque values an exemption', () => {
  const value = 'opaque-refresh-X7';
  const input = { departments: [{ credentials: { provider: { note: value }, type: 'oauth' } }], activeTasks: [value] };
  const text = Object.values(buildExportBundle(input).files).join('\n');
  assert.ok(!text.includes(value));
  assert.ok(text.includes('"type": "oauth"'));
});

test('a spaced personal account label prevails when the digits also appear in the budget', () => {
  const digits = Number(['110', '123', '456789'].join(''));
  const bundle = buildExportBundle({ businessPlan: { budget: digits }, activeTasks: ['입금 계좌 번호 ' + digits] });
  assert.ok(!JSON.stringify(bundle).includes(String(digits)));
});

for (const target of ['claude', 'codex']) {
  test(target + ' preserves operational credential rules and masks declarations across two real publications', async t => {
    const dir = await temp(t);
    const policies = [
      '토큰은 80% 넘으면 인계', '비밀번호는 8자 이상, 특수문자 포함',
      '쿠키는 7일 뒤 만료', '토큰은 .env 파일에 둔다', '암호는 AES-256으로 한다',
      '비밀번호는 변경 후, 관리자에게 알린다.', '토큰은 무료입니다', '비밀번호는 필수입니다',
      '토큰은 JWT', '토큰은 200k 한도', '쿠키는 선택입니다', '토큰은 "사용량" 기준으로 계산한다',
      '토큰은 OAuth2 방식으로 발급한다', '토큰: Vault-Prod 금고에 보관한다',
      '비밀번호: 1Password 앱에서 만든다', '비밀번호: 1Password 금고에 저장한다',
      '계좌는 2개', '계좌 3개 개설',
    ];
    const slugs = ['sk-telecom-contract-20261202.pdf', 'docs_sk-proj-20261202-guide', 'docs_sk-proj-Phase2Plan'];
    const declarations = [
      ['와이파이 비밀번호는 abcd1234', 'abcd1234'],
      ['토큰은\tSECRET', 'SECRET'],
      ['비밀번호는 Blue123! 로 저장한다', 'Blue123!'],
      ['비밀번호: Leaf789! 금고에 저장한다', 'Leaf789!'],
      ['관리자 암호는 Synk!2026# 입니다', 'Synk!2026#'],
      ['비밀번호: 오늘도 파란 하늘이다', '오늘도 파란 하늘이다'],
      ['계좌번호 2026-12-02 123456', '2026-12-02 123456'],
      ['_' + 'sk-AbCdeFgHijk_LmNoPqRsTuv-WxYzAbCdEfg' + '_', 'sk-AbCdeFgHijk_LmNoPqRsTuv-WxYzAbCdEfg'],
    ];
    const input = { ...context(), prohibitions: policies, activeTasks: declarations.map(row => row[0]),
      recentDecisions: declarations.map(row => row[1]), folders: slugs };
    const manual = [...policies, ...slugs].join('\n') + '\n';
    await fs.writeFile(path.join(dir, roots[target]), manual);
    const first = await writeExportBundle(dir, input, { target });
    const second = await writeExportBundle(dir, input, { target });
    assert.deepEqual(second.manifest, first.manifest);
    assert.ok((await verifyExportBundle(dir, { target })).ok);
    const contents = await Promise.all(second.manifest.files.map(row => fs.readFile(path.join(dir, row.path), 'utf8')));
    const text = contents.join('\n');
    assert.ok((await fs.readFile(path.join(dir, roots[target]), 'utf8')).startsWith(manual));
    for (const value of [...policies, ...slugs]) assert.ok(text.includes(value.replaceAll('"', '\\"')) || text.includes(value));
    for (const [, value] of declarations) assert.ok(!text.includes(value));
    for (const tail of [' 로 저장한다', ' 금고에 저장한다', ' 입니다']) assert.ok(text.includes('[REDACTED]' + tail));
    assert.ok(first.report.redactedCount >= declarations.length * 2);
  });
}

test('a previously redacted field cannot hide another unclassified credential', () => {
  const tail = 'secondFixture987!';
  for (const prefix of ['비밀번호는 ', 'password=']) {
    const bundle = buildExportBundle({ activeTasks: [prefix + '[REDACTED] ' + tail, tail] });
    assert.ok(bundle.report.redactedCount >= 2 && !JSON.stringify(bundle).includes(tail));
  }
});

test('previously masked JSON values pass a second standalone sanitization unchanged', () => {
  const input = { activeTasks: [{ password: 'test-only-H7' }, '비밀번호는 test-only-H7 입니다', '비밀번호는 test-only-H7 로 저장한다'] };
  const ref = 'solio-references/active-tasks.md';
  const first = buildExportBundle(input, 'codex').files[ref];
  const parsed = JSON.parse(first.split('~~~json\n')[1].split('\n~~~')[0]);
  const second = buildExportBundle(parsed, 'codex');
  assert.equal(second.files[ref], first);
  assert.equal(second.report.redactedCount, 0);
});

test('Korean topic credentials are found independently of their position, particle and annotation', () => {
  const opaque = 'Maple37!river';
  const prefix = ['비밀번호는 ', '비밀번호는 변경 후 ', '비밀번호는 화면 잠금용 '];
  const suffix = ['', '로 변경한다', '을 보관한다.', '입니다!', '입니다。', ' (5층 회의실)', ' 이고 매달 바뀜'];
  const original = prefix.flatMap(head => suffix.map(tail => head + opaque + tail));
  const input = { activeTasks: original, recentDecisions: [opaque] };
  const ref = 'solio-references/active-tasks.md';
  const first = buildExportBundle(input, 'codex');
  const parsed = JSON.parse(first.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
  assert.deepEqual(parsed.activeTasks, original.map(text => text.replace(opaque, '[REDACTED]')));
  assert.ok(!JSON.stringify(first).includes(opaque));
  assert.equal(buildExportBundle(parsed, 'codex').files[ref], first.files[ref]);
});

test('colon directives mask embedded credentials and explicit bindings also protect their bare copies', () => {
  const values = ['Gold537!moon', 'abcd1234', 'blue-haze-2026', 'None!!!!', '오늘도 달이 뜨지 않는다', 'ocean breeze at dawn'];
  const original = ['비밀번호: Gold537!moon로 변경한다', '비밀번호: 관리자에게 abcd1234 전달한다',
    'password=blue-haze-2026 (staging only)', 'password: None!!!!', '비밀번호: 오늘도 달이 뜨지 않는다',
    '비밀번호는 "ocean breeze at dawn"입니다. 금고에 보관한다.'];
  const bundle = buildExportBundle({ activeTasks: original, recentDecisions: values }, 'codex');
  const text = Object.values(bundle.files).join('\n');
  for (const value of values) assert.ok(!text.includes(value));
  assert.ok(text.includes('비밀번호: [REDACTED]로 변경한다'));
  assert.ok(text.includes('관리자에게 [REDACTED] 전달한다'));
  assert.ok(text.includes('입니다. 금고에 보관한다.'));
});

for (const target of ['claude', 'codex']) {
  test(target + ' retains descriptive policies, annotations and masked punctuation through real re-export', async t => {
    const policies = ['비밀번호는 공유하지 말 것', 'API 키는 .env에서 읽는다', '비밀번호는 8자리 이상입니다',
      '토큰은 세션마다 다르다', '비밀번호는 매달 바꾼다.', '비밀번호는 매일, 담당자가 바꾼다.',
      '토큰은 무제한입니다', 'API 키는 공용입니다', '비밀번호는 8자리입니다', '쿠키는 HttpOnly', '암호는 bcrypt',
      '토큰은 PASETO입니다', '토큰: Vault-Prod-EU 금고에 보관한다', '비밀번호: 1Password 로 저장한다',
      '비밀번호: 1Password-Business 금고에 저장한다'];
    const privateValue = 'Lake!82-rain';
    const privateRows = ['비밀번호는 "' + privateValue + '"!', '비밀번호는 ' + privateValue + '입니다!',
      '비밀번호는 ' + privateValue + '입니다。', '비밀번호는 ' + privateValue + '로 한다'];
    const dir = await temp(t);
    const manual = policies.join('\n') + '\n';
    await fs.writeFile(path.join(dir, roots[target]), manual);
    const input = { prohibitions: policies, activeTasks: privateRows, recentDecisions: [privateValue, ...policies] };
    const first = await writeExportBundle(dir, input, { target });
    const second = await writeExportBundle(dir, input, { target });
    assert.deepEqual(second.manifest, first.manifest);
    assert.equal((await verifyExportBundle(dir, { target })).ok, true);
    assert.ok((await fs.readFile(path.join(dir, roots[target]), 'utf8')).startsWith(manual));
    const contents = (await Promise.all(second.manifest.files.map(row => fs.readFile(path.join(dir, row.path), 'utf8')))).join('\n');
    assert.ok(!contents.includes(privateValue));
    for (const policy of policies) assert.ok(contents.includes(policy));
    for (const row of privateRows) assert.ok(contents.includes(row.replace(privateValue, '[REDACTED]').replaceAll('"', '\\"')));
  });
}

test('printable punctuation never splits a declared passphrase into independently exported pieces', () => {
  const phrases = ['Maple^River', '별빛이 하늘로 흐르지 않는다', '바람이 old-v3.log 파일에 비친다'];
  const bound = buildExportBundle({ activeTasks:['비밀번호는 ' + phrases[0] + '입니다.',
    ...phrases.slice(1).map(value => '비밀번호: ' + value)], recentDecisions:phrases });
  for (const value of phrases) assert.ok(!JSON.stringify(bound).includes(value));
  const punctuation = ['^', '&', '?', '(', ')', ',', ';', ':', '|', String.fromCharCode(96), '\\', '<', '>', '{', '}'];
  for (const sign of punctuation) {
    const raw = 'Maple' + sign + 'River42';
    const rows = ['비밀번호는 ' + raw + '입니다.', '비밀번호: ' + raw + '로 변경한다', '비밀번호는 관리자에게 ' + raw + ' 전달한다'];
    const bundle = buildExportBundle({ activeTasks: rows, recentDecisions: [raw] });
    const ref = bundle.files['.claude/rules/solio-active-tasks.md'];
    const values = JSON.parse(ref.split('~~~json\n')[1].split('\n~~~')[0]).activeTasks;
    assert.deepEqual(values, rows.map(row => row.replace(raw, '[REDACTED]')));
    assert.ok(!JSON.stringify(bundle).includes('River42'));
  }
});

for (const target of ['claude', 'codex']) {
  test(target + ' preserves filename, measurement, annotation and quoted policy roles across publications', async t => {
    const dir = await temp(t);
    const policies = ['토큰은 한도 넘으면 인계', 'API 키는 팀장 승인 후 발급', '비밀번호는 퇴사자 발생 이후 즉시 변경',
      '토큰은 사용량 기준으로 과금', '토큰은 세션마다 재발급', '쿠키는 브라우저 종료 시 만료',
      'API 키는 로컬 config-v2.json 파일에 둔다.', '토큰은 요청당 4096 이하로 유지한다',
      '토큰은 200000 토큰 한도', '토큰은 200k까지 사용한다', 'API 키는 AES-256으로 암호화한다',
      '토큰은 SHA-256으로 서명한다', '토큰은 UUID입니다', '비밀번호: 1Password Business 금고에 저장한다',
      '비밀번호: KeePassXC-2.7에서 만든다', '비밀번호: 카카오톡으로 보내지 않는다.',
      '토큰은 "입력"과 "출력"을 합산한다', '비밀번호는 "절대" 공유하지 않는다'];
    const metadata = ['staging-only', 'config-v2.json', '4096', '200000', '200k', 'AES-256', 'SHA-256',
      'UUID', '1Password', 'KeePassXC-2.7', '입력', '출력', '절대'];
    const secret = 'Summer&stage42';
    const rootFile = path.join(dir, roots[target]);
    const userText = [...policies, ...metadata].join('\n') + '\n';
    await fs.writeFile(rootFile, userText);
    const input = {prohibitions:policies, activeTasks:['password=' + secret + ' (staging-only)', '비밀번호는 ' + secret + '입니다!'],
      recentDecisions:[...metadata, secret]};
    const first = await writeExportBundle(dir, input, { target });
    const second = await writeExportBundle(dir, input, { target });
    assert.deepEqual(first.manifest, second.manifest);
    assert.ok((await verifyExportBundle(dir, { target })).ok);
    assert.ok((await fs.readFile(rootFile, 'utf8')).startsWith(userText));
    for (const [slug, field, expected] of [['prohibitions', 'prohibitions', policies], ['recent-decisions', 'recentDecisions', [...metadata, '[REDACTED]']]]) {
      const filename = target === 'claude' ? '.claude/rules/solio-' + slug + '.md' : 'solio-references/' + slug + '.md';
      const file = await fs.readFile(path.join(dir, filename), 'utf8');
      assert.deepEqual(JSON.parse(file.split('~~~json\n')[1].split('\n~~~')[0])[field], expected);
    }
    for (const file of second.manifest.files) {
      const text = await fs.readFile(path.join(dir, file.path), 'utf8');
      assert.ok(!text.includes(secret) && !text.includes('stage42'));
    }
  });
}

for (const target of ['claude', 'codex']) {
  test(target + ' distinguishes PIN delimiters and public references from explicit password alternatives', async t => {
    const policies = ['API 키는 dev/prod 환경별로 분리한다', '토큰은 Claude/Codex 모두 80%에서 인계한다',
      'API 키는 https://console.example.com 에서 발급한다', '토큰: 금고에 둔다', '비밀번호: 키체인에 둔다',
      '비밀번호: 앱에서 만든다', 'API 키: .env 파일에 둔다', 'password: 깃에 커밋 금지',
      'Password: 외부에 공유하지 않는다', 'token: 카카오톡으로 보내지 않는다.', 'API key: 카카오톡으로 공유하지 않는다.',
      '비밀번호: 금고에서 만든다.', 'API 키는 ' + String.fromCharCode(96) + '.env' + String.fromCharCode(96) + '에서 읽는다.',
      '토큰은 OAuth2, OIDC 방식을 지원한다.', '토큰은 "input/output" 형식으로 집계한다.',
      '토큰은 요청당 200k로 제한한다.', '토큰은 요청당 4096으로 제한한다.', '비밀번호: 1Password Business의 금고에 저장한다',
      '비밀번호: KeePassXC 2.7에서 만든다', '토큰은 권한 변경 때 재발급', '쿠키는 브라우저 종료 직후 만료',
      'API 키는 팀장 승인 뒤 발급', '토큰은 4096~8192 토큰 사이로 맞춘다',
      '토큰은 100k..200k 범위에서 사용한다'];
    const privateRows = [['비밀번호는 482913, 매달 교체한다', '482913'],
      ['비밀번호: 917372, 분기마다 교체한다', '917372'], ['비밀번호는 (4829) 입니다', '4829'],
      ['비밀번호: MyVault-x7로 변경한다', 'MyVault-x7'], ['비밀번호: 1Password hunter2 앱에서 만든다', 'hunter2'],
      ['와이파이 비밀번호는 Sun7.moon 설정함', 'Sun7.moon'],
      ['비밀번호는 "sunflower"와 "moonlight" 중 하나를 쓴다', 'sunflower', 'moonlight'],
      ['비밀번호: BlueVault-42로 변경한다', 'BlueVault-42'], ['비밀번호는 934215. 다음 달에 교체한다.', '934215'],
      ['비밀번호: 4829^9164로 변경한다', '4829^9164'], ['암호는 7329^8217!6312입니다.', '7329^8217!6312'],
      ['password=blue-haze-2026 (staging-only) (교체 예정)', 'blue-haze-2026']];
    const privateValues = privateRows.flatMap(([, ...values]) => values);
    const dir = await temp(t);
    const file = path.join(dir, roots[target]);
    const manual = policies.join('\n') + '\n';
    await fs.writeFile(file, manual);
    const input = {prohibitions:policies, activeTasks:privateRows.map(row => row[0]), recentDecisions:[...policies, ...privateValues]};
    const first = await writeExportBundle(dir, input, {target});
    const second = await writeExportBundle(dir, input, {target});
    assert.deepEqual(first.manifest, second.manifest);
    assert.ok((await verifyExportBundle(dir, {target})).ok);
    assert.ok((await fs.readFile(file, 'utf8')).startsWith(manual));
    for (const row of second.manifest.files) {
      const contents = await fs.readFile(path.join(dir, row.path), 'utf8');
      for (const value of privateValues) assert.ok(!contents.includes(value));
    }
    const ref = target === 'claude' ? '.claude/rules/solio-prohibitions.md' : 'solio-references/prohibitions.md';
    const contents = await fs.readFile(path.join(dir, ref), 'utf8');
    assert.deepEqual(JSON.parse(contents.split('~~~json\n')[1].split('\n~~~')[0]).prohibitions, policies);
  });
}

for (const target of ['claude', 'codex']) {
  test(target + ' publishes ambiguous values as redactions and retains definite policies across repeated writes', async t => {
    const dir = await temp(t);
    const values = ['백업', 'sunflower', 'violet meadow', '새로운 파란 우산', '482913', '0000', '4829-1736',
      'Vault-42', 'Bitwarden-Prod', 'Keychain.2026', '임시 값 조각', '밤의 광장', '맑은 우산'];
    const rows = values.slice(0, 3).map(value => '비밀번호는 "' + value + '" 공유 금지');
    rows.push('비밀번호는 새로운 파란 우산', '비밀번호는 482913으로 설정한다', '비밀번호는 0000으로 유지한다',
      '비밀번호는 4829-1736으로 설정한다', '비밀번호: Vault-42로 변경한다', 'password: Bitwarden-Prod로 변경한다',
      '비밀번호: Keychain.2026으로 변경한다', 'password=[REDACTED] 임시 값 조각', 'password: sunflower로 변경한다',
      '비밀번호: sunflower 앱에 설정한다', '비밀번호는 밤의 광장입니다.', '비밀번호는 [REDACTED] 맑은 우산입니다.');
    const policies = ['토큰은 1,000,000 토큰까지 사용한다', '토큰은 1.5배로 늘린다', '토큰: 매일 09:00에 교체한다',
      '비밀번호는 "대문자"와 "숫자"를 포함한다', 'API 키는 "운영"과 "개발"을 분리한다'];
    const input = { activeTasks:rows, recentDecisions:values, prohibitions:policies };
    const first = await writeExportBundle(dir, input, target);
    const second = await writeExportBundle(dir, input, target);
    assert.deepEqual(first.manifest, second.manifest);
    assert.ok((await verifyExportBundle(dir, target)).ok);
    assert.ok(first.report.redactedCount >= values.length * 2 && first.report.warnings.length);
    const all = Object.values(buildExportBundle(input, target).files).join('\n') + JSON.stringify(first.report);
    for (const value of values) assert.ok(!all.includes(value));
    for (const policy of policies) assert.ok(all.includes(JSON.stringify(policy)));
    assert.ok(all.includes(JSON.stringify('비밀번호는 "[REDACTED]" 공유 금지')));
  });
}

test('operational context and value-changing syntax give the same token different roles', () => {
  const secrets = [
    ['비밀번호: 1Password를 Bitwarden 금고에 둔다.', '1Password'],
    ['비밀번호는 redwood/cedar 각각을 초기값으로 쓴다.', 'redwood', 'cedar'],
    ['비밀번호는 퇴근 뒤 보름달', '퇴근 뒤 보름달'],
    ['비밀번호: 내일 sunflower로 변경한다', 'sunflower'],
    ['비밀번호: 관리 콘솔에서 sunflower로 변경한다', 'sunflower'],
    ['비밀번호: 12+Vault-42로 변경한다', '12+Vault-42'],
    ['비밀번호는 4829^9164. 다음 달에 교체한다.', '4829^9164'],
    ['비밀번호는 (4829^9164) 입니다', '4829^9164'],
    ['비밀번호: 4829^9164, 분기마다 교체한다', '4829^9164'],
  ];
  for (const [row, ...values] of secrets) {
    const bundle = buildExportBundle({activeTasks:[row], recentDecisions:values});
    const notes = bundle.files['.claude/rules/solio-recent-decisions.md'];
    assert.deepEqual(JSON.parse(notes.split('~~~json\n')[1].split('\n~~~')[0]).recentDecisions, values.map(() => '[REDACTED]'));
    const tasks = bundle.files['.claude/rules/solio-active-tasks.md'];
    assert.ok(tasks.includes('[REDACTED]'));
    for (const value of values) assert.ok(!tasks.includes(value));
    const again = buildExportBundle(JSON.parse(tasks.split('~~~json\n')[1].split('\n~~~')[0]));
    assert.equal(again.files['.claude/rules/solio-active-tasks.md'], tasks);
  }
});

test('measured limits, tool references, format terms, and UI labels survive re-import', () => {
  const policies = ['토큰은 최대 (4096) 토큰으로 제한한다.', '비밀번호: bitwarden에서 만든다',
    '비밀번호: 1Password business 금고에 저장한다', '비밀번호: keepassxc에서 만든다',
    'API 키는 config-v2.json 설정에서 읽는다.', '토큰은 "입력"과 "출력"이라는 용어 중 하나로 분류한다.',
    '비밀번호는 "복사" 버튼을 누르지 않는다.', '비밀번호는 8~12자로 제한한다.', 'API 키는 2.7 버전에서 발급한다.',
    '토큰은 "input/output-v2" 형식으로 집계한다', '토큰은 OAuth2.', 'API 키는 dev/prod로 분리한다.',
    '토큰은 Claude/Codex 각각 80%에서 인계한다', 'API 키는 dev/prod 각각 발급한다',
    '비밀번호는 분실 시 재설정', 'API 키는 퇴사 시 즉시 회수', '비밀번호는 입사 후 개별 안내',
    '토큰은 관리자 전용입니다', '토큰은 월 단위입니다', '토큰은 1,000,000을 초과하면 차단한다', '토큰은 매일 09:00 교체'];
  for (const target of ['claude', 'codex']) {
    const b = buildExportBundle({prohibitions:policies}, target);
    const ref = target === 'claude' ? '.claude/rules/solio-prohibitions.md' : 'solio-references/prohibitions.md';
    const parsed = JSON.parse(b.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(parsed.prohibitions, policies);
    assert.equal(buildExportBundle(parsed, target).files[ref], b.files[ref]);
    assert.equal(b.report.redactedCount, 0);
  }
});

test('declarations and coordinated values are scoped to their clause and copies have no surrounding annotation', () => {
  const cases = [
    ['비밀번호는 "Maple^River9"입니다. "초기값"이라는 용어를 쓴다.', ['Maple^River9'], ['"초기값"이라는 용어를 쓴다.']],
    ['비밀번호는 "Maple^River9" 말고 "Cedar#7"로 변경한다.', ['Maple^River9','Cedar#7'], []],
    ['비밀번호는 "maple", "cedar"로 설정한다.', ['maple','cedar'], ['로 설정한다.']],
    ['비밀번호는 4829를 넘겨주지 않는다.', ['4829'], ['를 넘겨주지 않는다.']],
    ['비밀번호는 "redwood"와 "cedar"를 초기값으로 쓴다.', ['redwood','cedar'], ['초기값으로 쓴다.']],
    ['API 키는 redwood/cedar 모두 초기값으로 쓴다.', ['redwood','cedar'], []],
    ['비밀번호는 09:00에서 11:37로 변경한다.', ['09:00','11:37'], []],
    ['비밀번호는 파란 우산 (임시)', ['파란 우산'], [' (임시)']],
    ['비밀번호는 퇴근 뒤 보름달 (임시)', ['퇴근 뒤 보름달'], [' (임시)']],
    ['비밀번호: 1Password만 Bitwarden 금고에 둔다.', ['1Password'], ['Bitwarden 금고에 둔다.']],
    ['비밀번호는 (Maple^River) 입니다', ['Maple^River'], ['([REDACTED]) 입니다']],
    ['비밀번호: 서울Vault-42로 갱신한다.', ['서울Vault-42'], ['[REDACTED]로 갱신한다.']],
    ['비밀번호: vault-42로 갱신한다.', ['vault-42'], []],
    ['password: 기존 값을 sunflower로 변경한다.', ['sunflower'], []],
  ];
  for (const [row, values, expected] of cases) {
    const ref = 'solio-references/active-tasks.md', copyRef = 'solio-references/recent-decisions.md';
    const b = buildExportBundle({ activeTasks:[row], recentDecisions:values }, 'codex');
    const data = JSON.parse(b.files[ref].split('~~~json\n')[1].split('\n~~~')[0]);
    for (const value of values) assert.ok(!data.activeTasks[0].includes(value));
    for (const fragment of expected) assert.ok(data.activeTasks[0].includes(fragment));
    const copies = JSON.parse(b.files[copyRef].split('~~~json\n')[1].split('\n~~~')[0]);
    assert.deepEqual(copies.recentDecisions, values.map(() => '[REDACTED]'));
    assert.equal(buildExportBundle(data, 'codex').files[ref], b.files[ref]);
  }
});

test('schedules, per-request limits, token types and qualified vault names remain operational data', () => {
  const policies = ['토큰은 교체 시각을 매일 09:00으로 변경한다.', '토큰은 발급 일정을 12:30으로 바꾼다.',
    '토큰은 교체 시각을 배포 때마다 09:00으로 바꾼다.', '토큰은 재발급 일정을 배포마다 오후 12:30으로 변경한다.',
    '토큰은 교체 시각을 새 버전 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 서비스 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 서비스를 배포할 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 서비스를 배포하는 날마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 서비스를 등록하고 배포하는 날마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 올해 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 보안 점검하는 정기 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 확인하던 정기 점검 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 새해 첫 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 서비스를 확인하고 배포하는 날마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 새해 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 매해 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 주간 보고 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 정기 보고 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 가을 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 확인하는 날마다 09:00으로 바꾼다.',
    '토큰은 요청당 200,000을 넘기지 않도록 제한한다.', '토큰은 OAuth2 액세스 토큰입니다.',
    '비밀번호: 1Password의 개인 금고에 둔다.'];
  const publicCopies = ['09:00', '12:30', '200,000', 'OAuth2 액세스 토큰', '1Password'];
  const privateCopies = ['09:00', '4829'];
  const replacementWithoutQualifier = [
    '토큰은 교체 시각을 정하고 기존 값을 서비스 배포가 있는 날마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 살핀 다음 운영 토큰을 서비스 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 살핀 다음 운영 토큰을 배포하는 날마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 값을 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 토큰을 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 키를 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 토큰 값을 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 암호를 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 확인한 뒤 API 키를 배포 때마다 09:00으로 바꾼다.',
    '토큰은 교체 시각을 공지를 보고 확인한 뒤 값을 배포하는 날마다 09:00으로 바꾼다.',
  ];
  const replacementAfterCheck = ['확인해', '확인하면', '확인하여', '확인해서', '보고', '읽은 뒤에',
    '확인하고서', '확인했으면', '확인해야', '확인하자', '확인한 뒤엔']
    .map(check => '토큰은 교체 시각을 ' + check + ' 기존 값을 배포하는 날마다 09:00으로 바꾼다.');
  for (const target of ['claude', 'codex']) {
    const section = (bundle, file, key) => {
      const dir = target === 'claude' ? '.claude/rules/solio-' : 'solio-references/';
      return JSON.parse(bundle.files[dir + file + '.md'].split('~~~json\n')[1].split('\n~~~')[0])[key];
    };
    const policyBundle = buildExportBundle({ activeTasks: policies, recentDecisions: publicCopies }, target);
    assert.equal(policyBundle.report.redactedCount, 0);
    assert.deepEqual(section(policyBundle, 'active-tasks', 'activeTasks'), policies);
    assert.deepEqual(section(policyBundle, 'recent-decisions', 'recentDecisions'), publicCopies);
    const input = { activeTasks: ['비밀번호는 기존 값 4829를 매일 09:00으로 바꾼다.',
      '비밀번호는 배포 때마다 09:00으로 바꾼다.', '토큰은 교체 시각을 확인하고 기존 값을 새 버전 배포 때마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 확인한 후 기존 값 대신 배포 때마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 확인한 뒤에 기존 값을 서비스를 배포할 때마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 확인하고 나서 기존 값을 배포하는 날마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 확인 후 기존 값을 배포하는 날마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 검토 뒤 기존 값을 서비스를 배포할 때마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 확인한 뒤에는 기존 값을 서비스 배포가 있는 날마다 09:00으로 바꾼다.',
      '토큰은 교체 시각을 공지를 보고 확인한 뒤 기존 값을 배포하는 날마다 09:00으로 바꾼다.', ...replacementAfterCheck, ...replacementWithoutQualifier],
      recentDecisions: privateCopies };
    const first = buildExportBundle(input, target);
    const activeTasks = section(first, 'active-tasks', 'activeTasks');
    const recentDecisions = section(first, 'recent-decisions', 'recentDecisions');
    const expected = ['비밀번호는 기존 값 [REDACTED]를 매일 [REDACTED]으로 바꾼다.',
      '비밀번호는 배포 때마다 [REDACTED]으로 바꾼다.', '토큰은 교체 시각을 확인하고 기존 값을 새 버전 배포 때마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 확인한 후 기존 값 대신 배포 때마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 확인한 뒤에 기존 값을 서비스를 배포할 때마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 확인하고 나서 기존 값을 배포하는 날마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 확인 후 기존 값을 배포하는 날마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 검토 뒤 기존 값을 서비스를 배포할 때마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 확인한 뒤에는 기존 값을 서비스 배포가 있는 날마다 [REDACTED]으로 바꾼다.',
      '토큰은 교체 시각을 공지를 보고 확인한 뒤 기존 값을 배포하는 날마다 [REDACTED]으로 바꾼다.',
      ...[...replacementAfterCheck, ...replacementWithoutQualifier].map(rule => rule.replace('09:00', '[REDACTED]'))];
    assert.deepEqual(activeTasks, expected);
    for (const [index, text] of input.activeTasks.entries()) {
      const isolated = buildExportBundle({ activeTasks: [text] }, target);
      assert.deepEqual(section(isolated, 'active-tasks', 'activeTasks'), [expected[index]]);
    }
    assert.deepEqual(recentDecisions, ['[REDACTED]', '[REDACTED]']);
    assert.deepEqual(buildExportBundle({ activeTasks, recentDecisions }, target).files, first.files);
  }
});

test('key policies for each listed environment or tool preserve the recipient names', () => {
  const instructions = ['API 키는 dev/prod 각각 키로 발급한다.', '토큰은 Claude/Codex 각각 키로 발급한다.',
    'API 키는 dev/prod 환경별 키로 발급한다.', 'API 키는 dev/prod 각각 환경별 키로 발급한다.',
    'API 키는 dev/prod 각각 프로젝트별 키로 발급한다.',
    'API 키는 dev/prod 각각 프로젝트별 키로 자동 발급한다.',
    'API 키는 dev/prod 각각 프로젝트별 키로 따로 발급한다.',
    'API 키는 dev/prod 각각 프로젝트별 키로 순차 발급한다.', 'API 키는 dev/prod 환경별 키로 보관한다.',
    '토큰은 Claude/Codex 도구별 키로 발급한다.', 'API 키는 "dev", "prod" 환경별 키로 발급한다.',
    'API 키는 dev/prod 환경별 키로 분리한다.', 'API 키는 dev/prod 환경별 키로 관리한다.',
    'API 키는 dev/prod 환경별 키로 쓴다.', 'API 키는 dev/prod 환경별 키로 구분한다.',
    '토큰은 Claude/Codex 도구별 키로 사용한다.', 'API 키는 dev/prod 각각 프로젝트별 전용 키로 발급한다.'];
  const recipients = ['dev', 'prod', 'Claude', 'Codex'];
  for (const target of ['claude', 'codex']) {
    const { files, report } = buildExportBundle({ activeTasks: instructions, recentDecisions: recipients }, target);
    assert.equal(report.redactedCount, 0);
    const text = Object.values(files).join('\n');
    for (const line of [...instructions, ...recipients]) assert.ok(text.includes(JSON.stringify(line)));
    const assigned = buildExportBundle({ activeTasks: ['API 키는 redwood/cedar 각각을 키로 발급한다.',
      'API 키는 redwood/cedar 각각을 프로젝트별 전용 키로 발급한다.'],
      recentDecisions: ['redwood', 'cedar'] }, target);
    assert.doesNotMatch(Object.values(assigned.files).join('\n'), /redwood|cedar/u);
  }
});

test('a quoted group, slash list or time is classified by its own operation', () => {
  const privateRows = [
    ['비밀번호는 "Maple^River9"로 설정하고, "임시"라는 범주로 분류한다.', ['Maple^River9']],
    ['비밀번호는 4829를 넘긴 뒤 9164로 변경한다.', ['4829','9164']],
    ['비밀번호는 기존 값 4829를 매일 09:00으로 변경한다.', ['4829','09:00']],
    ['API 키는 redwood/cedar 각각을 키로 설정한다.', ['redwood','cedar']],
    ['API 키는 redwood/cedar 모두 기본값으로 쓴다.', ['redwood','cedar']],
  ];
  const policies = ['비밀번호는 "대문자"와 "숫자"를 기본값 검증에 포함한다.',
    '토큰은 09:00에서 한 시간 지난 뒤 교체한다.', 'API 키는 dev/prod 환경에서 각각 암호화한다.',
    '토큰은 "입력"과 "출력" 범주 중 하나로 분류한다.'];
  const section = (b, name) => JSON.parse(b.files['solio-references/' + name + '.md'].split('~~~json\n')[1].split('\n~~~')[0]);
  for (const [note, copies] of privateRows) {
    const b = buildExportBundle({activeTasks:[note], recentDecisions:copies}, 'codex');
    const tasks = section(b, 'active-tasks');
    for (const value of copies) assert.ok(!tasks.activeTasks[0].includes(value));
    assert.deepEqual(section(b, 'recent-decisions').recentDecisions, copies.map(() => '[REDACTED]'));
    assert.deepEqual(section(buildExportBundle(tasks, 'codex'), 'active-tasks'), tasks);
  }
  const b = buildExportBundle({prohibitions:policies, recentDecisions:['대문자','숫자','09:00','dev','prod','입력','출력']}, 'codex');
  assert.deepEqual(section(b, 'prohibitions').prohibitions, policies);
  assert.equal(b.report.redactedCount, 0);
});

test('public role names, quoted lists and parenthesized quantities remain usable in both targets', async t => {
  const policies = ['비밀번호: 1Password 앱에서 설정한다.', '비밀번호: 1Password-business 앱에서 설정한다.',
    '비밀번호: 1Password의 금고에 둔다.', '비밀번호: 1Password나 Bitwarden 금고에 둔다.',
    '비밀번호: 1Password와 Bitwarden 금고에 둔다.',
    '비밀번호: Vault-Prod-EU 금고에서 설정한다.', '비밀번호: KeePassXC 2.7 앱에서 설정한다',
    '토큰은 최대 (1,000,000) 토큰으로 제한한다.', '비밀번호는 (8~12)자로 제한한다.', 'API 키는 (2.7) 버전에서 발급한다',
    'API 키는 요청 횟수를 1000으로 제한한다.', 'API 키는 dev/prod 각각의 환경에서 발급한다.',
    '토큰은 OAuth2 방식입니다.', '비밀번호는 변경 예정입니다.', '비밀번호는 필수 항목입니다.',
    'API 키는 config-v2.json 설정 파일에서 읽는다.', 'API 키는 ' + String.fromCharCode(96) + 'config-v2.json' + String.fromCharCode(96) + ' 설정에서 읽는다.',
    '토큰은 "입력"과 "출력"이라는 범주 중 하나로 분류한다.', '비밀번호는 "복사"라는 버튼을 누르지 않는다.',
    '토큰은 "input/output-v2" 표기법으로 집계한다.', '비밀번호는 "대문자", "숫자", "기호"를 포함한다.'];
  for (const target of ['claude','codex']) {
    const dir = await temp(t), manual = policies.join('\n') + '\n';
    await fs.writeFile(path.join(dir, roots[target]), manual);
    const first = await writeExportBundle(dir, {prohibitions:policies}, target);
    const second = await writeExportBundle(dir, {prohibitions:policies}, target);
    assert.equal(first.report.redactedCount, 0);
    assert.deepEqual(first.manifest, second.manifest);
    assert.ok((await verifyExportBundle(dir, target)).ok);
    assert.ok((await fs.readFile(path.join(dir, roots[target]), 'utf8')).startsWith(manual));
  }
});
