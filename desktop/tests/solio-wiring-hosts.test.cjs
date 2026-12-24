'use strict';
// 솔리오 9개 백엔드의 본체 배선(Step 3): 여섯 호스트 서비스, 사무실 기능 둘, preload 다리의 인자 검사, main의 채널 줄.
// 실제 사용자 폴더, OS 금고, 공급자, 고르기 창, PowerShell은 쓰지 않는다. 모두 임시 폴더와 가짜 값이다.
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const {createDesktopSolioExport} = require('../src/solio-export-desktop.cjs');
const {createDesktopPcAudit, SETTINGS} = require('../src/pc-audit-desktop.cjs');
const {createOfficeContextHandoffHost} = require('../src/office-context-handoff-host.cjs');
const marketHost = require('../src/office-feature-market-demand-host.cjs');
const cleanHost = require('../src/office-feature-harness-clean-host.cjs');
const {createOfficeFeatures, createFeatureStore, features, attached} = require('../src/office-features.cjs');

const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호'};
const OTHER = {synk_user_id: 'tester-1234567890', display_name: '시험 계정'};
const plain = v => JSON.parse(JSON.stringify(v));
// 임시 폴더는 파일 끝에서 한꺼번에 지운다. 각 시험의 SQLite 연결을 먼저 닫아야 Windows가 지우게 해 준다
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });
function temp(_t, name = 'solio-wiring-') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), name));
  made.push(dir);
  return dir;
}
function auth(account = YUHO, generation = 1) {
  const state = {value: {signedIn: true, sessionGeneration: generation, account}};
  return {state, get: () => state.value, as(a, g = 1) { state.value = a ? {signedIn: true, sessionGeneration: g, account: a} : {signedIn: false, account: null}; }};
}

/* ── 2. 작업 지침 내보내기 ── */
function exportFixture(t, {dialogResult, onDialog, onWrite, onGather, realWrite, onVerify, fsOf} = {}) {
  const a = auth();
  const folder = path.join(temp(t), '내 프로젝트');
  fs.mkdirSync(folder, {recursive: true});
  const written = [], opened = [], verified = [];
  const window = {isDestroyed: () => false};
  const host = createDesktopSolioExport({userData: temp(t), getAuthState: a.get, getWindow: () => window,
    dialog: {showOpenDialog: async (owner, options) => { assert.equal(owner, window); assert.deepEqual(options.properties, ['openDirectory', 'createDirectory']); onDialog?.(a); return dialogResult ?? {canceled: false, filePaths: [folder]}; }},
    shell: {openPath: async dir => { opened.push(dir); return ''; }},
    getOfficeSnapshot: async account => account.synk_user_id === YUHO.synk_user_id ? {
      departments: [{id: 'plan01', name: '기획부', folder: 'C:\\Users\\yuho\\비밀 폴더\\기획', role: '계획을 세운다. api_key: sk-proj-' + 'a'.repeat(30)},
        {id: 'dev001', name: '개발부', folder: 'C:\\Users\\yuho\\code\\app', tool: 'codex'}],
      tasking: {tasks: [{id: 't1', status: 'running', departmentId: 'dev001', prompt: '로그인 화면 고치기\n자세히'}, {id: 't2', status: 'completed', summary: '결제는 다음 달로 미룬다.'}]},
    } : {departments: []},
    getBizplanSnapshot: async () => (onGather?.(a), {read: {status: 'ok', paragraphs: ['업종: 교육 서비스', '대상 고객: 직장인'].map(text => ({text, level: null}))}}),
    write: async (dir, input, options) => { if (realWrite) await realWrite(dir); onWrite?.(a); written.push({dir, input: plain(input), options}); return {manifest: {files: [{path: 'CLAUDE.md'}, {path: '.claude/rules/solio-business-plan.md'}]}, report: {redactedCount: 1}, recoveryFiles: ['C:\\private\\x']}; },
    verify: async dir => { await onVerify?.(a, dir); verified.push(true); return {ok: true, errors: []}; }, ...(fsOf ? {fs: fsOf(a, folder)} : {})});
  return {a, host, folder, written, opened, verified, window};
}

test('export: the preview has six masked sections for four tools, and nothing but folder names leaves the main process', async t => {
  const {host} = exportFixture(t);
  const view = await host.preview();
  assert.equal(view.ok, true);
  assert.deepEqual(Object.keys(view.targets), ['claude', 'codex', 'cursor', 'windsurf']);
  assert.ok(view.targets.claude.files.includes('CLAUDE.md'));
  assert.ok(view.targets.cursor.files.includes('AGENTS.md'), 'Cursor and Windsurf read AGENTS.md');
  assert.deepEqual(view.sections.map(s => s.key), ['businessPlan', 'departments', 'prohibitions', 'activeTasks', 'recentDecisions', 'folders']);
  assert.ok(view.maskedCount >= 1, 'the secret in a department role is masked');
  const text = JSON.stringify(view);
  assert.doesNotMatch(text, /sk-proj-a{10}/);
  assert.doesNotMatch(text, /C:\\\\Users|비밀 폴더/, 'only folder names, never absolute paths');
  assert.match(view.sections.find(s => s.key === 'businessPlan').text, /교육 서비스/);
  assert.match(view.sections.find(s => s.key === 'activeTasks').text, /로그인 화면 고치기/);
});

test('export: the folder comes from the native chooser, the result is verified, and the last folder opens only for the same login', async t => {
  const f = exportFixture(t);
  const result = await f.host.exportBundle({targets: ['claude'], sections: ['businessPlan', 'folders']});
  assert.deepEqual(result, {ok: true, folderName: '내 프로젝트', files: ['CLAUDE.md', '.claude/rules/solio-business-plan.md', 'export-manifest.json'], verified: true, maskedCount: 1});
  assert.equal(f.written[0].dir, f.folder);
  assert.deepEqual(Object.keys(f.written[0].input), ['businessPlan', 'folders']);
  assert.deepEqual(f.written[0].options, {target: 'claude'});
  assert.doesNotMatch(JSON.stringify(result), /private|C:\\\\/);
  assert.deepEqual(await f.host.openLastFolder(), {ok: true});
  assert.deepEqual(f.opened, [f.folder]);
  f.a.as(OTHER);
  f.host.accountChanged();
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'});
  f.a.as(YUHO);
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'}, 'the remembered folder was cleared');

  assert.deepEqual(await f.host.exportBundle({targets: ['claude', 'cursor']}), {ok: false, code: 'ONE_LAYOUT'});
  assert.deepEqual(await f.host.exportBundle({targets: ['notepad']}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.host.exportBundle({targets: ['codex'], sections: ['passwords']}), {ok: false, code: 'VALUE'});
  const cancelled = exportFixture(t, {dialogResult: {canceled: true, filePaths: []}});
  assert.deepEqual(await cancelled.host.exportBundle({targets: ['codex']}), {ok: false, code: 'CANCELLED'});
  const switched = exportFixture(t, {onDialog: a => a.as(OTHER)});
  assert.deepEqual(await switched.host.exportBundle({targets: ['windsurf']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(switched.written.length, 0, 'nothing is written for an account that changed while choosing');
});

test('export: an account change while gathering or during the write never writes or remembers the old member folder (P0-1)', async t => {
  let gathers = 0;
  const gather = exportFixture(t, {onGather: a => { if (++gathers === 1) a.as(OTHER); }});
  assert.deepEqual(await gather.host.exportBundle({targets: ['claude']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(gather.written.length, 0, 'the files of the old member are not written after the gather');
  const during = exportFixture(t, {onWrite: a => a.as(OTHER)});
  assert.deepEqual(await during.host.exportBundle({targets: ['claude']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(during.verified, [], 'no verification or folder memory after a change during the write');
  during.a.as(YUHO);
  assert.deepEqual(await during.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'});
});

test('export: files written for the old member during an account change are rolled back (R2A-P0-2)', async t => {
  let folderRef;
  const f = exportFixture(t, {realWrite: async dir => {
    folderRef = dir;
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# 이전 회원 지침');
    fs.mkdirSync(path.join(dir, '.claude', 'rules'), {recursive: true});
    fs.writeFileSync(path.join(dir, '.claude', 'rules', 'solio-business-plan.md'), '이전 회원 계획');
    fs.writeFileSync(path.join(dir, 'export-manifest.json'), '{}');
  }, onWrite: a => a.as(OTHER)});
  fs.writeFileSync(path.join(f.folder, 'CLAUDE.md'), '# 원래 손님 글');
  assert.deepEqual(await f.host.exportBundle({targets: ['claude']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(path.join(folderRef, 'CLAUDE.md'), 'utf8'), '# 원래 손님 글', 'the original file is restored');
  assert.equal(fs.existsSync(path.join(folderRef, 'export-manifest.json')), false, 'new files of the old member are removed');
  assert.equal(fs.existsSync(path.join(folderRef, '.claude')), false, 'folders this export created are removed again');
  assert.deepEqual(f.verified, []);
});

test('export: the rollback after an account change only touches files that are still exactly the ones we wrote (3rd P0-2)', async t => {
  const f = exportFixture(t, {realWrite: async dir => {
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# 이전 회원 지침');
    fs.mkdirSync(path.join(dir, 'solio-references'), {recursive: true});
    fs.writeFileSync(path.join(dir, 'solio-references', 'business-plan.md'), '이전 회원 계획');
    fs.writeFileSync(path.join(dir, 'export-manifest.json'), '{}');
  }, onVerify: (a, dir) => {
    // 검증하는 사이 외부 편집기가 새 참고 파일을 만들고, 우리가 쓴 AGENTS.md를 새 파일로 바꿔 저장한다. 그리고 계정이 바뀐다
    fs.writeFileSync(path.join(dir, 'solio-references', 'folders.md'), '편집기가 만든 파일');
    fs.writeFileSync(path.join(dir, 'AGENTS.md.swp'), '# 편집기에서 고친 지침');
    fs.renameSync(path.join(dir, 'AGENTS.md.swp'), path.join(dir, 'AGENTS.md'));
    a.as(OTHER);
  }});
  assert.deepEqual(await f.host.exportBundle({targets: ['cursor']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(path.join(f.folder, 'AGENTS.md'), 'utf8'), '# 편집기에서 고친 지침', 'a file the editor replaced is not deleted');
  assert.equal(fs.readFileSync(path.join(f.folder, 'solio-references', 'folders.md'), 'utf8'), '편집기가 만든 파일', 'a file the editor created is not deleted');
  assert.equal(fs.existsSync(path.join(f.folder, 'solio-references', 'business-plan.md')), false, 'our own untouched file is removed');
  assert.equal(fs.existsSync(path.join(f.folder, 'export-manifest.json')), false);
  // 쓰기 도구가 실패하면 그 도구가 스스로 되돌린다. 실패 중 생긴 남의 파일은 지우지 않는다
  const failing = exportFixture(t, {realWrite: async dir => { fs.writeFileSync(path.join(dir, 'AGENTS.md'), '편집기가 방금 만든 파일'); }, onWrite: a => { a.as(OTHER); throw Object.assign(new Error('x'), {code: 'EIO'}); }});
  assert.deepEqual(await failing.host.exportBundle({targets: ['cursor']}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(path.join(failing.folder, 'AGENTS.md'), 'utf8'), '편집기가 방금 만든 파일');
});

test('export: a folder swapped after verification is not remembered and an account change during the last checks returns AUTH_CHANGED (3rd P1-2, P1-3)', async t => {
  const swapped = exportFixture(t, {onVerify: (_a, dir) => { fs.renameSync(dir, dir + '-old'); fs.mkdirSync(dir); }});
  assert.deepEqual(await swapped.host.exportBundle({targets: ['claude']}), {ok: false, code: 'FOLDER_CHANGED'});
  assert.deepEqual(await swapped.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'}, 'a different folder at the same path is not remembered');

  let armed = false;
  const late = exportFixture(t, {
    realWrite: async dir => { fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# 이전 회원 지침'); },
    onVerify: () => { armed = true; },
    fsOf: (a, folder) => ({...require('node:fs/promises'), lstat: async p => { const out = await require('node:fs/promises').lstat(p); if (armed && p === folder) { armed = false; a.as(OTHER); } return out; }}),
  });
  fs.writeFileSync(path.join(late.folder, 'CLAUDE.md'), '# 원래 손님 글');
  assert.deepEqual(await late.host.exportBundle({targets: ['claude']}), {ok: false, code: 'AUTH_CHANGED'}, 'never ok:true after the login changed');
  assert.equal(fs.readFileSync(path.join(late.folder, 'CLAUDE.md'), 'utf8'), '# 원래 손님 글', 'the old member file is rolled back');
  late.a.as(YUHO);
  assert.deepEqual(await late.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'});
});

test('export: the last folder does not open after it was swapped for a link to somewhere else (R2A-P0-7)', async t => {
  const f = exportFixture(t);
  assert.equal((await f.host.exportBundle({targets: ['claude']})).ok, true);
  const elsewhere = temp(t, 'solio-elsewhere-');
  fs.rmSync(f.folder, {recursive: true});
  try { fs.symlinkSync(elsewhere, f.folder, 'junction'); } catch { t.skip('links are not available'); return; }
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'});
  fs.rmSync(f.folder, {recursive: true, force: true});
  fs.mkdirSync(f.folder);
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'}, 'a different folder at the same path is not the verified one');
  assert.deepEqual(f.opened, []);
});

// Linux(ext4)는 지운 폴더의 번호(ino)를 같은 자리의 새 폴더에 곧바로 다시 준다. 어느 OS에서든 그 상황을 재현하도록
// 편 폴더 자리의 lstat이 늘 같은 dev · ino를 돌려주는 가짜 fs를 쓴다(tampered일 때만 다른 번호)
function inodeReuseFs(folder, state) {
  const real = require('node:fs/promises');
  return {...real, lstat: async p => {
    const st = await real.lstat(p);
    if (p !== folder) return st;
    return {isSymbolicLink: () => st.isSymbolicLink(), isDirectory: () => st.isDirectory(), isFile: () => st.isFile(), dev: 7, ino: state.tampered ? 999 : 42};
  }};
}

test('export: once a folder change is seen, the same path with the same dev/ino never opens again in this login (R2A-P0-7, Linux inode reuse)', async t => {
  const state = {tampered: false};
  const f = exportFixture(t, {fsOf: (_a, folder) => inodeReuseFs(folder, state)});
  assert.equal((await f.host.exportBundle({targets: ['claude']})).ok, true);
  state.tampered = true;
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'});
  state.tampered = false; // 같은 자리에 같은 dev · ino 폴더가 다시 생겼다
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'}, 'a seen change sticks even when dev/ino match again');
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'});
  assert.deepEqual(f.opened, []);
  // 계정이 바뀌면 기억이 비워진다(기존 계약)
  f.a.as(OTHER); f.host.accountChanged(); f.a.as(YUHO);
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'NOT_FOUND'});
});

test('export: a folder deleted and recreated empty with the same dev/ino is caught by the export-manifest stamp on the first open (R2A-P0-7)', async t => {
  const state = {tampered: false};
  const realWrite = async dir => { fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# 지침'); fs.writeFileSync(path.join(dir, 'export-manifest.json'), '{"files":[]}'); };
  // 손대지 않은 폴더는 표지가 그대로라 열린다
  const kept = exportFixture(t, {realWrite, fsOf: (_a, folder) => inodeReuseFs(folder, state)});
  assert.equal((await kept.host.exportBundle({targets: ['claude']})).ok, true);
  assert.deepEqual(await kept.host.openLastFolder(), {ok: true});
  assert.deepEqual(kept.opened, [kept.folder]);

  const f = exportFixture(t, {realWrite, fsOf: (_a, folder) => inodeReuseFs(folder, state)});
  assert.equal((await f.host.exportBundle({targets: ['claude']})).ok, true);
  fs.rmSync(f.folder, {recursive: true, force: true});
  fs.mkdirSync(f.folder);
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'}, 'same dev/ino but the manifest we wrote is gone');
  // 같은 내용의 표지를 다시 놓아도 우리가 쓴 그 파일(장치 · 번호)이 아니고, 이미 바뀐 것을 본 기억은 다시 열리지 않는다
  fs.writeFileSync(path.join(f.folder, 'export-manifest.json'), '{"files":[]}');
  assert.deepEqual(await f.host.openLastFolder(), {ok: false, code: 'FOLDER_CHANGED'});
  assert.deepEqual(f.opened, []);
});

/* ── 3. PC 점검 ── */
test('PC audit: results are cached per login, only fixed ms-settings pages open, and nothing changes OS settings', async t => {
  const a = auth();
  const opened = [];
  let securityRuns = 0;
  const security = {platform: 'win32', checks: [{id: 'firewall', status: 'ok', detail: '켜짐'}], ports: [], portsComplete: true};
  const startup = {platform: 'win32', sources: [], items: []};
  const host = createDesktopPcAudit({getAuthState: a.get, platform: 'win32', now: () => 1000,
    shell: {openExternal: async url => { opened.push(url); }},
    collectSecurity: async options => { securityRuns++; assert.equal(options.platform, 'win32'); return security; },
    collectStartup: async () => startup});
  const before = await host.snapshot();
  assert.deepEqual([before.security, before.startup, before.report], [null, null, null]);
  const ran = await host.run({scope: 'all'});
  assert.equal(ran.ok, true);
  assert.deepEqual(ran.security, security);
  assert.deepEqual(ran.checkedAt, {security: 1000, startup: 1000});
  assert.ok(ran.report, 'both halves make one report');
  assert.equal((await host.run({scope: 'security'})).ok, true);
  assert.equal(securityRuns, 2);
  assert.deepEqual(await host.run({scope: 'registry'}), {ok: false, code: 'VALUE'});

  for (const key of Object.keys(SETTINGS)) assert.deepEqual(await host.openSetting(key), {ok: true});
  assert.ok(opened.every(url => /^ms-settings:[a-z]+$/.test(url)));
  for (const bad of ['regedit', 'ms-settings:network', 'file:///C:/Windows', '__proto__', null]) assert.deepEqual(await host.openSetting(bad), {ok: false, code: 'VALUE'}, String(bad));
  assert.equal(opened.length, Object.keys(SETTINGS).length);
  const mac = createDesktopPcAudit({getAuthState: a.get, platform: 'darwin', shell: {openExternal: async () => assert.fail('no settings page on macOS')}, collectSecurity: async () => security, collectStartup: async () => startup});
  assert.deepEqual(await mac.openSetting('firewall'), {ok: false, code: 'UNSUPPORTED'});

  a.as(OTHER);
  host.accountChanged();
  assert.equal((await host.snapshot()).security, null, 'another member does not see the last results');
  a.as(null);
  assert.deepEqual(await host.run({scope: 'all'}), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

test('PC audit: a result that arrives after the account changed is dropped', async t => {
  const a = auth();
  const host = createDesktopPcAudit({getAuthState: a.get, platform: 'win32', shell: {openExternal: async () => {}},
    collectSecurity: async () => { a.as(OTHER); return {platform: 'win32', checks: [], ports: []}; }, collectStartup: async () => ({platform: 'win32', sources: [], items: []})});
  assert.deepEqual(await host.run({scope: 'security'}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal((await host.snapshot()).security, null);
});

/* ── 5. 책상 정리(문맥 이어받기) ── */
test('handoff: usage crosses 80%, the desk packet is verified, the next session is recorded, and accounts are isolated', async t => {
  const userData = temp(t);
  let clock = Date.UTC(2026, 11, 3);
  const spawned = [];
  const host = createOfficeContextHandoffHost({userData, now: () => clock,
    spawnNext: async ({sessionId, packet}) => { spawned.push(packet); return {sessionId}; }});
  const me = {...YUHO, sessionGeneration: 1};
  host.accountChanged(me);
  const S = '00000001-0000-4000-8000-000000000001';
  const low = await host.observeUsage(me, S, {provider: 'claude', input: 500, contextWindow: 1000});
  assert.deepEqual([low.ok, low.state, low.ratio], [true, 'idle', 0.5]);
  const high = await host.observeUsage(me, S, {provider: 'claude', input: 850, output: 10, contextWindow: 1000});
  assert.deepEqual([high.state, high.ratio], ['threshold_reached', 0.86]);
  assert.equal((await host.snapshot(me)).sessions[S].state, 'threshold_reached');
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: S, provider: 'claude', summary: '결제 화면', changedFiles: ['C:\\Users\\a\\x.js']}), {ok: false, code: 'VALUE'}, 'no absolute paths');
  const done = await host.triggerHandoff(me, {sessionId: S, provider: 'claude', summary: '결제 화면을 고치는 중', nextSteps: ['시험 돌리기'], changedFiles: ['src/pay.js']});
  assert.equal(done.ok, true);
  assert.equal(done.state, 'completed');
  assert.match(done.nextSessionId, /^solio-next-[a-f0-9]{64}-2$/);
  assert.equal(spawned[0].goal, '결제 화면을 고치는 중');
  assert.deepEqual(spawned[0].remainingTasks, ['시험 돌리기']);
  assert.deepEqual(Object.keys(host.map(me)), [S]);

  const other = {...OTHER, sessionGeneration: 1};
  host.accountChanged(other);
  assert.deepEqual(await host.snapshot(me), {ok: false, code: 'ACCOUNT'}, 'the old member is no longer served');
  assert.deepEqual((await host.snapshot(other)).sessions, {});
  assert.deepEqual(host.map(me), {});
  assert.deepEqual(await host.observeUsage(other, S, {input: 1, contextWindow: 0}), {ok: false, code: 'VALUE'});
});

test('handoff: without a spawn adapter the packet is still verified and the session falls back safely', async t => {
  const host = createOfficeContextHandoffHost({userData: temp(t)});
  const me = {...YUHO, sessionGeneration: 1};
  host.accountChanged(me);
  const S = 'session-abcdef';
  await host.observeUsage(me, S, {provider: 'codex', input: 900, contextWindow: 1000});
  const out = await host.triggerHandoff(me, {sessionId: S, provider: 'codex', summary: '정리'});
  assert.deepEqual([out.ok, out.state, out.code], [false, 'failed_fallback', 'NO_SPAWN_ADAPTER']);
  const idle = createOfficeContextHandoffHost({userData: temp(t)});
  idle.accountChanged(me);
  await idle.observeUsage(me, S, {provider: 'codex', input: 100, contextWindow: 1000});
  assert.deepEqual(await idle.triggerHandoff(me, {sessionId: S, provider: 'codex', summary: '정리'}), {ok: false, code: 'NOT_READY', state: 'idle'});
});

test('handoff: an account change during the spawn is reported as AUTH_CHANGED and the old member state is not cached (P0-4)', async t => {
  const me = {...YUHO, sessionGeneration: 1}, other = {...OTHER, sessionGeneration: 1};
  const seen = [];
  let host;
  host = createOfficeContextHandoffHost({userData: temp(t),
    spawnNext: async ({sessionId, account, isCurrent}) => { seen.push(account.synk_user_id); host.accountChanged(other); seen.push(await isCurrent()); return {sessionId}; }});
  host.accountChanged(me);
  const S = 'session-p0-four';
  await host.observeUsage(me, S, {provider: 'claude', input: 900, contextWindow: 1000});
  const before = host.map(me)[S].state;
  assert.equal(before, 'threshold_reached');
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: S, provider: 'claude', summary: '정리'}), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(seen, [YUHO.synk_user_id, false], 'the adapter gets the member login and sees that it is no longer current');
  assert.deepEqual(host.map(other), {}, 'the new member sees nothing of the old member');
  host.accountChanged(me);
  assert.deepEqual(host.map(me), {}, 'the old member cache was dropped, not refreshed after the change');
  // 이미 바뀐 계정으로 오는 부름은 기계를 돌리지 않는다
  host.accountChanged(other);
  assert.deepEqual(await host.observeUsage(me, S, {provider: 'claude', input: 950, contextWindow: 1000}), {ok: false, code: 'ACCOUNT'});
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: S, provider: 'claude', summary: '정리'}), {ok: false, code: 'ACCOUNT'});
});

test('handoff: after logout (no login) the old member machine never runs, even with a stale account in hand (R2A-P0-1)', async t => {
  const me = {...YUHO, sessionGeneration: 1};
  let calls = 0;
  const host = createOfficeContextHandoffHost({userData: temp(t), spawnNext: async ({sessionId}) => { calls++; return {sessionId}; }});
  host.accountChanged(me);
  await host.observeUsage(me, 'session-out', {provider: 'claude', input: 900, contextWindow: 1000});
  host.accountChanged(null);
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: 'session-out', provider: 'claude', summary: '정리'}), {ok: false, code: 'ACCOUNT'});
  assert.deepEqual(await host.observeUsage(me, 'session-out', {provider: 'claude', input: 950, contextWindow: 1000}), {ok: false, code: 'ACCOUNT'});
  assert.deepEqual(await host.snapshot(me), {ok: false, code: 'ACCOUNT'});
  assert.equal(calls, 0);
  // 로그인 확인 길(isCurrent)이 주입되면 accountChanged 전에도 로그인 없음은 거절이고, 본체가 아니라고 하면 같은 묶음도 거절이다
  let live = false;
  const guarded = createOfficeContextHandoffHost({userData: temp(t), isCurrent: () => live});
  assert.deepEqual(await guarded.snapshot(me), {ok: false, code: 'ACCOUNT'});
  guarded.accountChanged(me);
  assert.deepEqual(await guarded.snapshot(me), {ok: false, code: 'ACCOUNT'}, 'the injected live check still says no');
  live = true;
  assert.equal((await guarded.snapshot(me)).ok, true);
});

test('handoff: a logout while the machine prepares stops before the adapter submits anything (R2A-P0-1)', async t => {
  const me = {...YUHO, sessionGeneration: 1};
  let calls = 0, live = true, host;
  host = createOfficeContextHandoffHost({userData: temp(t), isCurrent: () => live,
    spawnNext: async ({sessionId, isCurrent}) => { calls++; live = false; host.accountChanged(null); assert.equal(await isCurrent(), false); return {sessionId}; }});
  host.accountChanged(me);
  await host.observeUsage(me, 'session-race', {provider: 'claude', input: 900, contextWindow: 1000});
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: 'session-race', provider: 'claude', summary: '정리'}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(calls, 1);
  live = true; host.accountChanged(me);
  assert.deepEqual(host.map(me), {}, 'nothing of the attempt is cached for the old login');
});

test('handoff: the spawn adapter is refused when the member login is no longer current', async t => {
  const me = {...YUHO, sessionGeneration: 1};
  let calls = 0, host;
  host = createOfficeContextHandoffHost({userData: temp(t), spawnNext: async ({sessionId}) => { calls++; return {sessionId}; }});
  host.accountChanged(me);
  await host.observeUsage(me, 'session-gen', {provider: 'codex', input: 900, contextWindow: 1000});
  host.accountChanged({...YUHO, sessionGeneration: 2});
  assert.deepEqual(await host.triggerHandoff(me, {sessionId: 'session-gen', provider: 'codex', summary: '정리'}), {ok: false, code: 'ACCOUNT'});
  assert.equal(calls, 0);
});

test('handoff: the adapter gets the login fixed when the handoff started, never a newer one from the shared map (3rd P1-4)', async t => {
  const me = {...YUHO, sessionGeneration: 1}, next = {...YUHO, sessionGeneration: 2};
  const got = [];
  let swap = false, host;
  // 기계가 도는 사이(시각을 읽을 때) 같은 회원이 다시 로그인해 새 회차 묶음이 공용 맵에 들어간다
  const now = () => { if (swap) { swap = false; host.accountChanged(next); void host.observeUsage(next, 'session-other', {provider: 'claude', input: 100, contextWindow: 1000}); } return Date.now(); };
  host = createOfficeContextHandoffHost({userData: temp(t), now, spawnNext: async ({sessionId, account}) => { got.push(account.sessionGeneration); return {sessionId}; }});
  host.accountChanged(me);
  await host.observeUsage(me, 'session-held', {provider: 'claude', input: 900, contextWindow: 1000});
  swap = true;
  const out = await host.triggerHandoff(me, {sessionId: 'session-held', provider: 'claude', summary: '정리'});
  assert.equal(swap, false, 'the swap happened while the machine was running');
  assert.equal(out.ok, false);
  assert.deepEqual(got, [], 'the adapter never ran with the newer login generation');
  // 같은 회차로 끝까지 가면 어댑터는 그 고정 묶음을 받는다
  const fixed = [];
  const plainHost = createOfficeContextHandoffHost({userData: temp(t), spawnNext: async ({sessionId, account, isCurrent}) => { fixed.push([account.sessionGeneration, await isCurrent()]); return {sessionId}; }});
  plainHost.accountChanged(me);
  await plainHost.observeUsage(me, 'session-held', {provider: 'claude', input: 900, contextWindow: 1000});
  assert.equal((await plainHost.triggerHandoff(me, {sessionId: 'session-held', provider: 'claude', summary: '정리'})).ok, true);
  assert.deepEqual(fixed, [[1, true]]);
});

/* ── 6. 사무실 기능: 시장 수요 · 안 쓰는 코드 정리 · 경쟁사 계획서 채우기 ── */
const PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '경쟁사: 배움상점 https://rival.example.com/shop'];
// 사업계획서 기능이 남기는 꼴 그대로: 고른 계획서(list.json)와 그 파일을 읽은 기록(reads/). 파일 크기 · 시각이 같아야 최신 읽기다
function seedPlan(userData, member, deptId, {lines = PLAN, at = 1} = {}) {
  const store = createFeatureStore(userData);
  const dir = store.dir(member, 'bizplan', deptId);
  const reads = path.join(dir, 'reads');
  fs.mkdirSync(reads, {recursive: true});
  const planFile = path.join(userData, 'plan-' + deptId + '.md');
  fs.writeFileSync(planFile, lines.join('\n'));
  const stat = fs.statSync(planFile);
  fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({plan: {path: planFile, outline: []}, data: [], criteria: {mode: 'default', text: ''}}));
  const id = '20261203T000000Z-00000000-0000-4000-8000-000000000001';
  fs.writeFileSync(path.join(reads, id + '.json'), JSON.stringify({id, at, status: 'ok', provider: 'claude',
    plan: {name: 'plan.md', kind: 'md', path: planFile, stat: {size: stat.size, mtimeMs: Math.round(stat.mtimeMs)}}, data: [],
    paragraphs: lines.map(text => ({text, level: null, toc: false, inTable: false})), sections: [], items: [], notes: []}));
}
function officeFixture(t, {readCountry, chooseFolder, saveFile, departments} = {}) {
  const userData = temp(t);
  let live = {...YUHO, sessionGeneration: 1};
  const depts = departments || [{id: 'plan01', name: '기획부', folder: path.join(userData, 'plan')}, {id: 'mkt001', name: '마케팅부', folder: path.join(userData, 'mkt')}];
  const f = createOfficeFeatures({userData, departments: async () => depts, tasks: {featureRows: async () => ({ok: true, tasks: []})}, isCurrent: a => a.synk_user_id === live?.synk_user_id && a.sessionGeneration === live.sessionGeneration,
    readCountry, chooseFolder, saveFile, now: () => Date.UTC(2026, 11, 3)});
  const a = {...YUHO, sessionGeneration: 1};
  return {userData, f, a, switchTo: next => { live = next; }, act: (feature, departmentId, action, args) => f.act(a, {feature, departmentId, action, args}),
    snap: (feature, departmentId) => f.snapshot(a, {feature, departmentId})};
}

test('features: market-demand and harness-clean are registered and attach by department name without disturbing the others', () => {
  assert.deepEqual(Object.keys(features()), ['competitors', 'bizplan', 'oss', 'market-demand', 'harness-clean', 'contests', 'auto-reply', 'branding', 'homepage']);
  // 12-04: 기획부에는 공모전 조사관 · 브랜딩 시안 · 홈페이지 제작도 붙는다
  assert.deepEqual(attached({id: 'plan01', name: '기획부'}).map(x => x.id), ['bizplan', 'market-demand', 'contests', 'branding', 'homepage']);
  assert.deepEqual(attached({id: 'dev001', name: '개발부'}).map(x => x.id), ['oss', 'harness-clean', 'homepage']);
  assert.deepEqual(attached({id: 'mkt001', name: '마케팅부'}).map(x => x.id), ['competitors', 'auto-reply', 'branding']);
  assert.equal(features()['harness-clean'].name, '안 쓰는 코드 정리');
  for (const f of Object.values(features())) for (const k of ['id', 'name', 'attach', 'snapshot', 'act']) assert.ok(f[k], k);
});

/* 사업계획서 판에 지은 판(compose)을 덧붙인다. 빈 [출처] 칸은 pages로 정한다 */
function withCompose(t, pagesOf) {
  const bizplan = require('../src/office-feature-bizplan.cjs'), real = bizplan.snapshot;
  bizplan.snapshot = async (...a) => { const snap = await real(...a); return snap?.read ? {...snap, compose: {pages: pagesOf(), refs: []}} : snap; };
  t.after(() => { bizplan.snapshot = real; });
}

test('market-demand: reads the latest plan profile, keeps 0-5 countries, runs with the injected reader, checks source gaps and recovers', async t => {
  let pages = [{lead: '직장인 학습 시장은 커지고 있다 [출처]'}];
  withCompose(t, () => pages);
  const queries = [];
  const o = officeFixture(t, {readCountry: async brief => { queries.push(brief); return {country: brief.country, pages: [{country: brief.country, sourceUrl: 'https://statistics.example/households', access: 'public',
    observations: [{seriesId: 'buying-households', kind: 'demand', year: 2025, value: 120, unit: 'households'}]}]}; }});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const first = await o.snap('market-demand', 'plan01');
  assert.equal(first.ok, true);
  assert.deepEqual([first.plan.ready, first.plan.industries, first.plan.targets, first.countries, first.latest, first.readerReady], [true, ['교육 서비스'], ['직장인'], [], null, true]);
  assert.deepEqual(await o.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'COUNTRIES_REQUIRED'});
  assert.deepEqual(await o.act('market-demand', 'plan01', 'set-countries', {countries: ['한국', 'JP', 'US', 'DE', 'FR', 'GB']}), {ok: false, code: 'VALUE'});
  // 0개도 저장하고(3차 P1-8) 조사는 1개 이상일 때만 한다
  assert.deepEqual(await o.act('market-demand', 'plan01', 'set-countries', {countries: []}), {ok: true, countries: []});
  assert.deepEqual((await o.snap('market-demand', 'plan01')).countries, []);
  assert.deepEqual(await o.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'COUNTRIES_REQUIRED'});
  assert.deepEqual(await o.act('market-demand', 'plan01', 'set-countries', {countries: ['한국']}), {ok: true, countries: ['한국']});
  const run = await o.act('market-demand', 'plan01', 'run', {});
  assert.deepEqual([run.ok, run.revision, run.status, run.rows > 0], [true, 1, 'first', true]);
  assert.equal(queries[0].country, 'KR');
  assert.doesNotMatch(JSON.stringify(queries), /배움상점|rival\.example/, 'only industry and customers reach the reader');
  const gap = await o.act('market-demand', 'plan01', 'gap-check', {slot: {placeholder: '[출처]', field: 'lead', n: 1, country: 'KR', seriesId: 'buying-households', kind: 'demand', year: 2025, value: 120, unit: 'households'}});
  assert.equal(gap.ok, true);
  assert.ok(gap.attachment, 'a matching empty source slot gets an attachment');
  const wrong = await o.act('market-demand', 'plan01', 'gap-check', {slot: {placeholder: '[출처]', field: 'lead', n: 1, country: 'KR', seriesId: 'buying-households', kind: 'demand', year: 2025, value: 121, unit: 'households'}});
  assert.equal(wrong.attachment, null);
  // 빈 칸 지문은 판에 실리고, 계획서 빈 칸이 바뀌면 지문이 바뀐다. 없는 칸 · 다른 지문 · 사라진 칸은 PLAN_CHANGED(3차 P1-7)
  const slot = {placeholder: '[출처]', field: 'lead', n: 1, country: 'KR', seriesId: 'buying-households', kind: 'demand', year: 2025, value: 120, unit: 'households'};
  const printed = await o.snap('market-demand', 'plan01');
  assert.deepEqual(printed.plan.gaps.map(g => [g.field, g.n]), [['lead', 1]]);
  assert.match(printed.plan.planFingerprint, /^[a-f0-9]{16}$/);
  assert.ok((await o.act('market-demand', 'plan01', 'gap-check', {slot, planFingerprint: printed.plan.planFingerprint})).attachment, 'the matching fingerprint is accepted');
  assert.deepEqual(await o.act('market-demand', 'plan01', 'gap-check', {slot: {...slot, n: 2}}), {ok: false, code: 'PLAN_CHANGED'}, 'a slot number that is not a real gap is refused');
  assert.deepEqual(await o.act('market-demand', 'plan01', 'gap-check', {slot, planFingerprint: '0'.repeat(16)}), {ok: false, code: 'PLAN_CHANGED'}, 'another plan fingerprint is refused');
  pages = [{lead: '직장인 학습 시장은 커지고 있다 [출처]', head: '새 빈 칸 [출처]'}];
  const moved = await o.snap('market-demand', 'plan01');
  assert.notEqual(moved.plan.planFingerprint, printed.plan.planFingerprint, 'a changed plan changes the fingerprint');
  assert.deepEqual(await o.act('market-demand', 'plan01', 'gap-check', {slot, planFingerprint: printed.plan.planFingerprint}), {ok: false, code: 'PLAN_CHANGED'});
  pages = [{lead: '출처를 채운 문장'}];
  assert.deepEqual(await o.act('market-demand', 'plan01', 'gap-check', {slot}), {ok: false, code: 'PLAN_CHANGED'}, 'a gap that is gone is refused');
  pages = [{lead: '직장인 학습 시장은 커지고 있다 [출처]'}];
  assert.deepEqual(await o.act('market-demand', 'plan01', 'gap-check', {slot: {member: OTHER.synk_user_id}}), {ok: false, code: 'VALUE'}, 'the member comes from the login, not the screen');
  assert.deepEqual(await o.act('market-demand', 'plan01', 'recover', {}), {ok: true, recovered: false});
  const after = await o.snap('market-demand', 'plan01');
  assert.equal(after.latest.snapshot.revision, 1);
  assert.deepEqual(after.countries, ['한국']);
  assert.ok((await o.f.used(o.a)).has('market-demand/plan01'), 'a renamed department keeps its row');
  const noReader = officeFixture(t);
  seedPlan(noReader.userData, YUHO.synk_user_id, 'plan01');
  await noReader.act('market-demand', 'plan01', 'set-countries', {countries: ['KR']});
  assert.deepEqual(await noReader.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'NOT_CONFIGURED'});
  o.switchTo({...OTHER, sessionGeneration: 1});
  assert.deepEqual(await o.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'NOT_ALLOWED'});
});

test('competitors: plan-draft shows the plan rivals and plan-fill adds them only after confirmation (existing actions unchanged)', async t => {
  const o = officeFixture(t);
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const draft = await o.act('competitors', 'mkt001', 'plan-draft', {});
  assert.equal(draft.ok, true);
  assert.deepEqual(draft.rows.map(r => r.url), ['https://rival.example.com/shop']);
  assert.equal(draft.adds.length, 1);
  assert.match(draft.draftToken, /^[a-f0-9]{64}$/);
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {confirm: true}), {ok: false, code: 'VALUE'}, 'the confirmed draft fingerprint is required');
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: 'f'.repeat(64)}), {ok: false, code: 'DRAFT_STALE'}, 'a draft that differs from what the screen confirmed is not filled');
  assert.equal((await o.snap('competitors', 'mkt001')).list.rivals.length, 0, 'nothing was added on a stale draft');
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: draft.draftToken}), {ok: true, added: 1});
  const snap = await o.snap('competitors', 'mkt001');
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.equal(snap.list.rivals.length, 1);
  assert.equal(snap.list.rivals[0].pages[0].url, 'https://rival.example.com/shop');
  const again = await o.act('competitors', 'mkt001', 'plan-draft', {});
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: again.draftToken}), {ok: true, added: 0}, 'a page already registered is not added twice');
  const empty = officeFixture(t);
  assert.deepEqual(await empty.act('competitors', 'mkt001', 'plan-draft', {}), {ok: false, code: 'NO_PLAN'});
});

test('competitors: a draft token is bound to the member, the department and the list it was made from (R2A-P0-8)', async t => {
  const {draftTokenOf} = require('../src/office-feature-competitors.cjs');
  const adds = [{args: {name: '배움상점', url: 'https://rival.example.com/shop'}}];
  const list = {rivals: []};
  const base = draftTokenOf(adds, {member: YUHO.synk_user_id, deptId: 'mkt001', list});
  assert.notEqual(draftTokenOf(adds, {member: OTHER.synk_user_id, deptId: 'mkt001', list}), base, 'another member');
  assert.notEqual(draftTokenOf(adds, {member: YUHO.synk_user_id, deptId: 'mkt002', list}), base, 'another department');
  assert.notEqual(draftTokenOf(adds, {member: YUHO.synk_user_id, deptId: 'mkt001', list: {rivals: [{name: 'x'}]}}), base, 'another list state');
  assert.equal(draftTokenOf(adds, {member: YUHO.synk_user_id, deptId: 'mkt001', list: {rivals: []}}), base, 'the same inputs give the same token');
  // 초안을 받은 뒤 목록이 바뀌면 같은 후보라도 앞 지문으로는 넣지 않는다
  const o = officeFixture(t);
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const draft = await o.act('competitors', 'mkt001', 'plan-draft', {});
  assert.equal((await o.act('competitors', 'mkt001', 'page-add', {url: 'https://other.example.com', name: '다른가게'})).ok, true);
  assert.deepEqual(await o.act('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: draft.draftToken}), {ok: false, code: 'DRAFT_STALE'});
});

test('plans: competitors and market-demand read the newest plan across every department, not the first one (P1-4)', async t => {
  const depts = [{id: 'plan01', name: '기획부'}, {id: 'plan02', name: '기획 2팀'}, {id: 'mkt001', name: '마케팅부'}];
  const o = officeFixture(t, {departments: depts});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01', {at: 1000, lines: ['업종: 옛 업종', '대상 고객: 옛 고객', '경쟁사: 옛가게 https://old.example.com/']});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan02', {at: 5000, lines: ['업종: 새 업종', '대상 고객: 새 고객', '경쟁사: 새가게 https://new.example.com/']});
  const draft = await o.act('competitors', 'mkt001', 'plan-draft', {});
  assert.deepEqual(draft.rows.map(r => r.url), ['https://new.example.com/']);
  const snap = await o.snap('market-demand', 'plan01');
  assert.deepEqual([snap.plan.industries, snap.plan.targets], [['새 업종'], ['새 고객']], 'the newer plan wins even when it is in another department');
  assert.equal(marketHost.readTime({at: 3, updatedAt: 9}), 9);
  assert.equal(marketHost.readTime({analyzedAt: 7, at: 3}), 7);
});

test('market-demand: without a public statistics reader the snapshot says so and running answers NOT_CONFIGURED; an injected reader runs (P1-2)', async t => {
  const none = officeFixture(t);
  seedPlan(none.userData, YUHO.synk_user_id, 'plan01');
  const snap = await none.snap('market-demand', 'plan01');
  assert.deepEqual([snap.ok, snap.readerReady], [true, false]);
  await none.act('market-demand', 'plan01', 'set-countries', {countries: ['KR']});
  assert.deepEqual(await none.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'NOT_CONFIGURED'});
  const read = officeFixture(t, {readCountry: async brief => ({country: brief.country, pages: [{country: brief.country, sourceUrl: 'https://statistics.example/x', access: 'public',
    observations: [{seriesId: 'buyers', kind: 'demand', year: 2025, value: 9, unit: 'people'}]}]})});
  seedPlan(read.userData, YUHO.synk_user_id, 'plan01');
  assert.equal((await read.snap('market-demand', 'plan01')).readerReady, true);
  await read.act('market-demand', 'plan01', 'set-countries', {countries: ['KR']});
  const ran = await read.act('market-demand', 'plan01', 'run', {});
  assert.deepEqual([ran.ok, ran.revision], [true, 1]);
});

function project(root) {
  const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), {recursive: true}); fs.writeFileSync(path.join(root, name), text); };
  write('package.json', JSON.stringify({name: 'sample', main: 'src/service.cjs', scripts: {test: 'node tests/service.cjs'}}));
  write('tests/service.cjs', "require('node:assert/strict').equal(require('../src/service.cjs').amount, 7);");
  write('src/service.cjs', 'exports.amount = 7;');
  write('old/batch.cjs', "module.exports = require('./helper.cjs');");
  write('old/helper.cjs', 'module.exports = 1;');
}

test('harness-clean: scans the department or a chosen folder, verifies only listed checks in a copy, saves the patch, and never deletes originals', async t => {
  const root = temp(t, 'solio-clean-');
  project(root);
  const saveDir = temp(t, 'solio-clean-out-');
  const verifyCalls = [];
  const o = officeFixture(t, {departments: [{id: 'dev001', name: '개발부', folder: root}],
    chooseFolder: async () => root, saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const before = await o.snap('harness-clean', 'dev001');
  assert.deepEqual([before.scan, before.verified, before.checks], [null, null, ['npm-test', 'npm-build', 'npm-lint', 'node-test']]);
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'verify', {paths: ['old/batch.cjs'], checks: ['npm-test']}), {ok: false, code: 'SCAN_FIRST'});
  const scan = await o.act('harness-clean', 'dev001', 'scan', {source: 'department'});
  assert.equal(scan.ok, true);
  assert.equal(scan.folderName, path.basename(root));
  assert.deepEqual(scan.orphans.map(f => f.path).sort(), ['old/batch.cjs', 'old/helper.cjs']);
  assert.doesNotMatch(JSON.stringify(scan), new RegExp(root.replace(/[\\]/g, '\\\\\\\\')), 'no absolute path');
  assert.equal((await o.act('harness-clean', 'dev001', 'scan', {source: 'choose'})).ok, true);
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'scan', {source: 'C:\\Windows'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'verify', {paths: ['src/service.cjs'], checks: ['npm-test']}), {ok: false, code: 'NOT_ORPHAN'});
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'verify', {paths: ['old/batch.cjs'], checks: ['rm -rf /']}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'verify', {paths: ['../x'], checks: ['npm-test']}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', {paths: ['old/batch.cjs'], rootId: scan.rootId}), {ok: false, code: 'VERIFY_FIRST'});

  const verified = await o.act('harness-clean', 'dev001', 'verify', {paths: ['old/batch.cjs', 'old/helper.cjs'], checks: ['node-test']});
  verifyCalls.push(verified);
  assert.equal(verified.ok, true);
  assert.equal(verified.passed, true, JSON.stringify(verified));
  assert.equal(verified.files, 2);
  assert.ok(verified.checks.every(c => c.passed && ['baseline', 'cleaned'].includes(c.phase) && Object.keys(c).length === 3), 'no command output crosses');
  for (const name of ['old/batch.cjs', 'old/helper.cjs']) assert.ok(fs.existsSync(path.join(root, name)), name + ' stays in the project');
  assert.deepEqual((await o.snap('harness-clean', 'dev001')).verified.paths, ['old/batch.cjs', 'old/helper.cjs']);
  assert.equal(verified.rootId, scan.rootId);
  assert.deepEqual((await o.snap('harness-clean', 'dev001')).verified.checks, ['node-test']);
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', {paths: ['old/batch.cjs'], rootId: scan.rootId}), {ok: false, code: 'VERIFY_STALE'}, 'a different selection than the verified one is refused');
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', {}), {ok: false, code: 'VERIFY_STALE'}, 'leaving out paths and the folder id does not skip the comparison (R2A-P1-4)');
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', {paths: ['old/helper.cjs', 'old/batch.cjs']}), {ok: false, code: 'VERIFY_STALE'}, 'the folder id is required');
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', {paths: ['old/helper.cjs', 'old/batch.cjs'], rootId: '0123456789abcdef'}), {ok: false, code: 'VERIFY_STALE'}, 'another folder id is refused');
  assert.ok(!fs.existsSync(path.join(saveDir, 'unused-code-cleanup.patch')), 'nothing written on a stale selection');
  const saved = await o.act('harness-clean', 'dev001', 'save-patch', {paths: ['old/helper.cjs', 'old/batch.cjs'], rootId: scan.rootId});
  assert.deepEqual(saved, {ok: true, name: 'unused-code-cleanup.patch', rollbackName: 'unused-code-cleanup.rollback.json'});
  assert.deepEqual(fs.readdirSync(saveDir).filter(n => n.endsWith('.tmp')), [], 'no temporary files are left');
  assert.match(fs.readFileSync(path.join(saveDir, 'unused-code-cleanup.patch'), 'utf8'), /deleted file mode/);
  const written = JSON.parse(fs.readFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), 'utf8'));
  assert.equal(written.files.length, 2);
  assert.deepEqual([written.kind, written.generator], ['solio-harness-clean-rollback', 'solio-harness-clean'], 'our rollback carries the Solio marker (R2A-P0-5)');
  for (const name of ['old/batch.cjs', 'old/helper.cjs']) assert.ok(fs.existsSync(path.join(root, name)), name + ' is still not deleted');
  const again = {paths: ['old/batch.cjs', 'old/helper.cjs'], rootId: scan.rootId};
  assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', again)).ok, true, 'saving again replaces our own rollback file');
  fs.writeFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), JSON.stringify({version: 1, files: []}));
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', again), {ok: false, code: 'ROLLBACK_EXISTS'}, 'a look-alike rollback of another program is not ours (R2A-P0-5)');
  fs.writeFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), JSON.stringify({...written, kind: undefined}));
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', again), {ok: false, code: 'ROLLBACK_EXISTS'}, 'a rollback without our marker is not overwritten');
  fs.writeFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), '손님의 다른 메모');
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', again), {ok: false, code: 'ROLLBACK_EXISTS'}, 'an unrelated file is never overwritten');
  assert.equal(fs.readFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), 'utf8'), '손님의 다른 메모');
  cleanHost.keepOnly(OTHER.synk_user_id);
  assert.equal((await o.snap('harness-clean', 'dev001')).scan, null, 'an account change drops the results of other members');
});

/* 검증 통과 상태까지 한 번에 만든다. 검증 명령은 주입한 가짜로 바로 통과시킨다 */
async function cleanVerified(t, {saveFile} = {}) {
  const root = temp(t, 'solio-clean-');
  project(root);
  const o = officeFixture(t, {departments: [{id: 'dev001', name: '개발부', folder: root}], saveFile});
  const scan = await o.act('harness-clean', 'dev001', 'scan', {source: 'department'});
  assert.match(scan.rootId, /^[a-f0-9]{16}$/, 'the screen gets a folder id, never the path');
  const v = await o.act('harness-clean', 'dev001', 'verify', {paths: ['old/batch.cjs', 'old/helper.cjs'], checks: ['node-test']});
  assert.equal(v.passed, true);
  return {root, o, pair: {paths: ['old/batch.cjs', 'old/helper.cjs'], rootId: v.rootId}};
}

test('harness-clean: an account change while the save dialog is open or after reading the old rollback writes nothing (P0-3)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  let switchAt = null, o, pair;
  ({o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => { if (switchAt === 'dialog') o.switchTo({...OTHER, sessionGeneration: 1}); return path.join(saveDir, defaultName); }}));
  switchAt = 'dialog';
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(fs.readdirSync(saveDir), [], 'neither the patch nor the rollback was written');
  // 앞 복구 JSON을 읽는 사이 계정이 바뀐 경우: readFile 직후 확인에서 멈춘다
  o.switchTo({...YUHO, sessionGeneration: 1});
  switchAt = null;
  fs.writeFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), JSON.stringify({version: 1, files: []}));
  const fsp = require('node:fs/promises'), readFile = fsp.readFile;
  fsp.readFile = async (...a) => { const out = await readFile(...a); if (String(a[0]).endsWith('.rollback.json')) o.switchTo({...OTHER, sessionGeneration: 1}); return out; };
  try { assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'AUTH_CHANGED'}); }
  finally { fsp.readFile = readFile; }
  assert.deepEqual(fs.readdirSync(saveDir).sort(), ['unused-code-cleanup.rollback.json']);
  assert.equal(fs.readFileSync(path.join(saveDir, 'unused-code-cleanup.rollback.json'), 'utf8'), JSON.stringify({version: 1, files: []}), 'the old rollback is untouched');
});

test('harness-clean: a symlinked patch or rollback target is refused and the file outside the folder is untouched (P0-2)', async t => {
  const saveDir = temp(t, 'solio-clean-out-'), outside = temp(t, 'solio-outside-');
  const victim = path.join(outside, 'victim.txt');
  fs.writeFileSync(victim, '바깥 파일');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  for (const name of ['unused-code-cleanup.patch', 'unused-code-cleanup.rollback.json']) {
    const link = path.join(saveDir, name);
    try { fs.symlinkSync(victim, link, 'file'); }
    catch (e) { if (['EPERM', 'EACCES'].includes(e.code)) { t.diagnostic('symlinks need privileges here: ' + name); continue; } throw e; }
    assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'UNSAFE_PATH'}, name);
    assert.equal(fs.readFileSync(victim, 'utf8'), '바깥 파일', name + ': the outside file is untouched');
    fs.unlinkSync(link);
  }
  // 저장 창이 고른 폴더 밖을 가리키는 부모(폴더 연결)도 막는다
  const junction = path.join(saveDir, 'linked');
  let linked = true;
  try { fs.symlinkSync(outside, junction, 'junction'); } catch { linked = false; }
  if (linked) {
    const {o: o2, pair: pair2} = await cleanVerified(t, {saveFile: async () => path.join(junction, 'x.patch')});
    const out = await o2.act('harness-clean', 'dev001', 'save-patch', pair2);
    assert.equal(out.ok, true, 'a real folder reached through a link is the folder the dialog resolved');
    assert.equal(fs.readFileSync(victim, 'utf8'), '바깥 파일');
  }
});

test('harness-clean: the rollback is written first and removed again when the patch write fails, so no half pair remains (P1-6)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const fsp = require('node:fs/promises'), rename = fsp.rename, order = [];
  fsp.rename = async (from, to) => { order.push(path.basename(to)); if (to.endsWith('.patch')) throw Object.assign(new Error('disk full'), {code: 'ENOSPC'}); return rename(from, to); };
  try { assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, false); }
  finally { fsp.rename = rename; }
  assert.deepEqual(order, ['unused-code-cleanup.rollback.json', 'unused-code-cleanup.patch']);
  assert.deepEqual(fs.readdirSync(saveDir), [], 'the rollback written first was cleaned up and no temp file remains');
});

test('harness-clean: an account change during the last path checks or right after the rename leaves no file of the old member (R2A-P0-3)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const fsp = require('node:fs/promises'), realpath = fsp.realpath, rename = fsp.rename;
  // 패치 자리의 마지막 부모 폴더 확인(기다림) 사이에 계정이 바뀐다
  let seen = 0;
  fsp.realpath = async (...a) => { const out = await realpath(...a); if (++seen === 4) o.switchTo({...OTHER, sessionGeneration: 1}); return out; };
  try { assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'AUTH_CHANGED'}); }
  finally { fsp.realpath = realpath; }
  assert.deepEqual(fs.readdirSync(saveDir), [], 'neither half of the pair nor a temp file remains');
  // 이름 바꾸기가 끝난 바로 뒤에 계정이 바뀐다
  o.switchTo({...YUHO, sessionGeneration: 1});
  fsp.rename = async (from, to) => { await rename(from, to); if (to.endsWith('.patch')) o.switchTo({...OTHER, sessionGeneration: 1}); };
  try { assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'AUTH_CHANGED'}); }
  finally { fsp.rename = rename; }
  assert.deepEqual(fs.readdirSync(saveDir), [], 'the just-placed patch and rollback are taken back');
});

test('harness-clean: an account change right after replacing an existing patch restores that patch instead of deleting it (3rd P0-1)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const patchFile = path.join(saveDir, 'unused-code-cleanup.patch');
  fs.writeFileSync(patchFile, '손님이 전에 저장한 패치');
  const fsp = require('node:fs/promises'), rename = fsp.rename;
  fsp.rename = async (from, to) => { await rename(from, to); if (to.endsWith('.patch')) o.switchTo({...OTHER, sessionGeneration: 1}); };
  try { assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'AUTH_CHANGED'}); }
  finally { fsp.rename = rename; }
  assert.equal(fs.readFileSync(patchFile, 'utf8'), '손님이 전에 저장한 패치', 'the earlier patch bytes are back');
  assert.deepEqual(fs.readdirSync(saveDir), ['unused-code-cleanup.patch'], 'the new rollback and every temp file are gone');
});

test('harness-clean: a failed patch write restores the earlier rollback only when the file is still the one we wrote (3rd P1-1)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const rollbackFile = path.join(saveDir, 'unused-code-cleanup.rollback.json');
  assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, true);
  // 앞선 복구 JSON을 우리 표식 그대로 한 줄 꼴로 바꿔 둔다. 새로 쓰는 것(들여쓰기 꼴)과 구별된다
  const earlier = JSON.stringify(JSON.parse(fs.readFileSync(rollbackFile, 'utf8')));
  fs.writeFileSync(rollbackFile, earlier);
  const fsp = require('node:fs/promises'), rename = fsp.rename;
  let replace = false;
  fsp.rename = async (from, to) => {
    if (to.endsWith('.patch')) {
      // 다른 프로그램이 복구 JSON 자리에 새 파일을 넣는다(새 장치 · 번호)
      if (replace) { fs.writeFileSync(rollbackFile + '.other', '다른 프로그램의 새 파일'); fs.renameSync(rollbackFile + '.other', rollbackFile); }
      throw Object.assign(new Error('disk full'), {code: 'ENOSPC'});
    }
    return rename(from, to);
  };
  try {
    assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, false);
    assert.equal(fs.readFileSync(rollbackFile, 'utf8'), earlier, 'our own just-written rollback goes back to the earlier bytes');
    replace = true;
    assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, false);
  } finally { fsp.rename = rename; }
  assert.equal(fs.readFileSync(rollbackFile, 'utf8'), '다른 프로그램의 새 파일', 'a file another program put there is not overwritten');
  assert.deepEqual(fs.readdirSync(saveDir).filter(n => n.endsWith('.tmp')), [], 'no temp file is left');
});

test('harness-clean: the cleanup never follows a folder that was swapped for a junction (R2A-P0-4)', async t => {
  const base = temp(t, 'solio-clean-swap-'), outside = temp(t, 'solio-outside-');
  const saveDir = path.join(base, 'out');
  fs.mkdirSync(saveDir);
  const victim = path.join(outside, 'unused-code-cleanup.rollback.json');
  fs.writeFileSync(victim, '남의 파일');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const fsp = require('node:fs/promises'), rename = fsp.rename;
  let swapped = false;
  fsp.rename = async (from, to) => {
    if (to.endsWith('.patch')) {
      // 복구 JSON을 넣은 뒤, 고른 폴더를 바깥 폴더로 가는 정션으로 바꾸고 패치 쓰기를 실패시킨다
      fs.renameSync(saveDir, saveDir + '-moved');
      try { fs.symlinkSync(outside, saveDir, 'junction'); swapped = true; } catch { swapped = false; }
      throw Object.assign(new Error('disk full'), {code: 'ENOSPC'});
    }
    return rename(from, to);
  };
  try { assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, false); }
  finally { fsp.rename = rename; }
  if (!swapped) { t.skip('junctions are not available'); return; }
  assert.equal(fs.readFileSync(victim, 'utf8'), '남의 파일', 'the file behind the junction is not deleted');
});

test('harness-clean: two saves for the same department never overlap (R2A-P0-6)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  let release;
  const gate = new Promise(r => { release = r; });
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => { await gate; return path.join(saveDir, defaultName); }});
  const first = o.act('harness-clean', 'dev001', 'save-patch', pair);
  await new Promise(r => setImmediate(r));
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'save-patch', pair), {ok: false, code: 'BUSY'});
  assert.deepEqual(await o.act('harness-clean', 'dev001', 'verify', {paths: ['old/batch.cjs'], checks: ['node-test']}), {ok: false, code: 'BUSY'}, 'a verify cannot replace the result being saved');
  assert.equal((await o.snap('harness-clean', 'dev001')).busy, true);
  release();
  assert.equal((await first).ok, true);
  assert.equal((await o.snap('harness-clean', 'dev001')).busy, false);
});

test('harness-clean: a half-written temp file is removed when the disk fills (R2A-P2-2)', async t => {
  const saveDir = temp(t, 'solio-clean-out-');
  const {o, pair} = await cleanVerified(t, {saveFile: async ({defaultName}) => path.join(saveDir, defaultName)});
  const fsp = require('node:fs/promises'), writeFile = fsp.writeFile;
  fsp.writeFile = async (file, data, opts) => { if (String(file).endsWith('.tmp')) { await writeFile(file, String(data).slice(0, 5), opts); throw Object.assign(new Error('disk full'), {code: 'ENOSPC'}); } return writeFile(file, data, opts); };
  try { assert.equal((await o.act('harness-clean', 'dev001', 'save-patch', pair)).ok, false); }
  finally { fsp.writeFile = writeFile; }
  assert.deepEqual(fs.readdirSync(saveDir), [], 'no temp file is left behind');
});

/* ── 7. preload 다리 ── */
function bridge() {
  let api;
  const calls = [];
  const ipcRenderer = {invoke: async (...a) => { calls.push(plain(a)); return {ok: true}; }, on() {}, removeListener() {}, send() {}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8'),
    {require: () => ({contextBridge: {exposeInMainWorld: (_n, v) => { api = v; }}, ipcRenderer}), process: {argv: []}});
  return {api, calls, last: () => calls.at(-1)};
}

test('preload: the new namespaces are frozen and pass only rebuilt, allowed values', async () => {
  const {api, calls, last} = bridge();
  const refused = async (p, why) => { const n = calls.length; assert.equal((await p).ok, false, why); assert.equal(calls.length, n, why + ': nothing crosses'); };
  for (const name of ['solioExport', 'pcAudit', 'oneclickInspect', 'siteProbe']) assert.ok(Object.isFrozen(api[name]), name);
  assert.deepEqual(Object.keys(api.solioExport), ['preview', 'exportBundle', 'openLastFolder']);
  assert.deepEqual(Object.keys(api.pcAudit), ['snapshot', 'run', 'openSetting', 'onChanged']);
  assert.deepEqual(Object.keys(api.oneclickInspect), ['snapshot', 'run', 'refreshOffice', 'onChanged']);
  assert.deepEqual(Object.keys(api.siteProbe), ['snapshot', 'add', 'remove', 'run', 'onChanged']);

  await api.oneclickInspect.run({scope: 'pc-hygiene', roots: ['C:\\x']}); assert.deepEqual(last(), ['synk:oneclick-inspect-run', {scope: 'pc-hygiene'}]);
  await refused(api.oneclickInspect.run({scope: 'disk'}), 'unknown scope');
  await api.oneclickInspect.refreshOffice({target: 'sns', account: OTHER}); assert.deepEqual(last(), ['synk:oneclick-refresh-office', {target: 'sns'}]);
  await refused(api.oneclickInspect.refreshOffice({target: 'rsi'}), 'unknown target');
  await api.siteProbe.add({url: 'https://example.com/', label: '홈', member: OTHER.synk_user_id}); assert.deepEqual(last(), ['synk:site-probe-add', {url: 'https://example.com/', label: '홈'}]);
  await refused(api.siteProbe.add({url: 'C:\\Users\\yuho\\index.html'}), 'local path');
  await refused(api.siteProbe.add({url: 'file:///C:/x'}), 'file URL');
  await api.siteProbe.remove({id: 'default-synk'}); assert.deepEqual(last(), ['synk:site-probe-remove', {id: 'default-synk'}]);
  await refused(api.siteProbe.remove({id: '../m-1.json'}), 'unsafe id');


  await api.solioExport.exportBundle({targets: ['cursor'], sections: ['folders'], folder: 'C:\\x'});
  assert.deepEqual(last(), ['synk:solio-export-run', {targets: ['cursor'], sections: ['folders']}]);
  await refused(api.solioExport.exportBundle({targets: ['vim']}), 'unknown tool');

  await api.pcAudit.run({scope: 'startup', extra: 1}); assert.deepEqual(last(), ['synk:pc-audit-run', {scope: 'startup'}]);
  await api.pcAudit.openSetting('firewall'); assert.deepEqual(last(), ['synk:pc-audit-open-setting', 'firewall']);
  await refused(api.pcAudit.openSetting('ms-settings:network'), 'raw URI');
  await refused(api.pcAudit.run({scope: 'everything'}), 'unknown scope');

  await api.office.triggerHandoff({sessionId: 'session-abcdef', provider: 'claude', summary: '정리', changedFiles: ['src/a.js'], cwd: 'C:\\x'});
  assert.deepEqual(last(), ['synk:office-handoff-trigger', {sessionId: 'session-abcdef', provider: 'claude', summary: '정리', nextSteps: [], changedFiles: ['src/a.js']}]);
  await refused(api.office.triggerHandoff({sessionId: 'session-abcdef', provider: 'claude', summary: '정리', changedFiles: ['C:\\Users\\a.js']}), 'absolute changed file');
  await api.office.handoffStatus(); assert.deepEqual(last(), ['synk:office-handoff-status']);

  await api.office.featureAction('market-demand', 'plan01', 'set-countries', {countries: [' 한국 ', 'JP']});
  assert.deepEqual(last(), ['synk:office-feature-action', 'market-demand', 'plan01', 'set-countries', {countries: ['한국', 'JP']}]);
  await api.office.featureAction('market-demand', 'plan01', 'run');
  assert.deepEqual(last()[4], {});
  await api.office.featureAction('market-demand', 'plan01', 'gap-check', {slot: {placeholder: '[출처]', field: 'lead', n: 1, country: 'KR', seriesId: 'buying-households', kind: 'demand', year: 2025, value: 120, unit: 'households'}});
  assert.equal(last()[3], 'gap-check');
  await refused(api.office.featureAction('market-demand', 'plan01', 'gap-check', {slot: {member: 'x'}}), 'member in a slot');
  // 0개 선택도 저장으로 건너간다(3차 P1-8). 여섯 개는 막는다
  await api.office.featureAction('market-demand', 'plan01', 'set-countries', {countries: []});
  assert.deepEqual(last(), ['synk:office-feature-action', 'market-demand', 'plan01', 'set-countries', {countries: []}]);
  await refused(api.office.featureAction('market-demand', 'plan01', 'set-countries', {countries: ['KR', 'JP', 'US', 'DE', 'FR', 'GB']}), 'six countries');
  await api.office.featureAction('market-demand', 'plan01', 'gap-check', {slot: {placeholder: '[출처]', field: 'lead', n: 1}, planFingerprint: 'a'.repeat(16)});
  assert.deepEqual(last()[4], {slot: {placeholder: '[출처]', field: 'lead', n: 1}, planFingerprint: 'a'.repeat(16)});
  await refused(api.office.featureAction('market-demand', 'plan01', 'gap-check', {slot: {placeholder: '[출처]', field: 'lead', n: 1}, planFingerprint: 'nope'}), 'a bad plan fingerprint');
  await refused(api.office.featureAction('market-demand', 'plan01', 'gap-check', {planFingerprint: 'a'.repeat(16)}), 'a fingerprint without a slot');
  await refused(api.office.featureAction('market-demand', 'plan01', 'delete', {}), 'unknown action');
  await api.office.featureAction('harness-clean', 'dev001', 'scan', {source: 'choose'});
  assert.deepEqual(last()[4], {source: 'choose'});
  await api.office.featureAction('harness-clean', 'dev001', 'verify', {paths: ['old/a.js'], checks: ['npm-test']});
  assert.deepEqual(last()[4], {paths: ['old/a.js'], checks: ['npm-test']});
  await refused(api.office.featureAction('harness-clean', 'dev001', 'scan', {folder: 'C:\\x'}), 'a folder path');
  await refused(api.office.featureAction('harness-clean', 'dev001', 'verify', {paths: ['/etc/passwd'], checks: ['npm-test']}), 'absolute path');
  await refused(api.office.featureAction('harness-clean', 'dev001', 'verify', {paths: ['a.js'], checks: [{file: 'cmd'}]}), 'a raw command');
  await refused(api.office.featureAction('harness-clean', 'dev001', 'delete', {}), 'no delete action');
  await api.office.featureAction('competitors', 'mkt001', 'plan-fill', {confirm: true});
  assert.deepEqual(last()[4], {confirm: true});
  await refused(api.office.featureAction('competitors', 'mkt001', 'plan-fill', {confirm: 'yes'}), 'confirmation is true');
});


/* main.cjs에서 한 덩이(함수 · 상수)를 괄호 짝으로 잘라 온다 */
function mainPiece(main, start) {
  const NL = String.fromCharCode(10), lines = main.split(NL).map(l => l.replace(/\r$/, '')), i = lines.findIndex(l => l.startsWith(start));
  assert.ok(i >= 0, start);
  let depth = 0;
  const out = [];
  for (let j = i; j < lines.length; j++) {
    out.push(lines[j]);
    for (const ch of lines[j]) { if (ch === '{' || ch === '(') depth++; else if (ch === '}' || ch === ')') depth--; }
    if (depth <= 0) break;
  }
  return out.join(NL);
}

test('main: usage in the office view reaches the handoff host once per change, and the spawn adapter starts an office task with the packet (P1-1)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const observed = [], submitted = [];
  const ctx = {
    observeUsage: null, JSON, Object, Map, String, Array, Error,
    officeSameLogin: () => true,
    officeHandoff: () => ({observeUsage: async (account, sid, u) => { observed.push([account.synk_user_id, sid, u.input]); return {ok: true}; }, map: () => ({S1: {state: 'threshold_reached'}})}),
    officeTasks: () => ({submit: async (account, input) => { submitted.push([account.synk_user_id, input]); return {ok: true, id: input.id}; },
      snapshot: async () => ({ok: true, tasks: submitted.map(([, input]) => ({id: input.id, status: 'queued'}))})}),
  };
  vm.runInNewContext([mainPiece(main, 'const officeHandoffDepts='), mainPiece(main, 'function officeHandoffPrompt('), mainPiece(main, 'async function officeHandoffSpawn('),
    mainPiece(main, 'const officeUsageSeen='), mainPiece(main, 'async function officeHandoffInto('), 'this.into=officeHandoffInto;this.spawn=officeHandoffSpawn;'].join(String.fromCharCode(10)), ctx);
  const me = {synk_user_id: YUHO.synk_user_id, sessionGeneration: 1};
  const view = {available: true, assignments: {S1: 'dev001'}, usage: {S1: {provider: 'claude', input: 850, cacheRead: 0, output: 10, contextWindow: 1000}}};
  const out = await ctx.into(view, me);
  assert.deepEqual(plain(out), {available: true, assignments: {S1: 'dev001'}, handoff: {S1: {state: 'threshold_reached'}}}, 'usage numbers do not go to the screen');
  await ctx.into(view, me);
  assert.deepEqual(observed, [[YUHO.synk_user_id, 'S1', 850]], 'the same usage is observed once');
  await ctx.into({...view, usage: {S1: {...view.usage.S1, input: 900}}}, me);
  assert.equal(observed.length, 2);
  assert.equal(await ctx.into({available: false}, me).then(v => v.available), false);

  const packet = {goal: '결제 화면 고치기', remainingTasks: ['시험 돌리기'], changedFiles: ['src/pay.js'], firstCheckCommand: 'npm test', cautions: ['비밀값 금지']};
  const receipt = await ctx.spawn({account: me, sessionId: 'solio-next-x-2', parentSessionId: 'S1', provider: 'claude', packet, operationId: '11111111-1111-4111-8111-111111111111', isCurrent: async () => true});
  assert.deepEqual(plain(receipt), {sessionId: 'solio-next-x-2', taskId: '11111111-1111-4111-8111-111111111111', operationId: '11111111-1111-4111-8111-111111111111', parentSessionId: 'S1',
    receipt: {taskId: '11111111-1111-4111-8111-111111111111', status: 'queued'}}, 'the reserved session id comes back tied to the submitted task');
  const [who, input] = submitted[0];
  assert.equal(who, YUHO.synk_user_id);
  assert.deepEqual([input.id, input.provider, input.departmentId], ['11111111-1111-4111-8111-111111111111', 'claude', 'dev001']);
  for (const piece of ['결제 화면 고치기', '- 시험 돌리기', '- src/pay.js', 'npm test']) assert.ok(input.prompt.includes(piece), piece);
  await assert.rejects(ctx.spawn({account: me, sessionId: 'n', parentSessionId: 'unknown', provider: 'claude', packet, operationId: 'x'}), e => e.code === 'NO_SPAWN_ADAPTER', 'no department means a clean failure');
  await assert.rejects(ctx.spawn({account: me, sessionId: 'n', parentSessionId: 'S1', provider: 'claude', packet, operationId: 'y', isCurrent: async () => false}), e => e.code === 'AUTH_CHANGED');
  ctx.officeTasks = () => null;
  await assert.rejects(ctx.spawn({account: me, sessionId: 'n', parentSessionId: 'S1', provider: 'claude', packet, operationId: 'z'}), e => e.code === 'NO_SPAWN_ADAPTER');
});

test('main: the spawn receipt is tied to the task that was really submitted (R2A-P1-2)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  let answer = input => ({ok: true, id: input.id});
  let submits = 0, checks = 0, rows = [], login = true;
  const ctx = {JSON, Object, Map, String, Array, Error, officeHandoff: () => null, officeSameLogin: () => login,
    officeTasks: () => ({submit: async (_a, input) => { submits++; const out = answer(input); if (out?.ok && !rows.some(r => r.id === input.id)) rows.push({id: input.id, status: 'queued'}); return out; },
      snapshot: async () => ({ok: true, tasks: rows})})};
  vm.runInNewContext([mainPiece(main, 'const officeHandoffDepts='), mainPiece(main, 'function officeHandoffPrompt('), mainPiece(main, 'async function officeHandoffSpawn('),
    'this.depts=officeHandoffDepts;this.spawn=officeHandoffSpawn;'].join(String.fromCharCode(10)), ctx);
  ctx.depts.set('S1', 'dev001');
  const packet = {goal: '이어서', remainingTasks: [], changedFiles: [], firstCheckCommand: 'git status', cautions: []};
  const op = '22222222-2222-4222-8222-222222222222';
  const me = {synk_user_id: YUHO.synk_user_id, sessionGeneration: 1};
  answer = () => ({ok: true, id: 'some-other-task'});
  await assert.rejects(ctx.spawn({account: me, sessionId: 'next-2', parentSessionId: 'S1', provider: 'claude', packet, operationId: op}), e => e.code === 'SPAWN_UNCONFIRMED', 'a different task id is not a receipt');
  answer = input => ({ok: true, task: {id: input.id}});
  assert.equal((await ctx.spawn({account: me, sessionId: 'next-2', parentSessionId: 'S1', provider: 'claude', packet, operationId: op})).taskId, op, 'the nested task id shape is accepted');
  // 제출 앞에서 이미 로그인이 바뀌었으면 일을 제출하지 않는다
  const before = submits;
  await assert.rejects(ctx.spawn({account: me, sessionId: 'next-2', parentSessionId: 'S1', provider: 'claude', packet, operationId: op, isCurrent: async () => (checks++, false)}), e => e.code === 'AUTH_CHANGED');
  assert.equal(submits, before, 'nothing is submitted for a login that is no longer current');
  assert.equal(checks, 1);
  // 3차 P1-4: 어댑터 안에서도 넘겨받은 로그인 묶음이 지금 로그인 · 회차와 같아야 한다
  login = false;
  await assert.rejects(ctx.spawn({account: me, sessionId: 'next-2', parentSessionId: 'S1', provider: 'claude', packet, operationId: op}), e => e.code === 'AUTH_CHANGED');
  assert.equal(submits, before, 'an old login generation submits nothing');
  login = true;
});

test('main: a queued-only or immediately failed submit is not reported as a finished next session (3rd P1-5)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  let rows = [], snapshot = async () => ({ok: true, tasks: rows});
  const tasks = {submit: async (_a, input) => ({ok: true, id: input.id})};
  const ctx = {JSON, Object, Map, String, Array, Error, officeHandoff: () => null, officeSameLogin: () => true,
    officeTasks: () => ({...tasks, ...(snapshot ? {snapshot} : {})})};
  vm.runInNewContext([mainPiece(main, 'const officeHandoffDepts='), mainPiece(main, 'function officeHandoffPrompt('), mainPiece(main, 'async function officeHandoffSpawn('),
    'this.depts=officeHandoffDepts;this.spawn=officeHandoffSpawn;'].join(String.fromCharCode(10)), ctx);
  ctx.depts.set('S1', 'dev001');
  const packet = {goal: '이어서', remainingTasks: [], changedFiles: [], firstCheckCommand: 'git status', cautions: []};
  const op = '33333333-3333-4333-8333-333333333333', me = {synk_user_id: YUHO.synk_user_id, sessionGeneration: 1};
  const go = () => ctx.spawn({account: me, sessionId: 'next-3', parentSessionId: 'S1', provider: 'claude', packet, operationId: op});
  await assert.rejects(go(), e => e.code === 'SPAWN_UNCONFIRMED', 'a task that is not in the member list is not a receipt');
  rows = [{id: op, status: 'failed', reason: 'FOLDER'}];
  await assert.rejects(go(), e => e.code === 'FOLDER', 'an immediately failed task is not a finished handoff');
  rows = [{id: op, status: 'interrupted', reason: null}];
  await assert.rejects(go(), e => e.code === 'SPAWN_FAILED');
  rows = [{id: op, status: 'running'}];
  assert.deepEqual(plain((await go()).receipt), {taskId: op, status: 'running'}, 'the receipt carries the real task status');
  snapshot = null;
  await assert.rejects(go(), e => e.code === 'SPAWN_UNCONFIRMED', 'without a task list the submit cannot be confirmed');
});

test('main: the session-department map follows the latest office view, and a failed usage write is retried next tick (R2A-P1-3, R2A-P2-1)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const results = [{ok: false, code: 'HANDOFF_STORAGE'}, {ok: true}];
  const observed = [];
  let login = true;
  const ctx = {JSON, Object, Map, String, Array, Error, officeSameLogin: () => login,
    officeHandoff: () => ({observeUsage: async (_a, sid) => { observed.push(sid); return results.shift() ?? {ok: true}; }, map: () => ({})})};
  vm.runInNewContext([mainPiece(main, 'const officeHandoffDepts='), mainPiece(main, 'const officeUsageSeen='), mainPiece(main, 'async function officeHandoffInto('),
    'this.depts=officeHandoffDepts;this.into=officeHandoffInto;'].join(String.fromCharCode(10)), ctx);
  const me = {synk_user_id: YUHO.synk_user_id, sessionGeneration: 1};
  await ctx.into({available: true, assignments: {S1: 'dev001', S2: 'mkt001'}}, me);
  assert.deepEqual([...ctx.depts], [['S1', 'dev001'], ['S2', 'mkt001']]);
  await ctx.into({available: true, assignments: {S2: 'plan01'}}, me);
  assert.deepEqual([...ctx.depts], [['S2', 'plan01']], 'a session whose placement disappeared keeps no old department');
  await ctx.into({available: true}, me);
  assert.equal(ctx.depts.size, 0);
  const usage = {S1: {provider: 'claude', input: 900, contextWindow: 1000}};
  await ctx.into({available: true, usage}, me);
  await ctx.into({available: true, usage}, me);
  await ctx.into({available: true, usage}, me);
  assert.deepEqual(observed, ['S1', 'S1'], 'the failed write is sent again, then the same usage is not repeated');
  // 3차 P1-6: 이전 회원 · 회차의 늦은 판은 공용 세션-부서 맵을 덮지 않고 사용량도 넘기지 않는다
  await ctx.into({available: true, assignments: {S9: 'dev001'}}, me);
  login = false;
  const late = await ctx.into({available: true, assignments: {S9: 'old999'}, usage: {S9: {provider: 'claude', input: 950, contextWindow: 1000}}}, {...me, sessionGeneration: 0});
  assert.deepEqual([...ctx.depts], [['S9', 'dev001']], 'the late view of an old login leaves the map alone');
  assert.equal(late.usage, undefined, 'usage numbers never go to the screen');
  assert.deepEqual(observed, ['S1', 'S1'], 'no usage of the old login reaches the handoff host');
});

test('main: the export plan collector reads every department and keeps the newest valid plan (P1-5)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const snaps = {a: {ok: true, read: {at: 10, status: 'ok', paragraphs: [{text: '옛'}]}}, b: {ok: true, read: {at: 30, status: 'ok', paragraphs: [{text: '새'}]}},
    c: {ok: true, read: {at: 99, status: 'failed', paragraphs: [{text: '실패'}]}}, d: {ok: false}};
  const ctx = {require: name => require(path.join(__dirname, '..', 'src', name)), Array, String,
    solioOfficeView: async () => ({departments: [{id: 'a', name: '기획부'}, {id: 'b', name: '운영부'}, {id: 'c', name: '기획 2팀'}, {id: 'd', name: '개발부'}]}),
    officeCall: async work => work(null, YUHO), officeTasks: () => ({features: {snapshot: async (_a, {departmentId}) => snaps[departmentId]}})};
  vm.runInNewContext(mainPiece(main, 'async function solioBizplanView(') + String.fromCharCode(10) + 'this.view=solioBizplanView;', ctx);
  assert.equal((await ctx.view()).read.paragraphs[0].text, '새');
});

/* ── 8. main 채널 줄 ── */
test('main: the new channels are in handlers, go through the signed-in platform gate, and reach accountChanged', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const channels = ['solio-export-preview', 'solio-export-run', 'solio-export-open', 'pc-audit-snapshot', 'pc-audit-run', 'pc-audit-open-setting',
    'oneclick-inspect-snapshot', 'oneclick-inspect-run', 'oneclick-refresh-office', 'site-probe-snapshot', 'site-probe-add', 'site-probe-remove', 'site-probe-run'];
  for (const c of channels) assert.match(main, new RegExp(`^ {4}'synk:${c}':[^\\n]*=>solioHostCall\\(`, 'm'), c);
  // 점검실 · 사무실 원클릭: 바뀜 알림과 계정 전환 배선
  for (const c of ['oneclick-inspect-changed', 'site-probe-changed']) assert.match(main, new RegExp(`sendDesktop\\('synk:${c}'\\)`), c);
  assert.match(main, /function solioHostsAccountChanged\(state\)\{[^\n]*oneclickInspectorService\?\.accountChanged\(\);siteProbeService\?\.accountChanged\(\);/);
  assert.match(main, /createOneclickInspector\(\{getAuthState:accountStatus,[^\n]*isPackaged:packaged,/, 'the installed app passes isPackaged so only the operations copy runs');
  assert.match(main, /createSiteProbe\(\{userData:app\.getPath\('userData'\),getAuthState:accountStatus,/);
  for (const c of ['handoff-status', 'handoff-trigger']) assert.match(main, new RegExp(`^ {4}'synk:office-${c}':[^\\n]*=>officeCall\\(`, 'm'), c);
  assert.match(main, /function applyHandWiredAuth\(state,\{accountData\}\)\{\r?\n[^\n]*ideaOffice\?\.loginChanged\(\);solioHostsAccountChanged\(state\);/);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  for (const c of channels) assert.match(preload, new RegExp(`'synk:${c}'`), 'preload uses ' + c);
  const ctx = {runtime: {clientId: 'platform'}, smoke: false, status: {signedIn: false, account: null}, accountStatus: () => ctx.status};
  const line = start => main.split(/\r?\n/).find(l => l.startsWith(start));
  vm.runInNewContext(line('function solioHostCall('), ctx);
  assert.deepEqual(plain(ctx.solioHostCall(() => assert.fail('not made'), () => ({ok: true}))), {ok: false, code: 'SIGN_IN_REQUIRED'});
  ctx.runtime.clientId = 'world';
  assert.deepEqual(plain(ctx.solioHostCall(() => assert.fail('not made'), () => ({ok: true}))), {ok: false, code: 'LAUNCHER_ONLY'});
});

test('main: the secret hygiene check sees only this member\'s department and added office folders, and nothing when the office is closed', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const ctx = {view: null, officeCall: async work => { if (ctx.view === 'throw') throw new Error('office down'); return work({snapshot: async account => { ctx.account = account; return ctx.view; }}, {synk_user_id: YUHO.synk_user_id, sessionGeneration: 3}); }};
  vm.runInNewContext(mainPiece(main, 'async function oneclickOfficeRoots(') + String.fromCharCode(10) + 'this.roots=oneclickOfficeRoots;', ctx);
  ctx.view = {ok: true, available: true, departments: [{folder: 'C:\\work\\a'}, {folder: null}, {}, {folder: 'C:\\work\\b'}], roots: {claude: ['C:\\Users\\x\\.claude\\projects'], added: ['D:\\code\\c']}};
  assert.deepEqual(plain(await ctx.roots()), ['C:\\work\\a', 'C:\\work\\b', 'D:\\code\\c'], 'default watch roots are not repositories to scan');
  assert.equal(ctx.account.sessionGeneration, 3, 'read through the member login');
  for (const view of [{ok: true, available: false}, {ok: false, code: 'NOT_ALLOWED'}, {ok: false, code: 'NOT_AVAILABLE'}]) {
    ctx.view = view;
    assert.deepEqual(plain(await ctx.roots()), [], JSON.stringify(view));
  }
  // 읽지 못한 것은 「폴더 없음」(빈 목록)이 아니라 「모름」(null)이라 점검실이 idle 대신 unknown을 보인다
  for (const view of [{ok: false, code: 'STORAGE'}, null, 'throw']) {
    ctx.view = view;
    assert.equal(await ctx.roots(), null, JSON.stringify(view));
  }
});

test('auto-reply mail send: the task runtime builds a separate send host from the mail options, binds it to the login, and stops it on account change', async t => {
  const runtime = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-task-runtime.cjs'), 'utf8');
  // P1-4: 발송 OAuth 설정은 발송 전용(readSendClients)이고, 읽기 전용 메일의 readMailClients로 물러나지 않는다
  // 2차 P1-5: 읽기 전용 설정(readMailClients)은 readOnlyClients로만 넘긴다. 발송 동의 · 보내기에 쓰는 clients는 여전히 발송 전용이다
  // 3차 P1-1: 읽지 못하면 {}를 주는 readMailClients 대신 없음 · 있음 · 모름을 가르는 readGmailClientState를 넘긴다
  // 12-05: 패키징 기본값(runtime.mailSend → mailOptions.bundledSendClients)을 발송 전용 readSendClients의 셋째 차례로만 넘긴다
  assert.match(runtime, /createAutoReplyMailSend\(\{userData,secrets:mailOptions\.secrets,current,authorized,openExternal:mailOptions\.openExternal,\s*clients:\(\)=>mailSendModule\.readSendClients\(undefined,process\.env,mailOptions\.bundledSendClients\|\|null\),readOnlyClients:mailOptions\.readOnlyClients\|\|require\('\.\/office-mail-vault\.cjs'\)\.readGmailClientState\}\)/);
  assert.doesNotMatch(runtime.slice(runtime.indexOf('const mailSendModule'), runtime.indexOf('const isCurrent')), /clients:[^,}]*readMailClients|mail-oauth-clients/, '발송 clients 자리에 읽기 전용 설정이 들어가지 않는다');
  const sendSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-auto-reply-mail-send.cjs'), 'utf8');
  assert.doesNotMatch(sendSrc, /readMailClients|['"]mail-oauth-clients\.json/, '발송 본체는 읽기 전용 설정 파일을 직접 읽지 않는다');
  assert.match(sendSrc, /if \(provider === 'gmail'\) await separateProject\(client\.id\);/, '발송 연결 전에 프로젝트 번호를 견준다');
  assert.match(runtime, /inquiryChannels:\['mail'\],mailSend,/);
  assert.match(runtime, /accountChanged\(next\)\{mailSend\?\.accountChanged\(next\);accountChanged\(next\);\}/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /function applyHandWiredAuth\(state,\{accountData\}\)\{\r?\n[^\n]*officeEmployeeTasks\?\.accountChanged\(officeLoginOf\(state\)\)/, 'a login change reaches the task runtime');
  // The send host the feature sees is bound to the signed-in account and exposes only four calls.
  const {createOfficeFeatures} = require('../src/office-features.cjs');
  const seen = [], live = {synk_user_id: 'owner-1234567890', sessionGeneration: 1};
  const host = {status: async a => { seen.push(['status', a]); return {ok: true, configured: {gmail: true, outlook: false}, connections: [{provider: 'gmail', address: 'office@example.test', connectedAt: 1}]}; },
    connect: async (a, p) => { seen.push(['connect', a, p]); return {ok: true}; }, disconnect: async (a, p) => { seen.push(['disconnect', a, p]); return {ok: true}; }, sendMessage: async (a, input) => { seen.push(['send', a, input]); return {ok: true}; }};
  const userData = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'solio-wire-send-'));
  t.after(() => fs.rmSync(userData, {recursive: true, force: true}));
  const f = createOfficeFeatures({userData, departments: async () => [{id: 'mkt001', name: '마케팅부'}], isCurrent: a => a.synk_user_id === live.synk_user_id, mailSend: host});
  const s = await f.snapshot(live, {feature: 'auto-reply', departmentId: 'mkt001'});
  assert.deepEqual([s.ok, s.channels.mail.officialConsent, s.channels.mail.connectedLabel, s.channels.sns.mode], [true, true, 'Gmail, office@example.test', 'draft_only']);
  assert.equal(seen[0][1], live);
  await f.act(live, {feature: 'auto-reply', departmentId: 'mkt001', action: 'channel-connect', args: {channelId: 'mail', provider: 'gmail'}});
  assert.deepEqual(seen.find(x => x[0] === 'connect'), ['connect', live, 'gmail']);
  // Other features never receive the send host.
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'office-features.cjs'), 'utf8');
  assert.match(src, /mailSend:feature==='auto-reply'&&mailSend\?Object\.freeze\(\{status:\(\)=>mailSend\.status\(a\),connect:p=>mailSend\.connect\(a,p\),disconnect:p=>mailSend\.disconnect\(a,p\),send:input=>mailSend\.sendMessage\(a,input\)\}\):null/);
  // The real runtime wires accountChanged through to the send host.
  const {createTaskRuntime} = require('../src/office-task-runtime.cjs');
  const rt = createTaskRuntime({userData, current: () => live, office: async () => ({allowed: async () => true, snapshot: async () => ({available: false})}), model: async () => ({}), changed() {},
    mailOptions: {secrets: {available: () => false}, openExternal: async () => {}}});
  t.after(() => rt.close());
  assert.equal(typeof rt.mailSend?.sendMessage, 'function');
  const heard = [];
  rt.mailSend.accountChanged = next => heard.push(next);
  rt.accountChanged(null);
  assert.deepEqual(heard, [null]);
});

test('motif phase 2: main allows the seven new actions and passes the secure options; preload rebuilds them and remote destinations strictly', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const actions = ['setCloudSync', 'syncNow', 'rotateEncryptionKey', 'enableE2eSync', 'disableE2eSync', 'unlockE2eSync', 'manageRemoteMcp'];
  const set = main.match(/const SOLIO_MOTIF_ACTIONS=new Set\(\[([^\]]*)\]\);/)?.[1] || '';
  for (const action of actions) {
    assert.ok(set.includes(`'${action}'`), action);
    assert.ok(preload.includes(`case '${action}'`), action);
  }
  assert.match(main, /createDesktopSolioMotif\(\{[^\n]*\n\s*safeStorage,getAccessToken:\(\)=>auth\.getAccessToken\(\),fetcher:[^\n]*resourcesPath:process\.resourcesPath,motifNodeSha256:runtime\.motifNodeSha256\|\|null\}\)/);
  assert.ok(preload.includes(String.raw`/^remote_mcp:(?:gemini_web|claude_web|mobile_web|custom:[A-Za-z0-9_-]{4,64})$/`));
  const { REMOTE_DEST_RE } = require('../src/solio-motif-desktop.cjs');
  for (const ok of ['remote_mcp:gemini_web', 'remote_mcp:claude_web', 'remote_mcp:mobile_web', 'remote_mcp:custom:smt_0123456789abcdef']) assert.ok(REMOTE_DEST_RE.test(ok), ok);
  for (const bad of ['remote_mcp:custom:', 'remote_mcp:other', 'remote_mcp:custom:../x', 'card_copy']) assert.equal(REMOTE_DEST_RE.test(bad), false, bad);
});

test('GC6: 실제 preload 다리가 remote_mcp:gemini_web 동의는 통과시키고 remote_mcp:bad · 잘못된 복구 암호는 IPC 전에 거부한다', async () => {
  const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const exposed = [];
  const calls = [];
  const ipcRenderer = {
    invoke: async (...a) => { calls.push(a); return { ok: true }; },
    send: () => {},
    on: () => {},
    removeListener: () => {},
  };
  vm.runInNewContext(preloadSource, { require: () => ({ contextBridge: { exposeInMainWorld: (name, value) => exposed.push([name, value]) }, ipcRenderer, webUtils: { getPathForFile: () => '' } }), process: { argv: [] } });
  const motif = exposed.find(([name]) => name === 'synkDesktop')[1].solioMotif;
  assert.deepEqual(calls.splice(0).map(x => x[0]), ['synk:auth-key']);
  const ok = await motif.act('updateConsent', { destinationId: 'remote_mcp:gemini_web', destinationConsented: true });
  assert.equal(ok.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'synk:solio-motif-act');
  assert.equal(calls[0][1], 'updateConsent');
  assert.equal(JSON.stringify(calls[0][2]), JSON.stringify({ destinationId: 'remote_mcp:gemini_web', destinationConsented: true }));
  for (const bad of ['remote_mcp:bad', 'remote_mcp:custom:../x', 'remote_mcp:']) {
    const r = await motif.act('updateConsent', { destinationId: bad, destinationConsented: true });
    assert.notEqual(r?.ok, true, bad);
  }
  assert.equal(calls.length, 1, '잘못된 목적지는 본체로 가지 않는다');
  // GA5: NFC 정규화 뒤 코드포인트 12자 이상 512자 이하만 본체로 보낸다
  assert.notEqual((await motif.act('unlockE2eSync', { passphrase: '가'.normalize('NFD').repeat(11) }))?.ok, true);
  assert.equal(calls.length, 1);
  assert.equal((await motif.act('unlockE2eSync', { passphrase: '가'.normalize('NFD').repeat(12) })).ok, true);
  assert.notEqual((await motif.act('enableE2eSync', { passphrase: '😀'.repeat(513) }))?.ok, true);
  assert.equal((await motif.act('enableE2eSync', { passphrase: '😀'.repeat(512) })).ok, true);
  assert.equal(calls.length, 3);
});

test('main: 정해진 때에 하는 일은 창을 열지 않아도 시계가 서고, 로그인 변경 · 깨어남 · 종료 · 지우기가 모두 닿는다(12-17)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  for (const ch of ['snapshot', 'act']) assert.match(main, new RegExp(`^ {4}'synk:solio-bots-${ch}':[^\\n]*=>solioHostCall\\(solioBots,`, 'm'), ch);
  assert.match(main, /careNotifications\.start\(\);\r?\n {2}\}\r?\n {2}startSolioBots\(\);\r?\n {2}startStandard\(\);\r?\n\}/, '로그인 서비스가 선 바로 뒤. 숨은 시작도 이 길을 지난다');
  assert.match(main, /function startSolioBots\(\)\{\r?\n {2}if\(runtime\.clientId!=='platform'\|\|smoke\|\|solioBotsWake\)return;/);
  assert.match(main, /solioBotsWake=\(\)=>solioBotsService\?\.poke\(\);\r?\n {2}app\.once\('will-quit',\(\)=>solioBotsService\?\.close\(\)\);/);
  assert.match(main, /try\{require\('electron'\)\.powerMonitor\.on\('resume',solioBotsWake\);\}catch\{\}\r?\n {2}try\{writeGuard\.outside\(solioBots\);\}catch\{\}\r?\n\}/, '이 일이 서지 못해도 창은 뜬다');
  assert.match(main, /function solioHostsAccountChanged\(state\)\{[^\n]*solioBotsService\?\.accountChanged\(\);/);
  assert.match(main, /row\('bots',own,\(\)=>solioBotsService\?\.accountChanged\(\)\)/);
  // 설치한 앱 하나만 돈다. 원문 주소는 본체가 번호로 짓고 출처 목록을 지난다
  assert.match(main, /available:\(\)=>quitSequence\.accepting\(\)&&\(!packaged\|\|noticeInstallOwner\(\)\)/);
  assert.match(main, /openSource:no=>noticeOpener\(detail\(no\),BIZINFO_SOURCES\)/);
  // 창이 보이거나 초점을 받을 때 연 날을 적는다. 무료 계정이 오래 쉰 뒤 다시 도는 길은 이것뿐이다(화면 다리에는 없다)
  assert.match(main, /if\(isPlatform\)for\(const event of \['show','focus'\]\)window\.on\(event,\(\)=>\{[^\n]*solioBotsService\?\.opened\(\);\}\);/);
  const {handWiredScope} = require('../src/hand-wired-scopes.cjs');
  assert.equal(handWiredScope('synk:solio-bots-act').product, 'bots');
});

test('main: 요금제와 크레딧은 손 배선 길로만 열리고, 로그인 변경과 종료가 닿으며, 이 PC의 회원 자료 뿌리를 쓰지 않는다(2단계 설계 10장)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  for (const ch of ['snapshot', 'act', 'terms']) assert.match(main, new RegExp(`^ {4}'synk:solio-plan-${ch}':[^\\n]*=>solioHostCall\\(solioPlan,`, 'm'), ch);
  assert.match(main, /'synk:solio-plan-snapshot':fresh=>solioHostCall\(solioPlan,service=>service\.snapshot\(\{fresh:fresh===true\}\)\)/, '새로 묻기는 참일 때만');
  assert.match(main, /solioPlanService=require\('\.\/solio-plan\.cjs'\)\.createSolioPlan\(\{getAuthState:accountStatus,getAccessToken:\(\)=>auth\.getAccessToken\(\),/);
  assert.match(main, /openExternal:url=>shell\.openExternal\(url\),changed:\(\)=>sendDesktop\('synk:solio-plan-changed'\)\}\);\r?\n {2}app\.once\('will-quit',\(\)=>solioPlanService\?\.dispose\(\)\);/, '종료 때 기다리던 다시 묻기를 거둔다');
  assert.match(main, /function solioHostsAccountChanged\(state\)\{[^\n]*solioPlanService\?\.accountChanged\(\);/);
  const {handWiredScope} = require('../src/hand-wired-scopes.cjs');
  const {NO_COMPARTMENT} = require('../src/write-guard.cjs');
  for (const ch of ['synk:solio-plan-snapshot', 'synk:solio-plan-act', 'synk:solio-plan-terms', 'synk:solio-plan-changed']) assert.deepEqual(handWiredScope(ch), {product: null, compartment: NO_COMPARTMENT}, ch);
});

test('main: 맡기기는 손 배선 길로만 열리고, 로그인 변경과 종료가 닿으며, 이 PC의 회원 자료 뿌리를 쓰지 않는다(3단계 설계 10장)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  for (const ch of ['snapshot', 'act', 'open']) assert.match(main, new RegExp(`^ {4}'synk:solio-hand-${ch}':[^\\n]*=>solioHostCall\\(solioHand,`, 'm'), ch);
  assert.match(main, /'synk:solio-hand-snapshot':fresh=>solioHostCall\(solioHand,service=>service\.snapshot\(\{fresh:fresh===true\}\)\)/, '새로 묻기는 참일 때만');
  assert.match(main, /solioHandService=require\('\.\/solio-hand\.cjs'\)\.createSolioHand\(\{getAuthState:accountStatus,getAccessToken:\(\)=>auth\.getAccessToken\(\),/);
  assert.match(main, /openExternal:url=>shell\.openExternal\(url\),changed:\(\)=>sendDesktop\('synk:solio-hand-changed'\)\}\);\r?\n {2}app\.once\('will-quit',\(\)=>solioHandService\?\.dispose\(\)\);/, '종료 때 기다리던 다시 묻기를 거둔다');
  assert.match(main, /function solioHostsAccountChanged\(state\)\{[^\n]*solioHandService\?\.accountChanged\(\);/);
  const {handWiredScope} = require('../src/hand-wired-scopes.cjs');
  const {NO_COMPARTMENT} = require('../src/write-guard.cjs');
  for (const ch of ['synk:solio-hand-snapshot', 'synk:solio-hand-act', 'synk:solio-hand-open', 'synk:solio-hand-changed']) assert.deepEqual(handWiredScope(ch), {product: null, compartment: NO_COMPARTMENT}, ch);
  // 화면은 런처 창의 다리에서만 맡기기를 받는다
  const launcher = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'launcher.mjs'), 'utf8');
  assert.match(launcher, /solioHand:bridge\?\.solioHand\|\|null/);
});

test('main: 정본 · 디자인실은 플랫폼 창 로그인 회원에게 열리고, 로그인 변경과 종료가 소켓 호스트에 닿는다(12-08)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /function applyHandWiredAuth\(state,\{accountData\}\)\{\r?\n[^\n]*solioDesignAccountChanged\(state\);/);
  assert.match(main, /function solioDesignAccountChanged\(state\)\{if\(runtime\.clientId!=='platform'\|\|smoke\)return;[^\n]*\?\.accountChanged\(\);/);
  assert.match(main, /step\('design',0,solioDesignService,service=>\{[^\n]*return service\.close\(\);\}\)/);
  assert.match(main, /designAdapters:createSolioByokDesignProviders\(\)/);
  for (const ch of ['synk:solio-canon-snapshot', 'synk:solio-canon-act', 'synk:solio-design-snapshot', 'synk:solio-design-act']) {
    assert.match(main, new RegExp(`'${ch}':[^\\n]*solioHostCall\\(solio(Canon|Design),`), ch);
  }
  // 정해진 동작 이름만 서비스 함수로 간다
  const actions = new Set();
  for (const name of ['SOLIO_CANON_ACTIONS', 'SOLIO_DESIGN_ACTIONS']) {
    const m = main.match(new RegExp(`const ${name}=new Set\\(\\[([^\\]]+)\\]\\)`));
    assert.ok(m, name);
    for (const a of m[1].match(/'[^']+'/g)) actions.add(a.slice(1, -1));
  }
  const {createDesktopSolioDesign} = require('../src/solio-design-desktop.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-wiring-design-'));
  made.push(dir);
  const design = createDesktopSolioDesign({userData: dir, getAuthState: auth().get, deps: {llm: {describe: () => ({mode: 'none'}), runJson: async () => ({ok: false, code: 'NO_AI'})}, images: null, fetchSignals: null}});
  const canon = require('../src/solio-canon.cjs').createSolioCanon({userData: dir, getAuthState: auth().get});
  for (const a of actions) assert.ok(typeof design[a] === 'function' || typeof canon[a] === 'function', a);
  assert.ok(!actions.has('handleRequest') && !actions.has('close') && !actions.has('accountChanged') && !actions.has('socketPath'), '내부 함수는 화면에서 부를 수 없다');
});

/* ── R1 (GA1~GA15): BYOK 디자인 어댑터 · 원장 · 앱, 디자인 HTML 계측, 시장 수요 정본 오류, 디자인실 시작 재시도 ── */
const {createSolioByokDesignProviders, DESIGN_OUTPUT, DESIGN_TIMEOUT, satisfiesSchema} = require('../src/solio-byok-providers.cjs');
const DESIGN_KEYS = {openai: 'sk-' + 'design-fixture-key-'.repeat(2), claude: 'sk-ant-' + 'design-fixture-key'.repeat(2), gemini: 'AIza' + 'G'.repeat(35)};
const PNG_BYTES = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const jsonReply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
/* 기다림이 끝날 때까지 답하지 않는 공급자(부른 쪽 신호가 끊기면 그 이유로 실패) */
const hangingFetch = sent => (url, init) => { sent?.push({url, init}); return new Promise((_, reject) => {
  if (init.signal.aborted) reject(init.signal.reason); else init.signal.addEventListener('abort', () => reject(init.signal.reason), {once: true}); }); };
async function rejection(promise) { try { await promise; } catch (e) { return e; } assert.fail('expected a rejection'); }

test('BYOK design adapters: active models, standard prices and request bodies (GA1 · GA2 · GA3)', async () => {
  const sent = [];
  const b64 = PNG_BYTES.toString('base64');
  const fetch = async (url, init) => {
    sent.push({url, body: JSON.parse(init.body), signal: init.signal});
    if (url.includes('anthropic')) return jsonReply({content: [{type: 'text', text: '{"ok":true}'}], usage: {input_tokens: 12, output_tokens: 7}});
    if (url.includes('images/generations')) return jsonReply({data: [{b64_json: b64}], usage: {input_tokens: 20, output_tokens: 1000}});
    return jsonReply({candidates: [{content: {parts: [{text: '설명'}, {inlineData: {mimeType: 'image/png', data: b64}}]}}], usageMetadata: {promptTokenCount: 10, totalTokenCount: 1130}});
  };
  const d = createSolioByokDesignProviders({fetch});
  // GA1: Sonnet 5.5, $2 / $10 per MTok
  const claude = d.claude.text.prepare({prompt: '빵집 랜딩'});
  assert.equal(claude.model, 'claude-sonnet-5-6');
  assert.deepEqual(claude.rates, {inputMicrosPerMillion: 2000000, outputMicrosPerMillion: 10000000});
  assert.equal(claude.maxTokens.outputTokens, DESIGN_OUTPUT);
  const said = await d.claude.text.execute({key: DESIGN_KEYS.claude, ...claude});
  assert.deepEqual(said, {value: '{"ok":true}', usage: {inputTokens: 12, outputTokens: 7}});
  assert.deepEqual(sent[0].body, {model: 'claude-sonnet-5-6', max_tokens: DESIGN_OUTPUT, service_tier: 'standard_only', messages: [{role: 'user', content: '빵집 랜딩'}]});
  // GA2: gpt-image-2.6-flare, JPEG
  const img = d.openai.image.prepare({prompt: '새벽 빵집', size: '1536x1024'});
  assert.equal(img.model, 'gpt-image-2.6-flare');
  assert.deepEqual(img.rates, {inputMicrosPerMillion: 5000000, outputMicrosPerMillion: 30000000});
  assert.equal(img.maxTokens.outputTokens, 6240);
  const pic = await d.openai.image.execute({key: DESIGN_KEYS.openai, ...img});
  assert.deepEqual(sent[1].body, {model: 'gpt-image-2.6-flare', prompt: '새벽 빵집', n: 1, size: '1536x1024', quality: 'medium', complexity: 'medium', output_format: 'jpeg', moderation: 'auto'});
  assert.equal(pic.mime, 'image/jpeg');
  assert.ok(pic.binary.equals(PNG_BYTES));
  assert.deepEqual(pic.usage, {inputTokens: 20, outputTokens: 1000});
  // GA2 · GA3 · r5 GA3: gemini-3.1-flash-image, 공식 표준 단가(입력 $0.50 · 추론 $3 · 이미지 출력 $60=20x/MTok), 비율 · 1K
  const gem = d.gemini.image.prepare({prompt: '새벽 빵집', size: '1024x1536'});
  assert.equal(gem.model, 'gemini-3.1-flash-image');
  assert.deepEqual(gem.rates, {inputMicrosPerMillion: 500000, outputMicrosPerMillion: 3000000});
  assert.deepEqual(gem.maxTokens, {inputTokens: Buffer.byteLength('새벽 빵집') + 1024, outputTokens: 40960});
  const gpic = await d.gemini.image.execute({key: DESIGN_KEYS.gemini, ...gem});
  assert.equal(sent[2].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent');
  assert.deepEqual(sent[2].body, {contents: [{role: 'user', parts: [{text: '새벽 빵집'}]}], generationConfig: {candidateCount: 1, maxOutputTokens: 2048, responseModalities: ['IMAGE'], imageConfig: {aspectRatio: '2:3', imageSize: '1K'}}});
  assert.equal(gpic.mime, 'image/png');
  assert.ok(gpic.binary.equals(PNG_BYTES));
  assert.deepEqual(gpic.usage, {inputTokens: 10, outputTokens: 22400});
  for (const [size, ratio] of [['1536x1024', '3:2'], ['1024x1024', '1:1']]) {
    await d.gemini.image.execute({key: DESIGN_KEYS.gemini, ...d.gemini.image.prepare({prompt: 'x', size})});
    assert.equal(sent.at(-1).body.generationConfig.imageConfig.aspectRatio, ratio);
  }
  assert.ok(sent.every(s => s.signal instanceof AbortSignal));
});

test('BYOK design adapters: maxTokens is defaulted only when omitted and refused out of range before any reservation (GA6)', () => {
  const d = createSolioByokDesignProviders({fetch: async () => assert.fail('no send')});
  assert.equal(d.openai.text.prepare({prompt: 'x'}).request.out, DESIGN_OUTPUT);
  assert.equal(d.openai.text.prepare({prompt: 'x', maxTokens: 256}).maxTokens.outputTokens, 256);
  assert.equal(d.openai.text.prepare({prompt: 'x', maxTokens: DESIGN_OUTPUT}).request.out, DESIGN_OUTPUT);
  for (const bad of [0, 255, DESIGN_OUTPUT + 1, 1000.5, '1000', null, NaN]) {
    assert.throws(() => d.claude.text.prepare({prompt: 'x', maxTokens: bad}), e => e.code === 'invalid_max_tokens' && e.unbilled === true, String(bad));
  }
});

test('BYOK design adapters: timeouts and caller signals end as TIMEOUT, with the right billing hint (GA10)', async () => {
  assert.deepEqual(DESIGN_TIMEOUT, {text: 240000, image: 35000});
  const sent = [];
  const d = createSolioByokDesignProviders({fetch: hangingFetch(sent)});
  for (const bad of [0, -1, 1.5, '100', 240001]) assert.throws(() => d.openai.text.prepare({prompt: 'x', timeoutMs: bad}), e => e.code === 'invalid_timeout', String(bad));
  assert.throws(() => d.openai.image.prepare({prompt: 'x', timeoutMs: 35001}), e => e.code === 'invalid_timeout');
  assert.equal(d.openai.image.prepare({prompt: 'x', timeoutMs: 35000}).request.timeoutMs, 35000);
  // 헤더를 기다리다 한도가 지나면 보냈을 수 있으므로 과금 가능(unbilled=false)한 TIMEOUT이다
  const text = d.openai.text.prepare({prompt: 'x', timeoutMs: 30});
  const late = await rejection(d.openai.text.execute({key: DESIGN_KEYS.openai, ...text}));
  assert.deepEqual([late.code, late.unbilled], ['TIMEOUT', false]);
  // 부른 쪽 신호가 끊겨도 TIMEOUT
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 20);
  const cut = await rejection(d.openai.image.execute({key: DESIGN_KEYS.openai, ...d.openai.image.prepare({prompt: 'x'}), signal: stop.signal}));
  assert.deepEqual([cut.code, cut.unbilled], ['TIMEOUT', false]);
  // 이미 끊긴 신호면 한 바이트도 보내지 않는다(unbilled=true)
  const before = sent.length;
  const early = await rejection(d.gemini.text.execute({key: DESIGN_KEYS.gemini, ...d.gemini.text.prepare({prompt: 'x'}), signal: AbortSignal.abort()}));
  assert.deepEqual([early.code, early.unbilled], ['TIMEOUT', true]);
  assert.equal(sent.length, before);
  assert.equal((await rejection(d.gemini.text.execute({key: DESIGN_KEYS.gemini, ...d.gemini.text.prepare({prompt: 'x'}), signal: 'stop'}))).code, 'invalid_signal');
  // 성공 응답의 본문을 읽다 한도가 지나도 TIMEOUT(과금 가능)이다
  const slowBody = createSolioByokDesignProviders({fetch: async (_url, init) => new Response(new ReadableStream({start(c) {
    c.enqueue(new TextEncoder().encode('{"choices":'));
    init.signal.addEventListener('abort', () => c.error(init.signal.reason), {once: true});
  }}), {status: 200})});
  const body = await rejection(slowBody.openai.text.execute({key: DESIGN_KEYS.openai, ...slowBody.openai.text.prepare({prompt: 'x', timeoutMs: 30})}));
  assert.deepEqual([body.code, body.unbilled], ['TIMEOUT', false]);
});

test('BYOK design adapters: a requested JSON schema is checked on the answer, and a miss is AI_FORMAT with its usage (GA9)', async () => {
  const schema = {type: 'object', required: ['title', 'sections'], properties: {title: {type: 'string'}, count: {type: 'integer'},
    sections: {type: 'array', items: {type: 'object', required: ['id'], properties: {id: {type: 'string'}, wide: {type: 'boolean'}}}}, meta: {type: 'object', properties: {score: {type: 'number'}}}}};
  assert.equal(satisfiesSchema('{"title":"x","sections":[{"id":"a","wide":true}],"count":2,"meta":{"score":1.5}}', schema), true);
  assert.equal(satisfiesSchema('```json\n{"title":"x","sections":[]}\n```', schema), true, '앞뒤 코드 울타리 하나는 벗긴다');
  for (const bad of ['', 'not json', '[]', '{"title":"x"}', '{"title":1,"sections":[]}', '{"title":"x","sections":{}}', '{"title":"x","sections":[{"wide":true}]}',
    '{"title":"x","sections":[{"id":1}]}', '{"title":"x","sections":[],"count":1.5}', '{"title":"x","sections":[],"meta":{"score":"1"}}', '{"title":"x","sections":[],"meta":[]}'])
    assert.equal(satisfiesSchema(bad, schema), false, bad);
  let answer = '{"title":"x"}';
  const d = createSolioByokDesignProviders({fetch: async () => jsonReply({choices: [{message: {content: answer}}], usage: {prompt_tokens: 30, completion_tokens: 40}})});
  const prepared = d.openai.text.prepare({prompt: 'x', schema});
  assert.deepEqual(prepared.request.schema, schema);
  assert.notEqual(prepared.request.schema, schema, '스키마는 새 객체로 다시 만든다');
  const miss = await rejection(d.openai.text.execute({key: DESIGN_KEYS.openai, ...prepared}));
  assert.deepEqual([miss.code, miss.unbilled, miss.usage], ['AI_FORMAT', false, {inputTokens: 30, outputTokens: 40}]);
  answer = '{"title":"x","sections":[{"id":"hero"}]}';
  assert.equal((await d.openai.text.execute({key: DESIGN_KEYS.openai, ...prepared})).value, answer);
  // 스키마가 없으면 예전처럼 글을 그대로 돌려준다
  answer = 'plain';
  assert.equal((await d.openai.text.execute({key: DESIGN_KEYS.openai, ...d.openai.text.prepare({prompt: 'x'})})).value, 'plain');
  for (const bad of ['x', [], {type: 'date'}, {required: 'title'}, {properties: {a: 1}}, {items: []}])
    assert.throws(() => d.openai.text.prepare({prompt: 'x', schema: bad}), e => e.code === 'invalid_schema', JSON.stringify(bad));
});

/* 디자인실 원장 위의 host. patchLedger로 원장의 한 함수를 바꿔 끼울 수 있다(GA7) */
function designHost(t, {fetch, patchLedger, patchStores, designProviders} = {}) {
  const {DatabaseSync} = require('node:sqlite');
  const dir = temp(t, 'solio-byok-design-');
  const db = new DatabaseSync(path.join(dir, 'byok.sqlite'));
  t.after(() => db.close());
  let createSolioByokHost;
  const ledgerPath = require.resolve('../src/byok-fallback-ledger.cjs'), storePath = require.resolve('../src/byok-fallback-store.cjs'), hostPath = require.resolve('../src/solio-byok-host.cjs');
  const ledgerModule = require(ledgerPath), original = ledgerModule.createBudgetLedger;
  const storeModule = require(storePath), originalStores = storeModule.createFallbackStores;
  delete require.cache[hostPath];
  if (patchLedger) ledgerModule.createBudgetLedger = opts => patchLedger(original(opts));
  if (patchStores) storeModule.createFallbackStores = d => patchStores(originalStores(d));
  try { ({createSolioByokHost} = require(hostPath)); } finally { ledgerModule.createBudgetLedger = original; storeModule.createFallbackStores = originalStores; delete require.cache[hostPath]; }
  const mask = input => Buffer.from(input.map(b => b ^ 0x5c));
  const safeStorage = {isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: text => mask(Buffer.from(text)), decryptString: bytes => mask(bytes).toString('utf8')};
  const verify = {async verifyKey() { return true; }, prepare() { throw new Error('unused'); }, async execute() { throw new Error('unused'); }};
  let tick = Date.UTC(2026, 11, 7, 3);
  const host = createSolioByokHost({db, safeStorage, providers: {openai: verify, claude: verify, gemini: verify}, designProviders: designProviders ?? createSolioByokDesignProviders({fetch}),
    platform: 'win32', now: () => tick, getMemberId: () => 'member-design-1', ensureSafeStorageReady: () => true});
  let n = 0;
  const run = (extra = {}) => host.runDesignTask({provider: 'openai', kind: 'text', prompt: '빵집 랜딩', requestId: 'req-ga-' + (++n), ...extra});
  return {host, run, async ready(providers = ['openai']) {
    for (const p of providers) await host.registerKey(p, DESIGN_KEYS[p]);
    host.setPolicy({enabledProviders: providers, limits: {dailyMicros: 50_000_000, monthlyMicros: 200_000_000}});
  }};
}

test('BYOK design host: a paid send without a readable answer still reports the charge, the estimate and the request id (GA4)', async t => {
  const h = designHost(t, {fetch: async () => new Response(new ReadableStream({start(c) { c.enqueue(new TextEncoder().encode('{"data":')); c.error(new Error('socket reset')); }}), {status: 200})});
  await h.ready();
  const out = await h.run({kind: 'image', requestId: 'req-ga4-body'});
  assert.equal(out.route, 'blocked');
  assert.equal(out.reason, 'provider_failure');
  assert.ok(Number.isSafeInteger(out.chargedMicros) && out.chargedMicros > 0, JSON.stringify(out));
  assert.equal(out.settlementEstimated, true);
  assert.equal(out.requestId, 'req-ga4-body');
  // 같은 요청 번호로 다시 보내면 원장이 중복으로 막는다
  assert.equal((await h.run({kind: 'image', requestId: 'req-ga4-body'})).reason, 'duplicate_request');
  assert.deepEqual(await h.host.listPending(), []);
});

test('BYOK design host: a schema miss is settled on the real usage and returned as AI_FORMAT, not as a success (GA9)', async t => {
  let answer = '{"wrong":true}';
  const h = designHost(t, {fetch: async () => jsonReply({choices: [{message: {content: answer}}], usage: {prompt_tokens: 1000, completion_tokens: 2000}})});
  await h.ready();
  const schema = {type: 'object', required: ['title'], properties: {title: {type: 'string'}}};
  const miss = await h.run({schema, requestId: 'req-ga9-miss'});
  // gpt-6-luna 표준 구간(<=272K): 1000 × $0.10 + 2000 × $0.50 per MTok = 100 + 1000 micros (r4 GA5)
  assert.deepEqual([miss.route, miss.reason, miss.chargedMicros, miss.settlementEstimated, miss.requestId], ['blocked', 'AI_FORMAT', 1100, false, 'req-ga9-miss']);
  answer = '{"title":"새벽 빵집"}';
  const ok = await h.run({schema, requestId: 'req-ga9-ok'});
  assert.deepEqual([ok.route, ok.value, ok.chargedMicros, ok.requestId], ['byok', answer, 1100, 'req-ga9-ok']);
  assert.equal((await h.run({kind: 'image', schema})).reason, 'invalid_request', '스키마는 글 요청에만');
  assert.equal((await h.run({maxTokens: 10})).reason, 'invalid_max_tokens', 'GA6: 범위 밖 maxTokens는 예약 전에 거절');
  assert.equal((await h.run({schema: {type: 'date'}})).reason, 'invalid_schema');
  assert.deepEqual(await h.host.listPending(), []);
});

test('BYOK design host: TIMEOUT reaches the caller; a pre-send cancel releases the hold (GA10)', async t => {
  const sent = [];
  const h = designHost(t, {fetch: hangingFetch(sent)});
  await h.ready();
  const late = await h.run({timeoutMs: 30, requestId: 'req-ga10-late'});
  assert.deepEqual([late.reason, late.settlementEstimated, late.requestId], ['TIMEOUT', true, 'req-ga10-late']);
  assert.ok(late.chargedMicros > 0, '보냈을 수 있으므로 상한으로 정산한다');
  const before = sent.length;
  const early = await h.run({signal: AbortSignal.abort(), requestId: 'req-ga10-early'});
  assert.equal(early.reason, 'CANCELLED');
  assert.equal(early.chargedMicros, undefined, '보내기 전 취소는 예약을 잡지도 않고 CANCELLED를 돌려준다');
  assert.equal(sent.length, before);
  assert.equal((await h.run({timeoutMs: 240001})).reason, 'invalid_timeout');
  assert.equal((await h.run({signal: {aborted: false}})).reason, 'invalid_request');
  assert.deepEqual(await h.host.listPending(), []);
});

test('BYOK design host: a throwing beginDispatch releases the reservation, or reports a pending hold when release fails too (GA7)', async t => {
  const sent = [];
  let releaseFails = false;
  const h = designHost(t, {fetch: async (url) => { sent.push(url); return jsonReply({}); }, patchLedger: ledger => ({...ledger,
    beginDispatch: async () => { throw new Error('disk busy'); },
    release: async ticket => { if (releaseFails) throw new Error('disk busy'); return ledger.release(ticket); }})});
  await h.ready();
  const released = await h.run({requestId: 'req-ga7-a'});
  assert.deepEqual(released, {route: 'blocked', reason: 'reservation_unavailable'});
  assert.deepEqual(await h.host.listPending(), [], '예약이 남지 않는다');
  releaseFails = true;
  const stuck = await h.run({requestId: 'req-ga7-b'});
  assert.deepEqual(stuck, {route: 'blocked', reason: 'release_pending', settlementPending: true, requestId: 'req-ga7-b'});
  assert.equal((await h.host.listPending()).length, 1, '못 푼 예약은 복구 목록에 남는다');
  assert.equal(sent.length, 0, '어느 쪽도 공급자에 보내지 않는다');
});

test('BYOK app: requestId is generated only when omitted; schema, timeoutMs and signal reach the adapter; paid failures keep their facts (GA5 · GA4 · GA9 · GA10)', async t => {
  const {createSolioByokApp} = require('../src/solio-byok-app.cjs');
  const dir = temp(t, 'solio-byok-app-ga-');
  const wrapped = Buffer.concat([Buffer.from('DPAPI'), Buffer.from('01000000d08c9ddf0115d1118c7a00c04fc297eb', 'hex'), Buffer.alloc(96, 0x5a)]);
  fs.writeFileSync(path.join(dir, 'Local State'), JSON.stringify({os_crypt: {encrypted_key: wrapped.toString('base64')}}));
  const mask = buf => Buffer.from(buf.map(b => b ^ 0x5a));
  const seen = [];
  let mode = 'ok';
  const designAdapters = {openai: {text: {
    prepare(input) { seen.push(['prepare', input]); return {request: {text: input.prompt}, rates: {inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 1000000}, maxTokens: {inputTokens: 100, outputTokens: 100}, model: 'fake'}; },
    async execute(input) {
      seen.push(['execute', input]);
      if (mode === 'format') throw Object.assign(new Error('AI_FORMAT'), {code: 'AI_FORMAT', unbilled: false, usage: {inputTokens: 10, outputTokens: 20}});
      if (mode === 'timeout') throw Object.assign(new Error('TIMEOUT'), {code: 'TIMEOUT', unbilled: false});
      return {value: '{"a":1}', usage: {inputTokens: 10, outputTokens: 20}};
    }}}};
  const app = createSolioByokApp({directory: dir, sessionDataPath: dir, designAdapters,
    accountStatus: () => ({signedIn: true, account: {synk_user_id: 'member-app-1'}, sessionGeneration: 1}),
    subscriptions: () => ({}), adapters: {openai: {verifyKey: async () => true}},
    safeStorage: {isEncryptionAvailable: () => true, encryptString: text => mask(Buffer.from(text)), decryptString: buf => mask(buf).toString(), getSelectedStorageBackend: () => 'gnome_libsecret'}});
  t.after(() => app.close());
  // GA5: 주어졌는데 틀린 번호는 새 번호로 바꾸지 않고 예약 전에 거절한다
  for (const bad of ['', 'bad id!', 'x'.repeat(81), 123, null, {}]) {
    assert.deepEqual(await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: bad}), {ok: false, code: 'invalid_request'}, JSON.stringify(bad));
  }
  assert.equal(seen.length, 0);
  const {stamp} = await app.call('state', {provider: 'openai', accountId: 'acct-1'});
  assert.equal((await app.call('register', {provider: 'openai', accountId: 'acct-1', stamp, key: DESIGN_KEYS.openai})).ok, true);
  assert.deepEqual(await app.call('policy', {provider: 'openai', accountId: 'acct-1', stamp, enabled: true, dailyMicros: 50_000_000, monthlyMicros: 200_000_000}), {ok: true});
  const schema = {type: 'object', required: ['a']};
  const signal = new AbortController().signal;
  const ok = await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: 'req-app-1', schema, timeoutMs: 5000, signal});
  assert.deepEqual([ok.ok, ok.value, ok.requestId, ok.chargedMicros], [true, '{"a":1}', 'req-app-1', 30]);
  assert.deepEqual(seen[0], ['prepare', {prompt: 'x', maxTokens: undefined, timeoutMs: 5000, schema}]);
  assert.equal(seen[1][1].signal, signal);
  // 생략하면 새 번호
  const fresh = await app.runDesignTask({provider: 'openai', prompt: 'x'});
  assert.match(fresh.requestId, /^[0-9a-f-]{36}$/);
  // 스키마 · 신호의 꼴
  assert.deepEqual(await app.runDesignTask({provider: 'openai', prompt: 'x', schema: 'json'}), {ok: false, code: 'invalid_request'});
  assert.deepEqual(await app.runDesignTask({provider: 'openai', kind: 'image', prompt: 'x', schema}), {ok: false, code: 'invalid_request'});
  assert.deepEqual(await app.runDesignTask({provider: 'openai', prompt: 'x', signal: {}}), {ok: false, code: 'invalid_request'});
  // 이미 과금된 실패: 코드 · 정산액 · 요청 번호를 함께
  mode = 'format';
  assert.deepEqual(await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: 'req-app-format', schema}), {ok: false, code: 'AI_FORMAT', chargedMicros: 30, requestId: 'req-app-format'});
  mode = 'timeout';
  assert.deepEqual(await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: 'req-app-timeout'}),
    {ok: false, code: 'TIMEOUT', chargedMicros: 200, requestId: 'req-app-timeout', settlementEstimated: true});
});

test('design HTML: only real image slots are measured or stripped, jpg is refused, and the design sanitizer enforces the limits (GA11 · GA12 · GA13)', () => {
  const H = require('../src/office-homepage-html.cjs');
  const data = (mime, n) => `data:image/${mime};base64,${'A'.repeat(n)}`;
  // GA13
  assert.equal(H.DESIGN_DATA_IMAGE.test(data('jpeg', 8)), true);
  assert.equal(H.DESIGN_DATA_IMAGE.test(data('jpg', 8)), false);
  assert.doesNotMatch(H.sanitizeHomepageHtml(`<p>x</p><img src="${data('jpg', 40)}">`, {allowEmbeddedImages: true}), /image\/jpg/);
  assert.match(H.sanitizeHomepageHtml(`<p>x</p><img src="${data('jpeg', 40)}">`, {allowEmbeddedImages: true}), /image\/jpeg/);
  // GA12: 본문 글 속 예시는 마크업으로 세고 그대로 둔다. img src · <style> url() · style 속성 url()만 그림이다
  const example = 'data:image/svg+xml;base64,PHN2Zz4=';
  const img = data('png', 100), css = data('webp', 60), inline = data('jpeg', 50);
  const html = `<p>예시: ${example}</p><p title="${data('png', 10)}">x</p><img alt="a" src="${img}"><style>.hero{background:url("${css}")}</style><div style="background:url(&quot;${inline}&quot;)"></div>`;
  const m = H.measureDesignHtml(html);
  assert.deepEqual([m.count, m.total, m.largest, m.badMime], [3, img.length + css.length + inline.length, img.length, false]);
  assert.equal(m.markupBytes, Buffer.byteLength(html) - m.total);
  assert.equal(H.fitsDesignHtml(html), true, '글 속 SVG 예시는 그림 MIME 검사 대상이 아니다');
  const stripped = H.stripEmbeddedImages(html, '');
  assert.ok(stripped.includes(example) && stripped.includes(data('png', 10)), '예시 글과 다른 속성은 지우지 않는다');
  assert.ok(!stripped.includes(img) && !stripped.includes(css) && !stripped.includes(inline));
  assert.equal(H.fitsDesignHtml(`<img src="${data('svg+xml', 10)}">`), false, '실제 그림 자리의 다른 MIME은 거절');
  // GA11: 같은 한도로 다시 재고 넘으면 빈 글
  const page = `<p>${'가'.repeat(200)}</p><img src="${data('png', 400)}"><img src="${data('png', 300)}">`;
  assert.notEqual(H.sanitizeHomepageHtml(page, {allowEmbeddedImages: true}), '');
  assert.equal(H.sanitizeHomepageHtml(page, {allowEmbeddedImages: true, maxMarkupBytes: 300}), '', '마크업 한도');
  assert.equal(H.sanitizeHomepageHtml(page, {allowEmbeddedImages: true, maxImageDataChars: 600}), '', '그림 합계 한도');
  const single = H.sanitizeHomepageHtml(page, {allowEmbeddedImages: true, maxSingleImageDataChars: 350});
  assert.ok(single && !single.includes(data('png', 400)), '한 장 한도를 넘는 그림은 무해화에서 빠진다');
  assert.ok(H.fitsDesignHtml(single, {maxSingleImageDataChars: 350}));
  // 홈페이지 기본 판은 그대로
  assert.notEqual(H.sanitizeHomepageHtml(page), '');
});

test('market-demand: a failing canon merge is surfaced as canonError instead of silently using the department plan (GA14)', async t => {
  const canonModule = require('../src/solio-canon.cjs'), real = canonModule.resolveMergedPlan;
  t.after(() => { canonModule.resolveMergedPlan = real; });
  const o = officeFixture(t, {readCountry: async () => assert.fail('run must not start')});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  await o.act('market-demand', 'plan01', 'set-countries', {countries: ['KR']});
  // 정본 파일이 없는 정상 경우: 부서 계획서를 그대로 쓰고 표시는 없다
  const normal = await o.snap('market-demand', 'plan01');
  assert.equal(normal.plan.ready, true);
  assert.equal(normal.plan.canonError, undefined);
  canonModule.resolveMergedPlan = async () => { throw new Error('canon.json: Unexpected token'); };
  const snap = await o.snap('market-demand', 'plan01');
  assert.equal(snap.ok, true);
  assert.equal(snap.plan.canonError, true);
  assert.deepEqual(snap.plan.industries, normal.plan.industries, '부서 판은 보이되 오류 표시가 함께 간다');
  assert.deepEqual(await o.act('market-demand', 'plan01', 'run', {}), {ok: false, code: 'CANON_ERROR'});
  const direct = await marketHost.latestPlanSnapshot({store: {}, member: YUHO.synk_user_id, dept: {id: 'none'}, io: fs, current: () => true});
  assert.deepEqual(direct, {at: 0, profile: null, snap: null, departmentId: null, canonError: true});
  assert.equal(await marketHost.latestPlanProfile({store: {}, member: YUHO.synk_user_id, dept: {id: 'none'}, io: fs, current: () => true}), null);
});

test('main: a failed design socket start is recorded and retried by the next solioDesign() call (GA15)', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.doesNotMatch(main, /solioDesignService\.start\(\)\.catch\(\(\)=>\{\}\)/, '시작 실패를 버리지 않는다');
  assert.match(main, /function solioDesign\(\)\{[^\n]*\n[^\n]*\}if\(!solioDesignStarted\)void solioDesignStart\(solioDesignService\);return solioDesignService;\}/);
  const from = main.indexOf('let solioDesignStarted='), to = main.indexOf('return solioDesignStarting;\n}', from) + 'return solioDesignStarting;\n}'.length;
  assert.ok(from > 0 && to > from);
  const warned = [];
  const box = {console: {warn: (...a) => warned.push(a)}, Promise, Date, Error, Object};
  vm.runInNewContext(`let solioDesignService=null;${main.slice(from, to)}
    this.api={set:s=>{solioDesignService=s;},start:()=>solioDesignStart(solioDesignService),state:()=>({started:solioDesignStarted,error:solioDesignStartError,starting:!!solioDesignStarting})};`, box);
  const answers = [{ok: false, code: 'SOCKET'}, Promise.reject(Object.assign(new Error('x'), {code: 'EACCES'})), {ok: true}];
  let calls = 0;
  box.api.set({start: () => { const a = answers[calls++]; return a; }});
  await box.api.start();
  assert.deepEqual(plain(box.api.state()), {started: false, error: {code: 'SOCKET', at: box.api.state().error.at}, starting: false});
  await box.api.start();
  assert.equal(box.api.state().error.code, 'EACCES');
  await box.api.start();
  assert.deepEqual([box.api.state().started, box.api.state().error, calls], [true, null, 3]);
  await box.api.start();
  assert.equal(calls, 3, '시작한 뒤에는 다시 부르지 않는다');
  assert.equal(warned.length, 2);
  // 시작하는 동안에는 겹쳐 부르지 않는다
  const fresh = {console: {warn() {}}, Promise, Date, Error, Object};
  vm.runInNewContext(`let solioDesignService=null;${main.slice(from, to)}
    this.api={set:s=>{solioDesignService=s;},start:()=>solioDesignStart(solioDesignService),state:()=>({started:solioDesignStarted})};`, fresh);
  let release, opened = 0;
  fresh.api.set({start: () => { opened++; return new Promise(r => { release = r; }); }});
  const first = fresh.api.start();
  assert.equal(fresh.api.start(), first);
  await Promise.resolve();
  release({ok: true});
  await first;
  assert.deepEqual([opened, fresh.api.state().started], [1, true]);
});

test('r2 Wave 1 regressions (GA1~GA10, GB1~GB4, GC10, GG14): account_changed/meterOverrun, pre-send cancel & beginDispatch false & release_pending, schema wire+strict, image quote+aspect, design href strip & CSS string literal, planBrief canonError, preload competitors+sourceKind, loginOf generation', async t => {
  const {createSolioByokApp} = require('../src/solio-byok-app.cjs');
  const {createSolioByokDesignProviders, satisfiesSchema} = require('../src/solio-byok-providers.cjs');
  const H = require('../src/office-homepage-html.cjs');
  const C = require('../src/solio-design-common.cjs');

  // GC10: sessionGeneration 누락 시 유효 로그인으로 취급하지 않는다
  assert.equal(C.loginOf(() => ({signedIn: true, account: {synk_user_id: 'u1'}})), null);
  assert.equal(C.loginOf(() => ({signedIn: true, account: {synk_user_id: 'u1'}, sessionGeneration: -1})), null);
  assert.equal(C.loginOf(() => ({signedIn: true, account: {synk_user_id: 'u1'}, sessionGeneration: 2})).generation, 2);

  // GB1 · GB2 · GB3 · GB4: 스키마 본문 전달 + 입력 토큰 포함 + 엄격 검증 + 이미지 quote/4000B + Gemini 3:2/2:3
  const bodies = [];
  const prov = createSolioByokDesignProviders({fetch: async (url, init) => {
    bodies.push({url, body: JSON.parse(init.body)});
    if (url.includes('gemini-3.1-flash-image')) {
      return jsonReply({candidates: [{content: {parts: [{inlineData: {data: Buffer.from('img').toString('base64'), mimeType: 'image/png'}}]}}], usageMetadata: {promptTokenCount: 10, totalTokenCount: 110}});
    }
    return jsonReply({choices: [{message: {content: '{"fields":{"identity.brandName":"솔리오"},"questions":["질문1","질문2"]}'}}], usage: {prompt_tokens: 20, completion_tokens: 10, total_tokens: 30}});
  }});
  const strictSchema = {
    type: 'object', additionalProperties: false, required: ['fields', 'questions'],
    properties: {
      fields: {type: 'object', additionalProperties: false, properties: {'identity.brandName': {type: 'string', maxLength: 80}}},
      questions: {type: 'array', minItems: 2, maxItems: 3, items: {type: 'string', maxLength: 200}},
    },
  };
  assert.equal(satisfiesSchema('{"fields":{"typo":"초안"},"questions":[]}', strictSchema), false, 'GB2: additionalProperties/minItems 위반 거절');
  assert.equal(satisfiesSchema('{"fields":{"identity.brandName":"솔리오"},"questions":["a","b"]}', strictSchema), true);
  assert.throws(() => prov.openai.text.prepare({prompt: 'x', schema: {type: 'object', unsupportedKeyword: true}}), /invalid_schema/, 'GB2: 미지원 스키마 키워드는 예약 전 거절');
  const pNoSchema = prov.openai.text.prepare({prompt: 'hello'});
  const pWithSchema = prov.openai.text.prepare({prompt: 'hello', schema: strictSchema});
  assert.ok(pWithSchema.maxTokens.inputTokens > pNoSchema.maxTokens.inputTokens, 'GB1: 스키마 바이트가 입력 예약에 포함된다');
  await prov.openai.text.execute({key: DESIGN_KEYS.openai, request: pWithSchema.request, maxTokens: pWithSchema.maxTokens});
  assert.ok(bodies.at(-1).body.messages[0].content.includes('identity.brandName'), 'GB1: 스키마가 실제 공급자 요청 본문에 실린다');
  // GB3: 이미지 execute에서도 4000B 제한과 inputTokens quote 대조
  const imgPrep = prov.gemini.image.prepare({prompt: 'hi', size: '1536x1024'});
  await assert.rejects(() => prov.gemini.image.execute({key: DESIGN_KEYS.gemini, request: {...imgPrep.request, text: 'a'.repeat(4001)}, maxTokens: imgPrep.maxTokens}), /invalid_text/);
  await assert.rejects(() => prov.gemini.image.execute({key: DESIGN_KEYS.gemini, request: {...imgPrep.request, text: 'much longer prompt'}, maxTokens: imgPrep.maxTokens}), /invalid_quote/);
  // GB4: Gemini aspectRatio 3:2 / 2:3
  await prov.gemini.image.execute({key: DESIGN_KEYS.gemini, request: imgPrep.request, maxTokens: imgPrep.maxTokens});
  assert.equal(bodies.at(-1).body.generationConfig.imageConfig.aspectRatio, '3:2');
  const imgVert = prov.gemini.image.prepare({prompt: 'hi', size: '1024x1536'});
  await prov.gemini.image.execute({key: DESIGN_KEYS.gemini, request: imgVert.request, maxTokens: imgVert.maxTokens});
  assert.equal(bodies.at(-1).body.generationConfig.imageConfig.aspectRatio, '2:3');

  // GA2 · GA3 · GA4: 예약 대기 중 취소, beginDispatch ok:false 해제, release_pending에 settlementPending+requestId
  let activeAc = new AbortController();
  let abortOnReserve = false, dispatchReturnsFalse = false, releaseFails = false;
  const h = designHost(t, {fetch: async () => jsonReply({choices: [{message: {content: 'ok'}}], usage: {prompt_tokens: 1, completion_tokens: 1, total_tokens: 2}}),
    patchLedger: ledger => ({...ledger,
      reserve: async args => { const r = await ledger.reserve(args); if (abortOnReserve) activeAc.abort(); return r; },
      beginDispatch: async ticket => (dispatchReturnsFalse ? {ok: false} : ledger.beginDispatch(ticket)),
      release: async ticket => (releaseFails ? {ok: false} : ledger.release(ticket)),
    })});
  await h.ready();
  abortOnReserve = true;
  const cancelled = await h.run({requestId: 'req-r2-ga2', signal: activeAc.signal});
  assert.deepEqual(cancelled, {route: 'blocked', reason: 'CANCELLED'});
  assert.deepEqual(await h.host.listPending(), [], 'GA2: 전송 직전 취소는 예약을 풀고 CANCELLED를 반환한다');
  abortOnReserve = false;
  dispatchReturnsFalse = true;
  const dispFail = await h.run({requestId: 'req-r2-ga3'});
  assert.deepEqual(dispFail, {route: 'blocked', reason: 'reservation_unavailable'});
  assert.deepEqual(await h.host.listPending(), [], 'GA3: beginDispatch {ok:false}는 예약을 해제한다');
  dispatchReturnsFalse = false;
  releaseFails = true;
  const relPending = await h.run({requestId: 'req-r2-ga4', signal: AbortSignal.abort()});
  assert.equal(relPending.reason, 'CANCELLED'); // pre-reserve abort needs no release
  activeAc = new AbortController();
  abortOnReserve = true;
  const relPending2 = await h.run({requestId: 'req-r2-ga4b', signal: activeAc.signal});
  assert.deepEqual(relPending2, {route: 'blocked', reason: 'release_pending', settlementPending: true, requestId: 'req-r2-ga4b'});
  abortOnReserve = false; releaseFails = false;

  // GA1 · GA5: 앱에서 실패 경로 세션 전환 차단 및 meterOverrun 전달
  const dir = temp(t, 'solio-byok-app-r2-');
  const wrapped = Buffer.concat([Buffer.from('DPAPI'), Buffer.from('01000000d08c9ddf0115d1118c7a00c04fc297eb', 'hex'), Buffer.alloc(96, 0x5a)]);
  fs.writeFileSync(path.join(dir, 'Local State'), JSON.stringify({os_crypt: {encrypted_key: wrapped.toString('base64')}}));
  const mask = buf => Buffer.from(buf.map(b => b ^ 0x5a));
  let curMember = 'member-A', appMode = 'switch-during';
  const designAdapters = {openai: {text: {
    prepare(input) { return {request: {text: input.prompt}, rates: {inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 1000000}, maxTokens: {inputTokens: 10, outputTokens: 10}, model: 'fake'}; },
    async execute() {
      if (appMode === 'switch-during') { curMember = 'member-B'; return {value: 'ok', usage: {inputTokens: 5, outputTokens: 5}}; }
      throw Object.assign(new Error('AI_FORMAT'), {code: 'AI_FORMAT', unbilled: false, usage: {inputTokens: 25, outputTokens: 5}});
    }}}};
  const app = createSolioByokApp({directory: dir, sessionDataPath: dir, designAdapters,
    accountStatus: () => ({signedIn: true, account: {synk_user_id: curMember}, sessionGeneration: 1}),
    subscriptions: () => ({}), adapters: {openai: {verifyKey: async () => true}},
    safeStorage: {isEncryptionAvailable: () => true, encryptString: text => mask(Buffer.from(text)), decryptString: buf => mask(buf).toString(), getSelectedStorageBackend: () => 'gnome_libsecret'}});
  t.after(() => app.close());
  const {stamp} = await app.call('state', {provider: 'openai', accountId: 'acct-1'});
  await app.call('register', {provider: 'openai', accountId: 'acct-1', stamp, key: DESIGN_KEYS.openai});
  await app.call('policy', {provider: 'openai', accountId: 'acct-1', stamp, enabled: true, dailyMicros: 50_000_000, monthlyMicros: 200_000_000});
  const switched = await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: 'req-r2-ga1'});
  assert.deepEqual(switched, {ok: false, code: 'account_changed'}, 'GA1: 전환된 세션에는 이전 회원의 정산액과 요청 번호가 새지 않는다');
  curMember = 'member-A';
  appMode = 'overrun-fail';
  const overrunFail = await app.runDesignTask({provider: 'openai', prompt: 'x', requestId: 'req-r2-ga5'});
  assert.deepEqual([overrunFail.ok, overrunFail.code, overrunFail.meterOverrun, overrunFail.requestId], [false, 'AI_FORMAT', true, 'req-r2-ga5']);

  // GA6 · GA8 · GA9: 디자인 모드 외부 링크 제거, CSS 문자열 리터럴 url() 제외 및 [from,to] 제한 스캔
  const designHtml = H.sanitizeHomepageHtml('<a href="https://evil.example">외부</a><a href="#sec1">내부</a><p>hi</p>', {allowEmbeddedImages: true});
  assert.doesNotMatch(designHtml, /evil\.example|target="_blank"/, 'GA6: 디자인 시안은 외부 이동 링크를 남기지 않는다');
  assert.match(designHtml, /href="#sec1"/);
  const rawCssHtml = '<style>.a::before{content:"url(data:image/png;base64,QQ==)"}.b{background:url("data:image/png;base64,QQ==")}</style><div style="color:red"></div><p>hi</p>';
  const measured = H.measureDesignHtml(rawCssHtml);
  assert.equal(measured.count, 1, 'GA9: CSS content 문자열 안의 url(data:...)은 이미지로 세지 않는다');
  const stripped = H.stripEmbeddedImages(rawCssHtml, '');
  assert.ok(stripped.includes('content:"url(data:image/png;base64,QQ==)"'), 'GA9: CSS 표시 글 안의 url()을 지우지 않는다');
  assert.ok(!stripped.includes('background:url("data:image/png;base64,QQ==")'), 'GA9: 실제 CSS url() 이미지는 제거된다');
  const officeHtml = H.sanitizeHomepageHtml('<a href="https://example.com">밖</a><p>hi</p>');
  assert.match(officeHtml, /href="https:\/\/example\.com\/" target="_blank"/, '기존 사무실 홈페이지 외부 링크 동작은 그대로다');

  // GA7: planBrief가 canonError를 전파하고 ready:false로 반환
  const {planBrief} = require('../src/office-feature-files.cjs');
  const canonMod = require('../src/solio-canon.cjs'), realMerge = canonMod.resolveMergedPlan;
  t.after(() => { canonMod.resolveMergedPlan = realMerge; });
  canonMod.resolveMergedPlan = async () => { throw new Error('corrupt canon'); };
  const badBrief = await planBrief({store: {}, member: YUHO.synk_user_id, dept: {id: 'none'}, io: fs, current: () => true});
  canonMod.resolveMergedPlan = realMerge;
  assert.deepEqual([badBrief.ready, badBrief.canonError, badBrief.title], [false, true, []]);

  // GA10 · GB11: preload canonPatch에 competitors 포함 및 save sourceKind 검증
  const preloadSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  assert.match(preloadSrc, /Object\.hasOwn\(draft,'competitors'\)/, 'GA10: preload canonPatch가 competitors를 전달한다');
  assert.match(preloadSrc, /CANON_SOURCES=\['manual','imported','guided'\]/, 'GB11: preload save가 sourceKind를 검증·전달한다');
  // GG14: solio-user-prefs.cjs 주석이 실제 CUSTOM_MENU_KEYS 길이(디자인실 6방 · SYNK Calm · 솔리오 치프 등)와 일치
  const prefsSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-user-prefs.cjs'), 'utf8');
  const {CUSTOM_MENU_KEYS: prefKeys} = require('../src/solio-user-prefs.cjs');
  // 상한은 손으로 적지 않고 카탈로그에서 만든 값이다(통합 합류 설계 5-6절)
  assert.match(prefsSrc, /const \{CUSTOM_MENU_KEYS, CUSTOM_MENU_MAX\} = require\('\.\/solio-custom-menu-keys\.generated\.cjs'\)/);
  assert.equal(require('../src/solio-custom-menu-keys.generated.cjs').CUSTOM_MENU_MAX, prefKeys.length);

  // r3 P1 (GA1, GB1~GB5): 결제 차단 회로, Gemini maxOutputTokens, 코드 울타리 제거 JSON 반환, request.out 누락 거절, 비지원 크기 거절, 빈 type 배열 거절
  assert.throws(() => prov.openai.text.prepare({prompt: 'x', schema: {type: []}}), /invalid_schema/, 'GB5: 빈 type 배열은 예약 전 거절');
  assert.throws(() => prov.openai.image.prepare({prompt: 'x', size: '1920x1080'}), /invalid_size/, 'GB4: 미지원 이미지 크기는 거절');
  const pOut = prov.openai.text.prepare({prompt: 'hello'});
  await assert.rejects(() => prov.openai.text.execute({key: DESIGN_KEYS.openai, request: {text: 'hello'}, maxTokens: {inputTokens: pOut.maxTokens.inputTokens}}), /invalid_quote/, 'GB3: request.out 누락 거절');
  const fencedProv = createSolioByokDesignProviders({fetch: async () => jsonReply({choices: [{message: {content: '```json\n{"ok":true}\n```'}}], usage: {prompt_tokens: 5, completion_tokens: 5, total_tokens: 10}})});
  const fp = fencedProv.openai.text.prepare({prompt: 'x', schema: {type: 'object', required: ['ok'], properties: {ok: {type: 'boolean'}}}});
  const fres = await fencedProv.openai.text.execute({key: DESIGN_KEYS.openai, request: fp.request, maxTokens: fp.maxTokens});
  assert.deepEqual(JSON.parse(fres.value), {ok: true}, 'GB2: 코드 울타리를 벗긴 순수 JSON 반환');
  // GA1: 디자인 요청이 결제 차단 회로(payment_required)를 열면 이후 호출도 차단된다
  let fail402 = true;
  const hc = designHost(t, {fetch: async () => (fail402 ? new Response('{}', {status: 402}) : jsonReply({choices: [{message: {content: 'ok'}}], usage: {prompt_tokens: 1, completion_tokens: 1, total_tokens: 2}}))});
  await hc.ready();
  assert.deepEqual(await hc.run({requestId: 'req-r3-ga1-open'}), {route: 'blocked', reason: 'payment_required'});
  fail402 = false;
  assert.deepEqual(await hc.run({requestId: 'req-r3-ga1-blocked'}), {route: 'blocked', reason: 'payment_required'}, 'GA1: 결제 회로가 열려 있으면 acknowledgeBillingFix 전까지 차단');

  // r4 Wave 1 (GA1~GA8, GD2, GD7): Gemini 이미지 단가($0.065 예산 거절) · AQ. 키 · 400/403/404 무과금 · Luna 표준 단가(510 micros) · 빈 본문 거절 · mailto/tel 차단 · GD2 sync checkpoint · GD7 개행 비밀값
  const DC = require('../src/solio-design-common.cjs');
  assert.throws(() => DC.assertNoSecret({note: '첫줄\nsk-proj-1234567890abcdefghij'}), /SECRET_DETECTED/, 'GD7: 객체 안 여러 줄 비밀값 탐지');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gd2-'));
  t.after(() => fs.rmSync(tmpDir, {recursive: true, force: true}));
  let alive = true;
  await DC.writeJson(path.join(tmpDir, 'a.json'), {v: 1}, tmpDir, {checkpoint: () => alive});
  alive = false;
  await assert.rejects(() => DC.writeJson(path.join(tmpDir, 'a.json'), {v: 2}, tmpDir, {checkpoint: () => alive}), e => e.code === 'AUTH_CHANGED', 'GD2: rename 직전 세션 종료 거절');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmpDir, 'a.json'), 'utf8')), {v: 1});
  const mHtml = H.sanitizeHomepageHtml('<a href="mailto:a@b.com">메일</a><a href="tel:01012345678">전화</a><a href="#top">위</a><p>본문</p>', {allowEmbeddedImages: true});
  assert.doesNotMatch(mHtml, /mailto:|tel:/, 'GA8: 디자인 모드에서 mailto/tel 제거');
  assert.match(mHtml, /href="#top"/);
  const aqKey = 'AQ.' + 'AbCdEf0123456789_-xyz123456';
  assert.equal(DC.hasSecret(aqKey), true, 'r5 GA2: AQ. 키도 디자인실 비밀값 검사에서 탐지');
  assert.equal(DC.scrub(`키: ${aqKey}`).includes(aqKey), false, 'r5 GA2: AQ. 키 마스킹');
  const aqProv = createSolioByokDesignProviders({fetch: async () => jsonReply({candidates: [{content: {parts: [{inlineData: {mimeType: 'image/png', data: PNG_BYTES.toString('base64')}}]}}], usageMetadata: {promptTokenCount: 4, candidatesTokenCount: 1120, thoughtsTokenCount: 1, totalTokenCount: 1125}})});
  const aqPrep = aqProv.gemini.image.prepare({prompt: '빵'});
  const aqExec = await aqProv.gemini.image.execute({key: aqKey, ...aqPrep});
  assert.deepEqual(aqExec.usage, {inputTokens: 4, outputTokens: 22401}, 'r5 GA3: 추론 1토큰 + 이미지 1120토큰 무오차 환산');
  const hExact = designHost(t, {fetch: async () => jsonReply({candidates: [{content: {parts: [{inlineData: {mimeType: 'image/png', data: PNG_BYTES.toString('base64')}}]}}], usageMetadata: {promptTokenCount: 4, candidatesTokenCount: 1120, thoughtsTokenCount: 1, totalTokenCount: 1125}})});
  await hExact.host.registerKey('gemini', aqKey);
  hExact.host.setPolicy({enabledProviders: ['gemini'], limits: {dailyMicros: 500_000, monthlyMicros: 2_000_000}});
  assert.equal((await hExact.run({provider: 'gemini', kind: 'image', prompt: '빵', requestId: 'req-ga3-exact'})).chargedMicros, 67205, 'r5 GA3: 정확히 67,205 micros 정산');
  const formHtml = H.sanitizeHomepageHtml('<input type="email" required autocomplete="email" inputmode="email"><p>x</p>', {allowEmbeddedImages: true});
  assert.match(formHtml, /required=""|required\b/);
  assert.match(formHtml, /autocomplete="email"/);
  assert.match(formHtml, /inputmode="email"/);
  const hLow = designHost(t, {fetch: async () => { throw new Error('must not send'); }});
  await hLow.host.registerKey('gemini', aqKey);
  hLow.host.setPolicy({enabledProviders: ['gemini'], limits: {dailyMicros: 65_000, monthlyMicros: 200_000}});
  assert.equal((await hLow.run({provider: 'gemini', kind: 'image', prompt: '빵', requestId: 'req-ga2-cap'})).reason, 'daily_budget', 'GA2: $0.065 한도에서 Gemini 1K 이미지 전송 전 거절');
  for (const status of [400, 403, 404]) {
    const h4 = designHost(t, {fetch: async () => new Response('{"error":{"message":"bad"}}', {status})});
    await h4.ready();
    await h4.run({requestId: `req-ga4-${status}`});
    assert.equal((await h4.host.snapshot()).daily.spentMicros, 0, `GA4: HTTP ${status} 거절은 예약 해제`);
  }
  const h5 = designHost(t, {fetch: async () => jsonReply({choices: [{message: {content: 'ok'}}], usage: {prompt_tokens: 100, completion_tokens: 1000, total_tokens: 1100}})});
  await h5.ready();
  assert.equal((await h5.run({requestId: 'req-ga5-luna'})).chargedMicros, 510, 'GA5: GPT-6 Luna 표준 단가 510 micros');
  const h6 = designHost(t, {fetch: async () => jsonReply({choices: [{message: {content: ''}, finish_reason: 'stop'}], usage: {prompt_tokens: 10, completion_tokens: 256, total_tokens: 266}})});
  await h6.ready();
  const r6 = await h6.run({requestId: 'req-ga6-empty'});
  assert.deepEqual([r6.route, r6.reason, r6.requestId], ['blocked', 'AI_FORMAT', 'req-ga6-empty'], 'GA6: 스키마 없는 빈 본문 실패 반환');
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(mainSrc, /getBizplanSnapshot:solioExportBizplanView/, 'GA7: 작업 지침 내보내기가 정본 병합 조회 사용');
  assert.match(mainSrc, /SOLIO_CANON_MUTATING\.has\(action\)/, 'GA1: 정본 변경 IPC가 sessionStamp 검증');
  assert.match(mainSrc, /SOLIO_DESIGN_MUTATING\.has\(action\)/, 'r6 GA2: 디자인실 변경 IPC가 sessionStamp 검증');

  // r6 Wave 1 (GA3 · GA4 · GA5 · GB1~GB4): withKey 마스킹, 사무실 AQ. 비밀값, 제어 DB 실패 보류, 캐시 쓰기/읽기 단가, 이미지 총량 불일치, length 절단 거절
  const {hasSecret: officeHasSecret} = require('../src/office-feature-files.cjs');
  assert.equal(officeHasSecret(`키=${aqKey}`), true, 'r6 GA4: 사무실 비밀값 검사도 AQ. 키 차단');
  const hMask = designHost(t, {designProviders: {openai: {text: {
    prepare: () => ({request: {}, rates: {inputMicrosPerMillion: 100000, outputMicrosPerMillion: 500000}, maxTokens: {inputTokens: 100, outputTokens: 100}, model: 'gpt-6-luna'}),
    execute: async ({key}) => ({value: `노출=${key}`, usage: {inputTokens: 10, outputTokens: 10}}),
  }}}});
  await hMask.ready();
  const maskedOut = await hMask.run({requestId: 'req-r6-ga3'});
  assert.equal(maskedOut.value.includes(DESIGN_KEYS.openai), false, 'r6 GA3: withKey 반환 마스킹 결과만 돌려줌');
  let failCtrl = false, failQuota = true;
  const hCtrl = designHost(t, {
    patchStores: s => ({...s, control: {transact(k, fn) { if (failCtrl) throw new Error('db_down'); return s.control.transact(k, fn); }}}),
    designProviders: {openai: {text: {
      prepare: () => ({request: {}, rates: {inputMicrosPerMillion: 100000, outputMicrosPerMillion: 500000}, maxTokens: {inputTokens: 100, outputTokens: 100}, model: 'gpt-6-luna'}),
      execute: async () => { if (failQuota) { failCtrl = true; throw Object.assign(new Error('quota'), {code: 'insufficient_quota', unbilled: true}); } return {value: 'ok', usage: {inputTokens: 1, outputTokens: 1}}; },
    }}},
  });
  await hCtrl.ready();
  const q1 = await hCtrl.run({requestId: 'req-r6-ga5-1'});
  assert.deepEqual([q1.reason, q1.circuitPersistFailed], ['insufficient_quota', true], 'r6 GA5: 제어 DB 기록 실패 알림');
  failCtrl = false; failQuota = false;
  assert.equal((await hCtrl.run({requestId: 'req-r6-ga5-2'})).reason, 'insufficient_quota', 'r6 GA5: DB 복구 뒤에도 보류 차단 유지');
  const pCache = createSolioByokDesignProviders({fetch: async url => url.includes('openai')
    ? jsonReply({choices: [{message: {content: 'ok'}, finish_reason: 'stop'}], usage: {prompt_tokens: 4096, completion_tokens: 10, total_tokens: 4106, prompt_tokens_details: {cached_tokens: 0, cache_write_tokens: 4096}}})
    : jsonReply({candidates: [{content: {parts: [{text: 'ok'}]}, finishReason: 'STOP'}], usageMetadata: {promptTokenCount: 12000, cachedContentTokenCount: 10000, candidatesTokenCount: 10, totalTokenCount: 12010}})});
  const oPrep = pCache.openai.text.prepare({prompt: 'x'});
  assert.equal((await pCache.openai.text.execute({key: DESIGN_KEYS.openai, ...oPrep})).usage.inputTokens, 5120, 'r6 GB1: Luna 캐시 쓰기 1.25배 반영');
  const gPrep = pCache.gemini.text.prepare({prompt: 'x'});
  assert.equal((await pCache.gemini.text.execute({key: aqKey, ...gPrep})).usage.inputTokens, 3000, 'r6 GB2: Gemini 캐시 입력 0.1배 할인');
  const pBadImg = createSolioByokDesignProviders({fetch: async () => jsonReply({candidates: [{content: {parts: [{inlineData: {mimeType: 'image/png', data: PNG_BYTES.toString('base64')}}]}}], usageMetadata: {promptTokenCount: 10, candidatesTokenCount: 0, thoughtsTokenCount: 0, totalTokenCount: 1130}})});
  assert.equal((await pBadImg.gemini.image.execute({key: aqKey, ...pBadImg.gemini.image.prepare({prompt: '빵'})})).usage, null, 'r6 GB3: 총량-세부 불일치 시 0 대신 보수 정산(null)');
  const hTrunc = designHost(t, {fetch: async () => jsonReply({choices: [{message: {content: '<html><body><main'}, finish_reason: 'length'}], usage: {prompt_tokens: 10, completion_tokens: 256, total_tokens: 266}})});
  await hTrunc.ready();
  const rTrunc = await hTrunc.run({requestId: 'req-r6-gb4'});
  assert.deepEqual([rTrunc.route, rTrunc.reason, rTrunc.chargedMicros > 0], ['blocked', 'AI_TRUNCATED', true], 'r6 GB4: length 절단 HTML은 사용량과 함께 AI_TRUNCATED');

  // r7 회귀 (GA3 · GB1~GB4 · GE1 · GI5~GI6): 공용 회로 연동, Claude 무출력 거절 무과금, content_filter 거절, 이미지 0토큰/총량 보수 정산, _AQ._ 탐지, 디자인 업종/FFFFFF
  assert.equal(DC.hasSecret('강조 _' + aqKey + '_ 끝'), true, 'r7 GE1: 마크다운 밑줄 안 AQ. 키 탐지');
  const scrubbedAq = DC.scrub('강조 _' + aqKey + '_ 끝');
  assert.equal(scrubbedAq.includes(aqKey), false, 'GA8: 마크다운 밑줄 안 AQ. 키가 가림 결과에 남지 않음');
  assert.equal(scrubbedAq, '강조 _[가림] 끝', 'GA8: 키 끝의 밑줄까지 보수적으로 가려 한 글자도 노출하지 않음');
  assert.equal(DC.scrub('AQ.' + 'A'.repeat(20) + '_'), '[가림]', 'GA2: 평문 키 끝 _도 전부 가림');
  assert.equal(DC.scrub('`_AQ.' + 'A'.repeat(20) + '_.`'), '`_[가림]`', 'r2 GA1: 백틱 안 키 끝 _·.도 전부 가림');
  assert.equal(DC.scrub('\\_AQ.' + 'A'.repeat(20) + '_'), '[가림]', 'r2 GA2: 이스케이프 밑줄 뒤 키 끝 _도 전부 가림');
  const pRefuse = createSolioByokDesignProviders({fetch: async url => url.includes('anthropic')
    ? jsonReply({content: [], stop_reason: 'refusal', stop_details: {category: 'general_harms'}, usage: {input_tokens: 800, output_tokens: 0}})
    : url.includes('images/generations')
      ? jsonReply({data: [{b64_json: PNG_BYTES.toString('base64')}], usage: {input_tokens: 10, output_tokens: 0, total_tokens: 1130}})
      : url.includes('gemini')
        ? jsonReply({candidates: [{content: {parts: [{inlineData: {mimeType: 'image/png', data: PNG_BYTES.toString('base64')}}]}}], usageMetadata: {promptTokenCount: 10, candidatesTokenCount: 0, thoughtsTokenCount: 3, totalTokenCount: 13}})
        : jsonReply({choices: [{message: {content: '<main>draft'}, finish_reason: 'content_filter'}], usage: {prompt_tokens: 10, completion_tokens: 10, total_tokens: 20}})});
  await assert.rejects(pRefuse.claude.text.execute({key: DESIGN_KEYS.claude, ...pRefuse.claude.text.prepare({prompt: 'x'})}), e => e.code === 'AI_FORMAT' && e.unbilled === true, 'r7 GB1: Claude 무출력 거절 무과금');
  await assert.rejects(pRefuse.openai.text.execute({key: DESIGN_KEYS.openai, ...pRefuse.openai.text.prepare({prompt: 'x'})}), e => e.code === 'AI_FORMAT' && e.unbilled === false, 'r7 GB2: content_filter 미완성 HTML 거절');
  assert.equal((await pRefuse.openai.image.execute({key: DESIGN_KEYS.openai, ...pRefuse.openai.image.prepare({prompt: '빵'})})).usage, null, 'r7 GB3: OpenAI 이미지 total 불일치 보수 정산');
  assert.equal((await pRefuse.gemini.image.execute({key: aqKey, ...pRefuse.gemini.image.prepare({prompt: '빵'})})).usage, null, 'r7 GB4: Gemini 이미지 candidates 0 보수 정산');
  const Refs = require('../src/solio-design-refs.cjs');
  assert.equal(Refs.recommendReferencesForCanon({industry: '디자인'}, Refs.PRESETS).some(r => r.id === 'modern_studio' && r.matched), true, 'r7 GI5: 업종 디자인 매칭 유지');
  assert.deepEqual(Refs.hexesIn('FFFFFF'), ['#ffffff'], 'r7 GI6: 샵 없는 대문자 FFFFFF 인식');

  // r8 회귀 (GA2 · GA3 · GA5 · GA7 · GA8 · GA10 · GA12 · GA13 · GA19 · GA20)
  const pBilledRefuse = createSolioByokDesignProviders({fetch: async () => jsonReply({
    content: [], stop_reason: 'refusal', stop_details: {category: 'reasoning_extraction'}, usage: {input_tokens: 800, output_tokens: 0},
  })});
  await assert.rejects(pBilledRefuse.claude.text.execute({key: DESIGN_KEYS.claude, ...pBilledRefuse.claude.text.prepare({prompt: 'x'})}),
    e => e.code === 'AI_FORMAT' && e.unbilled === false, 'r8 GA2: reasoning_extraction 거절은 유료 정산 유지');
  assert.equal(Refs.recommendReferencesForCanon({visualKeywords: ['디자인']}, Refs.PRESETS).some(r => r.id === 'modern_studio' && r.matched), true, 'r8 GA19: visualKeywords 디자인 매칭');
  assert.deepEqual(Refs.hexesIn('aabbcc AaBbCc decade facade'), ['#aabbcc'], 'r8 GA20: 소문자 · 혼합 6자리 HEX 인식 및 영문 단어 제외');

  // r8 GA3 · GA10: 일반 BYOK 402 제어 DB 기록 실패 뒤에도 디자인 경로가 즉시 차단되고 DB 복구 뒤 차단 해제 가능
  const {DatabaseSync} = require('node:sqlite');
  const {createSolioByokHost} = require('../src/solio-byok-host.cjs');
  const dbShare = new DatabaseSync(':memory:');
  let blockControlWrite = false;
  const origPrepare = dbShare.prepare.bind(dbShare);
  dbShare.prepare = (sql, ...rest) => {
    const stmt = origPrepare(sql, ...rest);
    if (String(sql).includes('INSERT INTO solio_byok_v1')) {
      const origRun = stmt.run.bind(stmt);
      stmt.run = (bucket, ...args) => {
        if (bucket === 'control' && blockControlWrite) throw new Error('disk_io_error');
        return origRun(bucket, ...args);
      };
    }
    return stmt;
  };
  let reg402 = true;
  const sharedProv = {
    claude: {
      verifyKey: async () => true,
      prepare: ({text}) => ({request: {text}, rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000}, maxTokens: {inputTokens: 100, outputTokens: 100}}),
      execute: async () => {
        if (reg402) { blockControlWrite = true; throw Object.assign(new Error('pay'), {status: 402}); }
        return {value: 'ok', usage: {inputTokens: 10, outputTokens: 10}};
      },
    },
    openai: {verifyKey: async () => true, prepare: () => ({request: {}, rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000}, maxTokens: {inputTokens: 10, outputTokens: 10}}), execute: async () => ({value: 'ok', usage: {inputTokens: 1, outputTokens: 1}})},
    gemini: {verifyKey: async () => true, prepare: () => ({request: {}, rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000}, maxTokens: {inputTokens: 10, outputTokens: 10}}), execute: async () => ({value: 'ok', usage: {inputTokens: 1, outputTokens: 1}})},
  };
  let designHits = 0;
  const tickR8 = Date.UTC(2026, 11, 8);
  const sharedHost = createSolioByokHost({
    db: dbShare,
    safeStorage: {isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: s => Buffer.from(s), decryptString: b => b.toString('utf8')},
    getMemberId: () => 'member-r8-shared',
    providers: sharedProv,
    designProviders: {
      claude: {
        text: {
          prepare: ({prompt}) => ({model: 'claude-sonnet-5-6', request: {prompt}, rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000}, maxTokens: {inputTokens: 100, outputTokens: 100}}),
          execute: async () => { designHits++; return {value: 'ok', usage: {inputTokens: 10, outputTokens: 10}}; },
        },
      },
    },
    now: () => tickR8,
    ensureSafeStorageReady: async () => true,
  });
  await sharedHost.registerKey('claude', DESIGN_KEYS.claude);
  sharedHost.setPolicy({enabledProviders: ['claude'], limits: {dailyMicros: 1_000_000, monthlyMicros: 10_000_000}});
  assert.equal(sharedHost.recordObservation({
    provider: 'claude', accountId: 'acc-1',
    observation: {memberId: 'member-r8-shared', accountId: 'acc-1', service: 'claude', source: 'auto', state: 'ok', transportOk: true, stateAt: tickR8,
      live: {readAt: tickR8, session: {usedPercent: 100, resetsAt: tickR8 + 600_000}}},
  }), true);
  const regRes = await sharedHost.run({provider: 'claude', accountId: 'acc-1', requestId: 'req-r8-reg-402', payload: {text: 'hi'}});
  assert.equal(regRes.reason, 'payment_required', 'r8 GA10: 일반 요청 402 발생');
  blockControlWrite = false; reg402 = false;
  const desBlocked = await sharedHost.runDesignTask({provider: 'claude', kind: 'text', prompt: 'hi', requestId: 'req-r8-des-after-reg'});
  assert.deepEqual([desBlocked.route, desBlocked.reason, designHits], ['blocked', 'payment_required', 0], 'r8 GA10: 일반 보류 402 뒤 디자인 즉시 차단');
  assert.equal(sharedHost.getCircuit({provider: 'claude', accountId: 'acc-1'}), 'payment_required');
  assert.equal(sharedHost.acknowledgeBillingFix({provider: 'claude', accountId: 'acc-1'}), true, 'r8 GA3: DB 복구 뒤 같은 프로세스에서 차단 해제 성공');
  dbShare.close();

  // GA7: 반대 방향. 디자인 요청 402가 제어 DB 기록 실패와 겹쳐도 일반 요청이 공급자 호출 없이 차단되고, 확인 뒤 정상 복구된다
  const dbRev = new DatabaseSync(':memory:');
  let blockRevWrite = false;
  const origPrepareRev = dbRev.prepare.bind(dbRev);
  dbRev.prepare = (sql, ...rest) => {
    const stmt = origPrepareRev(sql, ...rest);
    if (String(sql).includes('INSERT INTO solio_byok_v1')) {
      const origRun = stmt.run.bind(stmt);
      stmt.run = (bucket, ...args) => {
        if (bucket === 'control' && blockRevWrite) throw new Error('disk_io_error');
        return origRun(bucket, ...args);
      };
    }
    return stmt;
  };
  let regularHits = 0;
  let design402 = true;
  const revProv = {
    ...sharedProv,
    claude: {
      ...sharedProv.claude,
      execute: async () => { regularHits++; return {value: 'ok', usage: {inputTokens: 10, outputTokens: 10}}; },
    },
  };
  const revHost = createSolioByokHost({
    db: dbRev,
    safeStorage: {isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: s => Buffer.from(s), decryptString: b => b.toString('utf8')},
    getMemberId: () => 'member-ga7-reverse',
    providers: revProv,
    designProviders: {
      claude: {
        text: {
          prepare: ({prompt}) => ({model: 'claude-sonnet-5-6', request: {prompt}, rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000}, maxTokens: {inputTokens: 100, outputTokens: 100}}),
          execute: async () => {
            if (design402) { blockRevWrite = true; throw Object.assign(new Error('pay'), {status: 402}); }
            return {value: 'ok', usage: {inputTokens: 10, outputTokens: 10}};
          },
        },
      },
    },
    now: () => tickR8,
    ensureSafeStorageReady: async () => true,
  });
  await revHost.registerKey('claude', DESIGN_KEYS.claude);
  revHost.setPolicy({enabledProviders: ['claude'], limits: {dailyMicros: 1_000_000, monthlyMicros: 10_000_000}});
  assert.equal(revHost.recordObservation({
    provider: 'claude', accountId: 'acc-1',
    observation: {memberId: 'member-ga7-reverse', accountId: 'acc-1', service: 'claude', source: 'auto', state: 'ok', transportOk: true, stateAt: tickR8,
      live: {readAt: tickR8, session: {usedPercent: 100, resetsAt: tickR8 + 600_000}}},
  }), true);
  const desRes = await revHost.runDesignTask({provider: 'claude', kind: 'text', prompt: 'hi', requestId: 'req-ga7-des-402'});
  assert.deepEqual([desRes.reason, desRes.circuitPersistFailed], ['payment_required', true], 'GA7: 디자인 402와 제어 DB 기록 실패를 함께 알림');
  blockRevWrite = false; design402 = false;
  const regBlocked = await revHost.run({provider: 'claude', accountId: 'acc-1', requestId: 'req-ga7-reg-after-des', payload: {text: 'hi'}});
  // 일반 라우터는 이미 열린 차단기를 circuit_open으로 알리고(byok-fallback-router 계약), 차단 사유 자체는 getCircuit이 payment_required로 돌려준다
  assert.deepEqual([regBlocked.route, regBlocked.reason, regularHits], ['blocked', 'circuit_open', 0], 'GA7: 디자인 보류 402 뒤 일반 요청이 공급자 호출 없이 차단');
  assert.equal(revHost.getCircuit({provider: 'claude', accountId: 'acc-1'}), 'payment_required', 'GA7: 보류됐던 디자인 402 사유가 일반 차단기에 합쳐짐');
  assert.equal(revHost.acknowledgeBillingFix({provider: 'claude', accountId: 'acc-1'}), true, 'GA7: DB 복구 뒤 차단 해제 성공');
  const regOk = await revHost.run({provider: 'claude', accountId: 'acc-1', requestId: 'req-ga7-reg-ok', payload: {text: 'hi'}});
  assert.equal(regOk.reason === 'payment_required' || regOk.route === 'blocked', false, 'GA7: 해제 뒤 일반 요청 정상 ' + JSON.stringify(regOk));
  assert.equal(regularHits, 1, 'GA7: 해제 뒤 일반 공급자 1회 호출');
  dbRev.close();

  // r8 GA5 · GA7 · GA12 · GA13: 경쟁사 미확인 메모 차단 · 절 단위 근거 필터 · 표식 반쪽/서로게이트 보존
  const Canon = require('../src/solio-canon.cjs');
  const tmpCanon = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-r8-canon-'));
  t.after(() => fs.rmSync(tmpCanon, {recursive: true, force: true}));
  const authCanon = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'u-r8-canon'}};
  const canonSvc = Canon.createSolioCanon({
    userData: tmpCanon,
    getAuthState: () => authCanon,
    llm: {
      describe: () => ({mode: 'cli', provider: 'claude'}),
      runJson: async () => ({
        ok: true,
        value: {
          fields: {
            'identity.brandName': '가'.repeat(71) + '🌱' + '나'.repeat(4) + ' 9%',
            'identity.oneLiner': '가'.repeat(198) + ' 9%',
            'essence.proof': '월 매출 500만원 달성',
          },
          questions: ['질문 1?', '질문 2?'],
          notes: [],
        },
      }),
    },
  });
  const s0 = await canonSvc.snapshot();
  const savedC = await canonSvc.save({
    expectedVersion: s0.expectedVersion, sessionStamp: s0.sessionStamp,
    canon: {identity: {brandName: '', oneLiner: ''}, competitors: [{name: '경쟁A', note: '월 매출 500만원 [확인 필요]'}]},
  });
  assert.equal(savedC.ok, true);
  const prop = await canonSvc.guideDraft({expectedVersion: savedC.canon.version, sessionStamp: s0.sessionStamp});
  assert.equal(prop.ok, true);
  const bn = prop.proposal.identity.brandName;
  assert.equal(bn.isWellFormed() && bn.endsWith('[확인 필요]'), true, 'r8 GA7: 이모지 서로게이트 보존 + 완전한 [확인 필요]');
  assert.equal(prop.proposal.identity.oneLiner.endsWith('[확인 필요]'), true, 'r8 GA13: 끝부분 [ 잘림 없이 [확인 필요] 보존');
  assert.match(prop.proposal.essence.proof, /\[확인 필요\]/, 'r8 GA12: 경쟁사 미확인 메모 숫자는 근거로 승격 금지');
  // r8 GA5: 근거 문장 다른 절의 [확인 필요] 때문에 확인된 사실이 빠지지 않음
  const {memberSubjectHash} = require('../src/solio-design-common.cjs');
  const mergedGa5 = await Canon.resolveMergedPlan({
    userData: tmpCanon,
    member: 'u-r8-canon',
    departmentBest: {
      at: 1000,
      profile: {
        fields: {
          products: [
            {status: 'known', value: '시제품 20개', sourceSnippet: '시제품 20개, 출시일 [확인 필요]'},
            {status: 'known', value: '확정되지 않은 99개', sourceSnippet: '확정되지 않은 99개 [확인 필요]'},
          ],
        },
      },
    },
  });
  assert.deepEqual(mergedGa5.fields.products, ['시제품 20개'], 'r8 GA5: 확정 절 사실 보존 + 미확인 절 제외');

  // r8 GA8: 사무실 브랜드 키트 가져오기 시 보정 후 contrast와 기존 corrected 병합 저장
  const Brand = require('../src/solio-design-brand.cjs');
  const tmpBrand = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-r8-brand-'));
  t.after(() => fs.rmSync(tmpBrand, {recursive: true, force: true}));
  const whoBrand = {id: 'u-r8-brand', subjectHash: memberSubjectHash('u-r8-brand'), generation: 1};
  const offDir = path.join(tmpBrand, 'Office', whoBrand.id, 'features', 'branding', 'dept01');
  fs.mkdirSync(offDir, {recursive: true});
  const offReadId = '20261208T010203Z-11111111-2222-3333-4444-555555555555';
  const whiteKit = {
    id: 'abcdef123456', v: 1, readId: offReadId, brandName: '샘플', code: 'A', name: '화이트톤', summary: '밝은 톤',
    tagline: '밝은 하루', voice: '담백한 말투', keywords: ['밝음', '신뢰', '단정'],
    palette: {primary: '#1A4FD6', secondary: '#E9EDF5', accent: '#B8643A', surface: '#FFFFFF', ink: '#FFFFFF'},
    corrected: ['accent'],
    typography: {heading: 'SUIT', body: 'Pretendard', numeral: 'Inter Tight', note: '기본'},
    doList: ['명확한 위계', '충분한 여백'], dontList: ['과한 장식', '원색 남용'],
    heroCopy: {headline: '밝게 시작합니다', subline: '단정한 안내 문구', cta: '시작하기'},
    confirmedAt: 1000, updatedAt: 1000,
  };
  fs.writeFileSync(path.join(offDir, 'list.json'), JSON.stringify({
    v: 1, about: {brandName: '', work: '', target: '', audienceMood: '', avoidColors: ''},
    selected: {readId: offReadId, optionId: 'abcdef123456'}, custom: null, activeKit: whiteKit, pending: null, lastError: null,
  }));
  const brandSvc = Brand.createDesignBrand({root: path.join(tmpBrand, 'SolioDesign'), userData: tmpBrand});
  const bImp = await brandSvc.importOffice(whoBrand);
  assert.equal(bImp.ok, true, JSON.stringify(bImp));
  const savedBrandList = JSON.parse(fs.readFileSync(path.join(tmpBrand, 'SolioDesign', whoBrand.subjectHash, 'brand', 'list.json'), 'utf8'));
  assert.equal(savedBrandList.activeKit.contrast.inkOnSurface.grade, 'AAA', 'r8 GA8: 저장된 activeKit.contrast도 보정 후 AAA');
  assert.deepEqual(savedBrandList.activeKit.corrected.sort(), ['accent', 'ink'], 'r8 GA8: 기존 corrected와 신규 ink 보정 병합');
});
