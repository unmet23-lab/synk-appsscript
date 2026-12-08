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
  assert.match(main, /function publishAuthState\(state\)\{[^\n]*ideaOffice\?\.loginChanged\(\);solioHostsAccountChanged\(state\);/);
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
  assert.match(main, /function publishAuthState\(state\)\{[^\n]*officeEmployeeTasks\?\.accountChanged\(officeLoginOf\(state\)\)/, 'a login change reaches the task runtime');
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
