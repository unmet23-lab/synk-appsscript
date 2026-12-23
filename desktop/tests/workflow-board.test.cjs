'use strict';
// 솔리오 「워크플로우」(2026-12-02): 볼 계정 확인, 스캔과 캐시, 폴더 열기, 방 안 계기판 자리(격리 · 정해진 파일 · 보낸 쪽 확인 · 계정 바뀜),
// 계기판 preload의 꼴, 방의 글, 솔리오 얼굴의 자리 알림을 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createWorkflowBoard, defaultRepoRoot, scanInWorker, sanitizeSnapshot, cleanUrl, UI_FILES, ID_MAX } = require('../src/workflow-board.cjs');
const V = require('../src/workflow-board-view.cjs');
const { installWorkflowBoardPreload, CHANNEL: PRELOAD_CHANNEL, SCAN_TEXT, FOLDER_TEXT, ID_MAX: PRELOAD_ID_MAX } = require('../src/workflow-board-preload.cjs');
const { createSpaceViewHost } = require('../src/space-view.cjs');

const OWNER = '20000000-0000-4000-8000-000000000002';
const SECOND = '30000000-0000-4000-8000-000000000003';
const STRANGER = '60000000-0000-4000-8000-000000000006';
const who = id => ({ synk_user_id: id, display_name: '시험 계정' });
const BANNED = /[·—]/;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-workflow-board-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/* 계기판 파일이 든 가짜 저장소와 볼 계정 목록 */
function fixture(t, { viewers = [OWNER], board = true, fonts = true } = {}) {
  const dir = tempDir(t);
  const repo = path.join(dir, 'repo');
  const boardDir = path.join(repo, 'tools', 'workflow-board');
  fs.mkdirSync(boardDir, { recursive: true });
  if (board) {
    fs.writeFileSync(path.join(boardDir, 'scanner.js'), "'use strict';\nmodule.exports={scanAll:()=>({snapshot:{version:1},allowedPaths:new Map()})};\n");
    fs.writeFileSync(path.join(boardDir, 'index.html'), '<!doctype html><title>계기판</title>');
    fs.writeFileSync(path.join(boardDir, 'style.css'), 'body{margin:0}');
    fs.writeFileSync(path.join(boardDir, 'board-app.mjs'), "import './solio-adapter.mjs';");
    fs.writeFileSync(path.join(boardDir, 'solio-adapter.mjs'), 'export const x = 1;');
    fs.writeFileSync(path.join(boardDir, 'board-catalog.js'), 'module.exports = {};');
  }
  if (fonts) {
    const f = path.join(repo, 'docs', '브랜드_폰트');
    fs.mkdirSync(path.join(f, 'SUIT'), { recursive: true });
    fs.writeFileSync(path.join(f, 'SUIT', 'SUIT-Variable.woff2'), Buffer.from([1, 2, 3]));
  }
  const viewersFile = path.join(dir, 'viewers.json');
  if (viewers) fs.writeFileSync(viewersFile, JSON.stringify({ synk_user_ids: viewers }));
  const assets = path.join(dir, 'assets');
  fs.mkdirSync(path.join(assets, 'model-a'), { recursive: true });
  fs.writeFileSync(path.join(assets, 'lora.safetensors'), 'weights');
  return { dir, repo, viewersFile, assets };
}
/* 부를 때마다 센다. 허용 목록에는 폴더 하나와 파일 하나를 둔다 */
function scanner(f, { snapshot = null, fail = null } = {}) {
  const calls = [];
  const fn = async options => {
    calls.push(options);
    if (fail) throw fail;
    return {
      snapshot: snapshot || { version: 1, scannedAt: '2026-12-02T03:00:00.000Z', summary: { totalWorkflows: 42, activeWorkflows: 30 }, workflows: [], githubAssets: [{ id: 'gh-a' }], huggingfaceAssets: [{ id: 'hf-file' }] },
      allowedPaths: new Map([['gh-a', path.join(f.assets, 'model-a')], ['hf-file', path.join(f.assets, 'lora.safetensors')], ['gone', path.join(f.assets, 'nothing-here')]]),
    };
  };
  fn.calls = calls;
  return fn;
}
function service(t, opts = {}) {
  const f = fixture(t, opts.fixture);
  const scan = opts.scan || scanner(f);
  const opened = [], shown = [];
  const board = createWorkflowBoard({
    viewersFile: f.viewersFile, repoRoot: f.repo, scanAllFn: scan,
    openPath: opts.openPath || (async target => { opened.push(target); return ''; }),
    showItemInFolder: opts.noShow ? null : target => { shown.push(target); },
  });
  return { f, board, scan, opened, shown };
}

/* ── 볼 계정 확인 ── */
test('only an account in viewers.json sees the program; others, a signed-out face and a missing list get available:false and every call is refused', async t => {
  const { board, scan, opened } = service(t);
  for (const account of [who(STRANGER), null, undefined, {}, { synk_user_id: 'x' }, { synk_user_id: 42 }, 'string']) {
    assert.deepEqual(board.status(account), { ok: true, available: false });
    assert.deepEqual(await board.getSnapshot(account), { ok: false, code: 'FORBIDDEN' });
    assert.deepEqual(await board.rescan(account), { ok: false, code: 'FORBIDDEN' });
    assert.deepEqual(await board.openFolder(account, 'gh-a'), { ok: false, code: 'FORBIDDEN' });
  }
  assert.equal(scan.calls.length, 0, 'no scan for a refused account');
  assert.deepEqual(opened, []);
  const missing = service(t, { fixture: { viewers: null } });
  assert.deepEqual(missing.board.status(who(OWNER)), { ok: true, available: false }, 'no viewers.json, nobody sees it');
  const broken = service(t);
  fs.writeFileSync(broken.f.viewersFile, '{not json');
  assert.deepEqual(broken.board.status(who(OWNER)), { ok: true, available: false }, 'a broken list shows nothing');
  fs.writeFileSync(broken.f.viewersFile, JSON.stringify({ synk_user_ids: ['bad id with spaces', 7] }));
  assert.deepEqual(broken.board.status(who(OWNER)), { ok: true, available: false });
});

test('a PC without the board files (an installed app without the repository) gets available:false even for the owner', async t => {
  const { board, scan } = service(t, { fixture: { board: false } });
  assert.deepEqual(board.status(who(OWNER)), { ok: true, available: false });
  assert.deepEqual(await board.getSnapshot(who(OWNER)), { ok: false, code: 'NOT_AVAILABLE' });
  assert.equal(scan.calls.length, 0);
  for (const name of UI_FILES) {
    const one = service(t);
    fs.rmSync(path.join(one.f.repo, 'tools', 'workflow-board', name));
    assert.deepEqual(one.board.status(who(OWNER)), { ok: true, available: false }, name + ' missing');
  }
  const none = createWorkflowBoard({ viewersFile: null, repoRoot: null, scanAllFn: scan });
  assert.deepEqual(none.status(who(OWNER)), { ok: true, available: false });
});

test('status answers at once without scanning; after a scan it carries the summary and the scan time', async t => {
  const { board, scan } = service(t);
  assert.deepEqual(board.status(who(OWNER)), { ok: true, available: true, ready: true, summary: null, scannedAt: null });
  assert.equal(scan.calls.length, 0, 'status never scans');
  await board.getSnapshot(who(OWNER));
  assert.deepEqual(board.status(who(OWNER)), { ok: true, available: true, ready: true, summary: { totalWorkflows: 42, activeWorkflows: 30 }, scannedAt: '2026-12-02T03:00:00.000Z' });
});

/* ── 스캔과 캐시 ── */
test('getSnapshot returns only the snapshot and keeps allowedPaths inside main; it scans once and then uses the cache, rescan always scans again', async t => {
  const { f, board, scan } = service(t);
  const first = await board.getSnapshot(who(OWNER));
  assert.equal(first.ok, true);
  assert.deepEqual(Object.keys(first).sort(), ['ok', 'snapshot']);
  assert.equal(first.snapshot.version, 1);
  const wire = JSON.stringify(first);
  assert.ok(!wire.includes(f.assets) && !/allowedPaths/.test(wire), 'no path list goes out');
  assert.deepEqual(scan.calls, [{ repoRoot: f.repo }]);
  assert.equal((await board.getSnapshot(who(OWNER))).snapshot, first.snapshot, 'cached');
  assert.equal(scan.calls.length, 1);
  const again = await board.rescan(who(OWNER));
  assert.equal(again.ok, true);
  assert.equal(scan.calls.length, 2, 'rescan runs the scanner again');
  await board.rescan(who(OWNER));
  assert.equal(scan.calls.length, 3);
});

test('two calls during one scan share it; a reset during the scan drops its answer', async t => {
  const f = fixture(t);
  let release;
  const calls = [];
  const slow = options => { calls.push(options); return new Promise(resolve => { release = () => resolve({ snapshot: { version: 1 }, allowedPaths: new Map([['gh-a', path.join(f.assets, 'model-a')]]) }); }); };
  const board = createWorkflowBoard({ viewersFile: f.viewersFile, repoRoot: f.repo, scanAllFn: slow, openPath: async () => '' });
  const a = board.getSnapshot(who(OWNER)), b = board.rescan(who(OWNER));
  await new Promise(setImmediate);
  assert.equal(calls.length, 1, 'one scan');
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.snapshot, rb.snapshot);
  const c = board.rescan(who(OWNER));
  await new Promise(setImmediate);
  board.reset();
  release();
  assert.deepEqual(await c, { ok: false, code: 'AUTH_CHANGED' });
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' }, 'the reset dropped the path list');
  assert.deepEqual(board.status(who(OWNER)).summary, null, 'and the cache');
});

test('another allowed account does not see the first account cache or its folders', async t => {
  const { board, scan } = service(t, { fixture: { viewers: [OWNER, SECOND] } });
  await board.getSnapshot(who(OWNER));
  assert.deepEqual(await board.openFolder(who(SECOND), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' });
  assert.equal(board.status(who(SECOND)).summary, null);
  await board.getSnapshot(who(SECOND));
  assert.equal(scan.calls.length, 2, 'the second account scans for itself');
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' }, 'the first account lost its list when the second took over');
});

test('a failed or timed-out scan answers with its code and caches nothing', async t => {
  const failed = service(t, { scan: Object.assign(async () => { throw new Error('boom'); }, { calls: [] }) });
  assert.deepEqual(await failed.board.getSnapshot(who(OWNER)), { ok: false, code: 'SCAN_FAILED' });
  assert.equal(failed.board.status(who(OWNER)).summary, null);
  const timed = service(t, { scan: async () => { throw Object.assign(new Error('SCAN_TIMEOUT'), { code: 'SCAN_TIMEOUT' }); } });
  assert.deepEqual(await timed.board.rescan(who(OWNER)), { ok: false, code: 'SCAN_TIMEOUT' });
  const odd = service(t, { scan: async () => ({ snapshot: null, allowedPaths: new Map() }) });
  assert.deepEqual(await odd.board.getSnapshot(who(OWNER)), { ok: false, code: 'SCAN_FAILED' });
});

/* ── 폴더 열기 ── */
test('openFolder opens only an id from the last scan; raw paths, unknown ids and anything before a scan are refused', async t => {
  const { f, board, opened, shown } = service(t);
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' }, 'nothing before a scan');
  await board.getSnapshot(who(OWNER));
  for (const id of ['', 'missing', f.assets, path.join(f.assets, 'model-a'), 'C:\\Windows', '../gh-a', null, 7, { id: 'gh-a' }, ['gh-a'], 'gh-a'.padEnd(201, 'x')]) {
    assert.deepEqual(await board.openFolder(who(OWNER), id), { ok: false, code: 'NOT_ALLOWED' }, String(id));
  }
  assert.deepEqual(opened, []);
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: true });
  assert.deepEqual(opened, [path.join(f.assets, 'model-a')]);
  // 파일은 실행하지 않고 탐색기에서 고른 채 연다
  assert.deepEqual(await board.openFolder(who(OWNER), 'hf-file'), { ok: true });
  assert.deepEqual(shown, [path.join(f.assets, 'lora.safetensors')]);
  assert.deepEqual(opened, [path.join(f.assets, 'model-a')], 'openPath never gets the file');
  assert.deepEqual(await board.openFolder(who(OWNER), 'gone'), { ok: false, code: 'NOT_FOUND' });
});

test('openFolder reports a shell failure, and without showItemInFolder a file opens its folder', async t => {
  const failing = service(t, { openPath: async () => 'Failed to open path' });
  await failing.board.getSnapshot(who(OWNER));
  assert.deepEqual(await failing.board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'OPEN_FAILED' });
  const plain = service(t, { noShow: true });
  await plain.board.getSnapshot(who(OWNER));
  assert.deepEqual(await plain.board.openFolder(who(OWNER), 'hf-file'), { ok: true });
  assert.deepEqual(plain.opened, [plain.f.assets]);
});

/* ── 화면에 넘기는 스냅숏: 주소의 자격증명, 폴더 단추, 스캔 도중 빠진 계정 ── */
test('the snapshot reaches the screen without URL credentials, secret queries or fragments (GPT 검수 GA1)', async t => {
  const f = fixture(t);
  const leaky = 'https://user:pass@github.com/synk/private-repo?access_token=abc123&tab=readme#frag';
  const raw = {
    version: 1, summary: { totalWorkflows: 1, activeWorkflows: 1 },
    workflows: [{ id: 'wf', name: '시험', url: 'https://ghp_SECRETTOKEN@github.com/synk/x', homepage: 'http://a:b@example.com/docs?password=p&page=2#top', repoUrl: '//u:p@git.example.com/r', codePath: 'git clone https://u:hunter2@github.com/synk/y' }],
    githubAssets: [{ id: 'gh-own', kind: 'own-repo', sourceUrl: leaky, sourceDisplay: leaky.replace(/^https?:\/\/github\.com\//i, ''), canOpenFolder: true }],
    huggingfaceAssets: [{ id: 'hf-file', sourceUrl: 'https://hf_user:hf_SECRET@huggingface.co/org/model?api_key=xyz&revision=main', canOpenFolder: true }],
  };
  const scan = async () => ({ snapshot: raw, allowedPaths: new Map([['gh-own', path.join(f.assets, 'model-a')], ['hf-file', path.join(f.assets, 'lora.safetensors')]]) });
  const board = createWorkflowBoard({ viewersFile: f.viewersFile, repoRoot: f.repo, scanAllFn: scan, openPath: async () => '' });
  const { snapshot } = await board.getSnapshot(who(OWNER));
  const wire = JSON.stringify(snapshot);
  for (const secret of ['user:pass', 'pass@', 'abc123', 'access_token', 'frag', 'ghp_SECRETTOKEN', 'a:b@', 'password', 'u:p@', 'hunter2', 'hf_SECRET', 'hf_user', 'api_key', 'xyz']) assert.ok(!wire.includes(secret), secret);
  const gh = snapshot.githubAssets[0];
  assert.equal(gh.sourceUrl, 'https://github.com/synk/private-repo?tab=readme');
  assert.equal(gh.sourceDisplay, 'synk/private-repo?tab=readme', 'the display is made again from the cleaned address');
  assert.equal(gh.canOpenFolder, true);
  assert.equal(snapshot.huggingfaceAssets[0].sourceUrl, 'https://huggingface.co/org/model?revision=main');
  const wf = snapshot.workflows[0];
  assert.equal(wf.url, 'https://github.com/synk/x');
  assert.equal(wf.homepage, 'http://example.com/docs?page=2');
  assert.equal(wf.repoUrl, '//git.example.com/r');
  assert.equal(wf.codePath, 'git clone https://github.com/synk/y', 'an address inside other text loses its userinfo too');
  assert.equal(raw.githubAssets[0].sourceUrl, leaky, 'the scanner object is not changed');
  assert.ok(!JSON.stringify((await board.rescan(who(OWNER))).snapshot).includes('pass@'), 'rescan goes the same way');
  assert.ok(!JSON.stringify(board.status(who(OWNER))).includes('pass@'));
  // 주소 칸 하나하나
  assert.equal(cleanUrl('https://github.com/synk/repo'), 'https://github.com/synk/repo', 'a clean address stays as it is');
  assert.equal(cleanUrl('synk/repo?token=t#x'), 'synk/repo');
  assert.equal(cleanUrl('https://x.test/?Signature=s&X-Amz-Credential=c&keep=1'), 'https://x.test/?keep=1');
  assert.equal(cleanUrl('HTTPS://tok@GitHub.com/a'), 'HTTPS://GitHub.com/a');
  assert.equal(cleanUrl('https://user:p@ss@github.com/a'), 'https://github.com/a', 'an unescaped @ in the password goes too');
  assert.equal(cleanUrl('https://github.com/@synk/a'), 'https://github.com/@synk/a', 'an @ in the path is not userinfo');
  assert.equal(cleanUrl(7), 7);
  // 너무 깊은 칸은 넘기지 않는다
  let deep = { sourceUrl: 'https://u:p@x.test/' };
  for (let i = 0; i < 20; i++) deep = { inner: deep };
  assert.ok(!JSON.stringify(sanitizeSnapshot(deep)).includes('u:p@'));
});

test('a 223-character id from a 238-character Windows model path opens its folder; an id past ID_MAX is dropped and its button turned off (GPT 검수 GA6)', async t => {
  const f = fixture(t);
  const a = 'flux-dev-'.padEnd(108, 'a'), b = 'lora-'.padEnd(109, 'b');
  const windowsPath = `D:\\SYNK-LoRA\\models\\${a}\\${b}`, longId = `lora:${a}:${b}`;
  assert.equal(windowsPath.length, 238);
  assert.equal(longId.length, 223);
  assert.ok(ID_MAX >= 512);
  const hugeId = 'lora:'.padEnd(ID_MAX + 1, 'z');
  const target = path.join(f.assets, 'model-a');
  const scan = async () => ({
    snapshot: { version: 1, huggingfaceAssets: [{ id: longId, canOpenFolder: true }, { id: hugeId, canOpenFolder: true }, { id: 'not-listed', canOpenFolder: true }, { id: 'plain', canOpenFolder: false }, { canOpenFolder: true }] },
    allowedPaths: new Map([[longId, target], [hugeId, target], ['plain', target]]),
  });
  const opened = [];
  const board = createWorkflowBoard({ viewersFile: f.viewersFile, repoRoot: f.repo, scanAllFn: scan, openPath: async dir => { opened.push(dir); return ''; } });
  const { snapshot } = await board.getSnapshot(who(OWNER));
  assert.deepEqual(snapshot.huggingfaceAssets.map(m => m.canOpenFolder), [true, false, false, false, false], 'only an id main can open keeps its button');
  assert.deepEqual(await board.openFolder(who(OWNER), longId), { ok: true });
  assert.deepEqual(opened, [target]);
  assert.deepEqual(await board.openFolder(who(OWNER), hugeId), { ok: false, code: 'NOT_ALLOWED' });
  // 계기판 preload도 223자 id를 자르지 않고 건넨다
  const p = preload();
  p.answer({ ok: true });
  await p.api.workflowBoard.openFolder(longId);
  assert.equal(p.invoked.at(-1)[1], longId);
});

test('an account taken out of viewers.json while its scan runs gets FORBIDDEN and nothing is cached (GPT 검수 GA2)', async t => {
  const f = fixture(t, { viewers: [OWNER, SECOND] });
  let release;
  const slow = () => new Promise((resolve, reject) => { release = fail => (fail ? reject(new Error('boom')) : resolve({ snapshot: { version: 1, scannedAt: '2026-12-02T03:00:00.000Z', summary: { totalWorkflows: 3, activeWorkflows: 1 } }, allowedPaths: new Map([['gh-a', path.join(f.assets, 'model-a')]]) })); });
  const board = createWorkflowBoard({ viewersFile: f.viewersFile, repoRoot: f.repo, scanAllFn: slow, openPath: async () => '' });
  const first = board.getSnapshot(who(OWNER)), second = board.rescan(who(OWNER));
  await new Promise(setImmediate);
  fs.writeFileSync(f.viewersFile, JSON.stringify({ synk_user_ids: [SECOND] }));
  release();
  assert.deepEqual(await first, { ok: false, code: 'FORBIDDEN' });
  assert.deepEqual(await second, { ok: false, code: 'FORBIDDEN' }, 'a call that shared the scan is refused too');
  assert.deepEqual(board.status(who(OWNER)), { ok: true, available: false });
  // 다시 넣어도 그 스캔의 답과 폴더 목록은 남지 않았다
  fs.writeFileSync(f.viewersFile, JSON.stringify({ synk_user_ids: [OWNER, SECOND] }));
  assert.equal(board.status(who(OWNER)).summary, null);
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' });
  // 실패한 스캔도 그 사이 빠졌으면 FORBIDDEN이다
  const failing = board.rescan(who(OWNER));
  await new Promise(setImmediate);
  fs.writeFileSync(f.viewersFile, JSON.stringify({ synk_user_ids: [SECOND] }));
  release(true);
  assert.deepEqual(await failing, { ok: false, code: 'FORBIDDEN' });
  // 그대로 남은 계정은 평소대로 받는다
  fs.writeFileSync(f.viewersFile, JSON.stringify({ synk_user_ids: [OWNER] }));
  const fine = board.rescan(who(OWNER));
  await new Promise(setImmediate);
  release();
  assert.equal((await fine).ok, true);
  assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: true });
});

/* ── 저장소 자리와 worker 스캔 ── */
test('defaultRepoRoot: the environment first, then the repository this app runs from, then the operations copy, else null', t => {
  const exists = set => file => set.has(file);
  const here = path.resolve('C:/repo'), ops = path.join(path.resolve('C:/local'), 'synk', 'ops', 'SYNK-appsscript');
  const scannerAt = root => path.join(root, 'tools', 'workflow-board', 'scanner.js');
  assert.equal(defaultRepoRoot({ SYNK_WORKFLOW_BOARD_ROOT: path.resolve('D:/given') }, here, exists(new Set())), path.resolve('D:/given'));
  assert.equal(defaultRepoRoot({ SYNK_WORKFLOW_BOARD_ROOT: 'relative/path' }, here, exists(new Set([scannerAt(here)]))), here, 'a relative value is ignored');
  assert.equal(defaultRepoRoot({}, here, exists(new Set([scannerAt(here)]))), here);
  assert.equal(defaultRepoRoot({ LOCALAPPDATA: path.resolve('C:/local') }, here, exists(new Set([scannerAt(ops)]))), ops);
  assert.equal(defaultRepoRoot({ LOCALAPPDATA: path.resolve('C:/local') }, here, exists(new Set())), null);
  assert.equal(defaultRepoRoot({}, here, () => { throw new Error('no disk'); }), null);
});

test('a signed packaged app ignores SYNK_WORKFLOW_BOARD_ROOT and looks only at the fixed places (Claude 검수 CA4)', t => {
  const exists = set => file => set.has(file);
  const here = path.resolve('C:/repo'), ops = path.join(path.resolve('C:/local'), 'synk', 'ops', 'SYNK-appsscript'), given = path.resolve('D:/given');
  const scannerAt = root => path.join(root, 'tools', 'workflow-board', 'scanner.js');
  const env = { SYNK_WORKFLOW_BOARD_ROOT: given, LOCALAPPDATA: path.resolve('C:/local') };
  assert.equal(defaultRepoRoot(env, here, exists(new Set([scannerAt(given), scannerAt(ops)])), { packaged: true }), ops);
  assert.equal(defaultRepoRoot(env, here, exists(new Set([scannerAt(given)])), { packaged: true }), null, 'the given folder alone does not stand up the board');
  assert.equal(defaultRepoRoot(env, here, exists(new Set([scannerAt(ops)])), { packaged: false }), given, 'a development run still honours it');
  // 서비스도 packaged를 받아 같은 규칙으로 고른다
  const dir = tempDir(t);
  const saved = process.env.SYNK_WORKFLOW_BOARD_ROOT;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_WORKFLOW_BOARD_ROOT; else process.env.SYNK_WORKFLOW_BOARD_ROOT = saved; });
  process.env.SYNK_WORKFLOW_BOARD_ROOT = dir;
  assert.equal(createWorkflowBoard({ viewersFile: null }).repoRoot, path.resolve(dir));
  assert.notEqual(createWorkflowBoard({ viewersFile: null, packaged: true }).repoRoot, path.resolve(dir));
});

test('scanInWorker runs the scanner off the main thread and brings back the snapshot and the path list as a Map', async t => {
  const dir = tempDir(t);
  const boardDir = path.join(dir, 'tools', 'workflow-board');
  fs.mkdirSync(boardDir, { recursive: true });
  fs.writeFileSync(path.join(boardDir, 'scanner.js'), "'use strict';\nconst { isMainThread } = require('node:worker_threads');\nmodule.exports = { scanAll: ({ repoRoot }) => ({ snapshot: { version: 1, main: isMainThread, root: repoRoot }, allowedPaths: new Map([['a', repoRoot]]) }) };\n");
  const result = await scanInWorker({ repoRoot: dir });
  assert.deepEqual(result.snapshot, { version: 1, main: false, root: dir });
  assert.ok(result.allowedPaths instanceof Map);
  assert.equal(result.allowedPaths.get('a'), dir);
  fs.writeFileSync(path.join(boardDir, 'scanner.js'), "module.exports = { scanAll: () => { throw new Error('scanner broke'); } };\n");
  await assert.rejects(scanInWorker({ repoRoot: dir }), /scanner broke/);
  fs.writeFileSync(path.join(boardDir, 'scanner.js'), "module.exports = { scanAll: () => { for (;;) {} } };\n");
  await assert.rejects(scanInWorker({ repoRoot: dir }, { timeoutMs: 200 }), error => error.code === 'SCAN_TIMEOUT');
});

/* ── 방 안 계기판 자리: 자리 알림, 파일, 보낸 쪽 ── */
test('doorPlacement takes exactly {shown, top} or {shown, top, bottom} with top and bottom 0..160', () => {
  assert.deepEqual(V.doorPlacement({ shown: true, top: 96 }), { shown: true, top: 96, bottom: 0 });
  assert.deepEqual(V.doorPlacement({ top: 0, shown: false }), { shown: false, top: 0, bottom: 0 });
  assert.deepEqual(V.doorPlacement({ shown: true, top: 160 }), { shown: true, top: 160, bottom: 0 });
  // 좁은 창에서 창 아래로 내려간 「다음 일」 줄의 높이(GPT 검수 GA5)
  assert.deepEqual(V.doorPlacement({ shown: true, top: 96, bottom: 72 }), { shown: true, top: 96, bottom: 72 });
  assert.deepEqual(V.doorPlacement({ bottom: 160, shown: true, top: 96 }), { shown: true, top: 96, bottom: 160 });
  for (const bad of [null, undefined, 1, 'x', [], { shown: true }, { shown: true, top: 96, extra: 1 }, { shown: 'yes', top: 96 }, { shown: true, top: -1 }, { shown: true, top: 161 }, { shown: true, top: NaN }, { shown: true, top: Infinity }, { shown: true, top: '96' }, Object.create({ shown: true, top: 96 }), Object.assign(Object.create(null), { shown: true, top: 96 }), { get shown() { return true; }, top: 96 },
    { shown: true, bottom: 72 }, { shown: true, top: 96, bottom: -1 }, { shown: true, top: 96, bottom: 161 }, { shown: true, top: 96, bottom: NaN }, { shown: true, top: 96, bottom: '72' }, { shown: true, top: 96, bottom: 72, extra: 1 }, { shown: true, top: 96, get bottom() { return 72; } }]) {
    assert.equal(V.doorPlacement(bad), null, JSON.stringify(bad));
  }
});

test('requestRoute serves only the nine fixed files; traversal, unlisted paths, other hosts and schemes are refused', () => {
  const root = path.resolve('C:/repo');
  const board = name => path.join(root, 'tools', 'workflow-board', name);
  assert.deepEqual(V.requestRoute('workflow-board-ui://app/', root), { file: board('index.html'), mime: 'text/html; charset=utf-8', html: true });
  assert.equal(V.requestRoute('workflow-board-ui://app/index.html', root).file, board('index.html'));
  assert.equal(V.requestRoute('workflow-board-ui://app/style.css', root).mime, 'text/css; charset=utf-8');
  assert.equal(V.requestRoute('workflow-board-ui://app/board-app.mjs', root).mime, 'text/javascript; charset=utf-8');
  assert.equal(V.requestRoute('workflow-board-ui://app/solio-adapter.mjs', root).file, board('solio-adapter.mjs'));
  assert.deepEqual(V.requestRoute('workflow-board-ui://app/asset/suit', root), { file: path.join(root, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2'), mime: 'font/woff2', html: false });
  for (const name of ['inter', 'inter-bold', 'mono']) assert.ok(V.requestRoute(`workflow-board-ui://app/asset/${name}`, root), name);
  assert.equal(Object.keys(V.ROUTES).length, 9);
  // 점 조각은 URL이 먼저 풀어 표 안의 자리로만 간다. 표 밖으로 나가는 길은 없다
  assert.equal(V.requestRoute('workflow-board-ui://app/asset/../style.css', root).file, board('style.css'));
  for (const url of [
    'workflow-board-ui://app/../scanner.js', 'workflow-board-ui://app/../../package.json', 'workflow-board-ui://app/%2e%2e/scanner.js', 'workflow-board-ui://app/scanner.js',
    'workflow-board-ui://app/board-catalog.js', 'workflow-board-ui://app/tools/workflow-board/scanner.js', 'workflow-board-ui://app/..%5cscanner.js', 'workflow-board-ui://app/..\\scanner.js',
    'workflow-board-ui://app/index.html%00', 'workflow-board-ui://app/asset/', 'workflow-board-ui://app/asset/suit/../../../.env', 'workflow-board-ui://app/INDEX.HTML',
    'workflow-board-ui://other/index.html', 'workflow-board-ui://user:pw@app/index.html', 'workflow-board-ui://app:8080/index.html', 'workbackup-ui://app/index.html',
    'https://app/index.html', 'file:///C:/repo/tools/workflow-board/index.html', 'not a url', '', null, 42,
  ]) assert.equal(V.requestRoute(url, root), null, String(url));
  assert.equal(V.requestRoute('workflow-board-ui://app/', 'relative'), null, 'a relative root serves nothing');
});

test('the protocol answer reads the fixed file with nosniff, no-store and the CSP on the document; anything else is an empty 404', async t => {
  const f = fixture(t);
  const index = await V.handleRequest({ url: 'workflow-board-ui://app/' }, f.repo);
  assert.equal(index.status, 200);
  assert.equal(index.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(index.headers.get('cache-control'), 'no-store');
  assert.equal(index.headers.get('content-security-policy'), V.CSP);
  assert.equal(await index.text(), '<!doctype html><title>계기판</title>');
  assert.match(V.CSP, /default-src 'none'/);
  assert.match(V.CSP, /connect-src 'none'/);
  assert.match(V.CSP, /frame-src 'none'/);
  assert.doesNotMatch(V.CSP, /script-src[^;]*unsafe/, 'no inline or eval script');
  const font = await V.handleRequest({ url: 'workflow-board-ui://app/asset/suit' }, f.repo);
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-security-policy'), null);
  assert.deepEqual([...new Uint8Array(await font.arrayBuffer())], [1, 2, 3]);
  for (const url of ['workflow-board-ui://app/scanner.js', 'workflow-board-ui://app/asset/mono', 'workflow-board-ui://app/../scanner.js']) {
    const miss = await V.handleRequest({ url }, f.repo);
    assert.equal(miss.status, 404, url);
    assert.equal((await miss.arrayBuffer()).byteLength, 0);
  }
  assert.equal((await V.handleRequest(null, f.repo)).status, 404);
});

test('fromView accepts only the main frame of this view at workflow-board-ui://app/', () => {
  const mainFrame = { url: 'workflow-board-ui://app/' };
  const contents = { isDestroyed: () => false, mainFrame };
  assert.equal(V.fromView({ sender: contents, senderFrame: mainFrame }, contents), true);
  assert.equal(V.fromView({ sender: {}, senderFrame: mainFrame }, contents), false, 'another webContents');
  assert.equal(V.fromView({ sender: contents, senderFrame: { url: 'workflow-board-ui://app/' } }, contents), false, 'a subframe');
  assert.equal(V.fromView({ sender: contents, senderFrame: { ...mainFrame } }, contents), false);
  const elsewhere = { url: 'https://example.com/' }, moved = { isDestroyed: () => false, mainFrame: elsewhere };
  assert.equal(V.fromView({ sender: moved, senderFrame: elsewhere }, moved), false, 'a frame that left the board');
  const detached = { url: 'workflow-board-ui://app/', detached: true }, gone = { isDestroyed: () => false, mainFrame: detached };
  assert.equal(V.fromView({ sender: gone, senderFrame: detached }, gone), false);
  assert.equal(V.fromView({ sender: contents, senderFrame: mainFrame }, { ...contents, isDestroyed: () => true }), false);
  assert.equal(V.fromView({ sender: contents, senderFrame: mainFrame }, null), false, 'no view');
  assert.equal(V.fromView(null, contents), false);
  const throwing = { get sender() { throw new Error('x'); } };
  assert.equal(V.fromView(throwing, contents), false);
});

test('the session lets out only workflow-board-ui://app/ and the board opens only plain web links outside', () => {
  assert.equal(V.requestAllowed('workflow-board-ui://app/style.css'), true);
  for (const url of ['https://github.com/', 'workflow-board-ui://other/', 'workbackup-ui://app/', 'devtools://devtools/', 'file:///C:/', '', null]) assert.equal(V.requestAllowed(url), false, String(url));
  assert.equal(V.externalUrl('https://github.com/synk/repo'), 'https://github.com/synk/repo');
  assert.equal(V.externalUrl('https://huggingface.co/openai/whisper-large-v3'), 'https://huggingface.co/openai/whisper-large-v3');
  assert.equal(V.externalUrl('http://localhost:3000/'), 'http://localhost:3000/');
  for (const url of ['javascript:alert(1)', 'file:///C:/Windows/system32/calc.exe', 'ms-settings:privacy', 'workflow-board-ui://app/', 'https://user:pw@github.com/', 'data:text/html,x', 'https://' + 'a'.repeat(2100) + '.com', '', null]) {
    assert.equal(V.externalUrl(url), null, String(url).slice(0, 60));
  }
});

/* ── 자리의 생명주기: 가짜 Electron ── */
function fakeElectron() {
  const handlers = new Map(), removed = [];
  const ipcMain = { handle: (channel, fn) => { if (handlers.has(channel)) throw new Error('twice ' + channel); handlers.set(channel, fn); }, removeHandler: channel => { removed.push(channel); handlers.delete(channel); } };
  const ses = new EventEmitter();
  ses.handled = [];
  ses.protocol = { handle: (scheme, fn) => ses.handled.push([scheme, fn]) };
  ses.webRequest = { onBeforeRequest: fn => { ses.before = fn; } };
  ses.setPermissionRequestHandler = fn => { ses.permission = fn; };
  ses.setPermissionCheckHandler = fn => { ses.check = fn; };
  const partitions = [];
  const session = { fromPartition: name => { partitions.push(name); return ses; } };
  const surfaces = [], placed = [];
  const viewHost = {
    createSurface(options) {
      const contents = new EventEmitter();
      contents.url = '';
      contents.mainFrame = { get url() { return contents.url; } };
      contents.isDestroyed = () => surface.destroyed;
      contents.getURL = () => contents.url;
      contents.setWindowOpenHandler = fn => { contents.openHandler = fn; };
      const life = new EventEmitter();
      const surface = {
        options, webContents: contents, destroyed: false, loads: [],
        isDestroyed: () => surface.destroyed,
        destroy() { if (surface.destroyed) return; surface.destroyed = true; life.emit('closed'); },
        once: (name, fn) => { life.once(name, fn); return surface; },
        loadURL(url) { surface.loads.push(url); return Promise.resolve(); },
        finish(url = V.ENTRY) { contents.url = url; contents.emit('did-finish-load'); },
      };
      surfaces.push(surface);
      return surface;
    },
    place(value) { placed.push(value); return { ok: true }; },
  };
  return { ipcMain, handlers, removed, session, ses, partitions, viewHost, surfaces, placed };
}
function fakeService(allowed = new Set([OWNER])) {
  const calls = [];
  return {
    calls, repoRoot: path.resolve('C:/repo'),
    status: account => (allowed.has(account?.synk_user_id) ? { ok: true, available: true, ready: true, summary: null, scannedAt: null } : { ok: true, available: false }),
    getSnapshot: async account => { calls.push(['snapshot', account.synk_user_id]); return { ok: true, snapshot: { version: 1 } }; },
    rescan: async account => { calls.push(['rescan', account.synk_user_id]); return { ok: true, snapshot: { version: 1, again: true } }; },
    openFolder: async (account, id) => { calls.push(['open', account.synk_user_id, id]); return { ok: true }; },
    reset: () => { calls.push(['reset']); },
  };
}
function door(t, { account = who(OWNER), allowed } = {}) {
  const e = fakeElectron(), svc = fakeService(allowed), outside = [];
  let current = account, clock = 10000;
  const d = V.createWorkflowBoardDoor({ ipcMain: e.ipcMain, session: e.session, viewHost: e.viewHost, preload: path.resolve('C:/app/src/workflow-board-preload.cjs'), service: svc, getAccount: () => current, openExternal: url => { outside.push(url); }, now: () => clock, packaged: true });
  t.after(() => d.dispose());
  const viewEvent = (surface = e.surfaces.at(-1)) => ({ sender: surface.webContents, senderFrame: surface.webContents.mainFrame });
  return { e, d, svc, outside, viewEvent, setAccount: a => { current = a; }, tick: ms => { clock += ms; } };
}

test('the view is made only for an allowed account and shows only after the board loaded under the band', async t => {
  const refused = door(t, { account: who(STRANGER) });
  assert.deepEqual(refused.d.place(who(STRANGER), { shown: true, top: 96 }), { ok: false, code: 'FORBIDDEN', open: false, shown: false, ready: false });
  assert.equal(refused.e.surfaces.length, 0, 'no view for a stranger');
  assert.deepEqual(refused.d.place(null, { shown: true, top: 96 }).code, 'FORBIDDEN');
  assert.deepEqual(refused.d.place(who(OWNER), { shown: true, top: 96, x: 1 }), { ok: false, code: 'INVALID_INPUT' });

  const { e, d } = door(t);
  const answer = d.place(who(OWNER), { shown: true, top: 96 });
  assert.deepEqual(answer, { ok: true, open: true, shown: true, ready: false });
  assert.equal(e.surfaces.length, 1);
  const s = e.surfaces[0];
  assert.deepEqual(s.loads, ['workflow-board-ui://app/']);
  const prefs = s.options.webPreferences;
  assert.equal(prefs.partition, 'persist:workflow-board');
  assert.equal(prefs.preload, path.resolve('C:/app/src/workflow-board-preload.cjs'));
  for (const [key, value] of Object.entries({ sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: false, nodeIntegrationInWorker: false, webviewTag: false, spellcheck: false, devTools: false })) assert.equal(prefs[key], value, key);
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 96 }, 'hidden until loaded');
  s.finish();
  assert.deepEqual(e.placed.at(-1), { visible: true, top: 96 });
  assert.deepEqual(d.state(), { open: true, shown: true, ready: true });
  // 다른 프로그램으로 가면 숨기만 하고 자리는 둔다(돌아오면 다시 스캔하지 않는다)
  d.place(who(OWNER), { shown: false, top: 0 });
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 0 });
  assert.equal(s.destroyed, false);
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.equal(e.surfaces.length, 1, 'the same view comes back');
  assert.deepEqual(e.placed.at(-1), { visible: true, top: 104 });
  // 머리 줄 높이를 받기 전({shown:true, top:0})에는 보이지 않는다
  d.place(who(OWNER), { shown: true, top: 0 });
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 0 });
  // 다른 문서로 옮겨 간 채 끝난 싣기는 준비로 치지 않는다
  s.webContents.emit('did-start-loading');
  s.finish('https://example.com/');
  d.place(who(OWNER), { shown: true, top: 96 });
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 96 });
});

test('the session is isolated: one handler for the scheme, only board requests, no permissions, no downloads, no navigation, links go to the browser', async t => {
  const { e, d, outside, tick } = door(t);
  d.place(who(OWNER), { shown: true, top: 96 });
  assert.deepEqual(e.partitions, ['persist:workflow-board']);
  assert.deepEqual(e.ses.handled.map(([scheme]) => scheme), ['workflow-board-ui']);
  let verdict = null;
  e.ses.before({ url: 'workflow-board-ui://app/style.css' }, v => { verdict = v; });
  assert.deepEqual(verdict, { cancel: false });
  e.ses.before({ url: 'https://github.com/' }, v => { verdict = v; });
  assert.deepEqual(verdict, { cancel: true });
  let granted = null;
  e.ses.permission({}, 'media', v => { granted = v; });
  assert.equal(granted, false);
  assert.equal(e.ses.check({}, 'clipboard-read'), false);
  const download = { prevented: false, preventDefault() { this.prevented = true; } };
  e.ses.emit('will-download', download);
  assert.equal(download.prevented, true);
  const contents = e.surfaces[0].webContents;
  for (const name of ['will-navigate', 'will-redirect', 'will-attach-webview']) {
    const event = { prevented: false, preventDefault() { this.prevented = true; } };
    contents.emit(name, event);
    assert.equal(event.prevented, true, name);
  }
  const sub = { isMainFrame: false, prevented: false, preventDefault() { this.prevented = true; } };
  contents.emit('will-frame-navigate', sub);
  assert.equal(sub.prevented, true);
  assert.deepEqual(contents.openHandler({ url: 'https://github.com/synk/repo' }), { action: 'deny' });
  assert.deepEqual(outside, ['https://github.com/synk/repo']);
  assert.deepEqual(contents.openHandler({ url: 'https://huggingface.co/x' }), { action: 'deny' });
  assert.equal(outside.length, 1, 'a burst of links opens one browser tab');
  tick(1000);
  assert.deepEqual(contents.openHandler({ url: 'file:///C:/Windows/system32/calc.exe' }), { action: 'deny' });
  assert.deepEqual(contents.openHandler({ url: 'javascript:alert(1)' }), { action: 'deny' });
  assert.deepEqual(contents.openHandler(), { action: 'deny' });
  assert.equal(outside.length, 1, 'no other kind of link leaves');
  // 자리를 닫았다 다시 열어도 처리기는 한 번만 단다
  d.accountChanged(who(SECOND));
  d.accountChanged(who(OWNER));
  d.place(who(OWNER), { shown: true, top: 96 });
  assert.equal(e.ses.handled.length, 1);
});

test('the three board calls check the sender and the signed-in account before reaching the service', async t => {
  const { e, d, svc, viewEvent, setAccount } = door(t);
  assert.deepEqual([...e.handlers.keys()].sort(), ['synk:workflow-board:open-folder', 'synk:workflow-board:rescan', 'synk:workflow-board:snapshot']);
  assert.deepEqual(Object.values(V.CHANNEL).sort(), Object.values(PRELOAD_CHANNEL).sort(), 'the preload uses the same channels');
  const snap = e.handlers.get(V.CHANNEL.snapshot), rescan = e.handlers.get(V.CHANNEL.rescan), open = e.handlers.get(V.CHANNEL.openFolder);
  assert.deepEqual(await snap({ sender: {}, senderFrame: {} }), { ok: false, code: 'INVALID_SENDER' }, 'no view yet');
  d.place(who(OWNER), { shown: true, top: 96 });
  e.surfaces[0].finish();
  assert.deepEqual(await snap({ sender: {}, senderFrame: e.surfaces[0].webContents.mainFrame }), { ok: false, code: 'INVALID_SENDER' });
  assert.deepEqual(await snap(viewEvent()), { ok: true, snapshot: { version: 1 } });
  assert.deepEqual(await rescan(viewEvent()), { ok: true, snapshot: { version: 1, again: true } });
  assert.deepEqual(await open(viewEvent(), 'gh-a'), { ok: true });
  await open(viewEvent(), 'x'.repeat(600));
  await open(viewEvent(), { id: 'gh-a' });
  assert.deepEqual(svc.calls.filter(c => c[0] !== 'reset'), [['snapshot', OWNER], ['rescan', OWNER], ['open', OWNER, 'gh-a'], ['open', OWNER, 'x'.repeat(ID_MAX)], ['open', OWNER, '']]);
  setAccount(null);
  assert.deepEqual(await snap(viewEvent()), { ok: false, code: 'SIGN_IN_REQUIRED' });
  setAccount(who(SECOND));
  assert.deepEqual(await open(viewEvent(), 'gh-a'), { ok: false, code: 'AUTH_CHANGED' }, 'another account cannot use the owner view');
  setAccount(who(OWNER));
  svc.getSnapshot = async () => { throw new Error('boom'); };
  assert.deepEqual(await snap(viewEvent()), { ok: false, code: 'FAILED' });
});

test('signing out or switching accounts closes the view and drops the cache; the same account keeps it; a new window and quitting close it', t => {
  const { e, d, svc } = door(t);
  d.accountChanged(who(OWNER));
  d.place(who(OWNER), { shown: true, top: 96 });
  e.surfaces[0].finish();
  const before = svc.calls.filter(c => c[0] === 'reset').length;
  d.accountChanged(who(OWNER));
  assert.equal(e.surfaces[0].destroyed, false, 'a token refresh of the same account keeps the view');
  assert.equal(svc.calls.filter(c => c[0] === 'reset').length, before);
  d.accountChanged(null);
  assert.equal(e.surfaces[0].destroyed, true, 'signed out');
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 96 });
  assert.equal(svc.calls.filter(c => c[0] === 'reset').length, before + 1, 'the cache is dropped');
  assert.deepEqual(d.state(), { open: false, shown: false, ready: false });
  d.accountChanged(who(OWNER));
  d.place(who(OWNER), { shown: true, top: 96 });
  assert.equal(e.surfaces.length, 2);
  d.accountChanged(who(SECOND));
  assert.equal(e.surfaces[1].destroyed, true, 'another account');
  // 다른 계정이 자리를 알리면 앞 계정의 자리는 닫고, 그 계정이 볼 수 없으면 새로 만들지 않는다
  d.accountChanged(who(OWNER));
  d.place(who(OWNER), { shown: true, top: 96 });
  assert.equal(d.place(who(SECOND), { shown: true, top: 96 }).code, 'FORBIDDEN');
  assert.equal(e.surfaces[2].destroyed, true);
  assert.equal(e.surfaces.length, 3);
  d.place(who(OWNER), { shown: true, top: 96 });
  d.windowChanged();
  assert.equal(e.surfaces[3].destroyed, true, 'a new platform window');
  d.place(who(OWNER), { shown: true, top: 96 });
  d.dispose();
  assert.equal(e.surfaces[4].destroyed, true, 'quitting');
  assert.equal(svc.calls.at(-1)[0], 'reset');
});

test('a door made lazily keeps the same account scan through the first token refresh notice, so a folder still opens (GPT 검수 GA4 · Claude 검수 CA1)', async t => {
  for (const madeSignedIn of [true, false]) {
    const { f, board, opened } = service(t, { fixture: { viewers: [OWNER, SECOND] } });
    const e = fakeElectron();
    let current = madeSignedIn ? who(OWNER) : null;
    const d = V.createWorkflowBoardDoor({ ipcMain: e.ipcMain, session: e.session, viewHost: e.viewHost, preload: path.resolve('C:/app/src/workflow-board-preload.cjs'), service: board, getAccount: () => current, packaged: true });
    t.after(() => d.dispose());
    current = who(OWNER);
    // 로그인 → 워크플로우 방 열기(자리를 처음 만든다) → 스캔
    assert.equal(d.place(who(OWNER), { shown: true, top: 96 }).ok, true);
    e.surfaces[0].finish();
    const ev = { sender: e.surfaces[0].webContents, senderFrame: e.surfaces[0].webContents.mainFrame };
    assert.equal((await e.handlers.get(V.CHANNEL.snapshot)(ev)).ok, true);
    // 같은 계정의 첫 토큰 갱신 알림
    d.accountChanged(who(OWNER));
    assert.equal(e.surfaces[0].destroyed, false);
    assert.deepEqual(await e.handlers.get(V.CHANNEL.openFolder)(ev, 'gh-a'), { ok: true }, madeSignedIn ? 'made while signed in' : 'made before the sign-in settled');
    assert.deepEqual(opened, [path.join(f.assets, 'model-a')]);
    // 정말 다른 계정이 되면 그때 버린다
    d.accountChanged(who(SECOND));
    assert.equal(e.surfaces[0].destroyed, true);
    assert.deepEqual(await board.openFolder(who(OWNER), 'gh-a'), { ok: false, code: 'NOT_ALLOWED' });
  }
  // 자리는 만든 때의 로그인 계정에서 시작한다. 자리를 잡기 전에 온 같은 계정의 알림도 캐시를 버리지 않는다
  const early = door(t);
  early.d.accountChanged(who(OWNER));
  assert.equal(early.svc.calls.filter(c => c[0] === 'reset').length, 0);
  early.d.accountChanged(null);
  assert.equal(early.svc.calls.filter(c => c[0] === 'reset').length, 1, 'signing out still drops it');
});

test('a board that failed to load is loaded again the next time its room shows (GPT 검수 GA7 · Claude 검수 CA2)', t => {
  const { e, d } = door(t);
  d.place(who(OWNER), { shown: true, top: 96 });
  const s = e.surfaces[0];
  s.webContents.emit('did-fail-load', {}, -102, 'ERR_CONNECTION_REFUSED', V.ENTRY, true);
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 96 });
  assert.deepEqual(d.state(), { open: true, shown: true, ready: false });
  // 방을 나갔다 다시 들어오면 다시 싣는다
  d.place(who(OWNER), { shown: false, top: 0 });
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.deepEqual(s.loads, [V.ENTRY, V.ENTRY]);
  assert.deepEqual(e.placed.at(-1), { visible: false, top: 104 }, 'hidden until the second load ends');
  s.finish();
  assert.deepEqual(e.placed.at(-1), { visible: true, top: 104 });
  assert.deepEqual(d.state(), { open: true, shown: true, ready: true });
  // 잘 실린 뒤에는 방을 오가도 다시 싣지 않는다
  d.place(who(OWNER), { shown: false, top: 0 });
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.equal(s.loads.length, 2);
  // 하위 프레임의 실패는 문서 실패가 아니다
  s.webContents.emit('did-fail-load', {}, -2, 'FAILED', 'workflow-board-ui://app/x', false);
  assert.deepEqual(e.placed.at(-1), { visible: true, top: 104 });
  d.place(who(OWNER), { shown: false, top: 0 });
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.equal(s.loads.length, 2);
  // 계기판 밖에서 끝난 싣기도 실패로 치고 다음에 다시 싣는다
  s.webContents.emit('did-start-loading');
  s.finish('https://example.com/');
  d.place(who(OWNER), { shown: false, top: 0 });
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.equal(s.loads.length, 3);
  s.finish();
  assert.deepEqual(e.placed.at(-1), { visible: true, top: 104 });
  assert.equal(e.surfaces.length, 1, 'the same view is reused');
});

/* 실제 space-view 자리 위에 올린 계기판 자리. 창은 가짜다 */
function viewContents() {
  const c = new EventEmitter();
  Object.assign(c, {
    url: '', loads: [], destroyed: false,
    isDestroyed() { return this.destroyed; }, isFocused: () => false, focus() {}, getURL() { return this.url; }, setWindowOpenHandler() {},
    loadURL(url) { this.loads.push(url); return Promise.resolve(); },
    close() { if (this.destroyed) return; this.destroyed = true; this.emit('destroyed'); },
  });
  c.mainFrame = { get url() { return c.url; } };
  return c;
}
function hostedDoor(t, { size = [960, 680], zoom = 1.5 } = {}) {
  const views = [];
  class View {
    constructor(options) { this.options = options; this.visible = true; this.bounds = null; this.webContents = viewContents(); views.push(this); }
    setBackgroundColor() {} setVisible(v) { this.visible = v; } getVisible() { return this.visible; } setBounds(b) { this.bounds = b; }
  }
  const win = new EventEmitter();
  Object.assign(win, {
    size, webContents: Object.assign(new EventEmitter(), { getZoomFactor: () => zoom, isDestroyed: () => false, focus() {} }),
    contentView: { addChildView() {}, removeChildView() {} }, isDestroyed: () => false, getContentSize() { return this.size; },
  });
  const e = fakeElectron();
  const d = V.createWorkflowBoardDoor({ WebContentsView: View, session: e.session, ipcMain: e.ipcMain, getWindow: () => win, createSpaceViewHost, preload: path.resolve('C:/app/src/workflow-board-preload.cjs'), service: fakeService(), getAccount: () => who(OWNER), packaged: true });
  t.after(() => d.dispose());
  const loadBoard = () => { const v = views.at(-1); v.webContents.url = V.ENTRY; v.webContents.emit('did-finish-load'); return v; };
  return { d, views, win, loadBoard };
}

test('in a narrow 150% window the board stops above a bottom margin at the window foot; without a bottom it fills down to the foot (GPT 검수 GA5)', t => {
  // 150% 확대한 960 × 680 창(CSS 640 × 453). 화면이 아래 여백을 주면 창은 그 위에서 멈춘다.
  // 그 여백을 쓰던 「다음 일」 줄은 한 목록 판 2에서 걷었지만, 본체의 문은 아래 여백을 그대로 받는다
  const { d, win, loadBoard } = hostedDoor(t);
  d.place(who(OWNER), { shown: true, top: 104, bottom: 72 });
  const v = loadBoard();
  // y = 104 × 1.5 = 156, 아래 여백 72 × 1.5 = 108
  assert.deepEqual(v.bounds, { x: 0, y: 156, width: 960, height: 680 - 156 - 108 });
  assert.equal(v.visible, true);
  const barTop = (680 / 1.5 - 16 - 44) * 1.5;
  assert.ok(v.bounds.y + v.bounds.height <= barTop, `the view ends at ${v.bounds.y + v.bounds.height} above the bar at ${barTop}`);
  // 창 크기가 바뀌어도 지금 여백을 지킨다
  win.size = [900, 600];
  win.emit('resize');
  assert.deepEqual(v.bounds, { x: 0, y: 156, width: 900, height: 600 - 156 - 108 });
  // 넓은 창으로 돌아가 줄이 머리 줄로 올라가면(bottom 없음) 아래 끝까지 채운다
  win.size = [1440, 940];
  d.place(who(OWNER), { shown: true, top: 104 });
  assert.deepEqual(v.bounds, { x: 0, y: 156, width: 1440, height: 940 - 156 });
  // 숨겨도 다시 보일 때 그때의 여백을 쓴다
  d.place(who(OWNER), { shown: false, top: 0 });
  assert.equal(v.visible, false);
  d.place(who(OWNER), { shown: true, top: 104, bottom: 72 });
  assert.deepEqual(v.bounds, { x: 0, y: 156, width: 1440, height: 940 - 156 - 108 });
  assert.equal(v.visible, true);
});

test('the space view host keeps its {visible, top} promise: no bottomInset fills to the foot, an odd inset is 0 or capped at 160', () => {
  const make = bottomInset => {
    let view = null;
    class View { constructor() { this.webContents = viewContents(); view = this; } setBackgroundColor() {} setVisible(v) { this.visible = v; } getVisible() { return this.visible; } setBounds(b) { this.bounds = b; } }
    const win = Object.assign(new EventEmitter(), { webContents: Object.assign(new EventEmitter(), { getZoomFactor: () => 1, isDestroyed: () => false, focus() {} }), contentView: { addChildView() {}, removeChildView() {} }, isDestroyed: () => false, getContentSize: () => [800, 600] });
    const host = createSpaceViewHost({ WebContentsView: View, getWindow: () => win, ...(bottomInset ? { bottomInset } : {}) });
    host.createSurface({});
    assert.deepEqual(host.place({ visible: true, top: 56, bottom: 72 }), { ok: false, code: 'INVALID_INPUT' }, 'place still takes exactly {visible, top}');
    host.place({ visible: true, top: 56 });
    return view.bounds.height;
  };
  assert.equal(make(null), 544, 'PULSE, Workspace and the backup room fill to the foot as before');
  assert.equal(make(() => 72), 472);
  assert.equal(make(() => 999), 384, 'capped at 160');
  for (const odd of [() => NaN, () => -5, () => '72', () => { throw new Error('x'); }]) assert.equal(make(odd), 544);
});

/* ── 계기판 preload ── */
function preload() {
  const invoked = [], exposed = [];
  let answer = { ok: true, snapshot: { version: 1 } };
  const ipcRenderer = { invoke: (channel, ...args) => { invoked.push([channel, ...args]); return typeof answer === 'function' ? answer() : Promise.resolve(answer); } };
  const api = installWorkflowBoardPreload({ ipcRenderer, contextBridge: { exposeInMainWorld: (name, value) => exposed.push([name, value]) } });
  return { api, invoked, exposed, answer: v => { answer = v; } };
}
test('the preload exposes exactly synkDesktop.workflowBoard with getSnapshot, rescan and openFolder, frozen', () => {
  const { api, exposed } = preload();
  assert.equal(exposed.length, 1);
  assert.equal(exposed[0][0], 'synkDesktop');
  assert.equal(exposed[0][1], api);
  assert.deepEqual(Object.keys(api), ['workflowBoard']);
  assert.deepEqual(Object.keys(api.workflowBoard).sort(), ['getSnapshot', 'openFolder', 'rescan']);
  assert.ok(Object.isFrozen(api) && Object.isFrozen(api.workflowBoard));
  assert.equal(installWorkflowBoardPreload({ ipcRenderer: {}, contextBridge: { exposeInMainWorld() { throw new Error('no'); } } }), null);
});

test('the preload hands the board the bare snapshot, turns a refusal into a readable error and folder answers into {ok, error}', async () => {
  const p = preload();
  assert.deepEqual(await p.api.workflowBoard.getSnapshot(), { version: 1 });
  assert.deepEqual(p.invoked.at(-1), ['synk:workflow-board:snapshot']);
  p.answer({ ok: true, snapshot: { version: 1, again: true } });
  assert.deepEqual(await p.api.workflowBoard.rescan(), { version: 1, again: true });
  assert.deepEqual(p.invoked.at(-1), ['synk:workflow-board:rescan']);
  p.answer({ ok: false, code: 'FORBIDDEN' });
  await assert.rejects(p.api.workflowBoard.getSnapshot(), { message: SCAN_TEXT.FORBIDDEN });
  p.answer({ ok: false, code: 'SCAN_TIMEOUT' });
  await assert.rejects(p.api.workflowBoard.rescan(), { message: SCAN_TEXT.SCAN_TIMEOUT });
  p.answer({ ok: false, code: 'SOMETHING_NEW' });
  await assert.rejects(p.api.workflowBoard.rescan(), { message: SCAN_TEXT.SCAN_FAILED });
  p.answer({ ok: true, snapshot: null });
  await assert.rejects(p.api.workflowBoard.getSnapshot(), { message: SCAN_TEXT.SCAN_FAILED });
  p.answer({ ok: true });
  assert.deepEqual(await p.api.workflowBoard.openFolder('gh-a'), { ok: true });
  assert.deepEqual(p.invoked.at(-1), ['synk:workflow-board:open-folder', 'gh-a']);
  await p.api.workflowBoard.openFolder('y'.repeat(600));
  assert.equal(p.invoked.at(-1)[1].length, ID_MAX, 'the preload cuts at the same limit as main');
  assert.equal(PRELOAD_ID_MAX, ID_MAX);
  await p.api.workflowBoard.openFolder({ path: 'C:\\' });
  assert.deepEqual(p.invoked.at(-1), ['synk:workflow-board:open-folder', '']);
  p.answer({ ok: false, code: 'NOT_ALLOWED' });
  assert.deepEqual(await p.api.workflowBoard.openFolder('x'), { ok: false, error: FOLDER_TEXT.NOT_ALLOWED });
  p.answer(() => Promise.reject(new Error('ipc gone')));
  assert.deepEqual(await p.api.workflowBoard.openFolder('x'), { ok: false, error: FOLDER_TEXT.OPEN_FAILED });
  for (const text of [...Object.values(SCAN_TEXT), ...Object.values(FOLDER_TEXT)]) assert.doesNotMatch(text, BANNED, text);
});

/* ── 방의 글 ── */
test('workflowBoardView shows the room only for an available answer, with no middle dot or dash in its words', async () => {
  const { workflowBoardView, WORKFLOW_BOARD_NAME } = await import('../renderer/workflow-board-model.mjs');
  assert.equal(WORKFLOW_BOARD_NAME, '워크플로우');
  for (const result of [null, undefined, {}, { ok: true, available: false }, { ok: false, available: true }, { ok: false, code: 'SIGN_IN_REQUIRED' }, 'x']) assert.deepEqual(workflowBoardView(result), { visible: false });
  const fresh = workflowBoardView({ ok: true, available: true, ready: true, summary: null, scannedAt: null });
  assert.equal(fresh.visible, true);
  assert.equal(fresh.ready, true);
  assert.deepEqual(fresh.rows, []);
  assert.equal(fresh.when, '');
  assert.equal(fresh.scope, '');
  assert.ok(fresh.say && fresh.then);
  const scanned = workflowBoardView({ ok: true, available: true, ready: true, summary: { totalWorkflows: 42, activeWorkflows: 30 }, scannedAt: '2026-12-02T03:00:00.000Z' });
  assert.match(scanned.when, /^마지막 스캔 12월 2일 \d{2}:\d{2}$/);
  assert.equal(scanned.scope, '워크플로우 42개, 지금 도는 것 30개');
  const odd = workflowBoardView({ ok: true, available: true, summary: { totalWorkflows: -1, activeWorkflows: 'many' }, scannedAt: 'not a date' });
  assert.equal(odd.ready, false);
  assert.equal(odd.scope, '');
  assert.equal(odd.when, '');
  for (const v of [fresh, scanned, odd]) for (const text of [v.say, v.then, v.when, v.scope]) assert.doesNotMatch(text, BANNED, text);
});

/* ── 솔리오 얼굴: 오브제와 자리 알림 ── */
function fakeView() {
  const view = {
    scenes: [], top: 104, bottom: 0,
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    workflowBoardTop: () => view.top,
    workflowBoardBottom: () => view.bottom,
    last: () => view.scenes.at(-1),
  };
  return view;
}
async function settle(n = 15) { for (let i = 0; i < n; i++) { await new Promise(setImmediate); if (i % 3 === 2) await new Promise(resolve => setTimeout(resolve, 2)); } }
async function face(t, answer = { ok: true, available: true, ready: true, summary: null, scannedAt: null }, { placeAnswer = () => ({ ok: true }) } = {}) {
  const { createOrbFaceController, ORB_RETURNING_KEY } = await import('../renderer/orb-face.mjs');
  const view = fakeView(), placed = [];
  const store = new Map([[ORB_RETURNING_KEY, '1']]);
  const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const workflowBoard = { snapshot: async () => answer, place: async p => { placed.push(p); return placeAnswer(p); } };
  const ok = () => ({ ok: true });
  const options = {
    initialState: { status: 'restoring' }, workflowBoard,
    onSignIn: ok, onSignUp: ok, onCancelSignIn: ok, onRetry: ok, onSwitchAccount: ok, onEnterDefault: ok, onSelectWorkspace: ok, onRetryWorkspace: ok, onInvite: ok, onCancelInvite: ok, onOpenLegacy: ok, onSignOut: ok,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }),
  };
  const env = { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const f = createOrbFaceController({ view, options, env });
  t.after(() => f.dispose());
  await settle();
  f.setState({ status: 'signed-in', accountKey: OWNER, generation: 1 });
  await settle(25);
  return { f, view, placed };
}

test('the 워크플로우 object stands after 사무실 for an allowed account, and the board is placed under the band only while its room is on screen', async t => {
  const { f, view, placed } = await face(t);
  const programs = view.last().room.programs.map(p => p.key);
  assert.deepEqual(programs, ['subs', 'workflows']);
  assert.equal(view.last().room.programs.at(-1).label, '워크플로우');
  assert.ok(placed.every(p => p.shown === false), 'nothing shows on the first screen');
  assert.equal(f.handle('prog', 'workflows'), true);
  await settle();
  assert.equal(view.last().room.prog, 'workflows');
  assert.equal(view.last().room.workflows.visible, true);
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  // 창 크기가 바뀌어 머리 줄 높이가 달라지면 다시 잰다
  view.top = 118;
  assert.equal(f.handle('workflow-board-place'), true);
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 118 });
  // 펼침을 열면 곧바로 숨긴다. 오브제 줄은 12-01부터 서지 않고, 방은 「SOLIO ⌄」 펼침의 방 목록에서 간다. 워크플로우도 그 목록에 있다
  f.handle('open-switch');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  // 12-07 점검실 | 사무실: 워크플로우는 점검실 축의 하위 탭(협업 흐름)이고, 펼침의 그 자리가 지금 자리다. 사무실 하위 탭에는 섞이지 않는다(설계 0절 P1-4).
  // 12-13 메뉴 정리 1단계부터 그 자리의 이름은 「오늘」이다(솔리오_메뉴정리_구현설계_20261213.md 3-1절)
  assert.deepEqual(view.last().fan.rooms.find(r => r.key === 'oneclick'), { key: 'oneclick', go: 'oneclick', label: '오늘', desc: view.last().fan.rooms.find(r => r.key === 'oneclick').desc, current: true });
  assert.ok(view.last().room.checkupSubnav.items.some(i => i.key === 'workflows' && i.label === '협업 흐름'));
  assert.equal(view.last().room.checkupSubnav.on, 'workflows');
  assert.ok(!view.last().room.officeSubnav.items.some(i => i.key === 'workflows'), '협업 흐름은 사무실 하위 탭에 없다');
  f.handle('close-switch');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 118 });
  // 방 목록에서 다른 방으로 갔다가 워크플로우를 고르면 다시 연다
  f.handle('room-go', 'subs');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  assert.equal(f.handle('room-go', 'workflows'), true);
  await settle();
  assert.equal(view.last().room.prog, 'workflows');
  assert.deepEqual(placed.at(-1), { shown: true, top: 118 });
  // 다른 프로그램으로 가면 숨긴다
  f.handle('prog', 'subs');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  f.handle('prog', 'workflows');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 118 });
  // 머리 줄 높이를 모르면 띄우지 않는다
  view.top = null;
  f.handle('workflow-board-place');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  view.top = 118;
  f.handle('workflow-board-place');
  await settle();
  // 로그아웃하면 숨긴다
  f.setState({ status: 'signed-out', generation: 2 });
  await settle(25);
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
});

test('an account the main side refuses gets no 워크플로우 object and the board is never shown', async t => {
  const { f, view, placed } = await face(t, { ok: true, available: false });
  assert.ok(!(view.last().room?.programs || []).some(p => p.key === 'workflows'));
  assert.equal(f.handle('prog', 'workflows'), false);
  await settle();
  assert.ok(placed.every(p => p.shown === false));
});

/* ── 솔리오 얼굴: 계기판 자리를 재는 실제 함수 ── */
test('the real workflowBoardBounds of orb-face-view.mjs reads the band and the 다음 일 bar from their boxes (Claude 검수 CA3 · GPT 검수 GA5)', async () => {
  const { workflowBoardBounds } = await import('../renderer/orb-face-view.mjs');
  const box = (top, height, hidden = false) => ({ hidden, getBoundingClientRect: () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top }) });
  const room = { hidden: false };
  // 넓은 창: 작은 구와 이름(.here)이 24~72, 오브제 줄(.rail)은 12-01부터 서지 않는다, 「다음 일」 줄은 머리 줄 오른쪽 24~68
  const wide = workflowBoardBounds({ room, band: [box(24, 48), box(0, 30, true)], bar: box(24, 44), height: 720 });
  assert.deepEqual(wide, { top: 84, bottom: 0 });
  assert.ok(wide.top > 0 && wide.top <= 160);
  // 150% 확대한 960 × 680 창(CSS 640 × 453): 「다음 일」 줄이 창 아래 16px에 선다(393~437)
  const narrow = workflowBoardBounds({ room, band: [box(20, 44)], bar: box(453 - 16 - 44, 44), height: 453 });
  assert.deepEqual(narrow, { top: 76, bottom: 72 });
  assert.ok(453 - narrow.bottom < 393, 'the board ends above the bar');
  // 「다음 일」 줄이 없으면 아래 끝까지
  assert.deepEqual(workflowBoardBounds({ room, band: [box(20, 44)], bar: box(393, 44, true), height: 453 }), { top: 76, bottom: 0 });
  assert.deepEqual(workflowBoardBounds({ room, band: [box(20, 44)], bar: null, height: 453 }), { top: 76, bottom: 0 });
  // 머리 줄보다 조금 아래까지 내려온 머리 줄의 「다음 일」 줄은 머리 줄로 쳐서 자리를 그 아래로 내린다
  assert.deepEqual(workflowBoardBounds({ room, band: [box(10, 20)], bar: box(38, 44), height: 720 }), { top: 94, bottom: 0 });
  // 높이는 76~160, 아래 여백은 0~160이다
  assert.equal(workflowBoardBounds({ room, band: [box(0, 400)], height: 720 }).top, 160);
  assert.equal(workflowBoardBounds({ room, band: [box(0, 10)], height: 720 }).top, 76);
  assert.equal(workflowBoardBounds({ room, band: [box(20, 44)], bar: box(200, 44), height: 900 }).bottom, 160);
  // 방이 가려졌거나 머리 줄을 잴 수 없으면 null
  assert.equal(workflowBoardBounds({ room: { hidden: true }, band: [box(20, 44)], height: 453 }), null);
  assert.equal(workflowBoardBounds({ room, band: [box(0, 0), null, { hidden: false, getBoundingClientRect() { throw new Error('gone'); } }, { hidden: false, getBoundingClientRect: () => ({ top: NaN, bottom: NaN, height: 10 }) }], height: 453 }), null);
  assert.equal(workflowBoardBounds(), null);
});

test('in a narrow window the face sends the 다음 일 bar height as bottom, and drops it when the bar is back in the band (GPT 검수 GA5)', async t => {
  const { f, view, placed } = await face(t);
  view.bottom = 72;
  f.handle('prog', 'workflows');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104, bottom: 72 });
  view.bottom = 0;
  f.handle('workflow-board-place');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 }, 'no bottom key when nothing sits at the foot');
  view.bottom = 999;
  f.handle('workflow-board-place');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104, bottom: 160 });
  view.bottom = NaN;
  f.handle('workflow-board-place');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  view.bottom = 72;
  f.handle('prog', 'subs');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 }, 'a hidden board sends no bottom');
});

test('a placement main did not take (SIGN_IN_REQUIRED during a token refresh, or a dropped call) is sent again once sign-in is back, entering the room and leaving it (GPT 검수 GA3)', async t => {
  let answer = () => ({ ok: true });
  const { f, placed } = await face(t, undefined, { placeAnswer: p => answer(p) });
  // 방에 들어가는 자리를 본체가 토큰 갱신 중이라 받지 않았다
  answer = () => ({ ok: false, code: 'SIGN_IN_REQUIRED' });
  f.handle('prog', 'workflows');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  let before = placed.length;
  answer = () => ({ ok: true });
  f.setState({ status: 'signed-in', accountKey: OWNER, generation: 2 });
  await settle(25);
  assert.ok(placed.length > before, 'the room placement is sent again');
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  // 받은 뒤에는 같은 자리를 다시 보내지 않는다
  before = placed.length;
  f.handle('workflow-board-place');
  await settle();
  assert.equal(placed.length, before);
  // 다른 방으로 가는 {shown:false}를 받지 않았으면 인증이 돌아온 뒤 다시 보낸다. 안 그러면 계기판이 다른 방을 덮은 채 남는다
  answer = () => ({ ok: false, code: 'SIGN_IN_REQUIRED' });
  f.handle('prog', 'subs');
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  before = placed.length;
  answer = () => ({ ok: true });
  f.setState({ status: 'signed-in', accountKey: OWNER, generation: 3 });
  await settle(25);
  assert.ok(placed.length > before, 'the hiding placement is sent again');
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  // 끊긴 부름(거절된 약속)도 같다
  answer = () => { throw new Error('ipc gone'); };
  f.handle('prog', 'workflows');
  await settle();
  before = placed.length;
  answer = () => ({ ok: true });
  f.handle('workflow-board-place');
  await settle();
  assert.equal(placed.length, before + 1);
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
});

/* ── 연결: 본체 · preload · 런처 · 화면 ── */
test('main registers the scheme, makes the service lazily for the platform client and wires status, place, account changes and quitting', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /\{scheme:'workflow-board-ui',privileges:\{standard:true,secure:true\}\}/);
  assert.match(main, /function workflowBoard\(\)\{if\(runtime\.clientId!=='platform'\|\|smoke\)return null;/);
  // 서명된 설치 앱은 SYNK_WORKFLOW_BOARD_ROOT를 읽지 않는다(Claude 검수 CA4)
  assert.match(main, /workflowBoardService=createWorkflowBoard\(\{packaged,/);
  assert.match(main, /'synk:workflow-board-status':\(\)=>workflowBoardCall\(/);
  assert.match(main, /'synk:workflow-board-place':input=>workflowBoardCall\(/);
  assert.match(main, /function applyHandWiredAuth\(state,\{accountData\}\)\{\r?\n[^\n]*pcProfileWarm\(\);workflowBoardSweep\(\);/);
  assert.match(main, /function workflowBoardSweep\(\)\{try\{workflowBoardDoorService\?\.accountChanged\(officeAccountOf\(accountStatus\(\)\)\);\}catch\{\}\}/);
  assert.match(main, /step\('workflow-board',3,workflowBoardDoorService,service=>\{workflowBoardDoorService=null;return service\.dispose\(\);\}\)/);
  assert.match(main, /if\(isPlatform\)workflowBoardDoorService\?\.windowChanged\(\);/);
  assert.match(main, /preload:path\.join\(__dirname,'workflow-board-preload\.cjs'\)/);
  const preloadSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  assert.match(preloadSrc, /workflowBoard:Object\.freeze\(\{\r?\n\s*snapshot:\(\)=>ipcRenderer\.invoke\('synk:workflow-board-status'\),/);
  assert.match(preloadSrc, /ipcRenderer\.invoke\('synk:workflow-board-place',input\.bottom>0\?\{shown:input\.shown,top:input\.top,bottom:input\.bottom\}:\{shown:input\.shown,top:input\.top\}\)/);
  assert.match(preloadSrc, /\(input\.bottom===undefined\|\|\(typeof input\.bottom==='number'&&Number\.isFinite\(input\.bottom\)&&input\.bottom>=0&&input\.bottom<=160\)\)/);
  const launcher = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'launcher.mjs'), 'utf8');
  assert.match(launcher, /workflowBoard:bridge\?\.workflowBoard\|\|null/);
  const viewSrc = require('./fixtures/orb-face-source.mjs').readFileSync(path.join(__dirname, '..', 'renderer', 'orb-face-view.mjs'), 'utf8');
  assert.match(viewSrc, /data-orb-prog="workflows" aria-current="false" style="--k:5"/);
  assert.match(viewSrc, /data-room="solio-workflows" hidden/);
  assert.match(viewSrc, /workflowBoardTop,\r?\n\s*workflowBoardBottom,/);
  // 실제 화면 함수는 머리 줄(.here · .rail)과 창 높이를 잰다(Claude 검수 CA3). 창 아래에 서던 「다음 일」 줄은 한 목록 판 2에서 걷었다
  assert.match(viewSrc, /const boardBounds = \(\) => workflowBoardBounds\(\{ room: app\.workflows, band: \[app\.here, app\.seg, app\.rail, subnavEl\], height: win\.innerHeight \}\);/);
  assert.match(viewSrc, /placeHelper\(board\.at\); if \(app\.workflows && !app\.workflows\.hidden\) onAction\('workflow-board-place'\);/, 'a resize measures the board again');
  assert.doesNotMatch(viewSrc, /placeTodoBar|todoBar/, 'the 다음 일 bar is gone');
});
