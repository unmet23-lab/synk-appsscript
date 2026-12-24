'use strict';
// 솔리오 신규 4기능 백엔드(12-04): 보고 스타일 · 실행 권한(기본 6), 공모전 조사관(유료 1), 워크플로우 지도(유료 9), 직원 규칙 · MD(유료 3).
// 정상 경로, 계정 전환 경합(AUTH_CHANGED), 로그아웃 차단, 링크 · 경로 이탈 차단, 비밀값 차단, 동시성 충돌, 단계 분기, 동종 회사 경고, 크로스 OS 이름 자르기를 본다.
// 실제 사용자 폴더, 공급자, 네트워크는 쓰지 않는다. 모두 임시 폴더와 가짜 값이다.
const test = require('node:test');
const {after} = test;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const {createSolioUserPrefs, guidanceLines, FEATURE_TUTORIALS} = require('../src/solio-user-prefs.cjs');
const {createSolioWorkflowConfig, WORKFLOW_MODELS, WORKFLOW_NODES, WORKFLOW_PRESETS, DEFAULT_ASSIGNMENTS} = require('../src/solio-workflow-config.cjs');
const {createOfficeEmployeeRules, nameOnly, segmentsOf, modeToKeep} = require('../src/office-employee-rules.cjs');
const {createOfficeStore} = require('../src/office-store.cjs');
const {createOfficeFeatures, createFeatureStore, features, attached} = require('../src/office-features.cjs');
const contests = require('../src/office-feature-contests.cjs');
const {roleWithRules} = require('../src/office-task-runtime.cjs');
const {hasSecret, readRegularSync} = require('../src/solio-member-file.cjs');

const YUHO = {synk_user_id: 'owner-1234567890', display_name: '유호'};
const OTHER = {synk_user_id: 'tester-1234567890', display_name: '시험 계정'};
const plain = v => JSON.parse(JSON.stringify(v));
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); });
function temp(name = 'solio-new4-') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), name));
  made.push(dir);
  return dir;
}
function auth(account = YUHO, generation = 1) {
  const state = {value: {signedIn: true, sessionGeneration: generation, account}};
  return {state, get: () => state.value, as(a, g = 1) { state.value = a ? {signedIn: true, sessionGeneration: g, account: a} : {signedIn: false, sessionGeneration: g, account: null}; }};
}
const held = (a = YUHO, g = 1) => ({...a, sessionGeneration: g});
const memberFile = (root, id) => path.join(root, 'm-' + sha(id) + '.json');
const tokenOf = f => sha(path.resolve(fs.realpathSync.native(f.folder))); // 화면이 본 folderToken
const leftovers = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.tmp')) : []);

/* ── 1. 보고 스타일 · 실행 권한 · 처음 안내(기본 6) ── */
test('prefs: defaults, update, tutorial, feature tutorials and reset are saved per member under a hashed file', async () => {
  const userData = temp(), a = auth(); let changes = 0;
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get, now: () => 1000, onChanged: () => { changes++; }});
  assert.deepEqual(plain(await prefs.snapshot()), {ok: true, preferences: {reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: null, featureTutorialsSeen: [], customMenu: null, room: 'oak', wear: 'oak', rooms: [{id: 'oak', name: '참나무 사무실', owned: true, price: null}, {id: 'walnut', name: '호두나무 서재', owned: true, price: null}], updatedAt: null}});
  assert.deepEqual(await prefs.update({reportStyle: 'loud'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await prefs.update({permissionMode: 'confirm', other: 1}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await prefs.update({synk_user_id: OTHER.synk_user_id}), {ok: false, code: 'VALUE'}, 'the member never comes from the screen');
  assert.equal((await prefs.update({reportStyle: 'ultrabrief'})).preferences.reportStyle, 'ultrabrief');
  assert.deepEqual(await prefs.completeTutorial({reportStyle: 'detailed'}), {ok: false, code: 'VALUE'});
  const done = await prefs.completeTutorial({reportStyle: 'detailed', permissionMode: 'readonly'});
  assert.deepEqual([done.preferences.reportStyle, done.preferences.permissionMode, done.preferences.tutorialCompletedAt], ['detailed', 'readonly', 1000]);
  assert.deepEqual(await prefs.markFeatureSeen('unknown-feature'), {ok: false, code: 'VALUE'});
  await prefs.markFeatureSeen('contests');
  await prefs.markFeatureSeen('contests');
  await prefs.markFeatureSeen('workflows');
  assert.deepEqual((await prefs.snapshot()).preferences.featureTutorialsSeen, ['contests', 'workflows'], 'no duplicates');
  const file = memberFile(prefs.root, YUHO.synk_user_id);
  assert.ok(fs.existsSync(file), 'the file name is the SHA-256 of the member');
  assert.doesNotMatch(fs.readdirSync(prefs.root).join(','), /owner-1234567890/);
  const reset = await prefs.resetTutorials();
  assert.deepEqual([reset.preferences.tutorialCompletedAt, reset.preferences.featureTutorialsSeen, reset.preferences.reportStyle], [null, [], 'detailed']);
  assert.ok(changes >= 5);
  assert.deepEqual(leftovers(prefs.root), [], 'no temp file is left');
  // 다른 회원은 자기 기본값을 본다. 로그아웃하면 아무것도 읽거나 쓰지 않는다
  a.as(OTHER);
  assert.equal((await prefs.snapshot()).preferences.reportStyle, 'brief');
  a.as(null);
  assert.deepEqual(await prefs.snapshot(), {ok: false, code: 'SIGN_IN_REQUIRED'});
  assert.deepEqual(await prefs.update({reportStyle: 'brief'}), {ok: false, code: 'SIGN_IN_REQUIRED'});
  assert.equal(await prefs.promptGuidance(held()), null, 'after logout no guidance from the old member');
  assert.deepEqual(FEATURE_TUTORIALS, ['office', 'competitors', 'market-demand', 'harness-clean', 'contests', 'pc-audit', 'workflows', 'export', 'employee-rules', 'auto-reply', 'branding', 'homepage']);
});

test('prefs: an account change while writing never renames the old member file into place and leaves no temp file', async () => {
  const userData = temp(), a = auth();
  let flip = false;
  const io = {...fs.promises, open: async (...args) => { const h = await fs.promises.open(...args); if (flip) a.as(OTHER); return h; }};
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get, fsImpl: io});
  await prefs.snapshot();
  flip = true;
  assert.deepEqual(await prefs.update({reportStyle: 'detailed'}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.existsSync(memberFile(prefs.root, YUHO.synk_user_id)), false, 'nothing written for the old member');
  assert.deepEqual(leftovers(prefs.root), []);
  flip = false;
  assert.equal((await prefs.snapshot()).preferences.reportStyle, 'brief', 'the new member sees only their own defaults (no cached old values)');
  // 같은 사람이 다시 로그인한 새 회차도 다른 묶음이다
  const b = auth();
  let late = false;
  const io2 = {...fs.promises, realpath: async (...args) => { const r = await fs.promises.realpath(...args); if (late) b.as(YUHO, 2); return r; }};
  const p2 = createSolioUserPrefs({userData, getAuthState: b.get, fsImpl: io2});
  await p2.update({reportStyle: 'ultrabrief'});
  p2.accountChanged();
  late = true;
  assert.deepEqual(await p2.snapshot(), {ok: false, code: 'AUTH_CHANGED'}, 'a read that finishes after a new sign-in is dropped');
});

test('prefs: prompt guidance follows the chosen style and permission and is silent until the member chooses', async () => {
  const userData = temp(), a = auth();
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get});
  assert.equal(await prefs.promptGuidance(held()), null, 'nothing chosen yet: the employee prompt stays as it was');
  await prefs.update({reportStyle: 'ultrabrief', permissionMode: 'readonly'});
  const text = await prefs.promptGuidance(held());
  assert.match(text, /보고는 결론과 핵심 숫자 한두 줄로 가장 짧게 적는다\./);
  assert.match(text, /파일 수정이나 외부 전송은 직접 실행하지 말고 제안과 보고만 적는다\./);
  assert.equal(await prefs.promptGuidance(held(OTHER)), null, 'a stale or foreign account gets nothing');
  assert.equal(await prefs.promptGuidance(held(YUHO, 7)), null, 'another login generation gets nothing');
  assert.deepEqual(guidanceLines({reportStyle: 'detailed', permissionMode: 'auto_scoped'}).length, 2);
  // 직원 업무 역할: 덧붙일 것이 없으면 그대로, 있으면 역할 아래에 붙는다
  assert.equal(await roleWithRules(held(), {role: '계약서를 검토한다'}, null), '계약서를 검토한다');
  assert.equal(await roleWithRules(held(), {role: '계약서를 검토한다'}, async () => null), '계약서를 검토한다');
  const role = await roleWithRules(held(), {role: '계약서를 검토한다', prohibitions: ['고객 개인정보를 밖으로 보내지 않는다']}, acct => prefs.promptGuidance(acct));
  assert.match(role, /^계약서를 검토한다\n\n금지 사항\n- 고객 개인정보를 밖으로 보내지 않는다\n\n회원이 정한 보고와 실행 방식\n보고는 결론과 핵심 숫자/);
});

test('prefs: the custom menu is saved per member, strictly checked, normalised on read and never marks the style or permission as chosen', async () => {
  const {CUSTOM_MENU_KEYS, normalise} = require('../src/solio-user-prefs.cjs');
  assert.equal(CUSTOM_MENU_KEYS.length, 36, '12-08 디자인실 6방(브랜드 팩 포함) · SYNK Calm · 솔리오 치프 · 가게 숏폼 제작까지 36개');
  // GD9: 기존 34개를 하나도 빠뜨리지 않고 chief만 더했으며, 겹친 이름이 없다
  const BEFORE_34 = ['oneclick', 'pc', 'backup', 'subs', 'workflows', 'office-oneclick', 'todo', 'office', 'bizplan', 'health', 'visits', 'rsi',
    'design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp', 'contests', 'competitors',
    'market-demand', 'idea', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss', 'motif', 'export', 'books', 'community', 'calm', 'settings', 'account'];
  assert.equal(new Set(BEFORE_34).size, 34);
  for (const k of BEFORE_34) assert.ok(CUSTOM_MENU_KEYS.includes(k), '기존 키 ' + k);
  assert.deepEqual(CUSTOM_MENU_KEYS.filter(k => !BEFORE_34.includes(k)), ['chief', 'shortform']);
  assert.equal(new Set(CUSTOM_MENU_KEYS).size, CUSTOM_MENU_KEYS.length, '겹친 이름 0건');
  assert.ok(Object.isFrozen(CUSTOM_MENU_KEYS));
  const userData = temp(), a = auth();
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get, now: () => 2000});
  assert.equal((await prefs.snapshot()).preferences.customMenu, null, 'null: never saved yet');
  for (const bad of ['todo', {todo: 1}, ['todo', 'nope'], ['todo', 'todo'], ['todo', 3], [...CUSTOM_MENU_KEYS, 'todo'], Array(1), null]) {
    assert.deepEqual(await prefs.update({customMenu: bad}), {ok: false, code: 'VALUE'}, JSON.stringify(bad));
  }
  const saved = await prefs.update({customMenu: ['todo', 'pc', 'contests']});
  assert.deepEqual(saved.preferences.customMenu, ['todo', 'pc', 'contests']);
  assert.equal(await prefs.promptGuidance(held()), null, 'saving only the custom menu never turns on the employee policy');
  assert.equal(await prefs.executionPolicy(held()), null);
  const disk = JSON.parse(fs.readFileSync(memberFile(prefs.root, YUHO.synk_user_id), 'utf8'));
  assert.equal(disk.prefsChosenAt, null, 'prefsChosenAt untouched on disk');
  assert.deepEqual(disk.customMenu, ['todo', 'pc', 'contests']);
  assert.deepEqual((await prefs.update({customMenu: []})).preferences.customMenu, [], 'an empty list is an explicit choice');
  const reloaded = createSolioUserPrefs({userData, getAuthState: a.get, now: () => 2001});
  assert.deepEqual((await reloaded.snapshot()).preferences.customMenu, [], 'an empty list survives app restart');
  // 고른 보고 스타일은 그대로 prefsChosenAt을 남기고, 커스텀 메뉴는 남는다
  await prefs.update({customMenu: ['books']});
  await prefs.update({reportStyle: 'detailed'});
  assert.deepEqual((await prefs.snapshot()).preferences.customMenu, ['books']);
  assert.match(await prefs.promptGuidance(held()), /자세히/);
  // 다른 회원은 자기 목록만 본다
  a.as(OTHER);
  assert.equal((await prefs.snapshot()).preferences.customMenu, null);
  // 읽을 때는 모르는 이름 · 겹침을 덜고, 옛 파일(customMenu 없음)도 깨진 것으로 보지 않는다
  assert.deepEqual(normalise({permissionMode: 'confirm', customMenu: ['todo', 'x', 7, 'todo', 'pc']}).customMenu, ['todo', 'pc']);
  assert.equal(normalise({permissionMode: 'confirm', customMenu: 'todo'}).customMenu, null);
  const legacy = temp(), b = auth();
  const p2 = createSolioUserPrefs({userData: legacy, getAuthState: b.get});
  fs.mkdirSync(p2.root, {recursive: true});
  fs.writeFileSync(memberFile(p2.root, YUHO.synk_user_id), JSON.stringify({v: 1, reportStyle: 'brief', permissionMode: 'readonly', prefsChosenAt: 10}));
  assert.equal((await p2.snapshot()).preferences.customMenu, null);
  assert.deepEqual((await p2.update({customMenu: ['oss']})).ok, true, 'an old file without customMenu is not broken');
  assert.equal((await p2.executionPolicy(held())).permissionMode, 'readonly', 'the chosen permission stays');
  const legacyDisk = JSON.parse(fs.readFileSync(memberFile(p2.root, YUHO.synk_user_id), 'utf8'));
  assert.equal(legacyDisk.prefsChosenAt, 10, 'existing prefsChosenAt timestamp stays unchanged on disk');
});

test('preload: solioPrefs.update passes the custom menu only as a deduplicated list of known keys', async () => {
  const {CUSTOM_MENU_KEYS} = require('../src/solio-user-prefs.cjs');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const sent = [];
  let api;
  const ipcRenderer = {invoke: async (ch, v) => { sent.push([ch, v]); return {ok: true}; }, send() {}, on() {}, removeListener() {}};
  vm.runInNewContext(src, {require: () => ({contextBridge: {exposeInMainWorld: (_n, v) => { api = v; }}, ipcRenderer, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  assert.ok(api && api.solioPrefs, 'preload exposes solioPrefs');
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(sent.splice(0).map(x => x[0]), ['synk:auth-key']);
  assert.deepEqual(plain(Object.keys(api.solioPrefs)), ['snapshot', 'update', 'completeTutorial', 'markFeatureSeen', 'resetTutorials', 'onChanged']);
  for (const bad of [{customMenu: 'todo'}, {customMenu: ['todo', 'nope']}, {customMenu: ['todo', 3]}, {customMenu: new Array(CUSTOM_MENU_KEYS.length + 1).fill('todo')}, {customMenu: Array(1)}, {customMenu: ['todo'], other: 1}]) {
    assert.deepEqual(plain(await api.solioPrefs.update(bad)), {ok: false, code: 'VALUE'});
  }
  const list = ['todo', 'pc', 'todo'];
  await api.solioPrefs.update({customMenu: list});
  await api.solioPrefs.update({customMenu: []});
  await api.solioPrefs.update({customMenu: [...CUSTOM_MENU_KEYS]});
  assert.deepEqual(plain(sent), [['synk:solio-prefs-update', {customMenu: ['todo', 'pc']}], ['synk:solio-prefs-update', {customMenu: []}], ['synk:solio-prefs-update', {customMenu: [...CUSTOM_MENU_KEYS]}]]);
});

/* ── 2. 워크플로우 지도(유료 9) ── */
test('workflow: the catalog, six nodes and four presets are frozen, and the defaults are the recommended preset', async () => {
  assert.ok(Object.isFrozen(WORKFLOW_MODELS) && WORKFLOW_MODELS.every(Object.isFrozen));
  assert.ok(Object.isFrozen(WORKFLOW_NODES) && Object.isFrozen(WORKFLOW_PRESETS));
  assert.deepEqual(WORKFLOW_MODELS.map(m => [m.id, m.vendor, m.tier]), [
    ['claude-opus-5-6', 'claude', 'high'], ['claude-fable-5-2', 'claude', 'high'], ['claude-haiku-5-5', 'claude', 'light'],
    ['gpt-6.3-astra-xhigh', 'gpt', 'high'], ['gpt-6.3-astra', 'gpt', 'high'], ['gpt-6-luna', 'gpt', 'light'],
    ['gemini-4-neon', 'gemini', 'high'], ['gemini-4-carbon-high', 'gemini', 'high']]);
  assert.deepEqual(WORKFLOW_NODES.map(n => [n.id, n.group, n.defaultModel, n.fallback]), [
    ['writer', 'work', 'claude-opus-5-6', 'gpt-6.3-astra'], ['reviewPrimary', 'review', 'gpt-6.3-astra-xhigh', 'gemini-4-carbon-high'],
    ['reviewFinal', 'review', 'claude-fable-5-2', 'claude-opus-5-6'], ['collectDesign', 'collect', 'gpt-6.3-astra', 'gemini-4-carbon-high'],
    ['collectOss', 'collect', 'gemini-4-carbon-high', 'gpt-6.3-astra'], ['collectContests', 'collect', 'gpt-6.3-astra', 'gemini-4-neon']]);
  assert.deepEqual(WORKFLOW_PRESETS.map(p => p.id), ['solio_recommended', 'speed_saving', 'gpt_lead', 'claude_lead']);
  const byId = Object.fromEntries(WORKFLOW_PRESETS.map(p => [p.id, p.assignments]));
  assert.deepEqual([byId.gpt_lead.writer, byId.gpt_lead.reviewPrimary, byId.gpt_lead.reviewFinal], ['gpt-6.3-astra', 'claude-fable-5-2', 'gemini-4-carbon-high']);
  assert.deepEqual([byId.claude_lead.writer, byId.claude_lead.reviewPrimary, byId.claude_lead.reviewFinal], ['claude-opus-5-6', 'gpt-6.3-astra-xhigh', 'gemini-4-carbon-high']);
  assert.ok(Object.values(byId.speed_saving).every(m => WORKFLOW_MODELS.find(x => x.id === m).tier === 'light'), 'the saving preset uses light models');
  const userData = temp(), a = auth();
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, getSubscriptions: async () => ({claude: true, gpt: true, gemini: true, email: 'x@example.com'})});
  const snap = await wf.snapshot();
  assert.deepEqual([snap.ok, snap.preset, snap.warnings, snap.assignments], [true, 'solio_recommended', [], {...DEFAULT_ASSIGNMENTS}]);
  assert.deepEqual(snap.connected, {claude: true, gpt: true, gemini: true}, 'only the three booleans come through');
});

test('workflow: same-vendor review and unconnected vendors are warned, presets and resets apply in one click', async () => {
  const userData = temp(), a = auth();
  let connected = {claude: true, gpt: true, gemini: false};
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, getSubscriptions: async () => connected});
  const first = await wf.snapshot();
  assert.deepEqual(first.warnings.map(w => [w.code, w.node || w.nodes.join('+')]), [['UNCONNECTED_VENDOR', 'collectOss']]);
  const same = await wf.setAssignment({nodeId: 'reviewPrimary', modelId: 'claude-fable-5-2'});
  assert.equal(same.ok, true);
  assert.equal(same.preset, null, 'a custom map has no preset');
  assert.deepEqual(same.warnings.find(w => w.code === 'SAME_VENDOR_REVIEW'), {code: 'SAME_VENDOR_REVIEW', nodes: ['writer', 'reviewPrimary'], vendor: 'claude',
    message: '작성과 1차 검수를 같은 회사 모델이 맡고 있어요. 다른 회사 모델로 검수하면 놓친 문제를 더 잘 찾습니다.'});
  assert.deepEqual(await wf.setAssignment({nodeId: 'writer', modelId: 'gpt-7'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await wf.setAssignment({nodeId: 'boss', modelId: 'gpt-6-luna'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await wf.setAssignment({nodeId: 'writer', modelId: 'gpt-6-luna', member: OTHER.synk_user_id}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await wf.applyPreset('free_lunch'), {ok: false, code: 'VALUE'});
  const gpt = await wf.applyPreset('gpt_lead');
  assert.deepEqual([gpt.preset, gpt.assignments.writer, gpt.warnings.some(w => w.code === 'SAME_VENDOR_REVIEW')], ['gpt_lead', 'gpt-6.3-astra', false]);
  assert.deepEqual(gpt.warnings.filter(w => w.code === 'UNCONNECTED_VENDOR').map(w => w.node), ['reviewFinal'], 'Gemini 4 Carbon has no subscription');
  connected = null;
  assert.deepEqual((await wf.snapshot()).warnings, [], 'unknown connections raise no warning');
  const back = await wf.reset();
  assert.deepEqual([back.preset, back.assignments], ['solio_recommended', {...DEFAULT_ASSIGNMENTS}]);
  // 다른 회원은 자기 지도를 본다
  await wf.applyPreset('speed_saving');
  a.as(OTHER);
  assert.equal((await wf.snapshot()).preset, 'solio_recommended');
  a.as(null);
  assert.deepEqual(await wf.applyPreset('claude_lead'), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

test('workflow: an account change right before the rename writes nothing for the old member', async () => {
  const userData = temp(), a = auth();
  let flip = false;
  const io = {...fs.promises, open: async (...args) => { const h = await fs.promises.open(...args); if (flip) a.as(OTHER); return h; }};
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, fsImpl: io});
  await wf.snapshot();
  flip = true;
  assert.deepEqual(await wf.applyPreset('gpt_lead'), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.existsSync(memberFile(wf.root, YUHO.synk_user_id)), false);
  assert.deepEqual(leftovers(wf.root), []);
  flip = false;
  assert.equal((await wf.snapshot()).preset, 'solio_recommended', 'the new member does not inherit the cached map');
});

/* ── 3. 공모전 조사관(유료 1) ── */
const PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '차별점: 1:1 맞춤 코칭', '상품: 온라인 강의'];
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
const CONTESTS = [
  {title: '2027 예비창업패키지', url: 'https://k-startup.example.kr/notice/101', deadline: '2027-01-20', organizer: '창업진흥원', amount: '최대 1억 원', summary: '예비 창업자 지원'},
  {title: '에듀테크 혁신 공모전', url: 'https://edutech.example.org/contest?id=7', deadline: '2026.12.30', organizer: '교육청'},
  {title: '이미 끝난 공모', url: 'https://old.example.com/closed', deadline: '2026-11-01'},
  {title: '내부망 공고', url: 'https://192.168.0.10/notice'},
  {title: '평문 공고', url: 'http://plain.example.com/notice'},
];
const CID = url => sha(new URL(url).href).slice(0, 16);
function contestFixture({fetchContests, fetchPage, turn, fetcher, departments, workflowModel, now = () => Date.UTC(2026, 11, 4)} = {}) {
  const userData = temp();
  let live = held();
  const depts = departments || [{id: 'plan01', name: '기획부', folder: path.join(userData, 'plan')}, {id: 'mkt001', name: '마케팅부', folder: path.join(userData, 'mkt')}];
  const submitted = [];
  const f = createOfficeFeatures({userData, departments: async () => depts, now,
    tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: (_a, spec) => { submitted.push(spec); return {ok: true, id: spec.id}; }},
    isCurrent: x => x.synk_user_id === live?.synk_user_id && x.sessionGeneration === live.sessionGeneration,
    fetchContests, fetchPage, contestsTurn: turn, fetcher, workflowModel});
  const a = held();
  return {userData, f, a, submitted, switchTo: next => { live = next; },
    act: (action, args, dept = 'plan01') => f.act(a, {feature: 'contests', departmentId: dept, action, args}),
    snap: (dept = 'plan01') => f.snapshot(a, {feature: 'contests', departmentId: dept})};
}
function turnFor(calls, pickAll = true) {
  return async (prompt, schema, opts) => {
    calls.push({prompt, schema, opts});
    const ids = schema.properties.picks.items.properties.id.enum;
    const base = id => ({id, fit: 80, why: '직장인 교육 사업과 맞습니다.'});
    const level = opts.level;
    const picks = (pickAll ? ids : ids.slice(0, 1)).map(id => ({...base(id),
      ...(level === 1 ? {scale: '최대 1억 원'} : {}),
      ...(level >= 2 ? {eligibility: ['예비 창업자'], checklist: ['사업계획서'], pros: ['지원금이 큼'], cons: ['경쟁이 셈']} : {}),
      ...(level === 3 ? {criteria: [{name: '시장성', tip: '직장인 수요 숫자를 앞에 둔다'}], strategy: '1:1 코칭 성과를 앞세운다.', schedule: [{when: '12월 셋째 주', task: '초안 완성'}], draft: '직장인 맞춤 교육 플랫폼.'} : {})}));
    // 조사관이 지어낸 번호와 주소는 버려져야 한다
    picks.push({...base('ffffffffffffffff'), url: 'https://evil.example.com/phish'});
    return {picks};
  };
}

test('contests: registered as a paid planning feature next to bizplan and market-demand', () => {
  assert.equal(features().contests.name, '공모전 조사관');
  assert.equal(features().contests.tier, 'paid');
  assert.deepEqual(attached({id: 'plan01', name: '기획부'}).map(x => x.id), ['bizplan', 'market-demand', 'contests', 'branding', 'homepage']);
  assert.deepEqual(attached({id: 'mkt001', name: '마케팅부'}).map(x => x.id), ['competitors', 'auto-reply', 'branding']);
});

test('contests: without sources or an injected collector the scan honestly answers NO_SOURCES', async () => {
  const o = contestFixture();
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const snap = await o.snap();
  assert.equal(snap.ok, true, JSON.stringify(snap));
  assert.deepEqual([snap.sourcesReady, snap.list.level, snap.read], [false, 2, null]);
  assert.deepEqual(snap.plan.industry, ['교육 서비스'], 'the newest business plan fills the industry');
  assert.deepEqual(snap.plan.targetCustomers, ['직장인']);
  assert.ok(snap.list.effective.work.includes('교육 서비스'));
  assert.deepEqual(await o.act('scan', {}), {ok: false, code: 'NO_SOURCES'});
  assert.deepEqual(o.submitted, [], 'nothing is queued');
});

test('contests: level 1, 2 and 3 use their own models and depth, and only verified titles, URLs and deadlines are kept', async () => {
  const calls = [], asked = [];
  const o = contestFixture({fetchContests: async brief => { asked.push(brief); return CONTESTS; }, turn: turnFor(calls)});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const kept = [CID(CONTESTS[0].url), CID(CONTESTS[1].url)];
  for (const [level, provider, model] of [[1, 'claude', {model: 'haiku'}], [2, 'codex', {effort: 'medium'}], [3, 'codex', {model: 'gpt-6.3-astra', effort: 'high'}], [3, 'claude', {model: 'claude-opus-5-6'}]]) {
    assert.deepEqual(await o.act('level', {level}), {ok: true, level});
    const r = await o.act('scan', {provider});
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual([r.level, r.candidates, r.picks], [level, 2, 2]);
    const call = calls.at(-1);
    assert.deepEqual({...call.opts, timeoutMs: undefined}, {...model, level, timeoutMs: undefined}, `level ${level} ${provider} model`);
    assert.deepEqual(call.schema.properties.picks.items.properties.id.enum.sort(), [...kept].sort(), 'past, private and plain-http notices never reach the AI');
    const fields = Object.keys(call.schema.properties.picks.items.properties);
    assert.equal(fields.includes('scale'), level === 1);
    assert.equal(fields.includes('checklist'), level >= 2);
    assert.equal(fields.includes('strategy'), level === 3);
    assert.match(call.prompt, new RegExp(`${level}단계`));
    const snap = await o.snap();
    assert.equal(snap.read.level, level);
    assert.deepEqual(snap.read.picks.map(p => p.url).sort(), [CONTESTS[0].url, new URL(CONTESTS[1].url).href].sort(), 'the made-up URL is dropped');
    const first = snap.read.picks.find(p => p.id === CID(CONTESTS[0].url));
    assert.deepEqual([first.title, first.deadline, first.organizer], ['2027 예비창업패키지', '2027-01-20', '창업진흥원'], 'title and deadline come from the notice, not the AI');
    if (level === 3) assert.deepEqual([first.strategy, first.criteria[0].name, first.schedule.length], ['1:1 코칭 성과를 앞세운다.', '시장성', 1]);
    if (level === 1) assert.equal(first.checklist, undefined);
  }
  assert.equal(asked[0].plan.industry[0], '교육 서비스', 'the collector gets the plan profile');
  assert.equal(asked[0].about.target, '직장인');
  assert.equal(calls.at(-1).prompt.includes('owner-1234567890'), false, 'the member number never reaches the AI');
  // 최신 12개만 남긴다
  for (let i = 0; i < 12; i++) await o.act('scan', {});
  const reads = fs.readdirSync(path.join(createFeatureStore(o.userData).dir(YUHO.synk_user_id, 'contests', 'plan01'), 'reads'));
  assert.equal(reads.length, 12);
});

test('contests: about, sources, hide and seen are validated, and sources must be public HTTPS without secrets', async () => {
  const o = contestFixture();
  assert.deepEqual(await o.act('about-save', {work: '교육', target: '직장인', strength: '코칭'}), {ok: true, about: {work: '교육', target: '직장인', strength: '코칭'}});
  assert.deepEqual(await o.act('about-save', {work: 'x'.repeat(401)}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('about-save', {work: '줄\n바꿈'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('about-save', {member: OTHER.synk_user_id}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('level', {level: 4}), {ok: false, code: 'VALUE'});
  for (const bad of ['http://contest.example.com/feed', 'https://localhost/feed', 'https://127.0.0.1/feed', 'https://10.0.0.5/rss', 'https://[::1]/rss',
    'https://user:pw@contest.example.com/rss', 'https://contest.example.com/rss?token=abc', 'https://contest.example.com/rss?api_key=1', 'https://intranet/rss',
    'https://printer.local/rss', 'javascript:alert(1)', 'https://contest.example.com:8443/rss']) {
    assert.deepEqual(await o.act('source-add', {url: bad, label: '나쁜 출처'}), {ok: false, code: 'VALUE'}, bad);
  }
  const added = await o.act('source-add', {url: 'https://www.k-startup.example.kr/rss?page=1', label: 'K-스타트업'});
  assert.equal(added.ok, true);
  assert.match(added.source.id, /^[a-f0-9]{12}$/);
  assert.deepEqual(await o.act('source-add', {url: 'https://www.k-startup.example.kr/rss?page=1'}), {ok: true, unchanged: true});
  for (let i = 1; i < 10; i++) assert.equal((await o.act('source-add', {url: `https://feed${i}.example.com/rss`})).ok, true);
  assert.deepEqual(await o.act('source-add', {url: 'https://feed11.example.com/rss'}), {ok: false, code: 'LIMIT'}, 'ten sources at most');
  assert.deepEqual(await o.act('source-remove', {id: added.source.id}), {ok: true});
  assert.deepEqual(await o.act('source-remove', {id: added.source.id}), {ok: false, code: 'NOT_FOUND'});
  const cid = CID(CONTESTS[0].url);
  assert.deepEqual(await o.act('hide', {contestId: cid}), {ok: true});
  assert.deepEqual((await o.snap()).list.hidden, [cid]);
  assert.deepEqual(await o.act('unhide', {contestId: cid}), {ok: true});
  assert.deepEqual(await o.act('hide', {contestId: 'not-an-id'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('seen', {readId: '../../x'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await o.act('seen', {readId: '20261204T000000Z-00000000-0000-4000-8000-000000000009'}), {ok: false, code: 'NOT_FOUND'}, 'only a real finished read can be seen');
  assert.deepEqual(await o.act('explode', {}), {ok: false, code: 'VALUE'});
});

test('contests: public RSS and page sources are read through the safe fetcher, and the scan can also go through the task line', async () => {
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>공고</title>
    <item><title>청년 창업 지원사업</title><link>https://www.k-startup.example.kr/n/1</link><description><![CDATA[<b>지원</b> 내용]]></description></item>
    <item><title>링크 없는 글</title></item></channel></rss>`;
  const page = '<html><body><a href="/notice/9">2027 교육 혁신 공모전 모집</a> 마감 2027-02-01<a href="https://other.example.com/x">다른 사이트 공고 링크</a></body></html>';
  const reads = [];
  const fetcher = {newRun: () => ({read: async url => { reads.push(url); return url.includes('rss') ? {status: 'ok', text: rss, finalUrl: url} : url.includes('blocked') ? {status: 'robots', text: ''} : {status: 'ok', text: page, finalUrl: url}; }})};
  const calls = [];
  const o = contestFixture({fetcher, turn: turnFor(calls)});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  await o.act('source-add', {url: 'https://www.k-startup.example.kr/rss'});
  await o.act('source-add', {url: 'https://contest.example.org/list'});
  await o.act('source-add', {url: 'https://blocked.example.org/list'});
  const r = await o.act('scan', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(reads.slice(0, 3), ['https://www.k-startup.example.kr/rss', 'https://contest.example.org/list', 'https://blocked.example.org/list']);
  assert.equal(reads.length, 5, 'level 2 also reads the two thin notices');
  const snap = await o.snap();
  assert.deepEqual(snap.read.picks.map(p => p.title).sort(), ['2027 교육 혁신 공모전 모집', '청년 창업 지원사업']);
  assert.equal(snap.read.picks.find(p => p.title.startsWith('2027')).deadline, '2027-02-01');
  assert.deepEqual(snap.read.missed.map(m => m.reason), ['robots']);
  assert.equal(contests.feedCandidates('<!DOCTYPE x [<!ENTITY a "b">]><rss><channel><item><title>&a;</title></item></channel></rss>', 'https://a.example.com/'), null, 'a DOCTYPE feed is refused');
  // 주입한 차례가 없으면 업무 줄에 맡기고, 업무 줄의 run이 같은 조사를 한다
  const queued = contestFixture({fetcher});
  seedPlan(queued.userData, YUHO.synk_user_id, 'plan01');
  await queued.act('source-add', {url: 'https://www.k-startup.example.kr/rss'});
  const q = await queued.act('scan', {provider: 'codex'});
  assert.equal(q.ok, true);
  assert.deepEqual([queued.submitted[0].feature, queued.submitted[0].provider, queued.submitted[0].departmentId], ['contests', 'codex', 'plan01']);
  const runCalls = [];
  const out = await queued.f.run({id: '00000000-0000-4000-8000-0000000000aa', feature: 'contests', provider: 'codex', departmentId: 'plan01', member: YUHO.synk_user_id},
    {checkpoint: async () => true, signal: new AbortController().signal, progress() {}, changed() {}}, {turn: turnFor(runCalls)});
  assert.equal(out.alert, true, JSON.stringify(out));
  assert.deepEqual(runCalls[0].opts.effort, 'medium');
  assert.equal(runCalls[0].prompt.includes('교육 서비스'), true, 'the task-line run also finds the business plan');
});

test('contests: an account change during collecting or before saving drops the result and writes nothing', async () => {
  let o;
  o = contestFixture({fetchContests: async () => { o.switchTo(held(OTHER)); return CONTESTS; }, turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  assert.deepEqual(await o.act('scan', {}), {ok: false, code: 'AUTH_CHANGED'});
  const readsDir = path.join(createFeatureStore(o.userData).dir(YUHO.synk_user_id, 'contests', 'plan01'), 'reads');
  assert.equal(fs.existsSync(readsDir) && fs.readdirSync(readsDir).length, false, 'no read was saved for the old member');
  // AI 차례 중에 다시 로그인(새 회차)해도 남기지 않는다
  let p;
  p = contestFixture({fetchContests: async () => CONTESTS, turn: async (...a) => { const r = await turnFor([])(...a); p.switchTo(held(YUHO, 2)); return r; }});
  seedPlan(p.userData, YUHO.synk_user_id, 'plan01');
  assert.deepEqual(await p.act('scan', {}), {ok: false, code: 'AUTH_CHANGED'});
  const pReads = path.join(createFeatureStore(p.userData).dir(YUHO.synk_user_id, 'contests', 'plan01'), 'reads');
  assert.equal(fs.existsSync(pReads) && fs.readdirSync(pReads).length, false);
  // 로그아웃 뒤의 요청은 기능 틀에서 막힌다
  p.switchTo(null);
  assert.deepEqual(await p.act('level', {level: 1}), {ok: false, code: 'NOT_ALLOWED'});
});

test('contests: prepare gives a draft from the verified notice and a token bound to member, department, read and notice', async () => {
  const o = contestFixture({fetchContests: async () => CONTESTS, turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  await o.act('level', {level: 3});
  const r = await o.act('scan', {});
  const cid = CID(CONTESTS[0].url);
  const prep = await o.act('prepare', {readId: r.readId, contestId: cid});
  assert.equal(prep.ok, true, JSON.stringify(prep));
  assert.deepEqual([prep.draft.title, prep.draft.url, prep.draft.deadline], ['2027 예비창업패키지', CONTESTS[0].url, '2027-01-20']);
  assert.match(prep.draft.text, /차별화 전략: 1:1 코칭 성과를 앞세운다\./);
  assert.equal(prep.draftToken, sha([YUHO.synk_user_id, 'plan01', r.readId, cid].join('\n')));
  assert.notEqual(contests.draftTokenOf(OTHER.synk_user_id, 'plan01', r.readId, cid), prep.draftToken);
  assert.notEqual(contests.draftTokenOf(YUHO.synk_user_id, 'plan02', r.readId, cid), prep.draftToken);
  assert.deepEqual(await o.act('prepare', {readId: r.readId, contestId: 'ffffffffffffffff'}), {ok: false, code: 'NOT_FOUND'}, 'a notice the AI made up cannot be prepared');
  // 기록 파일의 주소를 바꿔 써도 번호와 맞지 않으면 맡기지 않는다
  const file = path.join(createFeatureStore(o.userData).dir(YUHO.synk_user_id, 'contests', 'plan01'), 'reads', r.readId + '.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  rec.picks.find(p => p.id === cid).url = 'https://evil.example.com/phish';
  fs.writeFileSync(file, JSON.stringify(rec));
  assert.deepEqual(await o.act('prepare', {readId: r.readId, contestId: cid}), {ok: false, code: 'NOT_FOUND'});
});

/* ── 4. 직원 특징: 규칙 · MD(유료 3) ── */
function rulesFixture({io, prefs = true} = {}) {
  const userData = temp(), a = auth();
  const folder = path.join(userData, '내 부서 폴더');
  fs.mkdirSync(folder, {recursive: true});
  const store = createOfficeStore({userData});
  const userPrefs = prefs ? createSolioUserPrefs({userData, getAuthState: a.get}) : null;
  let changes = 0;
  const rules = createOfficeEmployeeRules({getAuthState: a.get, officeStore: store, solioUserPrefs: userPrefs, fsImpl: io || fs.promises, onChanged: () => { changes++; }});
  return {userData, a, folder, store, rules, userPrefs, changes: () => changes};
}
async function addDept(f, extra = {}) {
  const r = await f.store.saveDepartment(YUHO.synk_user_id, {name: '법무부', folder: f.folder, role: '계약서를 검토한다', tool: 'claude', ...extra});
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.data.departments.at(-1).id;
}

test('rules: the snapshot shows the effective order, live global rules and the two MD files, with folder names only', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  fs.writeFileSync(path.join(f.folder, 'CLAUDE.md'), '# 법무부 규칙\n계약서는 원본을 고치지 않는다.\n');
  await f.userPrefs.update({reportStyle: 'ultrabrief', permissionMode: 'readonly'});
  const s = await f.rules.snapshot(held(), id);
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.deepEqual(s.department, {id, name: '법무부', tool: 'claude', role: '계약서를 검토한다', prohibitions: [], kind: 'folder', folderName: '내 부서 폴더'});
  assert.deepEqual([s.globalRules.reportStyle, s.globalRules.permissionMode, s.globalRules.chosen], ['ultrabrief', 'readonly', true]);
  assert.match(s.globalRules.guidanceLines[0], /가장 짧게/);
  assert.deepEqual(s.effectiveOrder.map(e => [e.step, e.kind, e.applied]), [[1, 'global', true], [2, 'department', true], [3, 'markdown', true]]);
  const claude = s.markdownFiles.find(m => m.fileName === 'CLAUDE.md'), agents = s.markdownFiles.find(m => m.fileName === 'AGENTS.md');
  assert.deepEqual([claude.exists, claude.readable, claude.sha256, claude.symlinkBlocked, claude.tooLarge], [true, true, sha(fs.readFileSync(path.join(f.folder, 'CLAUDE.md'))), false, false]);
  assert.deepEqual([agents.exists, agents.readable, agents.content], [false, false, null]);
  const text = JSON.stringify(s);
  assert.equal(text.includes(f.userData), false, 'no absolute path reaches the screen');
  assert.equal(text.includes(f.folder.replace(/\\/g, '\\\\')), false);
  assert.deepEqual(await f.rules.snapshot(held(), 'nope-404'), {ok: false, code: 'NOT_FOUND'});
  assert.deepEqual(await f.rules.snapshot(held(), '../x'), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.snapshot(held(OTHER), id), {ok: false, code: 'AUTH_CHANGED'}, 'an account the main process did not hold is refused');
  f.a.as(null);
  assert.deepEqual(await f.rules.snapshot(held(), id), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

test('rules: Windows and POSIX folders are cut to the folder name on every OS', () => {
  assert.equal(nameOnly('C:\\Users\\유호\\Documents\\법무 부서'), '법무 부서');
  assert.equal(nameOnly('C:\\Users\\유호\\Documents\\법무 부서\\'), '법무 부서');
  assert.equal(nameOnly('\\\\server\\share\\팀 폴더'), '팀 폴더');
  assert.equal(nameOnly('/home/yuho/work/legal'), 'legal');
  assert.equal(nameOnly('/Users/yuho/Desktop/디자인/'), '디자인');
  assert.equal(nameOnly(''), '');
});

test('rules: role and prohibitions are saved atomically, other department fields stay, and secrets are refused', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  const before = (await f.store.read(YUHO.synk_user_id)).data.departments[0];
  const saved = await f.rules.saveDepartmentRules(held(), {departmentId: id, role: '계약서와 약관을 검토한다', prohibitions: ['원본 계약서를 고치지 않는다', '  ', '고객 이름을 밖으로 보내지 않는다']});
  assert.equal(saved.ok, true);
  assert.deepEqual(plain(saved.department), {id, role: '계약서와 약관을 검토한다', prohibitions: ['원본 계약서를 고치지 않는다', '고객 이름을 밖으로 보내지 않는다']});
  assert.match(saved.rulesSha256, /^[a-f0-9]{64}$/);
  const after = (await f.store.read(YUHO.synk_user_id)).data.departments[0];
  assert.deepEqual([after.name, after.folder, after.tool], [before.name, before.folder, before.tool], 'name, folder and tool are kept');
  assert.deepEqual(after.prohibitions, ['원본 계약서를 고치지 않는다', '고객 이름을 밖으로 보내지 않는다']);
  const raw = JSON.parse(fs.readFileSync(f.store.fileOf(YUHO.synk_user_id), 'utf8'));
  assert.deepEqual(raw.departments[0].prohibitions, after.prohibitions, 'stored in office.json');
  assert.equal((await f.rules.snapshot(held(), id)).effectiveOrder[1].lines.at(-1), '금지: 고객 이름을 밖으로 보내지 않는다');
  for (const secret of ['키는 sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV 이다', 'AIzaSyA1234567890abcdefghijklmnopqrstuv', 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456', '-----BEGIN PRIVATE KEY-----']) {
    assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, prohibitions: [secret.slice(0, 200)]}), {ok: false, code: 'SECRET_DETECTED'}, secret);
    assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, role: secret}), {ok: false, code: 'SECRET_DETECTED'});
  }
  assert.equal(hasSecret('sk-하나 둘'), false, 'a short sk- word is not a key');
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, prohibitions: Array(21).fill('하지 않는다')}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, prohibitions: ['가'.repeat(201)]}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, prohibitions: ['제어\u0007글자']}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, role: 'x'.repeat(1001)}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, name: '바꾼 이름'}), {ok: false, code: 'VALUE'});
  // 비우기
  const cleared = await f.rules.saveDepartmentRules(held(), {departmentId: id, role: '', prohibitions: []});
  assert.deepEqual(plain(cleared.department), {id, role: '', prohibitions: []});
  // 쓰기 직전에 로그인이 바뀌면 쓰지 않는다
  let flip = true;
  const guarded = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: {read: (...x) => f.store.read(...x),
    saveDepartment: (m, input, o) => { if (flip) f.a.as(OTHER); return f.store.saveDepartment(m, input, o); }}});
  assert.deepEqual(await guarded.saveDepartmentRules(held(), {departmentId: id, role: '바뀌면 안 되는 역할'}), {ok: false, code: 'AUTH_CHANGED'});
  flip = false;
  f.a.as(YUHO);
  assert.equal((await f.store.read(YUHO.synk_user_id)).data.departments[0].role, undefined, 'the role was not written');
  // 기존 office-store 호환: 꼴이 틀린 금지 사항은 읽을 때 버린다
  const file = f.store.fileOf(YUHO.synk_user_id);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.departments[0].prohibitions = ['좋은 줄', 7];
  fs.writeFileSync(file, JSON.stringify(data));
  assert.equal((await f.store.read(YUHO.synk_user_id)).data.departments[0].prohibitions, undefined);
});

test('rules: MD saves need the exact file name, the seen SHA-256, no secrets, and stay inside the department folder', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  const md = name => path.join(f.folder, name);
  for (const fileName of ['README.md', 'claude.md', '../CLAUDE.md', 'sub/CLAUDE.md', 'CLAUDE.md\u0000', '..\\AGENTS.md', 'CLAUDE.MD']) {
    assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName, content: 'x', expectedSha256: null}), {ok: false, code: 'VALUE'}, fileName);
  }
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: 'a\u0000b', expectedSha256: null}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: 'x'.repeat(64 * 1024 + 1), expectedSha256: null}), {ok: false, code: 'TOO_LARGE'});
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: 'token: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456', expectedSha256: null}), {ok: false, code: 'SECRET_DETECTED'});
  assert.equal(fs.existsSync(md('CLAUDE.md')), false);
  // 새로 만들기(없던 파일은 null), 고치기(본 지문), 낡은 지문은 CONFLICT
  const created = await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 첫 규칙\n', expectedSha256: null});
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.file.sha256, sha('# 첫 규칙\n'));
  assert.equal(fs.readFileSync(md('CLAUDE.md'), 'utf8'), '# 첫 규칙\n');
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 다시', expectedSha256: null}), {ok: false, code: 'CONFLICT'}, 'the file appeared since the screen looked');
  fs.writeFileSync(md('CLAUDE.md'), '# 편집기에서 고친 글\n');
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 덮어쓰기', expectedSha256: created.file.sha256}), {ok: false, code: 'CONFLICT'});
  assert.equal(fs.readFileSync(md('CLAUDE.md'), 'utf8'), '# 편집기에서 고친 글\n', 'the other edit is kept');
  const fresh = (await f.rules.snapshot(held(), id)).markdownFiles[0];
  const updated = await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 합친 글\n', expectedSha256: fresh.sha256});
  assert.equal(updated.ok, true);
  assert.equal(fs.readFileSync(md('CLAUDE.md'), 'utf8'), '# 합친 글\n');
  assert.ok(f.changes() >= 2);
  assert.deepEqual(fs.readdirSync(f.folder).filter(n => n.endsWith('.tmp')), [], 'no temp file is left');
  // 64KB가 넘는 파일은 보이지 않고 고치지 않는다
  fs.writeFileSync(md('AGENTS.md'), 'y'.repeat(64 * 1024 + 10));
  const big = (await f.rules.snapshot(held(), id)).markdownFiles.find(m => m.fileName === 'AGENTS.md');
  assert.deepEqual([big.exists, big.readable, big.tooLarge, big.content], [true, false, true, null]);
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'AGENTS.md', content: '작은 글', expectedSha256: null}), {ok: false, code: 'TOO_LARGE'});
});

test('rules: a symlinked MD file or a department folder swapped for a junction is refused and the outside file is untouched', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  const outside = path.join(f.userData, '바깥');
  fs.mkdirSync(outside);
  const victim = path.join(outside, 'secret.md');
  fs.writeFileSync(victim, '바깥 파일');
  let fileLink = true;
  try { fs.symlinkSync(victim, path.join(f.folder, 'CLAUDE.md'), 'file'); } catch (e) { if (!['EPERM', 'EACCES'].includes(e.code)) throw e; fileLink = false; }
  if (fileLink) {
    const s = await f.rules.snapshot(held(), id);
    const claude = s.markdownFiles.find(m => m.fileName === 'CLAUDE.md');
    assert.deepEqual([claude.symlinkBlocked, claude.readable, claude.content], [true, false, null]);
    assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '덮어쓰기', expectedSha256: sha('바깥 파일')}), {ok: false, code: 'SYMLINK'});
    assert.equal(fs.readFileSync(victim, 'utf8'), '바깥 파일');
    fs.unlinkSync(path.join(f.folder, 'CLAUDE.md'));
  }
  // 하드 링크도 다른 곳의 파일이라 거부한다
  fs.linkSync(victim, path.join(f.folder, 'AGENTS.md'));
  assert.equal((await f.rules.snapshot(held(), id)).markdownFiles.find(m => m.fileName === 'AGENTS.md').symlinkBlocked, true);
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'AGENTS.md', content: '덮어쓰기', expectedSha256: sha('바깥 파일')}), {ok: false, code: 'SYMLINK'});
  assert.equal(fs.readFileSync(victim, 'utf8'), '바깥 파일');
  fs.unlinkSync(path.join(f.folder, 'AGENTS.md'));
  // 부서 폴더를 정션(Linux · macOS는 심볼릭 링크)으로 바꾼다
  fs.renameSync(f.folder, f.folder + '-old');
  fs.symlinkSync(outside, f.folder, 'junction');
  const s2 = await f.rules.snapshot(held(), id);
  assert.equal(s2.ok, true);
  assert.equal(s2.folderState, 'symlink');
  assert.ok(s2.markdownFiles.every(m => m.content === null));
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '바깥에 쓰기', expectedSha256: null}), {ok: false, code: 'SYMLINK'});
  assert.equal(fs.existsSync(path.join(outside, 'CLAUDE.md')), false, 'nothing is written behind the junction');
});

test('rules: an account change before the swap writes nothing, and one after it answers AUTH_CHANGED without rolling back over other edits', async () => {
  let flipOn = null;
  const box = {};
  const io = {...fs.promises,
    open: async (...args) => { const h = await fs.promises.open(...args); if (flipOn === 'open' && String(args[0]).endsWith('.tmp')) box.f.a.as(OTHER); return h; },
    renameSync: (from, to) => { fs.renameSync(from, to); if (flipOn === 'rename') box.f.a.as(YUHO, 2); }};
  const f = box.f = rulesFixture({io});
  const id = await addDept(f);
  const file = path.join(f.folder, 'CLAUDE.md');
  fs.writeFileSync(file, '# 원래 손님 글\n');
  const seen = sha('# 원래 손님 글\n');
  flipOn = 'open';
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 옛 회원 글', expectedSha256: seen}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(file, 'utf8'), '# 원래 손님 글\n');
  assert.deepEqual(fs.readdirSync(f.folder).filter(n => n.endsWith('.tmp')), []);
  f.a.as(YUHO);
  flipOn = 'rename';
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 제때 저장한 글', expectedSha256: seen}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(file, 'utf8'), '# 제때 저장한 글', 'the save landed while the member was still signed in and is never undone');
  // N1-P1-11: 답을 만들려고 파일을 다시 본 뒤에 로그인이 바뀌어도 AUTH_CHANGED다
  f.a.as(YUHO); flipOn = null;
  const late = {...fs.promises, lstat: async (p, o) => { const r = await fs.promises.lstat(p, o); if (p === file && !o) f.a.as(OTHER); return r; }};
  const r2 = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: f.store, fsImpl: late});
  assert.deepEqual(await r2.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 세 번째', expectedSha256: sha('# 제때 저장한 글')}), {ok: false, code: 'AUTH_CHANGED'});
  // 계정 전환 신호가 오면 같은 로그인 값이어도 시작해 둔 저장은 파일을 바꾸지 않는다
  f.a.as(YUHO);
  let r3;
  const signal = {...fs.promises, open: async (...args) => { const h = await fs.promises.open(...args); if (String(args[0]).endsWith('.tmp')) r3.accountChanged(); return h; }};
  r3 = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: f.store, fsImpl: signal});
  assert.deepEqual(await r3.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 네 번째', expectedSha256: sha('# 세 번째')}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.readFileSync(file, 'utf8'), '# 세 번째');
  f.a.as(null);
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '# 로그아웃 뒤', expectedSha256: seen}), {ok: false, code: 'SIGN_IN_REQUIRED'});
});

/* ── 교차 검수 N1 회귀(12-04) ── */
const junction = (to, at) => fs.symlinkSync(to, at, 'junction');

test('N1-P0-1: a junction above the department folder is refused, and a file swapped between the check and the open is not read', async () => {
  const f = rulesFixture();
  const outer = path.join(f.userData, 'real', 'team');
  fs.mkdirSync(outer, {recursive: true});
  fs.writeFileSync(path.join(outer, 'CLAUDE.md'), '바깥 글');
  junction(path.join(f.userData, 'real'), path.join(f.userData, 'linked'));
  const r = await f.store.saveDepartment(YUHO.synk_user_id, {name: '링크부', folder: path.join(f.userData, 'linked', 'team')});
  const id = r.data.departments.at(-1).id;
  const s = await f.rules.snapshot(held(), id);
  assert.deepEqual([s.folderState, s.folderToken, s.markdownFiles.every(m => m.content === null)], ['symlink', null, true]);
  assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'AGENTS.md', content: 'x', expectedSha256: null}), {ok: false, code: 'SYMLINK'});
  // 이름을 확인한 뒤 열기 전에 다른 파일로 바뀐 경우
  const g = rulesFixture({io: {...fs.promises, open: async (p, ...rest) => {
    if (String(p).endsWith('CLAUDE.md')) { fs.renameSync(p, p + '.old'); fs.writeFileSync(p, '바꿔치기한 글'); }
    return fs.promises.open(p, ...rest);
  }}});
  const gid = await addDept(g);
  fs.writeFileSync(path.join(g.folder, 'CLAUDE.md'), '원래 글');
  const m = (await g.rules.snapshot(held(), gid)).markdownFiles[0];
  assert.deepEqual([m.symlinkBlocked, m.content], [true, null]);
});

test('N1-P0-2: linked preference folders and hard-linked member files are neither read nor written', async () => {
  for (const make of [createSolioUserPrefs, createSolioWorkflowConfig]) {
    const userData = temp(), a = auth(), svc = make({userData, getAuthState: a.get});
    const write = () => (svc.update ? svc.update({reportStyle: 'detailed'}) : svc.applyPreset('gpt_lead'));
    const outside = path.join(userData, 'outside');
    fs.mkdirSync(outside);
    junction(outside, svc.root);
    assert.deepEqual(await svc.snapshot(), {ok: false, code: 'STORAGE'});
    assert.deepEqual(await write(), {ok: false, code: 'STORAGE'});
    assert.deepEqual(fs.readdirSync(outside), []);
    fs.unlinkSync(svc.root);
    fs.mkdirSync(svc.root);
    const other = memberFile(svc.root, OTHER.synk_user_id);
    fs.writeFileSync(other, '{"reportStyle":"detailed"}');
    fs.linkSync(other, memberFile(svc.root, YUHO.synk_user_id));
    assert.deepEqual(await svc.snapshot(), {ok: false, code: 'STORAGE'});
    assert.deepEqual(await write(), {ok: false, code: 'STORAGE'});
    assert.equal(fs.readFileSync(other, 'utf8'), '{"reportStyle":"detailed"}');
    assert.deepEqual(leftovers(svc.root), []);
  }
});

test('N1-P0-2: a member file that appears as a link while saving is not replaced', async () => {
  const userData = temp(), a = auth();
  const victim = path.join(userData, 'victim.json');
  fs.writeFileSync(victim, '원본');
  let svc;
  const io = {...fs.promises, open: async (p, ...rest) => { if (String(p).endsWith('.tmp')) fs.linkSync(victim, memberFile(svc.root, YUHO.synk_user_id)); return fs.promises.open(p, ...rest); }};
  svc = createSolioUserPrefs({userData, getAuthState: a.get, fsImpl: io});
  assert.deepEqual(await svc.update({reportStyle: 'detailed'}), {ok: false, code: 'STORAGE'});
  assert.equal(fs.readFileSync(victim, 'utf8'), '원본');
  assert.deepEqual(leftovers(svc.root), []);
});

test('N1-P0-3: the sign-in check and the swap are one synchronous step, and accountChanged stops a started save', async () => {
  for (const make of [createSolioUserPrefs, createSolioWorkflowConfig]) {
    const userData = temp(), a = auth();
    let svc, signal = false, checks = 0, turns = 0, checksAtRename = null, pending = false;
    // 워크플로우 설정은 같은 로그인의 재통지로는 저장을 깨지 않는다(WFCLI-R11 P1-2). 그래서 실제로 세대가 바뀐 통지를 보낸다
    const flip = make === createSolioWorkflowConfig;
    const io = {...fs.promises,
      open: async (p, ...rest) => { const h = await fs.promises.open(p, ...rest); if (signal && String(p).endsWith('.tmp')) { if (flip) a.as(YUHO, 2); svc.accountChanged(); } return h; },
      renameSync: (from, to) => { checksAtRename = {checks, turns, pending}; fs.renameSync(from, to); },
      rename: async () => { throw Error('the async rename must not be used'); }};
    // 로그인을 볼 때마다 마이크로태스크를 하나 건다. 마지막 확인과 rename 사이에 기다림이 있으면 그것이 먼저 돌아 pending이 풀린다
    const getAuthState = () => { checks++; pending = true; queueMicrotask(() => { turns++; pending = false; }); return a.get(); };
    svc = make({userData, getAuthState, fsImpl: io});
    const write = () => (svc.update ? svc.update({reportStyle: 'detailed'}) : svc.applyPreset('gpt_lead'));
    signal = true;
    assert.deepEqual(await write(), {ok: false, code: 'AUTH_CHANGED'});
    assert.deepEqual(fs.readdirSync(svc.root), [], 'nothing was written');
    signal = false;
    assert.equal((await write()).ok, true);
    assert.equal(checksAtRename.pending, true, 'no turn of the event loop ran after the last sign-in check');
  }
});

test('N1-P0-4: an already seen feature still answers AUTH_CHANGED when the sign-in moved meanwhile', async () => {
  const userData = temp(), a = auth();
  const svc = createSolioUserPrefs({userData, getAuthState: a.get});
  await svc.markFeatureSeen('contests');
  const job = svc.markFeatureSeen('contests'), snap = svc.snapshot();
  Promise.resolve().then(() => {}).then(() => a.as(YUHO, 2));
  assert.deepEqual(await job, {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(await snap, {ok: false, code: 'AUTH_CHANGED'});
});

test('N1-P0-5: a file another editor creates or changes at the last moment is a CONFLICT and is kept', async () => {
  const hook = {at: null};
  const f = rulesFixture();
  const id = await addDept(f);
  const file = path.join(f.folder, 'CLAUDE.md');
  let n = 0;
  const store = {saveDepartment: (...x) => f.store.saveDepartment(...x), read: async (...x) => { const r = await f.store.read(...x); if (++n === 2) hook.at?.(); return r; }};
  const rules = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: store});
  hook.at = () => fs.writeFileSync(file, '편집기가 만든 글');
  assert.deepEqual(await rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '새 글', expectedSha256: null}), {ok: false, code: 'CONFLICT'});
  assert.equal(fs.readFileSync(file, 'utf8'), '편집기가 만든 글');
  n = 0;
  hook.at = () => fs.writeFileSync(file, '편집기가 고친 글');
  assert.deepEqual(await rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '새 글', expectedSha256: sha('편집기가 만든 글')}), {ok: false, code: 'CONFLICT'});
  assert.equal(fs.readFileSync(file, 'utf8'), '편집기가 고친 글');
  assert.deepEqual(fs.readdirSync(f.folder), ['CLAUDE.md'], 'no temp file is left');
});

test('N1-P0-6: the folder token blocks a save after the department moved to another project', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  const s = await f.rules.snapshot(held(), id);
  assert.equal(s.folderToken, sha(fs.realpathSync.native(f.folder)));
  const other = path.join(f.userData, '다른 프로젝트');
  fs.mkdirSync(other);
  const save = token => f.rules.saveMarkdown(held(), {departmentId: id, fileName: 'CLAUDE.md', content: '새 글', expectedSha256: null, ...(token === undefined ? {} : {expectedFolderToken: token})});
  for (const bad of ['abc', undefined, null, 'A'.repeat(64)]) assert.deepEqual(await save(bad), {ok: false, code: 'VALUE'});
  await f.store.saveDepartment(YUHO.synk_user_id, {id, folder: other});
  assert.deepEqual(await save(s.folderToken), {ok: false, code: 'CONFLICT'});
  assert.deepEqual(fs.readdirSync(other), []);
  assert.equal((await save((await f.rules.snapshot(held(), id)).folderToken)).ok, true);
  // 저장하는 도중에 폴더가 바뀌어도 쓰지 않는다
  let n = 0;
  const store = {saveDepartment: (...x) => f.store.saveDepartment(...x), read: async (...x) => { if (++n === 2) await f.store.saveDepartment(YUHO.synk_user_id, {id, folder: f.folder}); return f.store.read(...x); }};
  const rules = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: store});
  assert.deepEqual(await rules.saveMarkdown(held(), {expectedFolderToken: sha(fs.realpathSync.native(other)), departmentId: id, fileName: 'AGENTS.md', content: '새 글', expectedSha256: null}), {ok: false, code: 'CONFLICT'});
  assert.equal(fs.existsSync(path.join(other, 'AGENTS.md')) || fs.existsSync(path.join(f.folder, 'AGENTS.md')), false);
});

test('N1-P0-8: a CP949 MD file is reported as unreadable and never overwritten, and a UTF-8 BOM is kept', async () => {
  const f = rulesFixture();
  const id = await addDept(f);
  const file = path.join(f.folder, 'CLAUDE.md'), cp949 = Buffer.from([0xb0, 0xa1, 0xb3, 0xaa]);
  fs.writeFileSync(file, cp949);
  const m = (await f.rules.snapshot(held(), id)).markdownFiles[0];
  assert.deepEqual([m.exists, m.readable, m.encodingBlocked, m.content, m.sha256], [true, false, true, null, null]);
  for (const expectedSha256 of [null, sha(cp949)]) assert.deepEqual(await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '새 글', expectedSha256}), {ok: false, code: 'ENCODING_UNSUPPORTED'});
  assert.deepEqual(fs.readFileSync(file), cp949);
  fs.writeFileSync(file, '\ufeff# 글');
  assert.equal((await f.rules.snapshot(held(), id)).markdownFiles[0].content, '\ufeff# 글');
});

test('N1-P1-12 and P1-13: the file mode survives a save, and a POSIX folder name keeps its backslash', async () => {
  assert.equal(nameOnly('/projects/round\\2026'), 'round\\2026');
  assert.equal(nameOnly('/projects/round\\2026/'), 'round\\2026');
  assert.equal(nameOnly('D:/work/legal/'), 'legal');
  // 실제 mode는 POSIX에서만 남는다. Windows에서는 chmod를 부르지 않는 것까지만 본다
  const modes = [];
  const f = rulesFixture({io: {...fs.promises, chmodSync: () => { throw Error('the mode is never set by path'); }, fchmodSync: (fd, mode) => { modes.push([typeof fd, mode]); fs.fchmodSync(fd, mode); }}});
  const id = await addDept(f), file = path.join(f.folder, 'CLAUDE.md');
  fs.writeFileSync(file, '글');
  if (process.platform !== 'win32') fs.chmodSync(file, 0o664);
  assert.equal((await f.rules.saveMarkdown(held(), {expectedFolderToken: tokenOf(f), departmentId: id, fileName: 'CLAUDE.md', content: '새 글', expectedSha256: sha('글')})).ok, true);
  assert.deepEqual(modes, process.platform === 'win32' ? [] : [['number', 0o664]]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o664);
});

test('N1-P1-1: the chosen permission and guidance come together, and nothing is sent before the member chooses', async () => {
  const userData = temp(), a = auth();
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get});
  assert.equal(await prefs.executionPolicy(held()), null);
  await prefs.update({permissionMode: 'readonly'});
  const policy = await prefs.executionPolicy(held());
  assert.deepEqual([policy.permissionMode, policy.guidance], ['readonly', await prefs.promptGuidance(held())]);
  assert.equal(await prefs.executionPolicy(held(OTHER)), null);
  assert.match(await roleWithRules(held(), {role: '검토'}, async () => policy), /^검토\n\n회원이 정한 보고와 실행 방식\n/);
});

test('N1-P1-4: seeing or resetting a tutorial is not choosing, while a finished tutorial from an older file is', async () => {
  const userData = temp(), a = auth();
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get, now: () => 5000});
  const chosen = async () => (await prefs.rulesFor(held())).chosen;
  await prefs.markFeatureSeen('contests');
  await prefs.resetTutorials();
  assert.deepEqual([await chosen(), await prefs.promptGuidance(held())], [false, null]);
  await prefs.update({reportStyle: 'brief'});
  assert.equal(await chosen(), true);
  await prefs.resetTutorials();
  assert.equal(await chosen(), true, 'resetting tutorials keeps the choice');
  assert.equal(JSON.parse(fs.readFileSync(memberFile(prefs.root, YUHO.synk_user_id), 'utf8')).prefsChosenAt, 5000);
  fs.writeFileSync(memberFile(prefs.root, OTHER.synk_user_id), JSON.stringify({v: 1, reportStyle: 'detailed', permissionMode: 'readonly', tutorialCompletedAt: 77, featureTutorialsSeen: [], updatedAt: 99}));
  a.as(OTHER);
  assert.equal((await prefs.executionPolicy(held(OTHER))).permissionMode, 'readonly');
});

test('N1-P1-3: a member without access cannot read or change the workflow map', async () => {
  const userData = temp(), a = auth();
  let ok = false;
  const asked = [];
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, allowed: async account => { asked.push(account); return ok; }});
  const no = {ok: false, code: 'NOT_ALLOWED'};
  assert.deepEqual([await wf.snapshot(), await wf.setAssignment({nodeId: 'writer', modelId: 'gpt-6-luna'}), await wf.applyPreset('gpt_lead'), await wf.reset()], [no, no, no, no]);
  assert.deepEqual(asked[0], {synk_user_id: YUHO.synk_user_id, sessionGeneration: 1});
  assert.equal(fs.existsSync(wf.root), false);
  ok = true;
  assert.equal((await wf.applyPreset('gpt_lead')).ok, true);
  assert.equal(await wf.assignedModel(held(), 'collectContests'), 'gpt-6.3-astra');
  ok = false;
  assert.equal(await wf.assignedModel(held(), 'collectContests'), null);
  const broken = createSolioWorkflowConfig({userData, getAuthState: a.get, allowed: async () => { throw Error('x'); }});
  assert.deepEqual(await broken.snapshot(), no, 'an unknown answer is a refusal');
  const moved = createSolioWorkflowConfig({userData, getAuthState: a.get, allowed: async () => { a.as(OTHER); return true; }});
  assert.deepEqual(await moved.snapshot(), {ok: false, code: 'AUTH_CHANGED'});
});

test('N1-P1-2: only a model the member picked for contests changes the scan, and another vendor keeps the level model', async () => {
  const userData = temp(), a = auth();
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get});
  assert.equal(await wf.assignedModel(held(), 'collectContests'), null, 'the recommended default is not a choice');
  await wf.setAssignment({nodeId: 'writer', modelId: 'gpt-6-luna'});
  assert.equal(await wf.assignedModel(held(), 'collectContests'), null);
  await wf.setAssignment({nodeId: 'collectContests', modelId: 'gpt-6.3-astra-xhigh'});
  assert.equal(await wf.assignedModel(held(), 'collectContests'), 'gpt-6.3-astra-xhigh');
  assert.equal(await wf.assignedModel(held(OTHER), 'collectContests'), null);
  await wf.reset();
  assert.equal(await wf.assignedModel(held(), 'collectContests'), null);
  for (const [model, provider, want] of [['claude-opus-5-6', 'claude', {model: 'claude-opus-5-6'}], ['claude-fable-5-2', 'claude', {model: 'claude-fable-5-2'}], ['claude-haiku-5-5', 'claude', {model: 'haiku'}],
    ['gpt-6.3-astra-xhigh', 'codex', {model: 'gpt-6.3-astra', effort: 'xhigh'}], ['gpt-6.3-astra', 'codex', {model: 'gpt-6.3-astra', effort: 'high'}], ['gpt-6-luna', 'codex', {model: 'gpt-6-luna', effort: 'low'}],
    ['gemini-4-neon', 'codex', {effort: 'medium'}], ['claude-opus-5-6', 'codex', {effort: 'medium'}], ['gpt-6-luna', 'claude', {}], [null, 'codex', {effort: 'medium'}]]) {
    const calls = [], asked = [];
    const o = contestFixture({fetchContests: async () => CONTESTS, turn: turnFor(calls), workflowModel: async (account, node) => { asked.push([account.synk_user_id, node]); return model; }});
    seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
    assert.equal((await o.act('scan', {provider})).ok, true);
    const {timeoutMs, level, ...opts} = calls[0].opts;
    assert.deepEqual([opts, asked], [want, [[YUHO.synk_user_id, 'collectContests']]], `${model} on ${provider}`);
    await o.f.run({id: '00000000-0000-4000-8000-0000000000ab', feature: 'contests', provider, departmentId: 'plan01', member: YUHO.synk_user_id},
      {checkpoint: async () => true, signal: new AbortController().signal, progress() {}, changed() {}}, {turn: turnFor(calls)});
    assert.deepEqual([calls[1].opts.model, calls[1].opts.effort], [want.model, want.effort], 'the task line uses it too');
  }
});

const readsDirOf = o => path.join(createFeatureStore(o.userData).dir(YUHO.synk_user_id, 'contests', 'plan01'), 'reads');
test('N1-P0-7: pruning never deletes files behind a linked reads folder', async () => {
  const o = contestFixture({fetchContests: async () => CONTESTS, turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const dir = readsDirOf(o), outside = path.join(o.userData, 'outside');
  fs.mkdirSync(outside);
  fs.mkdirSync(path.dirname(dir), {recursive: true});
  const names = Array.from({length: 15}, (_, i) => `202612${String(i + 1).padStart(2, '0')}T000000Z-00000000-0000-4000-8000-000000000001.json`);
  for (const n of names) fs.writeFileSync(path.join(outside, n), '{}');
  junction(outside, dir);
  const store = createFeatureStore(o.userData), f = {d: path.dirname(dir), reads: dir};
  await contests.pruneReads(store, f, fs.promises);
  assert.deepEqual(await o.act('scan', {}), {ok: false, code: 'STORAGE'});
  assert.deepEqual(fs.readdirSync(outside), names, 'nothing is deleted or written outside');
  // 부서 폴더까지 가는 길이 정션이어도 같다
  fs.unlinkSync(dir);
  fs.rmSync(path.dirname(path.dirname(dir)), {recursive: true, force: true});
  const away = path.join(o.userData, 'away');
  fs.mkdirSync(path.join(away, 'plan01'), {recursive: true});
  fs.renameSync(outside, path.join(away, 'plan01', 'reads'));
  junction(away, path.dirname(path.dirname(dir)));
  await contests.pruneReads(store, f, fs.promises);
  assert.equal(fs.readdirSync(path.join(away, 'plan01', 'reads')).length, 15);
});

test('N1-P1-5: each HTML notice keeps its own link and date', () => {
  const rows = html => contests.pageCandidates(html, 'https://c.example.org/').map(r => [r.url.slice(-2), r.deadline]);
  assert.deepEqual(rows('<li><a href="/1">첫 번째 공모전 모집</a></li><li><a href="/2">두 번째 공모전 모집</a> 2027-01-02</li><li><a href="/3">세 번째 공모전 모집</a><a href="/4">네 번째 공모전 모집</a><b>2027-03-04</b></li>'),
    [['/1', null], ['/2', '2027-01-02'], ['/3', null], ['/4', '2027-03-04']]);
  for (const end of ['</li>', '</tr>', '</article>', '</div>']) assert.deepEqual(rows(`<a href="/1">첫 번째 공모전 모집</a>${end}2027-05-05`), [['/1', null]], end);
  assert.deepEqual(rows('<a href="/0">닫지 않은 링크 <a href="/1">첫 번째 공모전 모집</a>'), [['/1', null]]);
  assert.deepEqual(rows('<a href="/1">첫 번째 공모전 모집</a>' + ' '.repeat(191) + '2027-01-29'), [['/1', null]], 'a date cut at 200 characters is dropped');
});

test('N1-P1-6: feeds with a BOM, comments and namespace prefixes are found and read', () => {
  const atom = '﻿<!-- 만든 곳 --><?xml version="1.0"?>\n<!-- a --><!-- b -->\n<atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:entry><atom:title>접두사 공고</atom:title><atom:link href="/n/7"/><atom:summary>요약</atom:summary></atom:entry></atom:feed>';
  assert.equal(contests.isFeed(atom), true);
  assert.deepEqual(contests.feedCandidates(atom, 'https://a.example.org/feed').map(r => [r.title, r.url, r.summary]), [['접두사 공고', 'https://a.example.org/n/7', '요약']]);
  assert.equal(contests.isFeed('<rdf:RDF xmlns:rdf="x">'), true);
  assert.equal(contests.isFeed('<!-- <rss> --><html><body>'), false);
  assert.equal(contests.isFeed('<!DOCTYPE html><html>'), false);
});

test('N1-P1-7: levels 2 and 3 read the notice pages of thin candidates, mark the unread ones and tell the AI not to invent', async () => {
  for (const [level, max] of [[1, 0], [2, 6], [3, 10]]) {
    const read = [], calls = [];
    const html = Array.from({length: 12}, (_, i) => `<li><a href="/n/${i}">공모전 공고 번호 ${i} 모집</a></li>`).join('');
    const fetcher = {newRun: () => ({read: async url => {
      read.push(url);
      if (url.endsWith('/list')) return {status: 'ok', text: html, finalUrl: url};
      if (url.endsWith('/n/1')) return {status: 'login'};
      if (url.endsWith('/n/2')) return {status: 'ok', text: '<p>' + '내부망 글입니다. '.repeat(20), finalUrl: 'https://10.0.0.1/x'};
      return {status: 'ok', text: '<script>bad()</script><p>지원 자격은 예비 창업자이며 심사는 발표 평가로 합니다. ' + '가'.repeat(2000), finalUrl: url};
    }})};
    const o = contestFixture({fetcher, turn: turnFor(calls)});
    seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
    await o.act('level', {level});
    await o.act('source-add', {url: 'https://c.example.org/list'});
    assert.equal((await o.act('scan', {})).ok, true);
    assert.equal(read.length - 1, max, 'level ' + level);
    const prompt = calls[0].prompt, unread = prompt.split('(상세 원문을 읽지 못함)').length - 1;
    assert.equal(prompt.includes('예비 창업자이며 심사는'), level >= 2);
    assert.equal(prompt.includes('bad()') || prompt.includes('내부망 글'), false);
    assert.equal(unread, level === 1 ? 0 : 12 - max + 2);
    assert.equal(/지어내지 말고 「공고 원문 확인 필요」/.test(prompt), level >= 2);
    if (level === 2) assert.ok(Math.max(...prompt.split('\n').map(l => l.length)) < 1700, 'a notice is cut to 1,200 characters');
    const picks = (await o.snap()).read.picks;
    assert.equal(picks.some(p => p.detailUnavailable), level >= 2);
  }
  // 어댑터가 상세 글을 주면 그대로 쓴다
  const calls = [];
  const o = contestFixture({fetchContests: async () => [{...CONTESTS[0], detail: '어댑터가 준 상세 공고'}], turn: turnFor(calls)});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  assert.equal((await o.act('scan', {})).ok, true);
  assert.match(calls[0].prompt, /상세 공고: 어댑터가 준 상세 공고/);
  assert.doesNotMatch(calls[0].prompt, /읽지 못함/);
});

test('N1-P1-8, P2-1 and P2-3: failed sources keep the last good result, broken history is skipped, and only a good read can be seen', async () => {
  let down = false;
  const fetcher = {newRun: () => ({read: async url => down ? {status: 'timeout'} : {status: 'ok', text: '<a href="/n/1">2027 교육 공모전 모집</a>', finalUrl: url}})};
  const o = contestFixture({fetcher, turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  await o.act('source-add', {url: 'https://c.example.org/list'});
  const good = await o.act('scan', {});
  down = true;
  for (let i = 0; i < 14; i++) {
    const r = await o.act('scan', {});
    assert.deepEqual([r.ok, r.code], [false, 'SOURCES_FAILED']);
  }
  let s = await o.snap();
  assert.deepEqual([s.read.id, s.last.status, s.last.reason], [good.readId, 'failed', 'SOURCES_FAILED']);
  assert.equal(fs.readdirSync(readsDirOf(o)).length, 13, 'the newest twelve and the last good one');
  // 더 새로운 이력이 깨져 있어도 앞의 정상 이력을 찾는다
  const id = day => `203001${day}T000000Z-00000000-0000-4000-8000-000000000001`;
  const broken = (day, doc) => fs.writeFileSync(path.join(readsDirOf(o), id(day) + '.json'), JSON.stringify(doc));
  broken('01', {v: 1, id: id('01'), at: 1, status: 'ok', picks: 'x'});
  broken('02', {v: 1, id: id('02'), at: 1, status: 'ok', picks: [null]});
  broken('03', {v: 1, id: id('03'), at: 1, status: 'ok', picks: [{id: 'a'.repeat(16), title: 't', url: 'u', checklist: 'x'}]});
  broken('04', 'x');
  s = await o.snap();
  assert.deepEqual([s.ok, s.read.id, s.last.reason], [true, good.readId, 'SOURCES_FAILED']);
  assert.deepEqual(await o.act('prepare', {readId: id('02'), contestId: 'a'.repeat(16)}), {ok: false, code: 'NOT_FOUND'});
  for (const bad of [id('02'), id('09'), s.last.id]) assert.deepEqual(await o.act('seen', {readId: bad}), {ok: false, code: 'NOT_FOUND'});
  assert.equal((await o.snap()).unseen, true);
  assert.deepEqual(await o.act('seen', {readId: good.readId}), {ok: true});
  assert.equal((await o.snap()).unseen, false);
});

test('N1-P1-9: a deadline with a time zone becomes the Seoul day, and a plain date stays', async () => {
  for (const [raw, want] of [['2026-12-03T18:00:00Z', '2026-12-04'], ['2026-12-03T14:59:59Z', '2026-12-03'], ['2026-12-03T18:00:00+00:00', '2026-12-04'], ['2026-12-03T18:00:00+0900', '2026-12-03'],
    ['2026-12-03 18:00:00Z', '2026-12-04'], ['Thu, 03 Dec 2026 18:00:00 GMT', '2026-12-04'], ['Thu, 03 Dec 2026 18:00:00 +0000', '2026-12-04'], ['2026-12-09', '2026-12-09'], ['2026.12.09', '2026-12-09'],
    ['2026년 12월 9일', '2026-12-09'], ['2026-12-09 10:00-12:00', '2026-12-09'], ['2026-12-09T23:00:00', '2026-12-09'], ['2026-02-31', null], ['모름', null]]) assert.equal(contests.dayOf(raw), want, raw);
  const o = contestFixture({fetchContests: async () => [{title: '오늘 새벽 마감 공모', url: 'https://c.example.org/1', deadline: '2026-12-03T18:00:00Z'}], turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  assert.equal((await o.act('scan', {})).candidates, 1, 'still open on the Seoul day');
});

test('N1-P1-10: a very long draft keeps the confirmation sentence', () => {
  const long = Array.from({length: 8}, () => '가'.repeat(200));
  const text = contests.draftText({title: '공모', url: 'https://c.example.org/1', deadline: null, why: '나'.repeat(400), eligibility: long, checklist: long, strategy: '다'.repeat(600),
    criteria: Array.from({length: 8}, () => ({name: '라'.repeat(100), tip: '마'.repeat(300)})), schedule: Array.from({length: 5}, () => ({when: '바'.repeat(60), task: '사'.repeat(200)})), draft: '아'.repeat(1200)});
  assert.equal(text.length, 7900);
  assert.ok(text.endsWith('외부 사이트에 직접 제출하거나 신청서를 보내기 전에 반드시 회원에게 확인을 받으세요.'));
});

test('N1-P2-2: emoji are counted as one character from the bridge to the store', async () => {
  const {api, calls} = loadPreload();
  const role = '😀'.repeat(1000), ban = '🚫'.repeat(200);
  await api.officeRules.saveDepartmentRules({departmentId: 'dept01', role, prohibitions: [ban]});
  assert.deepEqual(plain(calls.at(-1)), ['synk:office-rules-save-dept', {departmentId: 'dept01', role, prohibitions: [ban]}]);
  for (const bad of [{role: role + 'x'}, {prohibitions: [ban + 'x']}]) assert.deepEqual(plain(await api.officeRules.saveDepartmentRules({departmentId: 'dept01', ...bad})), {ok: false, code: 'VALUE'});
  const f = rulesFixture(), id = await addDept(f);
  const r = await f.rules.saveDepartmentRules(held(), {departmentId: id, role, prohibitions: [ban]});
  assert.deepEqual([r.ok, r.department?.role === role, r.department?.prohibitions[0] === ban], [true, true, true]);
  assert.deepEqual(await f.rules.saveDepartmentRules(held(), {departmentId: id, role: role + 'x'}), {ok: false, code: 'VALUE'});
});

test('N1-P2-4: labels that reach the screen carry no middle dot or dash, and progress reads naturally', async () => {
  const texts = [...WORKFLOW_MODELS.flatMap(m => [m.name, m.description]), ...WORKFLOW_NODES.map(n => n.name), ...WORKFLOW_PRESETS.flatMap(p => [p.name, p.description])];
  const f = rulesFixture(), id = await addDept(f);
  const s = await f.rules.snapshot(held(), id);
  texts.push(...s.effectiveOrder.map(e => e.title), ...s.globalRules.guidanceLines);
  for (const t of texts) assert.doesNotMatch(t, /[·—]/, t);
  for (const [level, want] of [[1, '1단계: 공고 2건을 빠르게 훑는 중'], [2, '2단계: 공고 2건을 꼼꼼히 비교하는 중'], [3, '3단계: 공고 2건의 심사 공략을 정리하는 중']]) {
    const seen = [], o = contestFixture({fetchContests: async () => CONTESTS});
    seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
    await o.act('level', {level});
    await o.f.run({id: crypto.randomUUID(), feature: 'contests', provider: 'claude', departmentId: 'plan01', member: YUHO.synk_user_id},
      {checkpoint: async () => true, signal: new AbortController().signal, progress: p => seen.push(p.title), changed() {}}, {turn: turnFor([])});
    assert.ok(seen.includes(want), seen.join());
  }
});

/* ── 5. preload 다리와 main 배선 ── */
function loadPreload() {
  const exposed = [], calls = [];
  const ipcRenderer = {invoke: async (...a) => { calls.push(a); return {ok: true}; }, send() {}, on() {}, removeListener() {}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8'),
    {require: () => ({contextBridge: {exposeInMainWorld: (name, value) => exposed.push([name, value])}, ipcRenderer, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  return {api: exposed[0][1], calls};
}

test('preload: the three new bridges are frozen and pass only rebuilt, allowed values', async () => {
  const {api, calls} = loadPreload();
  for (const name of ['solioPrefs', 'solioWorkflow', 'officeRules']) assert.ok(Object.isFrozen(api[name]), name);
  assert.deepEqual(plain(Object.keys(api.solioPrefs)), ['snapshot', 'update', 'completeTutorial', 'markFeatureSeen', 'resetTutorials', 'onChanged']);
  assert.deepEqual(Object.keys(api.solioWorkflow), ['snapshot', 'setAssignment', 'applyPreset', 'reset', 'onChanged']);
  assert.deepEqual(Object.keys(api.officeRules), ['snapshot', 'saveDepartmentRules', 'saveMarkdown', 'onChanged']);
  const refused = async (p, why) => { const n = calls.length; assert.deepEqual(plain(await p), {ok: false, code: 'VALUE'}, why); assert.equal(calls.length, n, why); };
  const patch = {reportStyle: 'brief', permissionMode: 'readonly'};
  await api.solioPrefs.update(patch);
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-prefs-update', patch]);
  assert.notEqual(calls.at(-1)[1], patch, 'a new object crosses');
  await refused(api.solioPrefs.update({reportStyle: 'brief', synk_user_id: OTHER.synk_user_id}), 'an account id');
  await refused(api.solioPrefs.update({reportStyle: 'loud'}), 'an unknown style');
  await refused(api.solioPrefs.completeTutorial({reportStyle: 'brief'}), 'half a tutorial');
  await refused(api.solioPrefs.markFeatureSeen('__proto__'), 'an unknown feature');
  await api.solioPrefs.markFeatureSeen('contests');
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-prefs-mark-feature', 'contests']);
  await api.solioWorkflow.setAssignment({nodeId: 'reviewPrimary', modelId: 'gemini-4-neon'});
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-workflow-set', {nodeId: 'reviewPrimary', modelId: 'gemini-4-neon'}]);
  await refused(api.solioWorkflow.setAssignment({nodeId: 'reviewPrimary', modelId: 'gpt-9'}), 'an unknown model');
  await refused(api.solioWorkflow.applyPreset('everything'), 'an unknown preset');
  await api.officeRules.saveMarkdown({departmentId: 'dept01', fileName: 'AGENTS.md', content: '# 규칙', expectedSha256: null, expectedFolderToken: 'a'.repeat(64)});
  assert.deepEqual(plain(calls.at(-1)), ['synk:office-rules-save-md', {departmentId: 'dept01', fileName: 'AGENTS.md', content: '# 규칙', expectedSha256: null, expectedFolderToken: 'a'.repeat(64)}]);
  await refused(api.officeRules.saveMarkdown({departmentId: 'dept01', fileName: '../AGENTS.md', content: 'x', expectedSha256: null, expectedFolderToken: 'a'.repeat(64)}), 'a path');
  await refused(api.officeRules.saveMarkdown({departmentId: 'dept01', fileName: 'AGENTS.md', content: 'x', expectedSha256: null, folder: 'C:\\x', expectedFolderToken: 'a'.repeat(64)}), 'an extra folder');
  await refused(api.officeRules.saveMarkdown({departmentId: 'dept01', fileName: 'AGENTS.md', content: 'x', expectedSha256: 'abc', expectedFolderToken: 'a'.repeat(64)}), 'a bad sha');
  await refused(api.officeRules.saveMarkdown({departmentId: 'dept01', fileName: 'AGENTS.md', content: 'x', expectedSha256: null}), 'no folder token');
  await refused(api.officeRules.saveDepartmentRules({departmentId: 'dept01', prohibitions: ['a\u0001']}), 'a control character');
  await refused(api.officeRules.snapshot('../../etc'), 'a bad department');
  // 공모전 조사관의 동작 인자
  await api.office.featureAction('contests', 'plan01', 'level', {level: 3});
  assert.deepEqual(plain(calls.at(-1)), ['synk:office-feature-action', 'contests', 'plan01', 'level', {level: 3}]);
  await api.office.featureAction('contests', 'plan01', 'source-add', {url: 'https://contest.example.com/rss', label: '공고'});
  assert.deepEqual(plain(calls.at(-1)[4]), {url: 'https://contest.example.com/rss', label: '공고'});
  await refused(api.office.featureAction('contests', 'plan01', 'source-add', {url: 'http://contest.example.com/rss'}), 'plain http');
  await refused(api.office.featureAction('contests', 'plan01', 'level', {level: 4}), 'level 4');
  await refused(api.office.featureAction('contests', 'plan01', 'scan', {provider: 'gemini'}), 'an unknown provider');
  await refused(api.office.featureAction('contests', 'plan01', 'prepare', {readId: 'x', contestId: 'y'}), 'bad ids');
});

test('main: the new channels are handled, go through the signed-in gates, and every new host hears account changes', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  for (const channel of ['solio-prefs-snapshot', 'solio-prefs-update', 'solio-prefs-complete-tutorial', 'solio-prefs-mark-feature', 'solio-prefs-reset-tutorials',
    'solio-workflow-snapshot', 'solio-workflow-set', 'solio-workflow-preset', 'solio-workflow-reset']) {
    assert.match(main, new RegExp(`^ {4}'synk:${channel}':[^\\n]*=>solioHostCall\\(`, 'm'), channel);
  }
  for (const channel of ['office-rules-snapshot', 'office-rules-save-dept', 'office-rules-save-md']) assert.match(main, new RegExp(`^ {4}'synk:${channel}':[^\\n]*=>officeCall\\(`, 'm'), channel);
  for (const event of ['solio-prefs-changed', 'solio-workflow-changed', 'office-rules-changed']) assert.ok(main.includes(`sendDesktop('synk:${event}')`), event);
  const hosts = main.split(/\r?\n/).find(l => l.startsWith('function solioHostsAccountChanged('));
  for (const service of ['solioUserPrefsService', 'officeRulesService']) assert.ok(hosts.includes(service + '?.accountChanged()'), service);
  // 워크플로우 지도는 화면을 열지 않은 콜드 스타트에서도 만들어 알린다(WFCLI-R1 P0-1)
  assert.ok(hosts.includes("(solioWorkflowService??(runtime.clientId==='platform'&&!smoke?solioWorkflow():null))?.accountChanged();"), 'solioWorkflow cold start');
  assert.match(main, /getAuthState:accountStatus,onChanged:\(\)=>sendDesktop\('synk:solio-prefs-changed'\)/);
  assert.match(main, /getUserPolicy:account=>solioUserPrefs\(\)\.executionPolicy\(account\)/);
  assert.match(main, /workflowModel:\(account,nodeId\)=>solioWorkflow\(\)\.assignedModel\(account,nodeId\)/);
});

test('N1-P1-1: the task runtime puts the member policy into the task context, and drops it when the sign-in moved', async () => {
  const tasksPath = require.resolve('../src/office-tasks.cjs'), runtimePath = require.resolve('../src/office-task-runtime.cjs');
  const realTasks = require.cache[tasksPath], realRuntime = require.cache[runtimePath];
  let options;
  require.cache[tasksPath] = {...realTasks, exports: {...realTasks.exports, createOfficeTasks: o => { options = o; return {close() {}}; }}};
  delete require.cache[runtimePath];
  try {
    const userData = temp(), folder = temp('solio-new4-dept-');
    let live = held(), policy = {guidance: '보고만 한다', permissionMode: 'readonly'}, onRead = () => {};
    const runtime = require(runtimePath).createTaskRuntime({userData, current: () => live, changed() {},
      office: async () => ({allowed: async () => true, snapshot: async () => ({available: true, departments: [{id: 'dept01', name: '법무부', folder, role: '검토'}], pc: {}, settings: {}})}),
      model: async () => ({officeCapacity: () => ({cap: 1, toolCaps: {}})}), getUserPolicy: async () => { onRead(); return policy; }});
    try {
      const ctx = await options.context(held(), 'dept01');
      assert.deepEqual([ctx.ok, ctx.permissionMode, ctx.role], [true, 'readonly', '검토\n\n회원이 정한 보고와 실행 방식\n보고만 한다']);
      policy = null;
      const none = await options.context(held(), 'dept01');
      assert.deepEqual(['permissionMode' in none, none.role], [false, '검토']);
      // R2-N1a P1-1: 권한을 읽지 못하면 일을 시작하지 않는다
      policy = {ok: false, code: 'STORAGE'};
      assert.deepEqual(await options.context(held(), 'dept01'), {ok: false, code: 'STORAGE'});
      onRead = () => { throw Error('EACCES'); };
      assert.deepEqual(await options.context(held(), 'dept01'), {ok: false, code: 'STORAGE'});
      assert.equal((await options.context(held(), 'dept01', {folder: false})).ok, true, 'feature tasks use no tools and keep running');
      onRead = () => { live = held(OTHER); };
      assert.deepEqual(await options.context(held(), 'dept01'), {ok: false, code: 'NOT_ALLOWED'});
    } finally { runtime.close(); }
  } finally { require.cache[tasksPath] = realTasks; require.cache[runtimePath] = realRuntime; }
});

/* ── 교차 검수 R2 회귀(12-04) ── */
test('R2-N1a P0-1: the service folder must be exactly where it was when the service was made', async () => {
  for (const [make, name] of [[createSolioUserPrefs, 'SolioPrefs'], [createSolioWorkflowConfig, 'SolioWorkflowConfig']]) {
    const base = temp(), userData = path.join(base, 'user'), away = path.join(base, 'away'), a = auth();
    fs.mkdirSync(userData);
    fs.mkdirSync(path.join(away, name), {recursive: true});
    const write = svc => (svc.update ? svc.update({reportStyle: 'detailed'}) : svc.applyPreset('gpt_lead'));
    const svc = make({userData, getAuthState: a.get});
    // userData 자체가 다른 곳을 가리키게 바뀌면 그 아래의 서비스 폴더는 링크가 아니어도 거부한다
    fs.renameSync(userData, userData + '-old');
    junction(away, userData);
    assert.deepEqual(await svc.snapshot(), {ok: false, code: 'STORAGE'});
    assert.deepEqual(await write(svc), {ok: false, code: 'STORAGE'});
    assert.deepEqual(fs.readdirSync(path.join(away, name)), []);
    // 임시 파일을 쓰기 직전과 이름을 바꾸기 직전에도 자리를 본다
    fs.unlinkSync(userData);
    fs.renameSync(userData + '-old', userData);
    for (const moment of ['before-temp', 'before-rename']) {
      let moved = false;
      const io = {...fs.promises,
        realpath: async p => { const r = await fs.promises.realpath(p); if (moment === 'before-temp') moved = true; return r; },
        open: async (p, ...rest) => { const h = await fs.promises.open(p, ...rest); if (moment === 'before-rename' && String(p).endsWith('.tmp')) moved = true; else if (String(p).endsWith('.tmp')) throw Error('a temp file was made'); return h; },
        realpathSync: p => (moved && String(p).endsWith(name) ? path.join(away, name) : fs.realpathSync.native(p))};
      const s2 = make({userData, getAuthState: a.get, fsImpl: io});
      assert.deepEqual(await write(s2), {ok: false, code: 'STORAGE'}, moment);
      assert.deepEqual(fs.readdirSync(s2.root), [], moment);
    }
    assert.equal((await write(make({userData, getAuthState: a.get}))).ok, true);
    // userData가 아직 없는 첫 실행도 저장된다
    const fresh = make({userData: path.join(base, 'new', 'user'), getAuthState: a.get});
    assert.equal((await write(fresh)).ok, true);
  }
});

test('R2-N1a P2-2: a file that grows between the size check and the sync read is never returned', () => {
  const dir = temp(), file = path.join(dir, 'a.md');
  fs.writeFileSync(file, 'x');
  const io = {readFileSync: fd => { fs.appendFileSync(file, 'y'.repeat(50)); return fs.readFileSync(fd); }};
  assert.throws(() => readRegularSync(io, file, 10), {code: 'TOO_LARGE'});
  fs.writeFileSync(file, 'x');
  assert.equal(readRegularSync({}, file, 10).bytes.toString(), 'x');
});

test('R2-N1a P1-1: an unreadable or broken preference file never loosens the saved permission', async () => {
  const userData = temp(), a = auth();
  const good = createSolioUserPrefs({userData, getAuthState: a.get});
  await good.update({permissionMode: 'readonly'});
  const file = memberFile(good.root, YUHO.synk_user_id), closed = {ok: false, code: 'STORAGE'};
  for (const code of ['EACCES', 'EPERM', 'EIO']) {
    const io = {...fs.promises, open: async () => { throw Object.assign(Error(code), {code}); }};
    const prefs = createSolioUserPrefs({userData, getAuthState: a.get, fsImpl: io});
    assert.deepEqual(await prefs.executionPolicy(held()), closed, code);
    assert.equal(await prefs.promptGuidance(held()), null);
  }
  for (const text of ['{"permissionMode":"read', '', 'null', '[]', '"x"', '{"permissionMode":"root","prefsChosenAt":5}', '{"prefsChosenAt":5}', 'x'.repeat(70 * 1024)]) {
    fs.writeFileSync(file, text);
    const prefs = createSolioUserPrefs({userData, getAuthState: a.get});
    assert.deepEqual(await prefs.executionPolicy(held()), closed, text.slice(0, 30));
    await prefs.snapshot();
    // 실행 권한을 다시 고르지 않는 저장은 깨진 파일을 덮지 않는다
    for (const r of [await prefs.markFeatureSeen('contests'), await prefs.resetTutorials(), await prefs.update({reportStyle: 'brief'})]) assert.deepEqual(r, closed);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.deepEqual(await prefs.executionPolicy(held()), closed, 'reading it once does not hide the damage');
  }
  const prefs = createSolioUserPrefs({userData, getAuthState: a.get});
  assert.equal((await prefs.update({permissionMode: 'confirm'})).ok, true, 'choosing again repairs the file');
  assert.equal((await prefs.executionPolicy(held())).permissionMode, 'confirm');
  fs.unlinkSync(file);
  assert.equal(await createSolioUserPrefs({userData, getAuthState: a.get}).executionPolicy(held()), null, 'no file is simply not chosen yet');
});

test('R2-N1a P1-2 and P1-3: access taken away while the temp file is written stops the save, and the snapshot tells an override from a reset', async () => {
  const userData = temp(), a = auth();
  let ok = true, revoke = false;
  const io = {...fs.promises, open: async (p, ...rest) => { const h = await fs.promises.open(p, ...rest); if (revoke && String(p).endsWith('.tmp')) ok = false; return h; }};
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, allowed: async () => ok, fsImpl: io});
  const both = async service => [(await service.snapshot()).overrideActive, await service.assignedModel(held(), 'collectContests')];
  assert.deepEqual(await both(wf), [false, null]);
  revoke = true;
  assert.deepEqual(await wf.applyPreset('gpt_lead'), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(fs.readdirSync(wf.root), []);
  revoke = false; ok = true;
  const applied = await wf.applyPreset('solio_recommended');
  assert.deepEqual([applied.preset, applied.overrideActive], ['solio_recommended', true]);
  const again = () => createSolioWorkflowConfig({userData, getAuthState: a.get});
  assert.deepEqual([await both(wf), await both(again())], [[true, 'gpt-6.3-astra'], [true, 'gpt-6.3-astra']]);
  assert.equal((await wf.reset()).overrideActive, false);
  assert.deepEqual([await both(wf), await both(again())], [[false, null], [false, null]]);
});

test('R2-N1a P2-1: decomposed Hangul is counted like composed Hangul from the bridge to the store', async () => {
  const {api, calls} = loadPreload();
  const role = '각'.repeat(1000), ban = '각'.repeat(200), nfd = t => t.normalize('NFD');
  await api.officeRules.saveDepartmentRules({departmentId: 'dept01', role: nfd(role), prohibitions: [nfd(ban)]});
  assert.deepEqual(plain(calls.at(-1)), ['synk:office-rules-save-dept', {departmentId: 'dept01', role, prohibitions: [ban]}]);
  for (const bad of [{role: nfd(role + '각')}, {prohibitions: [nfd(ban + '각')]}]) assert.deepEqual(plain(await api.officeRules.saveDepartmentRules({departmentId: 'dept01', ...bad})), {ok: false, code: 'VALUE'});
  const f = rulesFixture(), id = await addDept(f);
  const r = await f.rules.saveDepartmentRules(held(), {departmentId: id, role: nfd(role), prohibitions: [nfd(ban)]});
  assert.deepEqual([r.ok, r.department?.role === role, r.department?.prohibitions[0] === ban], [true, true, true]);
});

test('R2-N1b P1-1: the group bits are not handed to another group', () => {
  assert.equal(modeToKeep(0o100664n, 1000n, 1000), 0o664);
  assert.equal(modeToKeep(0o100664n, 2000n, 1000), 0o604);
  assert.equal(modeToKeep(0o100660n, 2000n, 1000), 0o600);
  assert.equal(modeToKeep(0o100664n, 0n, null), 0o664, 'no process group (Windows)');
});

test('R2-N1b P1-2: a drive root, a UNC share root and / are checked as the folder itself', async () => {
  assert.deepEqual(segmentsOf('D:\\', path.win32), ['D:\\']);
  assert.deepEqual(segmentsOf('\\\\server\\share', path.win32), ['\\\\server\\share\\']);
  assert.deepEqual(segmentsOf('/', path.posix), ['/']);
  assert.deepEqual(segmentsOf('\\\\server\\share\\team', path.win32), ['\\\\server\\share\\team']);
  assert.equal(nameOnly('D:\\'), 'D:');
  // 이 PC의 실제 루트를 읽기만 한다
  const f = rulesFixture(), root = path.parse(f.folder).root;
  const rules = createOfficeEmployeeRules({getAuthState: f.a.get, officeStore: {saveDepartment: async () => ({ok: false}), read: async () => ({ok: true, data: {departments: [{id: 'root01', name: '루트부', folder: root}]}})}});
  const s = await rules.snapshot(held(), 'root01');
  assert.deepEqual([s.folderState, s.folderToken], ['ok', sha(root)]);
});

test('R2-N1b P1-1 to P1-3: only a real href counts, entities are decoded, menus are dropped and notices come first', () => {
  const rows = html => contests.pageCandidates(html, 'https://c.example.org/list').map(r => [r.url.replace('https://c.example.org', ''), r.deadline]);
  assert.deepEqual(rows('<a data-href="/bad" title="x > href=\'/no\'" href="/v?a=1&amp;b=2">창업 공모전 모집</a><a href="/w?a=1&#38;b=2">두 번째 공모전</a><a href=\'/x?a=1&#x26;b=2\'>세 번째 공모전</a><a data-href="/y">네 번째 공모전</a>'),
    [['/v?a=1&b=2', null], ['/w?a=1&b=2', null], ['/x?a=1&b=2', null]]);
  const menu = ['nav', 'header', 'footer', 'aside'].map(t => `<${t}><a href="/${t}">지원사업 공고 메뉴</a></${t}>`).join('');
  assert.deepEqual(rows(menu + '<script>var x = \'<a href="/s">지원사업 공고 링크</a>\'</script><style>a{}</style><a href="/about">회사 소개 페이지</a><a href="/d">가을 글쓰기 대회</a> 2027-01-02<li><a href="/k">2027 창업 지원사업</a></li>'),
    [['/d', '2027-01-02'], ['/k', null], ['/about', null]]);
  assert.deepEqual(rows('<nav><a href="/1">첫 번째 공모전 모집</a>'), [['/1', null]], 'an unclosed menu does not swallow the page');
  assert.deepEqual(rows('<article><header><a href="/1">첫 번째 공모전 모집</a></header></article>'), [['/1', null]], 'the heading of an article is not a menu');
  for (const [text, want] of [['게시일 2026-12-01 마감일 2026-12-20', '2026-12-20'], ['마감일: 2026-12-20 게시일 2026-12-25', '2026-12-20'], ['접수기간 2026-12-01 ~ 2026-12-20', '2026-12-20'],
    ['마감: 2026-12-01 ~ 2026-12-20 발표 2027-01-05', '2026-12-20'], ['접수 2026-12-20까지 행사 2027-01-03', '2026-12-20'], ['deadline 2026.12.20, event 2027.02.01', '2026-12-20'], ['종료 2026-12-20 시상 2027-02-01', '2026-12-20'],
    ['2026.12.01 2026.12.09', '2026-12-09'], ['2026-12-20 마감 2026-02-30', '2026-12-20'], ['2026-12-20 ~ 01-10', '2027-01-10'], ['등록일 2026-12-01', null], ['2026-02-30', null]]) {
    assert.deepEqual(rows(`<a href="/1">첫 번째 공모전 모집</a> ${text}`), [['/1', want]], text);
  }
});

test('R2-N1b P1-4: an XML feed with a DOCTYPE is a failed source, and the last good result stays', async () => {
  let reply = {text: '<a href="/n/1">2027 교육 공모전 모집</a>'};
  const o = contestFixture({fetcher: {newRun: () => ({read: async url => ({status: 'ok', finalUrl: url, ...reply})})}, turn: turnFor([])});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  await o.act('source-add', {url: 'https://c.example.org/rss'});
  const good = await o.act('scan', {});
  const feed = '<channel><item><title>공고</title><link>https://c.example.org/1</link></item></channel></rss>';
  for (reply of [{text: '<!DOCTYPE rss PUBLIC "-//N//DTD RSS 0.91//EN" "http://x/rss.dtd"><rss>' + feed}, {text: '<?xml version="1.0"?><!-- a --><!DOCTYPE x [<!ENTITY a "b">]><rss>' + feed},
    {text: '<!DOCTYPE html><feed xmlns="http://www.w3.org/2005/Atom"></feed>'}, {text: '<x><a href="/n">지원사업 공고 링크</a></x>', contentType: 'application/rss+xml'}, {text: '<x/>', contentType: 'application/xml'}]) {
    assert.equal((await o.act('scan', {})).code, 'SOURCES_FAILED', reply.text.slice(0, 40));
    const s = await o.snap();
    assert.deepEqual([s.read.id, s.last.status], [good.readId, 'failed']);
  }
  for (const [text, type] of [['<!DOCTYPE html><html>', 'text/html'], ['<?xml version="1.0"?><!DOCTYPE html PUBLIC "x" "y"><html>', 'application/xml'], ['<div>', undefined]]) assert.equal(contests.xmlNotPage(text, type), false, text);
});

test('R2-N1b P1-5: notices from the adapter are read in depth through fetchPage', async () => {
  for (const [level, want] of [[1, 0], [2, 2], [3, 2]]) {
    const read = [], calls = [];
    const fetchPage = async (url, {signal}) => { read.push([url, signal instanceof AbortSignal]); return {status: 'ok', finalUrl: url, text: '<p>지원 자격은 예비 창업자이며 심사는 발표 평가로 진행합니다.</p>'}; };
    const o = contestFixture({fetchContests: async () => CONTESTS, fetchPage, turn: turnFor(calls)});
    seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
    await o.act('level', {level});
    assert.equal((await o.act('scan', {})).ok, true);
    assert.deepEqual([read.length, read.every(r => r[1]), calls[0].prompt.includes('심사는 발표 평가로')], [want, true, level > 1]);
    await o.f.run({id: crypto.randomUUID(), feature: 'contests', provider: 'claude', departmentId: 'plan01', member: YUHO.synk_user_id},
      {checkpoint: async () => true, signal: new AbortController().signal, progress() {}, changed() {}}, {turn: turnFor([])});
    assert.equal(read.length, want * 2, 'the task line too');
  }
});

test('R2-N1b P1-6: a scan without a provider uses the tool of the department', async () => {
  for (const [tool, want] of [['codex', 'codex'], ['claude', 'claude'], [undefined, 'claude']]) {
    const depts = [{id: 'plan01', name: '기획부', folder: 'x', tool}], calls = [];
    const direct = contestFixture({fetchContests: async () => CONTESTS, turn: turnFor(calls), departments: depts});
    seedPlan(direct.userData, YUHO.synk_user_id, 'plan01');
    assert.equal((await direct.act('scan', {})).ok, true);
    assert.deepEqual(calls[0].opts.effort, want === 'codex' ? 'medium' : undefined);
    const queued = contestFixture({fetchContests: async () => CONTESTS, departments: depts});
    await queued.act('scan', {});
    await queued.act('scan', {provider: 'claude'});
    assert.deepEqual(queued.submitted.map(s => s.provider), [want, 'claude']);
  }
});

test('R2-N1b P1-7: a cancelled scan is CANCELLED, not an account change', async () => {
  for (const moment of ['collect', 'source', 'detail', 'turn']) {
    const stop = new AbortController();
    const at = name => { if (name === moment) stop.abort(); };
    const o = contestFixture(moment === 'collect' || moment === 'turn' ? {fetchContests: async () => { at('collect'); return CONTESTS; }}
      : {fetcher: {newRun: () => ({read: async url => { at(url.endsWith('/list') ? 'source' : 'detail'); return {status: 'ok', finalUrl: url, text: '<a href="/n/1">2027 교육 공모전 모집</a>'}; }})}});
    seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
    await o.act('source-add', {url: 'https://c.example.org/list'});
    await assert.rejects(o.f.run({id: crypto.randomUUID(), feature: 'contests', provider: 'claude', departmentId: 'plan01', member: YUHO.synk_user_id},
      {checkpoint: async () => true, signal: stop.signal, progress() {}, changed() {}}, {turn: async (...a) => { at('turn'); return turnFor([])(...a); }}), {code: 'CANCELLED'}, moment);
    assert.equal(fs.existsSync(readsDirOf(o)), false, moment);
  }
});

test('R2-N1b P2-2: a zoned time without seconds moves to the Seoul day, and days that do not exist are refused', () => {
  for (const [raw, want] of [['2026-12-03 18:00 +00:00', '2026-12-04'], ['2026-12-03 18:00+00:00', '2026-12-04'], ['2026-12-03T18:00+00:00', '2026-12-04'], ['2026-12-03T18:00Z', '2026-12-04'], ['2026-12-03 18:00 +0900', '2026-12-03'],
    ['2026-12-09 10:00-12:00', '2026-12-09'], ['2026-02-30T09:00:00Z', null], ['2026-02-30T09:00:00+09:00', null], ['2026-02-30 09:00 +00:00', null], ['Mon, 30 Feb 2026 10:00:00 GMT', null], ['30 Feb 2026', null], ['2026-13-03', null],
    ['2028-02-29T09:00:00Z', '2028-02-29']]) assert.equal(contests.dayOf(raw), want, raw);
});

test('R2-N1b P2-3: a clock that went back still makes a newer read id', async () => {
  let t = Date.UTC(2026, 11, 4, 12);
  const o = contestFixture({fetchContests: async () => CONTESTS, turn: turnFor([]), now: () => t});
  seedPlan(o.userData, YUHO.synk_user_id, 'plan01');
  const first = await o.act('scan', {});
  t = Date.UTC(2026, 11, 4, 3);
  // 앱을 다시 켠 것처럼 모듈을 새로 읽는다
  const at = require.resolve('../src/office-feature-contests.cjs'), old = require.cache[at];
  delete require.cache[at];
  try {
    const fresh = require(at);
    const second = await fresh.scanNow({store: createFeatureStore(o.userData), io: fs.promises, member: YUHO.synk_user_id, dept: {id: 'plan01'}, now: () => t, fetchContests: async () => CONTESTS,
      departments: async () => [{id: 'plan01', name: '기획부'}], turn: turnFor([])});
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.ok(second.readId > first.readId);
    assert.equal((await o.snap()).read.id, second.readId);
  } finally { require.cache[at] = old; }
});

/* ── 공모전 출처 꾸러미(12-04) ── */
test('presets: three packs of valid public sources with plain labels, and the snapshot marks the added ones', async () => {
  const packs = contests.CONTEST_SOURCE_PRESETS, all = packs.flatMap(p => p.sources);
  assert.deepEqual(packs.map(p => [p.id, p.sources.length]), [['gov_startup', 4], ['korea_contests', 3], ['ai_global', 4]]);
  assert.equal(new Set(all.map(s => s.key)).size, 11);
  assert.equal(new Set(all.map(s => contests.sourceUrl(s.url).href)).size, 11);
  for (const t of packs.flatMap(p => [p.name, p.description, ...p.sources.map(s => s.label)])) assert.doesNotMatch(t, /[·—]/, t);
  const o = contestFixture();
  assert.deepEqual((await o.snap()).presets.map(p => p.addedCount), [0, 0, 0]);
  await o.act('source-add', {url: 'https://www.chromaawards.com', label: '손으로 넣은 출처'});
  const ai = (await o.snap()).presets[2];
  assert.equal(ai.addedCount, 1);
  assert.deepEqual(ai.sources.map(s => s.added), [false, true, false, false], 'compared as normalised addresses');
});

test('presets: a pack or chosen sources are added once, in order and within ten sources', async () => {
  const o = contestFixture();
  assert.deepEqual(await o.act('preset-apply', {packId: 'gov_startup'}), {ok: true, added: 4, skipped: 0, limitReached: false});
  assert.deepEqual(await o.act('preset-apply', {packId: 'gov_startup'}), {ok: true, added: 0, skipped: 4, limitReached: false});
  assert.deepEqual(await o.act('preset-apply', {sourceKeys: ['mss-rss', 'drivendata', 'drivendata']}), {ok: true, added: 1, skipped: 1, limitReached: false});
  assert.deepEqual(await o.act('preset-apply', {packId: 'korea_contests'}), {ok: true, added: 3, skipped: 0, limitReached: false});
  assert.deepEqual(await o.act('preset-apply', {packId: 'ai_global'}), {ok: true, added: 2, skipped: 1, limitReached: true});
  const s = await o.snap();
  assert.equal(s.list.sources.length, 10);
  assert.deepEqual(s.list.sources.slice(-2).map(x => x.label), ['위비티 영상과 AI 공모전', 'Chroma Awards']);
  assert.deepEqual(s.presets.map(p => p.addedCount), [4, 3, 3]);
  for (const bad of [{}, {packId: 'x'}, {packId: '__proto__'}, {sourceKeys: []}, {sourceKeys: ['nope']}, {sourceKeys: Array(11).fill('mss-rss')}, {sourceKeys: 'mss-rss'}, {packId: 'gov_startup', sourceKeys: ['mss-rss']}])
    assert.deepEqual(await o.act('preset-apply', bad), {ok: false, code: 'VALUE'}, JSON.stringify(bad));
  const {api, calls} = loadPreload();
  for (const args of [{packId: 'gov_startup'}, {sourceKeys: ['mss-rss']}]) { await api.office.featureAction('contests', 'plan01', 'preset-apply', args); assert.deepEqual(plain(calls.at(-1)[4]), args); }
  const n = calls.length;
  for (const bad of [{}, {packId: 1}, {sourceKeys: []}, {sourceKeys: ['../x']}, {packId: 'a', url: 'https://x.example.com'}]) await api.office.featureAction('contests', 'plan01', 'preset-apply', bad);
  assert.equal(calls.length, n);
});

test('presets: a switched account adds nothing', async () => {
  const o = contestFixture();
  o.switchTo(held(OTHER, 2));
  assert.deepEqual(await o.act('preset-apply', {packId: 'gov_startup'}), {ok: false, code: 'NOT_ALLOWED'});
});

test('contests parser: entities in titles and summaries are decoded and skip links are dropped', () => {
  const titles = html => contests.pageCandidates(html, 'https://c.example.org/list').map(r => r.title);
  assert.deepEqual(titles('<a href="/1">창업&middot;벤처&nbsp;공모전 &amp; &lt;모집&gt; &quot;가&quot; &#39;나&#39; &#183; &#x41;</a>'), ['창업 벤처 공모전 & <모집> "가" \'나\' A']);
  const skips = ['본문 바로가기', '본문으로 바로가기', '주메뉴 바로가기', '전체메뉴 바로가기', '홈페이지 바로가기', '메인으로 이동', '팝업 알림 닫기', 'Skip to content', 'Skip To Main Content', 'RSS 피드', '[본문 바로가기]'];
  assert.deepEqual(titles(skips.map((t, i) => `<a href="/s${i}">${t}</a>`).join('') + '<a href="/k">창업 공모전 홈페이지 바로가기</a>'), ['창업 공모전 홈페이지 바로가기']);
  const rows = contests.feedCandidates('<rss><channel><item><title>창업&amp;middot;지원 공고</title><link>https://c.example.org/1</link><description>&lt;p&gt;기술&amp;nbsp;지원 &amp;amp; 교육&lt;/p&gt;</description></item>' +
    '<item><title>RSS 피드</title><link>https://c.example.org/rss</link></item></channel></rss>', 'https://c.example.org/rss');
  assert.deepEqual(rows.map(r => [r.title, r.summary.trim()]), [['창업 지원 공고', '기술 지원 & 교육']]);
});

/* ── GPT 6.2 교차 검수 REM-B1 회귀(12-04) ── */
test('REM-B1 P2-1: CDATA 제목의 꺾쇠는 글이라 남고, CDATA가 아닌 제목의 꼬리표는 지운다', () => {
  const {feedCandidates} = require('../src/office-feature-contests.cjs');
  const feed = t => feedCandidates(`<rss><channel><item><title>${t}</title><link>https://c.example.org/1</link></item></channel></rss>`, 'https://c.example.org/')[0].title;
  assert.equal(feed('<![CDATA[청년 창업 <AI 부문> 모집]]>'), '청년 창업 <AI 부문> 모집');
  assert.equal(feed('<![CDATA[ R&amp;D   <AI 부문>\n모집 ]]>'), 'R&D <AI 부문> 모집');
  assert.equal(feed('&lt;b&gt;청년&lt;/b&gt; 창업'), '청년 창업');
  assert.equal(feed('2027 <![CDATA[<AI>]]> 모집'), '2027 <AI> 모집');
});
test('REM-B1 P2-2: 빈 자리가 있는 sourceKeys는 거절하고 아무것도 넣지 않는다', async () => {
  const o = contestFixture();
  const holes = ['mss-rss', 'drivendata'];
  holes.length = 3;
  for (const sourceKeys of [new Array(2), holes, [, 'mss-rss'], {length: 1, 0: 'mss-rss'}]) assert.deepEqual(await o.act('preset-apply', {sourceKeys}), {ok: false, code: 'VALUE'});
  assert.deepEqual((await o.snap()).list.sources, []);
});
test('REM-B1 P1-1: the task runtime reads the connected inbox, answers null for SNS and hands over openExternal', async () => {
  const paths = ['office-tasks', 'office-features', 'office-mail', 'office-task-runtime'].map(n => require.resolve('../src/' + n + '.cjs')), runtimePath = paths[3];
  for (const p of paths) require(p);
  const real = paths.map(p => require.cache[p]), asked = [];
  let given;
  const swap = (i, exports) => { require.cache[paths[i]] = {...real[i], exports: {...real[i].exports, ...exports}}; };
  swap(0, {createOfficeTasks: () => ({close() {}})});
  swap(1, {createOfficeFeatures: o => { given = o; return {tick() {}}; }});
  swap(2, {createOfficeMail: () => ({recentInbox: async (a, q) => { asked.push([a, q]); return [{externalId: 'gmail:1'}]; }})});
  delete require.cache[runtimePath];
  try {
    const openExternal = () => {}, base = {userData: temp(), current: () => null, changed() {}, office: async () => ({}), model: async () => ({}), featureOptions: {openExternal}};
    let runtime = require(runtimePath).createTaskRuntime({...base, mailOptions: {}});
    assert.deepEqual(await given.fetchInquiries(held(), 'mail'), [{externalId: 'gmail:1'}]);
    assert.equal(await given.fetchInquiries(held(), 'sns'), null);
    assert.deepEqual([asked.length, given.openExternal, given.inquiryChannels], [1, openExternal, ['mail']]);
    assert.match(asked[0][1].after, /^\d{4}-\d\d-\d\d$/);
    runtime.close();
    runtime = require(runtimePath).createTaskRuntime(base);
    assert.equal(await given.fetchInquiries(held(), 'mail'), null);
    runtime.close();
  } finally { paths.forEach((p, i) => { require.cache[p] = real[i]; }); }
});
test('REM-B1: preload와 본체의 첫 진입 안내 이름이 같고 새 기능 셋이 들어 있다', () => {
  for (const key of ['auto-reply', 'branding', 'homepage']) assert.ok(FEATURE_TUTORIALS.includes(key));
  const line = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.cjs'), 'utf8').split(/\r?\n/).find(l => l.startsWith('const SOLIO_FEATURE_TUTORIALS='));
  assert.deepEqual(JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1).replaceAll("'", '"')), [...FEATURE_TUTORIALS]);
});

test('REM-R2-B1 P2-5: 평문 꺾쇠 제목은 남고 실제 꼬리표만 지운다', () => {
  const {feedCandidates} = require('../src/office-feature-contests.cjs');
  const feed = t => feedCandidates(`<rss><channel><item><title>${t}</title><link>https://c.example.org/1</link></item></channel></rss>`, 'https://c.example.org/')[0].title;
  assert.equal(feed('&lt;AI 영상 공모전&gt;'), '<AI 영상 공모전>');
  assert.equal(feed('&lt;A 부문&gt; &lt;b&gt;모집&lt;/b&gt;'), '<A 부문> 모집');
  assert.equal(feed('&lt;a href="https://x.example"&gt;공고&lt;/a&gt;&lt;br/&gt;&lt;span class=x&gt;둘&lt;/span&gt;&lt;p&gt;셋&lt;/p&gt;'), '공고 둘 셋');
});
test('REM-R2-B1 P1-3: 업무 실행기가 아는 메일 번호를 받은편지함 읽기에 넘긴다', () => {
  const src = n => fs.readFileSync(path.join(__dirname, '..', 'src', n), 'utf8');
  assert.match(src('office-task-runtime.cjs'), /recentInbox\(a,\{[^\n]*knownIds,/);
  assert.match(src('office-features.cjs'), /\(channel,options\)=>fetchInquiries\(a,channel,options\)/);
});

/* ── 솔리오 유료 9 워크플로우 지도 실연동(12-04): 공용 옮김표와 외부 CLI Live IPC ── */
const workflowCfg = require('../src/solio-workflow-config.cjs');
const 수집모델 = require('../../tools/수집/모델.js');
const net = require('node:net');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const live = [];
after(() => { for (const wf of live) wf.dispose(); });
/* 시험마다 새 userData와 그 IPC 서버. 끝나면 after에서 dispose한다 */
async function liveWf({a = auth(), fsImpl, allowed, userData = temp()} = {}) {
  const wf = createSolioWorkflowConfig({userData, getAuthState: a.get, ...(fsImpl ? {fsImpl} : {}), ...(allowed ? {allowed} : {})});
  live.push(wf);
  assert.equal(await wf.ipcReady(), true, 'the IPC server listens');
  return {wf, a, userData};
}
/* CLI처럼 접속해 받은 글 그대로(연결 실패면 오류 코드) */
function rawRead(endpoint) {
  return new Promise(resolve => {
    const s = net.connect(endpoint);
    let text = '';
    s.setEncoding('utf8');
    s.on('data', d => { text += d; });
    s.on('end', () => resolve({text}));
    s.on('error', e => resolve({error: e.code}));
  });
}
const cliRead = wf => 수집모델.워크플로우읽기({엔드포인트: wf.ipcEndpoint});
/* 한 번 열고 닫는 문. wait()는 open() 전까지 기다린다 */
function gate() { let open; const p = new Promise(r => { open = r; }); return {wait: () => p, open}; }

test('workflow CLI: one shared table maps the six Claude and GPT models, and Gemini or other vendors fall back', async () => {
  assert.ok(Object.isFrozen(workflowCfg.WORKFLOW_CLI));
  assert.deepEqual(plain(workflowCfg.WORKFLOW_CLI), {
    'claude-opus-5-6': {provider: 'claude', opts: {model: 'claude-opus-5-6'}}, 'claude-fable-5-2': {provider: 'claude', opts: {model: 'claude-fable-5-2'}}, 'claude-haiku-5-5': {provider: 'claude', opts: {model: 'haiku'}},
    'gpt-6.3-astra-xhigh': {provider: 'codex', opts: {model: 'gpt-6.3-astra', effort: 'xhigh'}}, 'gpt-6.3-astra': {provider: 'codex', opts: {model: 'gpt-6.3-astra', effort: 'high'}}, 'gpt-6-luna': {provider: 'codex', opts: {model: 'gpt-6-luna', effort: 'low'}}});
  const r = workflowCfg.resolveWorkflowTurnOptions;
  const asked = [];
  assert.deepEqual(await r(async n => { asked.push(n); return 'gpt-6.3-astra'; }, 'collectOss', 'codex', {effort: 'medium'}), {model: 'gpt-6.3-astra', effort: 'high'});
  assert.deepEqual(asked, ['collectOss']);
  assert.deepEqual(await r(n => 'claude-haiku-5-5', 'writer', 'claude'), {model: 'haiku'}, 'a plain function works too');
  const fallback = {model: 'haiku'};
  for (const fn of [null, async () => null, async () => 'gemini-4-neon', async () => 'gpt-6-luna', async () => 'toString', async () => { throw Error('x'); }, () => { throw Error('y'); }]) {
    const got = await r(fn, 'collectOss', 'claude', fallback);
    assert.deepEqual(got, fallback);
    assert.notEqual(got, fallback, 'a copy, never the caller object');
  }
  const out = await r(async () => 'gpt-6.3-astra-xhigh', 'collectContests', 'codex');
  out.model = 'changed';
  assert.equal(workflowCfg.WORKFLOW_CLI['gpt-6.3-astra-xhigh'].opts.model, 'gpt-6.3-astra', 'the shared table cannot be changed through a result');
  assert.equal(require('../src/office-feature-contests.cjs').WORKFLOW_CLI, undefined, 'contests keeps no copy of its own');
});

test('Opus 5.6: a saved Opus 5.5 choice is upgraded on read and only the current id can be saved', async () => {
  const userData = temp();
  const seed = createSolioWorkflowConfig({userData, getAuthState: auth().get, startIpc: false});
  const legacy = {nodeId: 'reviewFinal', modelId: 'claude-opus-5-5'};
  const current = {...legacy, modelId: 'claude-opus-5-6'};
  assert.equal((await seed.setAssignment(current)).ok, true);
  const file = memberFile(seed.root, YUHO.synk_user_id);
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
  disk.assignments.reviewFinal = legacy.modelId;
  fs.writeFileSync(file, JSON.stringify(disk));

  const wf = createSolioWorkflowConfig({userData, getAuthState: auth().get, startIpc: false});
  assert.equal((await wf.snapshot()).assignments.reviewFinal, current.modelId);
  await wf.accountChanged();
  assert.deepEqual(wf.liveSnapshot().chosen, ['reviewFinal']);
  assert.equal(wf.liveSnapshot().assignments.reviewFinal, current.modelId);
  assert.deepEqual(await workflowCfg.resolveWorkflowTurnOptions(() => legacy.modelId, 'reviewFinal', 'claude'), {model: current.modelId});
  assert.deepEqual(await wf.setAssignment(legacy), {ok: false, code: 'VALUE'});
  const {api, calls} = loadPreload();
  const n = calls.length;
  assert.deepEqual(plain(await api.solioWorkflow.setAssignment(legacy)), {ok: false, code: 'VALUE'});
  assert.equal(calls.length, n);
  await api.solioWorkflow.setAssignment(current);
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-workflow-set', current]);
  for (const writer of [legacy.modelId, current.modelId]) {
    const assignments = {...DEFAULT_ASSIGNMENTS, writer, reviewPrimary: 'gpt-6.2-sol-max', collectDesign: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-sol-max'};
    assert.deepEqual(workflowCfg.normalise({assignments}).assignments, DEFAULT_ASSIGNMENTS, writer);
  }
});

test('Astra 6.3: a member file saved with the old gpt-6.2-astra is promoted to gpt-6.3-astra on read, and new saves accept only the current id', async () => {
  // 1) 개별 선택: 예전 판이 디스크에 남긴 writer = gpt-6.2-astra
  const one = temp();
  const seed = createSolioWorkflowConfig({userData: one, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed.setAssignment({nodeId: 'writer', modelId: 'gpt-6.3-astra'})).ok, true);
  const file1 = memberFile(seed.root, YUHO.synk_user_id);
  const disk1 = JSON.parse(fs.readFileSync(file1, 'utf8'));
  assert.equal(disk1.assignments.writer, 'gpt-6.3-astra');
  disk1.assignments.writer = 'gpt-6.2-astra';
  fs.writeFileSync(file1, JSON.stringify(disk1));
  assert.deepEqual(workflowCfg.normalise(disk1).assignments.writer, 'gpt-6.3-astra', 'normalise promotes the old id');
  assert.deepEqual(workflowCfg.normalise(disk1).chosen, ['writer'], 'the member choice survives the promotion');
  const {wf: w1} = await liveWf({userData: one});
  const snap1 = await w1.snapshot();
  assert.equal(snap1.assignments.writer, 'gpt-6.3-astra');
  assert.equal(snap1.nodes.find(n => n.id === 'writer').model, 'gpt-6.3-astra');
  await w1.accountChanged();
  assert.equal(w1.liveSnapshot().assignments.writer, 'gpt-6.3-astra', 'the CLI is served only the current id');
  assert.ok(!JSON.stringify(w1.liveSnapshot()).includes('gpt-6.2-astra'));
  // 2) 옛 gpt_lead 프리셋 그대로 저장된 지도
  const two = temp();
  const seed2 = createSolioWorkflowConfig({userData: two, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed2.applyPreset('gpt_lead')).ok, true);
  const file2 = memberFile(seed2.root, YUHO.synk_user_id);
  const disk2 = JSON.parse(fs.readFileSync(file2, 'utf8'));
  // 옛 판이 실제로 저장한 값: writer = gpt-6.2-astra, 수집 3자리 = gpt-6.2-sol-max
  Object.assign(disk2.assignments, {writer: 'gpt-6.2-astra', collectDesign: 'gpt-6.2-sol-max', collectOss: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-sol-max'});
  fs.writeFileSync(file2, JSON.stringify(disk2));
  const {wf: w2} = await liveWf({userData: two});
  const snap2 = await w2.snapshot();
  assert.deepEqual([snap2.preset, snap2.assignments.writer, snap2.warnings.some(w => w.code === 'SAME_VENDOR_REVIEW')], ['gpt_lead', 'gpt-6.3-astra', false]);
  assert.deepEqual([snap2.assignments.collectDesign, snap2.assignments.collectOss, snap2.assignments.collectContests], ['gpt-6.3-astra', 'gpt-6.3-astra', 'gpt-6.3-astra']);
  await w2.accountChanged();
  assert.equal(w2.liveSnapshot().assignments.writer, 'gpt-6.3-astra');
  // 3) 새 저장 입력은 정본만 받는다
  assert.deepEqual(await w2.setAssignment({nodeId: 'writer', modelId: 'gpt-6.2-astra'}), {ok: false, code: 'VALUE'});
  const {api, calls} = loadPreload();
  const n = calls.length;
  assert.deepEqual(plain(await api.solioWorkflow.setAssignment({nodeId: 'writer', modelId: 'gpt-6.2-astra'})), {ok: false, code: 'VALUE'});
  assert.equal(calls.length, n, 'the old id never crosses the bridge');
  await api.solioWorkflow.setAssignment({nodeId: 'writer', modelId: 'gpt-6.3-astra'});
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-workflow-set', {nodeId: 'writer', modelId: 'gpt-6.3-astra'}]);
});

test('Astra 6.3: resolveWorkflowTurnOptions maps both the current and the old Astra id to gpt-6.3-astra on codex only', async () => {
  const r = workflowCfg.resolveWorkflowTurnOptions;
  for (const id of ['gpt-6.3-astra', 'gpt-6.2-astra']) {
    assert.deepEqual(await r(async () => id, 'writer', 'codex', {effort: 'medium'}), {model: 'gpt-6.3-astra', effort: 'high'}, id);
    const fallback = {model: 'haiku'};
    const got = await r(async () => id, 'writer', 'claude', fallback);
    assert.deepEqual(got, fallback, id + ' on claude');
    assert.notEqual(got, fallback);
  }
});

test('Astra 6.3 XHigh: a member file saved with the old gpt-6.2-sol-max is promoted to gpt-6.3-astra-xhigh on read, and new saves of the old id are refused', async () => {
  assert.ok(!workflowCfg.WORKFLOW_MODELS.some(m => m.id === 'gpt-6.2-sol-max' || m.id === 'gpt-6.2-astra'));
  assert.equal(workflowCfg.WORKFLOW_MODELS.length, 8);
  // 1) 옛 claude_lead 프리셋 그대로 저장된 지도(reviewPrimary = gpt-6.2-sol-max)
  const one = temp();
  const seed = createSolioWorkflowConfig({userData: one, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed.applyPreset('claude_lead')).ok, true);
  const file1 = memberFile(seed.root, YUHO.synk_user_id);
  const disk1 = JSON.parse(fs.readFileSync(file1, 'utf8'));
  assert.equal(disk1.assignments.reviewPrimary, 'gpt-6.3-astra-xhigh');
  disk1.assignments.reviewPrimary = 'gpt-6.2-sol-max';
  fs.writeFileSync(file1, JSON.stringify(disk1));
  assert.equal(workflowCfg.normalise(disk1).assignments.reviewPrimary, 'gpt-6.3-astra-xhigh', 'normalise promotes the old id');
  const {wf: w1} = await liveWf({userData: one});
  const snap1 = await w1.snapshot();
  assert.deepEqual([snap1.preset, snap1.assignments.reviewPrimary, snap1.warnings.some(w => w.code === 'SAME_VENDOR_REVIEW')], ['claude_lead', 'gpt-6.3-astra-xhigh', false]);
  await w1.accountChanged();
  assert.equal(w1.liveSnapshot().assignments.reviewPrimary, 'gpt-6.3-astra-xhigh');
  assert.ok(!JSON.stringify(w1.liveSnapshot()).includes('gpt-6.2-sol'), 'the CLI is served only the current id');
  // 2) 개별 수집 자리에 고른 gpt-6.2-sol-max도 고른 값으로 남는다
  const two = temp();
  const seed2 = createSolioWorkflowConfig({userData: two, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed2.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra-xhigh'})).ok, true);
  const file2 = memberFile(seed2.root, YUHO.synk_user_id);
  const disk2 = JSON.parse(fs.readFileSync(file2, 'utf8'));
  disk2.assignments.collectOss = 'gpt-6.2-sol-max';
  fs.writeFileSync(file2, JSON.stringify(disk2));
  assert.deepEqual(workflowCfg.normalise(disk2).chosen, ['collectOss'], 'the member choice survives the promotion');
  const {wf: w2} = await liveWf({userData: two});
  assert.equal((await w2.snapshot()).assignments.collectOss, 'gpt-6.3-astra-xhigh');
  assert.equal(await w2.assignedModel(held(), 'collectOss'), 'gpt-6.3-astra-xhigh');
  // 2-1) 옛 판에서 reset()한 지도: 고른 자리가 없으니 옛 기본값 대신 지금 추천 값을 쓴다
  const three = temp();
  const seed3 = createSolioWorkflowConfig({userData: three, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed3.setAssignment({nodeId: 'writer', modelId: 'gpt-6.3-astra'})).ok, true);
  assert.equal((await seed3.reset()).ok, true);
  const file3 = memberFile(seed3.root, YUHO.synk_user_id);
  const disk3 = JSON.parse(fs.readFileSync(file3, 'utf8'));
  assert.deepEqual(disk3.chosen, []);
  Object.assign(disk3.assignments, {reviewPrimary: 'gpt-6.2-sol-max', collectDesign: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-sol-max'});
  fs.writeFileSync(file3, JSON.stringify(disk3));
  const {wf: w3} = await liveWf({userData: three});
  const snap3 = await w3.snapshot();
  assert.deepEqual([snap3.overrideActive, snap3.preset, snap3.assignments.reviewPrimary, snap3.assignments.collectDesign, snap3.assignments.collectContests],
    [false, 'solio_recommended', 'gpt-6.3-astra-xhigh', 'gpt-6.3-astra', 'gpt-6.3-astra']);
  // 2-2) 옛 판의 applyPreset('solio_recommended') 지도: 6자리를 다 골랐어도 지금 추천 프리셋으로 옮긴다
  const four = temp();
  const seed4 = createSolioWorkflowConfig({userData: four, getAuthState: auth().get, startIpc: false});
  assert.equal((await seed4.applyPreset('solio_recommended')).ok, true);
  const file4 = memberFile(seed4.root, YUHO.synk_user_id);
  const disk4 = JSON.parse(fs.readFileSync(file4, 'utf8'));
  assert.equal(disk4.chosen.length, 6);
  Object.assign(disk4.assignments, {reviewPrimary: 'gpt-6.2-sol-max', collectDesign: 'gpt-6.2-sol-max', collectContests: 'gpt-6.2-sol-max'});
  fs.writeFileSync(file4, JSON.stringify(disk4));
  const {wf: w4} = await liveWf({userData: four});
  const snap4 = await w4.snapshot();
  assert.deepEqual([snap4.preset, snap4.assignments.reviewPrimary, snap4.assignments.collectDesign, snap4.assignments.collectContests],
    ['solio_recommended', 'gpt-6.3-astra-xhigh', 'gpt-6.3-astra', 'gpt-6.3-astra']);
  // 3) 새 저장 입력은 정본만 받는다
  assert.deepEqual(await w2.setAssignment({nodeId: 'reviewPrimary', modelId: 'gpt-6.2-sol-max'}), {ok: false, code: 'VALUE'});
  const {api, calls} = loadPreload();
  const n = calls.length;
  assert.deepEqual(plain(await api.solioWorkflow.setAssignment({nodeId: 'reviewPrimary', modelId: 'gpt-6.2-sol-max'})), {ok: false, code: 'VALUE'});
  assert.equal(calls.length, n, 'the old id never crosses the bridge');
  await api.solioWorkflow.setAssignment({nodeId: 'reviewPrimary', modelId: 'gpt-6.3-astra-xhigh'});
  assert.deepEqual(plain(calls.at(-1)), ['synk:solio-workflow-set', {nodeId: 'reviewPrimary', modelId: 'gpt-6.3-astra-xhigh'}]);
  // 4) 차례 옵션: 옛 번호와 새 번호 모두 Codex의 gpt-6.3-astra · xhigh
  for (const id of ['gpt-6.3-astra-xhigh', 'gpt-6.2-sol-max']) {
    assert.deepEqual(await workflowCfg.resolveWorkflowTurnOptions(async () => id, 'reviewPrimary', 'codex', {effort: 'medium'}), {model: 'gpt-6.3-astra', effort: 'xhigh'}, id);
  }
});


test('features: oss, branding and homepage task runs get the member workflow model like contests', async () => {
  const userData = temp(), seen = [];
  const f = createOfficeFeatures({userData, workflowModel: async (account, nodeId) => { seen.push([account.synk_user_id, nodeId]); return 'gpt-6-luna'; }});
  const list = features();
  const keep = {};
  for (const id of ['oss', 'branding', 'homepage']) {
    keep[id] = list[id].run;
    list[id].run = async (_spec, _hooks, tools) => ({model: await tools.workflowModel('collectOss')});
  }
  try {
    for (const id of ['oss', 'branding', 'homepage']) {
      const out = await f.run({id: crypto.randomUUID(), feature: id, member: YUHO.synk_user_id, departmentId: 'dev001', provider: 'codex'}, {}, {});
      assert.equal(out.model, 'gpt-6-luna', id);
    }
  } finally { for (const id of Object.keys(keep)) list[id].run = keep[id]; }
  assert.deepEqual(seen, [[YUHO.synk_user_id, 'collectOss'], [YUHO.synk_user_id, 'collectOss'], [YUHO.synk_user_id, 'collectOss']]);
});


test('Live IPC: a saved choice is served at once over the real endpoint with only node and model ids, and the CLI reads it', async () => {
  const {wf, userData} = await liveWf();
  assert.equal(wf.ipcEndpoint, workflowCfg.workflowIpcEndpoint(userData), 'the endpoint is derived from userData');
  if (process.platform === 'win32') {
    assert.match(wf.ipcEndpoint, /^\\\\\.\\pipe\\synk-solio-wf-[0-9a-f]{16}$/);
    assert.equal(wf.ipcEndpoint, workflowCfg.workflowIpcEndpoint(userData.toUpperCase()), 'Windows paths are case-insensitive');
  }
  assert.equal(수집모델.활성엔드포인트({SOLIO_WORKFLOW_USER_DATA: userData}), wf.ipcEndpoint, 'the CLI computes the same endpoint');
  assert.deepEqual(await rawRead(wf.ipcEndpoint), {text: JSON.stringify({v: 1, active: false}) + '\n'}, 'nothing chosen yet');
  assert.equal(await cliRead(wf), null);
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'})).ok, true);
  assert.equal((await wf.setAssignment({nodeId: 'collectContests', modelId: 'claude-fable-5-2'})).ok, true);
  const {text} = await rawRead(wf.ipcEndpoint);
  assert.ok(text.endsWith('\n') && text.indexOf('\n') === text.length - 1, 'one line');
  const sent = JSON.parse(text);
  assert.deepEqual(Object.keys(sent), ['v', 'active', 'sessionId', 'assignments', 'chosen', 'updatedAt']);
  assert.match(sent.sessionId, UUID_RE);
  assert.deepEqual(sent.chosen, ['collectOss', 'collectContests']);
  assert.deepEqual(sent.assignments, {...DEFAULT_ASSIGNMENTS, collectOss: 'gpt-6.3-astra', collectContests: 'claude-fable-5-2'});
  for (const secret of [YUHO.synk_user_id, YUHO.display_name, 'synk_user_id', 'sessionGeneration']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(await cliRead(wf), sent);
  assert.deepEqual(await 수집모델.노드모델('collectOss', 'sol', {기본: 수집모델.SOL, 엔드포인트: wf.ipcEndpoint}),
    {...수집모델.SOL, 모델: 'gpt-6.3-astra', 추론: 'high', 출처: 'solio', 선택모델ID: 'gpt-6.3-astra', 세션ID: sent.sessionId});
  assert.deepEqual(await 수집모델.노드모델('collectOss', 'carbon', {기본: 수집모델.카본, 엔드포인트: wf.ipcEndpoint}), {...수집모델.카본, 출처: '기본', 선택모델ID: null}, 'another vendor keeps the default');
  assert.equal((await 수집모델.노드모델('collectContests', 'opus', {엔드포인트: wf.ipcEndpoint})).모델, 'claude-fable-5-2');
  assert.equal((await 수집모델.노드모델('collectDesign', 'sol', {엔드포인트: wf.ipcEndpoint})).출처, '기본', 'a node the member did not choose');
  // 같은 로그인 세션에서는 다른 자리를 저장해도 세션 번호가 그대로다(R9 P1-4)
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  assert.equal((await cliRead(wf)).sessionId, sent.sessionId);
});

test('Live IPC: a failed reset keeps the served state, and a saved reset turns it inactive at once', async () => {
  const lock = {on: false};
  const io = {...fs.promises, renameSync: (from, to) => {
    if (lock.on && path.basename(String(to)).startsWith('m-')) throw Object.assign(new Error('EPERM'), {code: 'EPERM'});
    return fs.renameSync(from, to);
  }};
  const {wf} = await liveWf({fsImpl: io});
  assert.equal((await wf.setAssignment({nodeId: 'collectContests', modelId: 'gpt-6-luna'})).ok, true);
  const before = await cliRead(wf);
  assert.equal(before.assignments.collectContests, 'gpt-6-luna');
  lock.on = true;
  assert.deepEqual(await wf.reset(), {ok: false, code: 'STORAGE'});
  assert.deepEqual(await cliRead(wf), before, 'the CLI keeps matching the saved map');
  assert.deepEqual(wf.liveSnapshot(), before);
  lock.on = false;
  const done = wf.reset();
  assert.equal((await done).ok, true);
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  assert.deepEqual(await rawRead(wf.ipcEndpoint), {text: '{"v":1,"active":false}\n'});
  assert.equal(await cliRead(wf), null);
});

test('Live IPC: logout, A to B and cold start clear the state in the same tick, the server keeps the endpoint, and nobody else can take it', async () => {
  const {wf, a, userData} = await liveWf();
  assert.equal((await wf.setAssignment({nodeId: 'collectDesign', modelId: 'gpt-6-luna'})).ok, true);
  assert.equal((await cliRead(wf)).assignments.collectDesign, 'gpt-6-luna');
  // 로그아웃: 같은 틱에서 비활성
  a.as(null);
  const out = wf.accountChanged();
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'cleared before any await');
  await out;
  assert.deepEqual(await rawRead(wf.ipcEndpoint), {text: '{"v":1,"active":false}\n'}, 'the server stays up after logout');
  // 다른 프로세스 · 다른 서비스가 같은 이름을 열 수 없다
  const thief = net.createServer(c => c.end('{"v":1,"active":true}\n'));
  const code = await new Promise(resolve => { thief.once('error', e => resolve(e.code)); thief.listen(wf.ipcEndpoint, () => resolve('LISTENING')); });
  try { thief.close(); } catch {}
  assert.equal(code, 'EADDRINUSE');
  const twin = createSolioWorkflowConfig({userData, getAuthState: a.get});
  assert.equal(await twin.ipcReady(), false, 'a second service on the same userData cannot bind');
  twin.dispose();
  // A → B: B의 배정이 없으니 비활성 그대로
  a.as(YUHO);
  await wf.accountChanged();
  assert.equal((await cliRead(wf)).assignments.collectDesign, 'gpt-6-luna', 'A signed in again');
  a.as(OTHER);
  const toB = wf.accountChanged();
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  await toB;
  assert.equal(await cliRead(wf), null, 'B never sees A');
  // 콜드 스타트: 저장된 A의 배정이 새 서비스의 첫 accountChanged에서 올라온다
  wf.dispose();
  const b = auth(YUHO, 2);
  const cold = createSolioWorkflowConfig({userData, getAuthState: b.get});
  live.push(cold);
  await cold.accountChanged();
  await cold.ipcReady();
  assert.equal((await cliRead(cold)).assignments.collectDesign, 'gpt-6-luna');
  // 쓸 수 없는 계정이면 올리지 않는다
  const denied = createSolioWorkflowConfig({userData: temp(), getAuthState: b.get, allowed: () => false});
  live.push(denied);
  await denied.accountChanged();
  assert.deepEqual(denied.liveSnapshot(), {v: 1, active: false});
});

test('R8 P1-2: a sign-in reload waiting while a save or reset of the same member finishes never brings back the older state', async () => {
  const holds = [];
  let hold = false;
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); await g.wait(); } return true; };
  const {wf} = await liveWf({allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  // 1) 다시 읽기가 기다리는 사이 새 저장이 끝나면, 그 저장의 세션이 그대로 남는다
  hold = true;
  const reload = wf.accountChanged();
  assert.equal(holds.length, 1);
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'})).ok, true);
  const saved = await cliRead(wf);
  assert.equal(saved.assignments.collectOss, 'gpt-6.3-astra');
  holds[0].open();
  await reload;
  assert.deepEqual(await cliRead(wf), saved, 'the late reload did not republish over the newer save');
  // 2) 다시 읽기가 기다리는 사이 초기화가 끝나면 비활성 그대로다
  hold = true;
  const reload2 = wf.accountChanged();
  assert.equal(holds.length, 2);
  assert.equal((await wf.reset()).ok, true);
  holds[1].open();
  await reload2;
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  assert.equal(await cliRead(wf), null);
});

test('Live IPC: dispose stops saves and reloads in flight from publishing, closes the server, and the CLI falls back at once', async () => {
  const opening = gate(), release = gate();
  let stall = false;
  const io = {...fs.promises, open: async (p, ...rest) => {
    const h = await fs.promises.open(p, ...rest);
    if (stall && String(p).endsWith('.tmp')) { stall = false; opening.open(); await release.wait(); }
    return h;
  }};
  const holds = [];
  let hold = false;
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); await g.wait(); } return true; };
  const {wf} = await liveWf({fsImpl: io, allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectContests', modelId: 'gpt-6-luna'})).ok, true);
  stall = true;
  const saving = wf.setAssignment({nodeId: 'collectContests', modelId: 'gpt-6.3-astra'});
  await opening.wait();
  hold = true;
  const reload = wf.accountChanged();
  wf.dispose();
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  release.open();
  for (const g of holds) g.open();
  assert.deepEqual(await saving, {ok: false, code: 'AUTH_CHANGED'});
  await reload;
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'nothing published after dispose');
  const t0 = Date.now();
  const got = await rawRead(wf.ipcEndpoint);
  assert.ok(['ENOENT', 'ECONNREFUSED'].includes(got.error), JSON.stringify(got));
  assert.equal(await cliRead(wf), null);
  assert.ok(Date.now() - t0 < 1000, 'no waiting for a timeout');
  if (process.platform !== 'win32') assert.equal(fs.existsSync(wf.ipcEndpoint), false, 'the socket file is removed');
  assert.equal(await wf.ipcReady(), false, 'a disposed service never listens again');
});

test('R9 P1-3: the snapshot publishes the CLI state only after its last permission check, and a save revoked right after the swap publishes nothing', async () => {
  const userData = temp();
  const a = auth();
  // 저장된 배정이 있는 회원. 새 서비스는 다시 읽기 전이라 비활성이다
  const first = createSolioWorkflowConfig({userData, getAuthState: a.get, startIpc: false});
  assert.equal((await first.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  first.dispose();
  let calls = 0;
  const lastDenied = createSolioWorkflowConfig({userData, getAuthState: a.get, startIpc: false, allowed: async () => ++calls < 2});
  live.push(lastDenied);
  assert.deepEqual(await lastDenied.snapshot(), {ok: false, code: 'NOT_ALLOWED'});
  assert.equal(calls, 2, 'the snapshot checked twice');
  assert.deepEqual(lastDenied.liveSnapshot(), {v: 1, active: false}, 'nothing published before the last permit');
  // 대조: 마지막 확인도 지나면 채운다
  const ok = createSolioWorkflowConfig({userData, getAuthState: a.get, startIpc: false});
  live.push(ok);
  assert.equal((await ok.snapshot()).ok, true);
  assert.equal(ok.liveSnapshot().assignments.collectOss, 'gpt-6-luna');
  // 저장 바로 뒤 권한이 거두어지면 CLI 상태는 비고 NOT_ALLOWED
  let revoked = false;
  const io = {...fs.promises, renameSync: (from, to) => { fs.renameSync(from, to); if (path.basename(String(to)).startsWith('m-')) revoked = true; }};
  const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: a.get, startIpc: false, fsImpl: io, allowed: async () => !revoked});
  live.push(wf);
  assert.deepEqual(await wf.setAssignment({nodeId: 'collectDesign', modelId: 'gpt-6-luna'}), {ok: false, code: 'NOT_ALLOWED'});
  assert.equal(revoked, true, 'the member file was swapped');
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
});

test('R9 P1-4: the session id stays for one sign-in across saves of other nodes, and changes only after logout, an account switch or a reset', async () => {
  const {wf, a} = await liveWf();
  assert.equal((await wf.setAssignment({nodeId: 'collectDesign', modelId: 'claude-fable-5-2'})).ok, true);
  const first = wf.liveSnapshot().sessionId;
  assert.match(first, UUID_RE);
  assert.equal((await wf.setAssignment({nodeId: 'writer', modelId: 'gpt-6.3-astra'})).ok, true);
  assert.equal((await wf.applyPreset('claude_lead')).ok, true);
  assert.equal(wf.liveSnapshot().sessionId, first, 'saving other nodes keeps the session');
  assert.equal((await wf.snapshot()).ok, true);
  await wf.accountChanged(); // 같은 로그인이 다시 알려 온 것
  assert.equal(wf.liveSnapshot().sessionId, first, 'the same sign-in announced again keeps the session');
  assert.equal((await cliRead(wf)).sessionId, first);
  // 로그아웃 뒤 다시 로그인
  a.as(null); await wf.accountChanged();
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  a.as(YUHO, 2); await wf.accountChanged();
  const second = wf.liveSnapshot().sessionId;
  assert.match(second, UUID_RE);
  assert.notEqual(second, first, 'a new sign-in gets a new session');
  // 계정 전환
  a.as(OTHER, 3); await wf.accountChanged();
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  const third = wf.liveSnapshot().sessionId;
  assert.ok(![first, second].includes(third), 'another member never reuses a session id');
  // 초기화 뒤 다시 고르면 새 세션
  assert.equal((await wf.reset()).ok, true);
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  assert.ok(![first, second, third].includes(wf.liveSnapshot().sessionId), 'a reset starts a new session');
});

test('R9 P0-3: an ipcEndpoint with .. or NUL is refused before resolving, and only the checked path is used', async () => {
  const a = auth();
  for (const bad of ['/tmp/../x.sock', '/tmp/a/../../etc/x.sock', 'C:\\x\\..\\y.sock', '/tmp/a\0b.sock', '\\\\.\\pipe\\synk-solio-wf-..\\x', '\\\\.\\pipe\\synk-solio-wf-a b']) {
    assert.equal(workflowCfg.cleanIpcEndpoint(bad), null, JSON.stringify(bad));
    const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: a.get, ipcEndpoint: bad});
    live.push(wf);
    assert.equal(wf.ipcEndpoint, null, JSON.stringify(bad));
    assert.equal(await wf.ipcReady(), false);
  }
  assert.equal(workflowCfg.cleanIpcEndpoint('\\\\.\\pipe\\synk-solio-wf-ok-1', 'win32'), '\\\\.\\pipe\\synk-solio-wf-ok-1');
  assert.equal(workflowCfg.cleanIpcEndpoint('/tmp//a/./b.sock', 'linux'), '/tmp/a/b.sock');
  // POSIX 소켓 폴더는 $TMPDIR · XDG_RUNTIME_DIR과 상관없이 고정 /tmp 아래라 데스크톱과 CLI가 같다(R10 P1-6)
  if (process.platform !== 'win32') {
    const ud = temp();
    assert.equal(workflowCfg.workflowIpcEndpoint(ud, {env: {XDG_RUNTIME_DIR: '/run/user/1'}}), workflowCfg.workflowIpcEndpoint(ud));
    assert.ok(workflowCfg.workflowIpcEndpoint(ud).startsWith(path.posix.join(fs.realpathSync.native('/tmp'), 'synk-wf-' + process.getuid()) + '/'));
  }
});

test('R9 P1-2: a live socket of another service is never unlinked, and dispose removes only the socket this service bound', {skip: process.platform === 'win32' && 'Unix socket files are a POSIX contract'}, async () => {
  const dir = temp();
  fs.chmodSync(dir, 0o700);
  const sock = path.join(dir, 'w.sock');
  // 진짜 서비스(solio-workflow-config.cjs의 IPC 서버)처럼 연결 오류를 삼킨다. 탐침은 붙자마자 끊으므로, 보낸 글이 읽히지 않은 채
  // 끊기면 리눅스는 이쪽 연결에 ECONNRESET을 낸다. 듣는 곳이 없으면 그 오류가 시험을 깨뜨린다(12-05 wide-tests desktop).
  const other = net.createServer(c => { c.on('error', () => {}); c.end('{"v":1,"active":false}\n'); });
  await new Promise((res, rej) => { other.once('error', rej); other.listen(sock, res); });
  try {
    const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: auth().get, ipcEndpoint: sock});
    live.push(wf);
    assert.equal(await wf.ipcReady(), false, 'EADDRINUSE: the live service keeps its socket');
    assert.ok(fs.existsSync(sock));
    assert.deepEqual(await rawRead(sock), {text: '{"v":1,"active":false}\n'}, 'the other service still answers');
    wf.dispose();
    assert.ok(fs.existsSync(sock), 'dispose of a service that never bound removes nothing');
  } finally { await new Promise(r => other.close(() => r())); }
  // 죽은 잔여 소켓은 listen() 앞에서만 지우고 바인딩한다. 닫을 때는 손으로 지우지 않고 server.close()가 정리한다(R10 P1-2)
  const mine = createSolioWorkflowConfig({userData: temp(), getAuthState: auth().get, ipcEndpoint: sock});
  live.push(mine);
  assert.equal(await mine.ipcReady(), true);
  assert.ok(fs.lstatSync(sock).isSocket());
  mine.dispose();
  assert.equal(fs.existsSync(sock), false, 'server.close() cleaned up its own socket');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-workflow-config.cjs'), 'utf8');
  const closer = src.slice(src.indexOf('function closeIpc('), src.indexOf('async function connectedNow'));
  assert.ok(closer.length > 0 && !/unlinkSync/.test(closer), 'dispose never unlinks by hand before server.close()');
});

test('R10 P0-4: endpoints are checked per platform, and binding follows the checked kind', async () => {
  const v = workflowCfg.validateIpcEndpoint;
  assert.deepEqual(v('\\\\.\\pipe\\synk-solio-wf-abc', 'win32'), {kind: 'pipe', path: '\\\\.\\pipe\\synk-solio-wf-abc'});
  for (const bad of ['\\\\.\\pipe\\other-pipe', '\\\\.\\pipe\\synk-solio-wf-', 'C:\\x\\y.sock', '/tmp/x.sock', '', '\\\\server\\pipe\\synk-solio-wf-a', null]) {
    assert.equal(v(bad, 'win32'), null, JSON.stringify(bad));
  }
  for (const platform of ['linux', 'darwin']) {
    for (const bad of ['\\\\.\\pipe\\synk-solio-wf-abc', '//./pipe/synk-solio-wf-abc', 'rel.sock', '/tmp/../x.sock', '/tmp/a\0b.sock', '']) {
      assert.equal(v(bad, platform), null, platform + ' ' + JSON.stringify(bad));
    }
    assert.deepEqual(v('/tmp//a/./b.sock', platform), {kind: 'sock', path: '/tmp/a/b.sock'});
  }
  // 이 플랫폼에서 받지 않는 꼴이면 서비스는 아무 데도 바인딩하지 않는다
  const a = auth();
  const wrong = process.platform === 'win32' ? '\\\\.\\pipe\\other-pipe' : '\\\\.\\pipe\\synk-solio-wf-abc';
  const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: a.get, ipcEndpoint: wrong});
  live.push(wf);
  assert.equal(wf.ipcEndpoint, null);
  assert.equal(await wf.ipcReady(), false);
});

test('R10 P1-3: permission taken away while accountChanged reads the file clears the served state and session', async () => {
  let calls = 0, revokeAt = Infinity;
  const allowed = async () => ++calls < revokeAt;
  const {wf} = await liveWf({allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  assert.equal(wf.liveSnapshot().active, true);
  // 같은 로그인의 재통지: 읽기 앞 권한은 통과하고, 읽은 뒤의 권한 확인에서 거두어진다
  revokeAt = calls + 2;
  await wf.accountChanged();
  assert.equal(calls, revokeAt, 'permission was checked again after the file read');
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  assert.equal(await cliRead(wf), null);
  // 다시 허용되면 새 세션으로 돌아온다
  revokeAt = Infinity;
  await wf.accountChanged();
  assert.equal(wf.liveSnapshot().active, true);
});

test('R10 P1-4: the same member and sign-in announced again keeps the served state while the file is read again', async () => {
  const holds = [];
  let hold = false;
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); await g.wait(); } return true; };
  const {wf, a} = await liveWf({allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectDesign', modelId: 'claude-fable-5-2'})).ok, true);
  const before = wf.liveSnapshot();
  hold = true;
  const again = wf.accountChanged();
  assert.equal(holds.length, 1, 'the reload is waiting on the permission check');
  assert.deepEqual(wf.liveSnapshot(), before, 'no flicker to inactive in the same tick');
  assert.deepEqual(await cliRead(wf), before, 'the CLI keeps the same session while reading');
  holds[0].open();
  await again;
  assert.deepEqual(wf.liveSnapshot(), before);
  // 대조: 다른 세대는 같은 틱에서 비운다
  a.as(YUHO, 2);
  const next = wf.accountChanged();
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  await next;
  assert.notEqual(wf.liveSnapshot().sessionId, before.sessionId);
});

/* ── GPT 6.2 SOL MAX 11차 검수(WFCLI-R11) ── */
test('R11 P1-1: a reload of the same sign-in whose permission check fails late never clears a newer saved assignment', async () => {
  const holds = [];
  let hold = false;
  // 붙잡은 확인은 open(값)으로 그 값을 돌려준다
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); return g.wait(); } return true; };
  const {wf} = await liveWf({allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  hold = true;
  const reload = wf.accountChanged(); // 같은 로그인의 재통지. 첫 권한 확인에서 붙잡힌다
  assert.equal(holds.length, 1);
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'})).ok, true);
  const saved = await cliRead(wf);
  assert.equal(saved.assignments.collectOss, 'gpt-6.3-astra');
  holds[0].open(false); // 먼저 시작한 확인이 늦게 거절로 끝난다
  await reload;
  assert.deepEqual(await cliRead(wf), saved, 'the late failure did not clear the newer save');
  assert.equal(wf.liveSnapshot().sessionId, saved.sessionId);
});

test('R11 P1-2: the same member and sign-in announced again during the first save of an empty map never breaks that save', async () => {
  const opening = gate(), release = gate();
  let stall = false;
  const io = {...fs.promises, open: async (p, ...rest) => {
    const h = await fs.promises.open(p, ...rest);
    if (stall && String(p).endsWith('.tmp')) { stall = false; opening.open(); await release.wait(); }
    return h;
  }};
  const {wf} = await liveWf({fsImpl: io});
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'nothing chosen yet');
  stall = true;
  const saving = wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'});
  await opening.wait();
  const again = wf.accountChanged(); // 같은 회원 · 같은 세대
  release.open();
  const out = await saving;
  assert.equal(out.ok, true, JSON.stringify(out));
  await again;
  assert.equal(wf.liveSnapshot().assignments.collectOss, 'gpt-6-luna');
  assert.equal((await cliRead(wf)).assignments.collectOss, 'gpt-6-luna');
});

test('R11 P1-3: permission taken away while signed in makes snapshot answer NOT_ALLOWED and turns the CLI state off at once', async () => {
  let allow = true;
  const {wf} = await liveWf({allowed: async () => allow});
  assert.equal((await wf.setAssignment({nodeId: 'collectDesign', modelId: 'claude-fable-5-2'})).ok, true);
  const before = wf.liveSnapshot();
  assert.equal(before.active, true);
  allow = false;
  assert.deepEqual(await wf.snapshot(), {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'the IPC state is off right after the refusal');
  assert.equal(await cliRead(wf), null);
  // 다시 허용되면 새 세션으로 돌아온다
  allow = true;
  assert.equal((await wf.snapshot()).ok, true);
  assert.equal(wf.liveSnapshot().active, true);
  assert.notEqual(wf.liveSnapshot().sessionId, before.sessionId);
});

test('R11 P1-4: on POSIX the installed app userData gives one fixed socket whatever XDG_CONFIG_HOME is, and other userData keep their own hash', () => {
  const ep = workflowCfg.workflowIpcEndpoint;
  const fixed = /^\/(?:private\/)?tmp\/synk-wf-[^/]+\/im\.synk\.platform\.preview\.sock$/;
  const gui = 수집모델.기본userData({XDG_CONFIG_HOME: '/custom-gui'}, 'linux', '/home/u');
  const cron = 수집모델.기본userData({}, 'linux', '/home/u');
  assert.notEqual(gui, cron, 'the two processes see different userData');
  const guiOpts = {platform: 'linux', env: {XDG_CONFIG_HOME: '/custom-gui'}, homedir: '/home/u'};
  const cronOpts = {platform: 'linux', env: {}, homedir: '/home/u'};
  assert.match(ep(gui, guiOpts), fixed);
  assert.equal(ep(gui, guiOpts), ep(cron, cronOpts), 'GUI and cron find the same socket');
  // CLI는 userData를 적지 않은 기본 앱 자동 탐색일 때만 고정 이름이다(WFCLI-R13 P0-1)
  assert.equal(수집모델.엔드포인트이름(gui, 'linux', {기본탐색: true}), ep(cron, cronOpts), 'the CLI computes the same name');
  assert.equal(수집모델.엔드포인트이름(cron, 'linux', {기본탐색: true}), ep(gui, guiOpts));
  const mac = 수집모델.기본userData({}, 'darwin', '/Users/u');
  assert.equal(ep(mac, {platform: 'darwin', homedir: '/Users/u'}), ep(gui, guiOpts));
  // 임시 userData는 경로 해시라 서로 다르다
  const t1 = ep('/tmp/solio-a/u', {platform: 'linux'}), t2 = ep('/tmp/solio-b/u', {platform: 'linux'});
  assert.notEqual(t1, t2);
  for (const t of [t1, t2]) assert.match(t, /\/[0-9a-f]{16}\.sock$/);
  assert.equal(수집모델.엔드포인트이름('/tmp/solio-a/u', 'linux'), t1);
  assert.equal(ep('/x/SYNK Desktop/IM.SYNK.PLATFORM.PREVIEW', {platform: 'linux'}).endsWith('/im.synk.platform.preview.sock'), false, 'POSIX names are case sensitive');
  // 판별과 Windows는 그대로
  assert.equal(workflowCfg.isDefaultAppUserData('C:\\Users\\u\\AppData\\Roaming\\synk desktop\\IM.SYNK.PLATFORM.PREVIEW', 'win32'), true);
  assert.equal(수집모델.기본앱userData인지('/home/u/.config/SYNK Desktop/im.synk.platform.preview', 'linux'), true);
  assert.equal(수집모델.기본앱userData인지('/home/u/.config/SYNK Desktop/other', 'linux'), false);
  const win = 'C:\\Users\\u\\AppData\\Roaming\\SYNK Desktop\\im.synk.platform.preview';
  assert.match(ep(win, {platform: 'win32'}), /^\\\\\.\\pipe\\synk-solio-wf-[0-9a-f]{16}$/);
  assert.equal(수집모델.엔드포인트이름(win, 'win32'), ep(win, {platform: 'win32'}));
});

test('R11 P0-4: a group or world writable non-sticky folder above the socket folder is refused', {skip: process.platform === 'win32' && 'POSIX folder modes'}, async () => {
  const open = temp();
  fs.chmodSync(open, 0o777); // 남이 그 아래 조각을 바꿔 넣을 수 있다
  const sub = path.join(open, 's');
  fs.mkdirSync(sub, {mode: 0o700});
  const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: auth().get, ipcEndpoint: path.join(sub, 'w.sock')});
  live.push(wf);
  assert.equal(await wf.ipcReady(), false);
  assert.equal(fs.existsSync(path.join(sub, 'w.sock')), false);
  // 대조: sticky면(/tmp 1777처럼) 받아들인다
  fs.chmodSync(open, 0o1777);
  const ok = createSolioWorkflowConfig({userData: temp(), getAuthState: auth().get, ipcEndpoint: path.join(sub, 'w.sock')});
  live.push(ok);
  assert.equal(await ok.ipcReady(), true);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-workflow-config.cjs'), 'utf8');
  const prep = src.slice(src.indexOf('async function preparePosixSocket('), src.indexOf('function liveOf('));
  assert.ok(prep.indexOf('sameTrustedDir(first)') > prep.indexOf('await probeSocket(') && prep.indexOf('sameTrustedDir(first)') < prep.indexOf('unlinkSync'), 'the folder is checked again after the probe and before unlink');
});

/* ── GPT 6.2 SOL MAX 12차 검수(WFCLI-R12) ── */
const ticks = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

test('R12 P1-1: a late refusal from an older permission check never clears a newer state, on the reload path and after a save', async () => {
  // ① 같은 로그인의 두 재통지: 첫 확인이 붙잡힌 사이 두 번째가 허용 · 게시를 끝내고, 그 뒤 첫 확인이 거절로 끝난다
  {
    const holds = [];
    let hold = false;
    const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); return g.wait(); } return true; };
    const {wf} = await liveWf({allowed});
    assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
    const before = wf.liveSnapshot();
    hold = true;
    const first = wf.accountChanged();
    assert.equal(holds.length, 1, 'the first reload waits on its permission check');
    await wf.accountChanged(); // 나중에 시작한 재통지가 허용으로 끝나 게시한다
    assert.deepEqual(wf.liveSnapshot(), before);
    holds[0].open(false);
    await first;
    assert.deepEqual(wf.liveSnapshot(), before, 'the stale refusal did not clear the newer state');
    assert.deepEqual(await cliRead(wf), before);
  }
  // ② 저장 뒤 권한 확인: 그 확인이 붙잡힌 사이 나중에 시작한 확인(재통지)이 허용으로 끝나면, 늦은 거절이 상태를 지우지 않는다
  {
    const holds = [];
    let hold = false, armAfterRename = false, grants = 0;
    const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); return g.wait(); } grants += 1; return true; };
    const io = {...fs.promises, renameSync: (from, to) => {
      const out = fs.renameSync(from, to);
      if (armAfterRename && path.basename(String(to)).startsWith('m-')) { armAfterRename = false; hold = true; }
      return out;
    }};
    const {wf} = await liveWf({allowed, fsImpl: io});
    assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
    const before = wf.liveSnapshot();
    armAfterRename = true;
    const saving = wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'});
    while (!holds.length) await ticks(1);
    const seen = grants;
    const reload = wf.accountChanged(); // 같은 로그인. 첫 권한 확인은 차례 밖이라 곧바로 허용으로 끝난다
    while (grants === seen) await ticks(1);
    holds[0].open(false); // 저장 뒤의 확인이 늦게 거절로 끝난다
    assert.deepEqual(await saving, {ok: false, code: 'NOT_ALLOWED'});
    assert.deepEqual(wf.liveSnapshot(), before, 'the stale refusal after the save did not clear the served state');
    await reload;
    const after = wf.liveSnapshot();
    assert.equal(after.assignments.collectOss, 'gpt-6.3-astra', 'the reload publishes the saved map');
    assert.equal(after.sessionId, before.sessionId, 'the same sign-in keeps its session');
  }
});

test('R12 P1-2: assignedModel answers null when permission is taken away while the member file is read', async () => {
  const userData = temp();
  const first = createSolioWorkflowConfig({userData, getAuthState: auth().get, startIpc: false});
  assert.equal((await first.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  first.dispose();
  const run = async revoke => {
    const opening = gate(), release = gate();
    let stall = true, allow = true;
    const io = {...fs.promises, open: async (p, ...rest) => {
      if (stall && /[\\/]m-[0-9a-f]{64}\.json$/.test(String(p))) { stall = false; opening.open(); await release.wait(); }
      return fs.promises.open(p, ...rest);
    }};
    const wf = createSolioWorkflowConfig({userData, getAuthState: auth().get, fsImpl: io, allowed: async () => allow, startIpc: false});
    live.push(wf);
    const asked = wf.assignedModel(YUHO, 'collectOss');
    await opening.wait();
    if (revoke) allow = false;
    release.open();
    return asked;
  };
  assert.equal(await run(false), 'gpt-6-luna', 'control: still allowed');
  assert.equal(await run(true), null);
});

test('R12 P1-3: a saved reset turns the CLI state off before the last permission check answers', async () => {
  const holds = [];
  let hold = false, armAfterRename = false;
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); return g.wait(); } return true; };
  const io = {...fs.promises, renameSync: (from, to) => {
    const out = fs.renameSync(from, to);
    if (armAfterRename && path.basename(String(to)).startsWith('m-')) { armAfterRename = false; hold = true; }
    return out;
  }};
  const {wf} = await liveWf({allowed, fsImpl: io});
  assert.equal((await wf.setAssignment({nodeId: 'collectDesign', modelId: 'claude-fable-5-2'})).ok, true);
  assert.equal(wf.liveSnapshot().active, true);
  armAfterRename = true;
  const resetting = wf.reset();
  while (!holds.length) await ticks(1);
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'inactive while the last permission check is still waiting');
  assert.deepEqual(await rawRead(wf.ipcEndpoint), {text: '{"v":1,"active":false}\n'});
  assert.equal(await cliRead(wf), null);
  holds[0].open(true);
  assert.equal((await resetting).ok, true);
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
});

test('R12 P2-1: on POSIX a backslash is part of a folder name, so "SYNK Desktop\\im.synk.platform.preview" is not the installed app', () => {
  const odd = '/tmp/SYNK Desktop\\im.synk.platform.preview';
  const real = '/tmp/SYNK Desktop/im.synk.platform.preview';
  assert.equal(workflowCfg.isDefaultAppUserData(odd, 'linux'), false);
  assert.equal(workflowCfg.isDefaultAppUserData(odd, 'darwin'), false);
  assert.equal(수집모델.기본앱userData인지(odd, 'linux'), false);
  assert.equal(workflowCfg.isDefaultAppUserData(real, 'linux'), true, 'control');
  assert.equal(수집모델.기본앱userData인지(real, 'linux'), true, 'control');
  const ep = workflowCfg.workflowIpcEndpoint(odd, {platform: 'linux'});
  assert.match(ep, /\/[0-9a-f]{16}\.sock$/, 'a hashed socket, not the fixed app socket');
  assert.equal(수집모델.엔드포인트이름(odd, 'linux'), ep, 'the CLI computes the same hashed name');
  assert.match(workflowCfg.workflowIpcEndpoint(real, {platform: 'linux', useDefaultSocketName: true}), /\/im\.synk\.platform\.preview\.sock$/);
  assert.equal(workflowCfg.workflowIpcEndpoint(odd, {platform: 'linux', useDefaultSocketName: true}), ep, 'the flag alone does not make an odd folder the app');
  // Windows는 \와 /가 모두 구분자이고 대소문자를 가리지 않는다
  assert.equal(workflowCfg.isDefaultAppUserData('C:\\x\\synk desktop/IM.SYNK.PLATFORM.PREVIEW', 'win32'), true);
  assert.equal(수집모델.기본앱userData인지('C:\\x\\synk desktop/IM.SYNK.PLATFORM.PREVIEW', 'win32'), true);
  assert.equal(workflowCfg.isDefaultAppUserData('/', 'linux'), false);
  assert.equal(수집모델.기본앱userData인지('/', 'linux'), false);
});

test('R13 P0-1: the fixed POSIX socket name is only for the real default app profile; other profiles and explicit CLI userData use the full path hash', () => {
  const ep = workflowCfg.workflowIpcEndpoint;
  const fixed = /\/im\.synk\.platform\.preview\.sock$/, hashed = /\/[0-9a-f]{16}\.sock$/;
  const home = '/home/u', real = '/home/u/.config/SYNK Desktop/im.synk.platform.preview';
  const profileA = '/srv/profileA/SYNK Desktop/im.synk.platform.preview', profileB = '/srv/profileB/SYNK Desktop/im.synk.platform.preview';
  assert.match(ep(real, {platform: 'linux', env: {}, homedir: home}), fixed);
  assert.match(ep('/xdg/SYNK Desktop/im.synk.platform.preview', {platform: 'linux', env: {XDG_CONFIG_HOME: '/xdg'}, homedir: home}), fixed);
  assert.match(ep('/Users/u/Library/Application Support/SYNK Desktop/im.synk.platform.preview', {platform: 'darwin', homedir: '/Users/u'}), fixed);
  for (const p of [profileA, profileB]) assert.match(ep(p, {platform: 'linux', env: {}, homedir: home}), hashed, p);
  assert.notEqual(ep(profileA, {platform: 'linux', env: {}, homedir: home}), ep(profileB, {platform: 'linux', env: {}, homedir: home}), 'two profiles never share a socket');
  assert.match(ep(profileA, {platform: 'linux', useDefaultSocketName: true}), fixed, 'the explicit default flag still names the app socket');
  // CLI: 적은 userData는 기본 앱 꼴로 끝나도 해시, 자동 탐색만 고정 이름
  assert.match(수집모델.엔드포인트이름(real, 'linux'), hashed);
  assert.equal(수집모델.엔드포인트이름(profileA, 'linux'), ep(profileA, {platform: 'linux', env: {}, homedir: home}), 'desktop and CLI agree on the hashed name');
  assert.match(수집모델.엔드포인트이름(real, 'linux', {기본탐색: true}), fixed);
});

/* 권한 확인을 차례대로 붙잡는 대역. plan에 'hold'를 넣으면 그 차례의 확인이 gate가 열릴 때까지 기다린다 */
function plannedAllowed() {
  const plan = [], holds = [];
  let calls = 0;
  const allowed = async () => { calls += 1; if (plan.shift() === 'hold') { const g = gate(); holds.push(g); return g.wait(); } return true; };
  return {allowed, plan, holds, calls: () => calls};
}

test('R13 P1-1: assignedModel reads the latest config again when a save finishes during its last permission check', async () => {
  const p = plannedAllowed();
  const wf = createSolioWorkflowConfig({userData: temp(), getAuthState: auth().get, allowed: p.allowed, startIpc: false});
  live.push(wf);
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  p.plan.push('pass', 'hold'); // 첫 확인은 지나고, 읽은 뒤의 마지막 확인을 붙잡는다
  const asked = wf.assignedModel(YUHO, 'collectOss');
  while (!p.holds.length) await ticks(1);
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'})).ok, true);
  p.holds[0].open(true);
  assert.equal(await asked, 'gpt-6.3-astra', 'the saved model, not the one read before the save');
  // 초기화가 끝났으면 null
  p.plan.push('pass', 'hold');
  const again = wf.assignedModel(YUHO, 'collectOss');
  while (p.holds.length < 2) await ticks(1);
  assert.equal((await wf.reset()).ok, true);
  p.holds[1].open(true);
  assert.equal(await again, null);
});

test('R13 P1-2: snapshot brings the CLI state up to the saved map after a late refusal left an older map served', async () => {
  const holds = [];
  let hold = false, armAfterRename = false;
  const allowed = async () => { if (hold) { hold = false; const g = gate(); holds.push(g); return g.wait(); } return true; };
  const io = {...fs.promises, renameSync: (from, to) => {
    const out = fs.renameSync(from, to);
    if (armAfterRename && path.basename(String(to)).startsWith('m-')) { armAfterRename = false; hold = true; }
    return out;
  }};
  const {wf} = await liveWf({allowed, fsImpl: io});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  const before = wf.liveSnapshot();
  armAfterRename = true;
  const saving = wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6.3-astra'});
  while (!holds.length) await ticks(1);
  const shown = wf.snapshot(); // 나중에 시작한 확인이 허용으로 끝나, 저장 뒤의 늦은 거절은 지난 답이 된다
  await ticks(5);
  holds[0].open(false);
  assert.deepEqual(await saving, {ok: false, code: 'NOT_ALLOWED'});
  assert.equal(wf.liveSnapshot().assignments.collectOss, 'gpt-6-luna', 'the stale refusal left the older map');
  assert.equal((await shown).ok, true);
  const after = wf.liveSnapshot();
  assert.equal(after.assignments.collectOss, 'gpt-6.3-astra', 'snapshot published the saved map');
  assert.equal(after.sessionId, before.sessionId, 'the same sign-in keeps its session');
  assert.equal((await cliRead(wf)).assignments.collectOss, 'gpt-6.3-astra');
});

test('R13 P1-3: a later accountChanged whose own checks pass republishes after an older check refuses late', async () => {
  const p = plannedAllowed();
  const {wf} = await liveWf({allowed: p.allowed});
  assert.equal((await wf.setAssignment({nodeId: 'collectOss', modelId: 'gpt-6-luna'})).ok, true);
  p.plan.push('hold'); // 먼저 시작한 화면 읽기의 확인
  const shown = wf.snapshot();
  while (p.holds.length < 1) await ticks(1);
  p.plan.push('hold'); // 나중에 시작한 재통지의 첫 확인
  const reload = wf.accountChanged();
  while (p.holds.length < 2) await ticks(1);
  p.holds[0].open(false); // 먼저 시작한 확인이 거절로 끝나 상태를 비운다
  assert.deepEqual(await shown, {ok: false, code: 'NOT_ALLOWED'});
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false});
  p.holds[1].open(true); // 나중에 시작한 확인은 허용이다
  await reload;
  const after = wf.liveSnapshot();
  assert.equal(after.active, true, 'the newer reload republished');
  assert.equal(after.assignments.collectOss, 'gpt-6-luna');
  assert.equal((await cliRead(wf)).assignments.collectOss, 'gpt-6-luna');
  // 대조: 재통지의 마지막 확인보다 나중에 시작한 확인의 거절은 그대로 상태를 비운다
  p.plan.push('pass', 'hold');
  const reload2 = wf.accountChanged();
  while (p.holds.length < 3) await ticks(1);
  const refusing = wf.snapshot();
  p.plan.push('hold');
  while (p.holds.length < 4) await ticks(1);
  p.holds[3].open(false);
  await refusing;
  p.holds[2].open(true);
  await reload2;
  assert.deepEqual(wf.liveSnapshot(), {v: 1, active: false}, 'a newer refusal is not undone');
});
