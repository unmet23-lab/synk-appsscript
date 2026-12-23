// 솔리오 「사무실」을 본체와 preload에 이은 자리(구현설계.md 11.1 · 13절, 15절 6단계). main.cjs의 줄을 떼어 가짜 값으로 돌린다.
// 실제 사용자 폴더, viewers.json, 폴더 고르기 창, Claude Code 설정 파일은 쓰지 않는다. 첫 조각에는 훅이 없다(11-21).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';

const main = fs.readFileSync(new URL('../src/main.cjs', import.meta.url), 'utf8');
const preloadSource = fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8');
const lines = main.split(/\r?\n/);
const plain = v => JSON.parse(JSON.stringify(v));
/** 그 말로 시작하는 줄 하나. 끝이 「{」면 맨 앞의 「}」 줄까지 */
function source(start) {
  const i = lines.findIndex(l => l.startsWith(start));
  assert.ok(i >= 0, `${start} is in main.cjs`);
  if (!lines[i].endsWith('{')) return lines[i];
  const end = lines.indexOf('}', i);
  assert.ok(end > i, `${start} has a closing line`);
  return lines.slice(i, end + 1).join('\n');
}

/** 주석(줄 주석 · 막음 주석)을 걷어 낸 실제 코드. 글자열 안의 「//」(주소)는 남긴다 */
function activeCode(text) {
  let out = '', i = 0, quote = null;
  while (i < text.length) {
    const c = text[i], d = text[i + 1];
    if (quote) { out += c; if (c === '\\') { out += d ?? ''; i += 2; continue; } if (c === quote) quote = null; i++; continue; }
    if (c === "'" || c === '"' || c === '`') { quote = c; out += c; i++; continue; }
    if (c === '/' && d === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const end = text.indexOf('*/', i + 2); i = end < 0 ? text.length : end + 2; continue; }
    out += c; i++;
  }
  return out;
}
/** main.cjs의 designCatalog() 한 덩어리(만드는 줄부터 돌려주는 끝까지) */
function designCatalogSource() {
  const start = main.indexOf('function designCatalog(){');
  const end = main.indexOf('return designCatalogService;}', start);
  assert.ok(start > 0 && end > start, 'designCatalog() is found');
  return main.slice(start, end + 'return designCatalogService;}'.length);
}

const IDEA_ACTIONS = ['snapshot', 'start', 'resume', 'cancel'];
const CHANNELS = ['snapshot', ...IDEA_ACTIONS.map(action => 'idea-' + action), 'task-submit', 'mail-connect', 'mail-disconnect', 'mail-open', 'mail-more', 'task-action', 'feature-snapshot', 'feature-action', 'watch', 'department-save', 'department-remove', 'session-assign', 'settings-save', 'roots-add', 'roots-remove', 'seen', 'handoff-status', 'handoff-trigger',
  // 직원 특징(12-04): 적용된 규칙 · 부서 역할과 금지 사항 · 부서 폴더 MD
  'rules-snapshot', 'rules-save-dept', 'rules-save-md'].map(c => `synk:office-${c}`);
const YUHO = { synk_user_id: 'owner-1234567890', display_name: '유호' };
const OTHER = { synk_user_id: 'tester-1234567890', display_name: '시험 계정' };
const S1 = '00000001-0000-4000-8000-000000000001';
const SESSION_DIR = path.join(os.tmpdir(), 'office-main-session');
const DEPT_DIR = path.join(os.tmpdir(), 'office-main-dept');
const CHOSEN = path.join(os.tmpdir(), 'office-main-chosen');
const ADDED = path.join(os.tmpdir(), 'Office-Main-Added');

test('every synk:office-* channel is in handlers, on one line, and goes through officeCall behind the sender check', () => {
  assert.ok(main.split(/\r?\n/).includes("const createOffice=(...args)=>require('./office.cjs').createOffice(...args);"));
  assert.ok(main.split(/\r?\n/).includes("const loadOfficeModel=(...args)=>require('./office.cjs').loadOfficeModel(...args);"));
  const start = lines.findIndex(l => l.trim() === 'const handlers={');
  const end = lines.findIndex((l, i) => i > start && l === '  };');
  assert.ok(start > 0 && end > start, 'the handlers object is found');
  const block = lines.slice(start + 1, end);
  const found = block.map(l => l.match(/^ {4}'(synk:office-[a-z-]+)':/)?.[1]).filter(Boolean);
  assert.deepEqual(found, CHANNELS, 'exactly the agreed channels, in the handlers object');
  for (const channel of CHANNELS) {
    const line = block.find(l => l.startsWith(`    '${channel}':`));
    if (channel.startsWith('synk:office-idea-')) {
      const action = channel.slice('synk:office-idea-'.length);
      const call = action === 'start' ? "topic=>officeIdeaCall('start',topic)" : `()=>officeIdeaCall('${action}')`;
      assert.equal(line.trim(), `'${channel}':${call},`);
      assert.match(source('function officeIdeaCall('), /return officeCall\(\(_office, account\) => \{/);
      continue;
    }
    assert.match(line, /^ {4}'synk:office-[a-z-]+':(\(\)|[A-Za-z]+|\([A-Za-z,]+\))=>officeCall\(.*\),$/, `${channel} goes through officeCall on one line`);
  }
  const literals = [...main.matchAll(/'synk:office-[a-z-]+'/g)].map(m => m[0].slice(1, -1));
  assert.deepEqual([...new Set(literals.filter(c => !CHANNELS.includes(c)))], ['synk:office-changed', 'synk:office-homepage-catalog', 'synk:office-rules-changed'], 'no other office channel, besides office-changed, office-homepage-catalog and office-rules-changed that main sends');
  // 디자인부 공동 템플릿 카탈로그 알림은 지금 로그인한 그 회원의 카탈로그가 바뀌었을 때 main이 보내기만 한다(받는 처리기가 없다)
  // 주석으로 막아 둔 onUpdated는 통과시키지 않는다(GI7): 주석을 걷어 낸 designCatalog() 본문에서만 찾는다
  const ON_UPDATED = /onUpdated:member=>\{if\(officeLoginOf\(accountStatus\(\)\)\?\.synk_user_id===member\)sendDesktop\('synk:office-homepage-catalog'\);\}/;
  const catalogBody = activeCode(designCatalogSource());
  assert.match(catalogBody, /createDesignCatalog\(\{/);
  assert.match(catalogBody, ON_UPDATED);
  assert.equal([...activeCode(main).matchAll(/'synk:office-homepage-catalog'/g)].length, 1);
  assert.equal([...main.matchAll(/'synk:office-homepage-catalog'/g)].length, 1);
  for (const commented of ["// onUpdated:member=>{if(officeLoginOf(accountStatus())?.synk_user_id===member)sendDesktop('synk:office-homepage-catalog');},",
    "/* onUpdated:member=>{if(officeLoginOf(accountStatus())?.synk_user_id===member)sendDesktop('synk:office-homepage-catalog');}, */"]) {
    assert.match(commented, ON_UPDATED, 'the probe really contains the line');
    assert.doesNotMatch(activeCode(commented), ON_UPDATED, 'a commented-out onUpdated does not count');
  }
  // LOGIN 철회는 철회한 세션(세대)이 지금 로그인일 때만 대기 업무를 거두고, 철회 시각을 넘긴다(GE1)
  assert.match(catalogBody, /onAuthRevoked:async\(member,code,info\)=>\{const a=officeLoginOf\(accountStatus\(\)\);if\(a\?\.synk_user_id!==member\)return;if\(code==='LOGIN'&&info&&info\.generation!==undefined&&a\.sessionGeneration!==info\.generation\)return;await officeTasks\(\)\?\.features\?\.revokeTemplateJobs\?\.\(a,code,\{at:info\?\.at\}\);/);
  assert.equal(literals.filter(c => CHANNELS.includes(c)).length, CHANNELS.length);
  assert.match(main, /onChange:\(\)=>sendDesktop\('synk:office-changed'\)/);
  assert.match(main, /for\(const \[channel,handler\]of Object\.entries\(handlers\)\)\{ipcMain\.removeHandler\(channel\);ipcMain\.handle\(channel,async\(event,\.\.\.args\)=>\{assertSender\(event,window,entry,runtime\.clientId\);/);
});

function gate({ runtime = { clientId: 'platform' }, smoke = false, status, load, packaged = false, shipped = false } = {}) {
  const ctx = {
    runtime, smoke, status, packaged, officeShipped: shipped, created: [], sent: [], paths: [], told: [], renewing: null,
    accountStatus: () => ctx.status, renewingAccount: () => ctx.renewing, handRefusal: () => ctx.refused ?? null, writeGuard: { outside: work => work() },
    app: { getPath: name => { ctx.paths.push(name); return 'C:\\synthetic\\userData'; } },
    sendDesktop: (...a) => { ctx.sent.push(a); },
    loadOfficeModel: () => (load ? load(ctx) : Promise.resolve(MODEL)),
    createOffice: options => { ctx.created.push(options); return { ...SERVICE, accountChanged: a => ctx.told.push(a === null ? null : a.synk_user_id) }; },
  };
  vm.runInNewContext([source('const officeOff='), source('let officeService=null,officeLoading=null;'), source('const officeAccountOf='), source('const officeLoginOf='), source('function office(){'), source('async function officeCall(work){')].join('\n'), ctx);
  return ctx;
}
const MODEL = { officeReduce() {} };
const SERVICE = { id: 'service' };
const work = (service, account) => ({ ok: true, same: service.id === SERVICE.id, account: account.synk_user_id });
const signedIn = account => ({ signedIn: true, sessionGeneration: 1, account });

test('officeCall: platform client only, signed in with an account, one office made lazily with userData and the model', async () => {
  assert.equal((await gate({ runtime: { clientId: 'world' }, status: signedIn(YUHO) }).officeCall(work)).code, 'LAUNCHER_ONLY');
  assert.equal((await gate({ smoke: true, status: signedIn(YUHO) }).officeCall(work)).code, 'LAUNCHER_ONLY');
  const out = gate({ status: { signedIn: false, account: null } });
  assert.equal((await out.officeCall(work)).code, 'SIGN_IN_REQUIRED');
  out.status = { signedIn: true, account: null };
  assert.equal((await out.officeCall(work)).code, 'SIGN_IN_REQUIRED');
  assert.equal(out.created.length, 0, 'nothing is made before a signed-in platform call');

  const ctx = gate({ status: signedIn(YUHO) });
  assert.deepEqual(plain(await ctx.officeCall(work)), { ok: true, same: true, account: YUHO.synk_user_id });
  assert.deepEqual(plain(await ctx.officeCall(work)), { ok: true, same: true, account: YUHO.synk_user_id });
  assert.equal(ctx.created.length, 1, 'made once');
  assert.equal(ctx.created[0].userData, 'C:\\synthetic\\userData');
  assert.deepEqual(ctx.paths, ['userData']);
  assert.equal(ctx.created[0].model, MODEL);
  assert.equal(Object.hasOwn(ctx.created[0], 'hooks'), false, 'the office is made without a hooks service (11-21)');
  assert.deepEqual(ctx.told, [YUHO.synk_user_id], 'the office learns the current account when it is made (GA1)');
  ctx.created[0].onChange();
  assert.deepEqual(plain(ctx.sent), [['synk:office-changed']], 'office changes reach the window as a payload-free office-changed');
});

test('officeCall: an account change while the model loads is refused, and a failed load is tried again next time', async () => {
  const swapped = gate({ status: signedIn(YUHO), load: ctx => { ctx.status = signedIn(OTHER); return Promise.resolve(MODEL); } });
  assert.equal((await swapped.officeCall(work)).code, 'AUTH_CHANGED');
  let tries = 0;
  const flaky = gate({ status: signedIn(YUHO), load: () => (++tries === 1 ? Promise.reject(new Error('import failed')) : Promise.resolve(MODEL)) });
  await assert.rejects(flaky.officeCall(work), /import failed/);
  assert.equal((await flaky.officeCall(work)).ok, true);
  assert.equal(tries, 2);
  assert.equal(flaky.created.length, 1);
});

test('GA1: a sign-out or a new sign-in while the office works drops its answer; a same-account token renewal keeps it', async () => {
  const slow = ctx => async (service, account) => { await new Promise(r => setTimeout(r, 0)); ctx.during?.(ctx); return { ok: true, available: true, departments: [{ id: 'd1', name: '법무부', folder: 'C:\\옛 계정\\계약' }], account: account.synk_user_id }; };
  const run = async during => { const ctx = gate({ status: signedIn(YUHO) }); ctx.during = during; return plain(await ctx.officeCall(slow(ctx))); };
  assert.deepEqual(await run(ctx => { ctx.status = { signedIn: false, status: 'signed-out', sessionGeneration: 2, account: null }; }), { ok: false, code: 'AUTH_CHANGED' }, 'signed out while reading: the old account\'s departments do not come back');
  assert.deepEqual(await run(ctx => { ctx.status = signedIn(OTHER); }), { ok: false, code: 'AUTH_CHANGED' }, 'another account');
  assert.deepEqual(await run(ctx => { ctx.status = { ...signedIn(YUHO), sessionGeneration: 2 }; }), { ok: false, code: 'AUTH_CHANGED' }, 'the same person signed in again is a new turn');
  const renewed = await run(ctx => { ctx.status = { signedIn: false, status: 'restoring', sessionGeneration: 1, account: null }; ctx.renewing = YUHO.synk_user_id; });
  assert.equal(renewed.ok, true, 'a token renewal of the same account in the same turn keeps the answer');
  assert.equal(renewed.account, YUHO.synk_user_id);
  assert.deepEqual(await run(ctx => { ctx.status = { signedIn: false, status: 'restoring', sessionGeneration: 1, account: null }; ctx.renewing = OTHER.synk_user_id; }), { ok: false, code: 'AUTH_CHANGED' });
  assert.equal((await run(() => {})).ok, true);
});

test('the handlers pass only the agreed values; the snapshot is the office answer as it is', async () => {
  const start = lines.findIndex(l => l.trim() === 'const handlers={');
  const handlerLines = lines.slice(start).filter(l => /^ {4}'synk:office-/.test(l));
  const calls = [];
  const service = new Proxy({}, { get: (_t, name) => (...a) => { calls.push([name, ...a.slice(0, -1).map(plain), a.at(-1).synk_user_id]); return name === 'snapshot' ? { ok: true, available: true } : { ok: true }; } });
  const ctx = {
    officeCall: run => run(service, YUHO),
    officeMailOnly:false, officeTasks:()=>null, officeReports:()=>null, officeHandoffInto: view => view,
    officeSaveDepartment: (s, account, input) => { calls.push(['officeSaveDepartment', plain(input), account.synk_user_id]); return { ok: true }; },
    officeAddRoot: (s, account) => { calls.push(['officeAddRoot', account.synk_user_id]); return { ok: true }; },
    officeRemoveRoot: (s, account, dir) => { calls.push(['officeRemoveRoot', dir, account.synk_user_id]); return { ok: true }; },
  };
  const h = vm.runInNewContext(source('async function officeWithTasks(')+'\n'+`({\n${handlerLines.join('\n')}\n})`, ctx);
  const snap = await h['synk:office-snapshot']();
  assert.deepEqual(plain(snap), { ok: true, available: true });
  await h['synk:office-watch']('yes');
  await h['synk:office-watch'](true);
  await h['synk:office-department-save']({ name: '법무', folder: 'choose' });
  await h['synk:office-department-remove']('dept-1');
  await h['synk:office-session-assign'](S1, undefined);
  await h['synk:office-settings-save']({ view: 'top' });
  await h['synk:office-roots-add']('C:\\ignored');
  await h['synk:office-roots-remove'](ADDED);
  await h['synk:office-seen'](null);
  const id = YUHO.synk_user_id;
  assert.deepEqual(calls, [
    ['snapshot', id], ['watch', false, id], ['watch', true, id],
    ['officeSaveDepartment', { name: '법무', folder: 'choose' }, id], ['removeDepartment', 'dept-1', id], ['assign', S1, null, id],
    ['saveSettings', { view: 'top' }, id], ['officeAddRoot', id], ['officeRemoveRoot', ADDED, id], ['seen', null, id],
  ]);
  const refused = await vm.runInNewContext(`({\n${handlerLines[0]}\n})`, { officeWithTasks(){throw Error('not allowed');}, officeCall: async () => ({ ok: true, available: false }) })['synk:office-snapshot']();
  assert.deepEqual(plain(refused), { ok: true, available: false }, 'the gate answer comes back as it is');
});

const SNAP = () => ({
  ok: true, available: true,
  state: { sessions: { [S1]: { id: S1, cwd: SESSION_DIR }, relative00: { cwd: 'work\\here' } }, ignored: {} },
  departments: [{ id: 'dept-1', name: '법무부', folder: DEPT_DIR }],
  roots: { claude: [], codex: [], added: [ADDED] },
});
function helpers({ status = signedIn(YUHO), dialogResult = { canceled: false, filePaths: [CHOSEN] }, alive = true, allowed = true, snap = SNAP(), onDialog } = {}) {
  const calls = [];
  const service = {
    allowed: async a => { calls.push(['allowed', a.synk_user_id]); return allowed; },
    snapshot: async a => { calls.push(['snapshot', a.synk_user_id]); return snap; },
    saveDepartment: async (input, a) => { calls.push(['saveDepartment', plain(input), a.synk_user_id]); return { ok: true }; },
    saveRoots: async (dirs, a) => { calls.push(['saveRoots', plain(dirs), a.synk_user_id]); return { ok: true }; },
    addRoot: async (dir, a) => { calls.push(['addRoot', dir, a.synk_user_id]); return { ok: true }; },
    removeRoot: async (dir, a) => { calls.push(['removeRoot', dir, a.synk_user_id]); return { ok: true }; },
  };
  const ctx = {
    path, status, calls, service, renewing: null,
    accountStatus: () => ctx.status, renewingAccount: () => ctx.renewing,
    window: alive ? { isDestroyed: () => false } : null,
    dialog: { showOpenDialog: async (...a) => { calls.push(['dialog', a[0] === ctx.window, plain(a[1])]); onDialog?.(ctx); return dialogResult; } },
  };
  vm.runInNewContext([source('const officeAccountOf='), source('async function officeChooseFolder('), source('async function officeSaveDepartment('), source('async function officeAddRoot('), source('async function officeRemoveRoot(')].join('\n'), ctx);
  return ctx;
}
const DIALOG = ['dialog', true, { properties: ['openDirectory'] }];

test('saveDepartment: the folder comes from the chooser, a standing session or the stored department, never from the screen', async () => {
  // 폴더만 바꿀 때는 이름을 싣지 않는다. 이름은 office-store가 차례 안에서 저장된 것으로 채운다(GA3)
  let only = helpers();
  await only.officeSaveDepartment(only.service, YUHO, { id: 'dept-1', folder: 'choose' });
  assert.deepEqual(only.calls.at(-1), ['saveDepartment', { id: 'dept-1', folder: CHOSEN }, YUHO.synk_user_id]);
  const id = YUHO.synk_user_id;
  let c = helpers();
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).ok, true);
  assert.deepEqual(c.calls, [['allowed', id], DIALOG, ['saveDepartment', { name: '법무부', folder: CHOSEN }, id]]);
  c = helpers();
  await c.officeSaveDepartment(c.service, YUHO, { id: 'dept-1', name: '법무팀', folder: 'choose' });
  assert.deepEqual(c.calls.at(-1), ['saveDepartment', { id: 'dept-1', name: '법무팀', folder: CHOSEN }, id], 'a department can move to a chosen folder');

  c = helpers({ dialogResult: { canceled: true, filePaths: [] } });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).code, 'CANCELLED');
  assert.ok(!c.calls.some(x => x[0] === 'saveDepartment'));
  c = helpers({ allowed: false });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).code, 'NOT_ALLOWED');
  assert.ok(!c.calls.some(x => x[0] === 'dialog'), 'no folder chooser for an account that may not see the office');
  c = helpers({ alive: false });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).code, 'CANCELLED');
  c = helpers({ onDialog: ctx => { ctx.status = signedIn(OTHER); } });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).code, 'AUTH_CHANGED', 'a sign-in change while choosing drops the folder');
  c = helpers({ onDialog: ctx => { ctx.status = { ...signedIn(YUHO), sessionGeneration: 2 }; } });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).code, 'AUTH_CHANGED', 'signing in again counts as a change');
  assert.ok(!c.calls.some(x => x[0] === 'saveDepartment'));

  c = helpers();
  await c.officeSaveDepartment(c.service, YUHO, { name: '개발부', folder: { fromSession: S1 } });
  assert.deepEqual(c.calls, [['snapshot', id], ['saveDepartment', { name: '개발부', folder: SESSION_DIR }, id]]);
  for (const fromSession of ['00000009-0000-4000-8000-000000000009', 'relative00', '__proto__']) {
    c = helpers();
    assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '개발부', folder: { fromSession } })).code, 'NOT_FOUND', fromSession);
  }
  c = helpers();
  await c.officeSaveDepartment(c.service, YUHO, { id: 'dept-1', name: '법무팀' });
  assert.deepEqual(c.calls, [['saveDepartment', { id: 'dept-1', name: '법무팀' }, id]], 'a rename does not read the board or carry a folder: the store keeps the stored one inside its queue (GA3)');
  for (const input of [null, 'C:\\x', { name: '새 부서' }, { name: '새 부서', folder: CHOSEN }, { name: '새 부서', folder: null }, { id: 7, name: 'x', folder: 'choose' }, { id: 'dept-1' }, { id: 'dept-1', name: 5 }]) {
    c = helpers();
    assert.equal((await c.officeSaveDepartment(c.service, YUHO, input)).code, 'VALUE', JSON.stringify(input));
    assert.ok(!c.calls.some(x => x[0] === 'saveDepartment' || x[0] === 'dialog'));
  }
});

/* GPT 검수(solio-office-be-20261120) GA9: 고르는 사이에 같은 계정이 토큰을 갱신해도(잠깐 restoring, 회차는 그대로) 같은 묶음이다(officeCall과 같은 셈) */
test('GA9: a same-account token renewal while the folder chooser is open keeps the chosen folder; a real sign-in change still drops it', async () => {
  const id = YUHO.synk_user_id;
  const renewing = ctx => { ctx.status = { signedIn: false, status: 'restoring', sessionGeneration: 1, account: null }; ctx.renewing = YUHO.synk_user_id; };
  let c = helpers({ onDialog: renewing });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).ok, true, 'adding a watched folder');
  assert.deepEqual(c.calls.at(-1), ['addRoot', CHOSEN, id]);
  c = helpers({ onDialog: renewing });
  assert.equal((await c.officeSaveDepartment(c.service, YUHO, { name: '법무부', folder: 'choose' })).ok, true, 'choosing a department folder');
  assert.deepEqual(c.calls.at(-1), ['saveDepartment', { name: '법무부', folder: CHOSEN }, id]);
  c = helpers({ onDialog: ctx => { ctx.status = { signedIn: false, status: 'restoring', sessionGeneration: 1, account: null }; ctx.renewing = OTHER.synk_user_id; } });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).code, 'AUTH_CHANGED', 'a renewal for another account is a change');
  c = helpers({ onDialog: ctx => { ctx.status = { signedIn: false, status: 'restoring', sessionGeneration: 2, account: null }; ctx.renewing = YUHO.synk_user_id; } });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).code, 'AUTH_CHANGED', 'a new round is a change');
  c = helpers({ onDialog: ctx => { ctx.status = { signedIn: false, status: 'signed-out', sessionGeneration: 1, account: null }; } });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).code, 'AUTH_CHANGED', 'signed out');
  assert.ok(!c.calls.some(x => x[0] === 'addRoot'));
});

test('roots: adding opens the chooser and hands over the one chosen folder; removing hands over the one folder (the store reads and writes the list in its queue, GA3)', async () => {
  const id = YUHO.synk_user_id;
  let c = helpers();
  await c.officeAddRoot(c.service, YUHO);
  assert.deepEqual(c.calls, [['allowed', id], DIALOG, ['addRoot', CHOSEN, id]], 'no snapshot is read and no whole list is written');
  c = helpers({ dialogResult: { canceled: true, filePaths: [] } });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).code, 'CANCELLED');
  c = helpers({ allowed: false });
  assert.equal((await c.officeAddRoot(c.service, YUHO)).code, 'NOT_ALLOWED');
  assert.ok(!c.calls.some(x => x[0] === 'dialog'));

  c = helpers();
  await c.officeRemoveRoot(c.service, YUHO, ADDED.toUpperCase());
  assert.deepEqual(c.calls, [['removeRoot', ADDED.toUpperCase(), id]], 'the store matches it ignoring case and says NOT_FOUND for a folder that is not added');
  for (const dir of [5, null, {}]) {
    c = helpers();
    assert.equal((await c.officeRemoveRoot(c.service, YUHO, dir)).code, 'VALUE', String(dir));
    assert.deepEqual(c.calls, []);
  }
});

test('an account change or sign-out reaches the office, a same-account renewal does not clear it, and quitting closes it', () => {
  const changed = [];
  const canonSessions = [];
  let identityRefreshes = 0, cardRefreshes = 0, ideaRefreshes = 0;
  const ctx = {
    scheduleRevenueCheck() {},
    careNotifications: null, pulseApp: null, workspaceApp: null, followWorkspaceNow() {}, syncCompanyEntry() {}, scheduleHiddenAuthRetry() {}, syncTrayApps: async () => {},
    window: null, trustedEntry: () => false, entry: '', runtime: { clientId: 'platform' },
    renewing: null, renewingAccount: () => ctx.renewing, ideaOffice: null,
    estimateWindow: null, billingAssistant: null, officeService: null, officeEmployeeTasks:null, cardReconciliation:null, chatgptConnection: null, solioBackupService: null, solioBizplanService: null, solioHostsAccountChanged: () => {}, solioDesignAccountChanged: () => {}, solioBackupSweep: () => {}, pcProfileWarm: () => {}, workflowBoardSweep: () => {},
  };
  vm.runInNewContext([source('const officeAccountOf='), source('const officeLoginOf='), source('function applyHandWiredAuth(')].join('\n'), ctx);
  ctx.applyHandWiredAuth(signedIn(YUHO), { accountData: true });
  assert.deepEqual(changed, [], 'nothing to tell before the office exists');
  ctx.officeService = { accountChanged: a => changed.push(a === null ? null : plain(a)) };
  ctx.cardReconciliation = { sync: () => { cardRefreshes++; } };
  ctx.ideaOffice = { loginChanged: () => { ideaRefreshes++; } };
  ctx.chatgptConnection = { accountChanged: () => { identityRefreshes++; } };
  ctx.solioDesignAccountChanged = state => canonSessions.push([state.signedIn, state.account?.synk_user_id, state.sessionGeneration]);
  ctx.applyHandWiredAuth(signedIn(YUHO), { accountData: true });
  ctx.applyHandWiredAuth(signedIn(OTHER), { accountData: true });
  ctx.renewing = OTHER.synk_user_id;
  ctx.applyHandWiredAuth({ signedIn: false, status: 'restoring', sessionGeneration: 1, account: null }, { accountData: true });
  ctx.renewing = null;
  ctx.applyHandWiredAuth({ signedIn: false, status: 'signed-out', account: null }, { accountData: true });
  ctx.applyHandWiredAuth({ signedIn: true, account: null }, { accountData: true });
  // 다시 로그인하면 같은 계정이어도 회차가 바뀌어 다른 묶음이다(구현설계 11.1 「계정 묶기」)
  ctx.applyHandWiredAuth({ signedIn: true, sessionGeneration: 2, account: YUHO }, { accountData: true });
  // 계정에 로그인 회차를 실어 알린다. 같은 계정의 토큰 갱신은 회차가 그대로다
  assert.deepEqual(changed, [{ ...YUHO, sessionGeneration: 1 }, { ...OTHER, sessionGeneration: 1 }, { synk_user_id: OTHER.synk_user_id, sessionGeneration: 1 }, null, null, { ...YUHO, sessionGeneration: 2 }]);
  assert.equal(cardRefreshes, changed.length, 'each published account transition reaches card reconciliation');
  assert.equal(identityRefreshes, changed.length, 'each published account transition reaches the identity connection');
  assert.equal(ideaRefreshes, changed.length, 'each published account transition reaches the idea session');
  assert.deepEqual(canonSessions, [
    [true, YUHO.synk_user_id, 1], [true, OTHER.synk_user_id, 1], [false, undefined, 1],
    [false, undefined, undefined], [true, undefined, undefined], [true, YUHO.synk_user_id, 2],
  ], 'the design service sees the full sequence including account changes, renewal, sign-out and fresh sign-in');

  // 끝낼 때: 정리 목록(quitSteps)의 사무실 줄이 서비스를 닫고 비워 둔다. 만들지 않았으면 줄이 없다
  const closed = [], quitCtx = { officeService: { close: () => closed.push(true) } };
  const officeStep = lines.find(l => l.trim().startsWith("step('office',0,officeService,")).trim().replace(/,$/, '');
  const quitStep = () => vm.runInNewContext(`(()=>{${lines.find(l => l.trim().startsWith('const step=(key,stage,service,run)=>'))}\nreturn ${officeStep}})()`, quitCtx);
  quitStep().run();
  assert.deepEqual(closed, [true]);
  assert.equal(quitCtx.officeService, null);
  assert.equal(quitStep(), null, '만들지 않았으면 할 일이 없다');
});

function bridge() {
  let api;
  const calls = [], listeners = [];
  const ipcRenderer = {
    invoke: async (...a) => { calls.push(plain(a)); return { ok: true }; },
    on: (channel, fn) => listeners.push([channel, fn]),
    removeListener: (channel, fn) => { const i = listeners.findIndex(x => x[0] === channel && x[1] === fn); if (i >= 0) listeners.splice(i, 1); },
    send() {},
  };
  vm.runInNewContext(preloadSource, { require: () => ({ contextBridge: { exposeInMainWorld: (_n, v) => { api = v; } }, ipcRenderer }), process: { argv: [] } });
  // 창이 뜨며 첫 계정 열쇠를 한 번 받고 계정 알림을 하나 듣는다. 여기서는 사무실 다리만 본다
  assert.deepEqual(calls.splice(0), [['synk:auth-key']]);
  assert.deepEqual(listeners.splice(0).map(x => x[0]), ['synk:auth-changed']);
  return { office: api.office, calls, listeners };
}

test('preload exposes exactly the office bridge, frozen, and rebuilds every argument', async () => {
  const { office, calls, listeners } = bridge();
  assert.ok(Object.isFrozen(office));
  assert.deepEqual(Object.keys(office), ['snapshot','ideaSnapshot','ideaStart','ideaResume','ideaCancel','connectMail','disconnectMail','openMailResult','moreMail','submitTask', 'taskAction', 'collectSnapshot', 'collectAct', 'featureSnapshot', 'featureAction', 'watch', 'saveDepartment', 'removeDepartment', 'assign', 'saveSettings', 'addRoot', 'removeRoot', 'seen', 'handoffStatus', 'triggerHandoff', 'onChanged', 'onHomepageCatalog']);
  const last = () => calls.at(-1);
  const refused = async (p, why) => { const before = calls.length; assert.deepEqual(plain(await p), { ok: false, code: 'VALUE' }, why); assert.equal(calls.length, before, `${why}: nothing crosses`); };

  await office.snapshot('ignored');
  assert.deepEqual(last(), ['synk:office-snapshot']);
  await office.connectMail('gmail');assert.deepEqual(last(),['synk:office-mail-connect','gmail']);
  await office.disconnectMail('outlook');assert.deepEqual(last(),['synk:office-mail-disconnect','outlook']);
  await office.openMailResult(S1,S1);assert.deepEqual(last(),['synk:office-mail-open',S1,S1]);
  await office.moreMail(S1,'gmail',0);assert.deepEqual(last(),['synk:office-mail-more',S1,'gmail',0]);
  for(const args of [['invalid','gmail',0],[S1,'other',0],[S1,'gmail',-1],[S1,'gmail','1'],[S1,'gmail',NaN],[S1,'gmail',Number.MAX_SAFE_INTEGER+1]]){
    await refused(office.moreMail(...args),'invalid continuation');
  }
  await refused(office.connectMail('other'),'unknown mail provider');
  await refused(office.openMailResult(S1,'https://example.test'),'external URL from renderer');
  const assignment={id:S1,provider:'claude',departmentId:null,prompt:'첫 줄\n둘째 줄',previousId:null};
  await office.submitTask({...assignment,cwd:'arbitrary',account:OTHER.synk_user_id,approvalPolicy:'anything'});
  assert.deepEqual(last(),['synk:office-task-submit',assignment]);
  await office.submitTask({...assignment,provider:'codex',mailSearch:false});
  assert.equal(last()[1].mailSearch,false,'explicit ordinary mode crosses the bridge');
  await office.submitTask({...assignment,provider:'codex'});assert.equal('mailSearch' in last()[1],false);
  for(const change of [{provider:'gemini'},{id:'bad'},{departmentId:'../data'},{prompt:' '},{previousId:'bad'}])await refused(office.submitTask({...assignment,...change}),'invalid assignment');
  await office.taskAction(S1,'terminal');
  assert.deepEqual(last(),['synk:office-task-action',S1,'terminal']);
  // 견적 답장 「메일에 넣어 열기」(솔리오 첫 화면 12-02): 번호만 건너간다. 받는 사람 · 글은 본체가 기록에서 읽는다
  await office.taskAction(S1,'mailDraft','mailto:other@example.com');
  assert.deepEqual(last(),['synk:office-task-action',S1,'mailDraft']);
  await office.taskAction(S1,'saveAnswer','직접 고른 답');
  assert.deepEqual(last(),['synk:office-task-action',S1,'saveAnswer','직접 고른 답']);
  await office.taskAction(S1,'reviewMail');assert.deepEqual(last(),['synk:office-task-action',S1,'reviewMail']);
  await refused(office.taskAction(S1,'reviewMail',{extra:true}),'reopening a filter takes only an existing card id');
  const filter={terms:['견적'],from:'',after:'',before:'',folder:'inbox',provider:'gmail',attachment:''};
  await office.taskAction(S1,'confirmMail',{reviewId:S1,filter});
  assert.deepEqual(plain(last()),['synk:office-task-action',S1,'confirmMail',{reviewId:S1,filter}]);
  for(const choices of [{allowUnboundedPeriod:true},{allowUnboundedPeriod:false},{omitUnmet:true},{allowUnboundedPeriod:true,omitUnmet:true}]){
    await office.taskAction(S1,'confirmMail',{reviewId:S1,filter,...choices});
    assert.deepEqual(plain(last()),['synk:office-task-action',S1,'confirmMail',{reviewId:S1,filter,...choices}]);
  }
  for(const roleDecisions of [{from:'apply'},{folder:'exclude'},{from:'edit',folder:'apply'}]){
    const args={reviewId:S1,filter,roleDecisions,omitUnmet:true};
    await office.taskAction(S1,'confirmMail',args);
    assert.deepEqual(plain(last()),['synk:office-task-action',S1,'confirmMail',args]);
  }
  for(const roleDecisions of [{},{from:true},{folder:'inbox'},{terms:'edit'},{from:'exclude',other:'apply'},[],null]){
    await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter,roleDecisions}),'only explicit sender and folder operations cross the bridge');
  }
  await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter,allowUnboundedPeriod:'true'}),'an explicit period choice is a boolean');
  await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter,omitUnmet:1}),'an omission choice is a boolean');
  await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter,unknown:true}),'only known confirmation choices cross the bridge');
  await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter:{...filter,other:true}}),'strict filter keys');
  await refused(office.taskAction(S1,'confirmMail',{reviewId:'invalid',filter}),'confirmation nonce must be a UUID');
  await refused(office.taskAction(S1,'confirmMail',{reviewId:S1,filter:{...filter,terms:Array(7).fill('one')}}),'six search terms at most');
  await refused(office.taskAction(S1,'saveAnswer','   '),'empty manual text');
  await refused(office.taskAction(S1,'saveAnswer','a'.repeat(524289)),'oversized manual text');
  await refused(office.taskAction(S1,'approve'),'there is no tool-approval action');
  await office.watch('yes'); assert.deepEqual(last(), ['synk:office-watch', false]);
  await office.watch(true); assert.deepEqual(last(), ['synk:office-watch', true]);

  await office.saveDepartment({ name: '법무부', folder: 'choose', path: 'C:\\Users\\a', role: 'x' });
  assert.deepEqual(last(), ['synk:office-department-save', { name: '법무부', folder: 'choose' }]);
  await office.saveDepartment({ id: 'dept-1', name: '개발부', folder: { fromSession: S1, path: 'C:\\Users\\a' } });
  assert.deepEqual(last(), ['synk:office-department-save', { id: 'dept-1', name: '개발부', folder: { fromSession: S1 } }]);
  await office.saveDepartment({ id: 'dept-1', name: '법무팀' });
  assert.deepEqual(last(), ['synk:office-department-save', { id: 'dept-1', name: '법무팀' }]);
  await office.saveDepartment({ id: null, name: '새 부서', folder: 'choose' });
  assert.deepEqual(last(), ['synk:office-department-save', { name: '새 부서', folder: 'choose' }]);
  await refused(office.saveDepartment({ name: '법무부', folder: 'C:\\Users\\a\\work' }), 'a path string as the folder');
  await refused(office.saveDepartment({ name: '법무부', folder: { path: 'C:\\Users\\a' } }), 'a folder object without a session');
  await refused(office.saveDepartment({ name: '법무부', folder: { fromSession: 'C:\\Users\\a' } }), 'a path as the session');
  await office.saveDepartment({ id: 'dept-1', folder: 'choose', name: undefined });
  assert.deepEqual(last(), ['synk:office-department-save', { id: 'dept-1', folder: 'choose' }], 'a folder change carries no name (GA3)');
  await refused(office.saveDepartment({ id: 'dept-1' }), 'nothing to change');
  await refused(office.saveDepartment({ name: '법무부' }), 'no folder and no department');
  await refused(office.saveDepartment({ id: '../x', name: '법무부', folder: 'choose' }), 'a bad department id');
  await refused(office.saveDepartment({ folder: 'choose' }), 'no name');
  await refused(office.saveDepartment('C:\\Users\\a'), 'not an object');

  await office.removeDepartment('dept-1'); assert.deepEqual(last(), ['synk:office-department-remove', 'dept-1']);
  await refused(office.removeDepartment({ id: 'dept-1' }), 'remove takes an id');
  await office.assign(S1, 'dept-1'); assert.deepEqual(last(), ['synk:office-session-assign', S1, 'dept-1']);
  await office.assign(S1, null); assert.deepEqual(last(), ['synk:office-session-assign', S1, null]);
  await refused(office.assign(S1), 'assign needs a department or null');
  await refused(office.assign('C:\\Users\\a', null), 'a path as the session');

  await office.saveSettings({ view: 'top', manualCap: 3, roots: ['C:\\x'] }); assert.deepEqual(last(), ['synk:office-settings-save', { view: 'top', manualCap: 3 }]);
  await office.saveSettings({ manualCap: null }); assert.deepEqual(last(), ['synk:office-settings-save', { manualCap: null }]);
  await refused(office.saveSettings({ view: 'side' }), 'an unknown view');
  await refused(office.saveSettings({ manualCap: 2.5 }), 'a fractional cap');
  await refused(office.saveSettings({}), 'nothing to save');
  // 꾸미기(사무실스킨 PC앱_설계.md 4절): 스킨 하나나 자리 하나의 모자 · 이름 하나만, 다른 설정과 섞지 않고 보낸다
  await office.saveSettings({ skin: 'walnut', extra: 1 }); assert.deepEqual(last(), ['synk:office-settings-save', { skin: 'walnut' }]);
  await office.saveSettings({ look: { seat: 'd:dept-1:0', hat: 'gat', x: 1 } }); assert.deepEqual(last(), ['synk:office-settings-save', { look: { seat: 'd:dept-1:0', hat: 'gat' } }]);
  await office.saveSettings({ look: { seat: 'lobby:12', hat: null } }); assert.deepEqual(last(), ['synk:office-settings-save', { look: { seat: 'lobby:12', hat: null } }]);
  await office.saveSettings({ look: { seat: 'd:dept-1:3', name: '서진' } }); assert.deepEqual(last(), ['synk:office-settings-save', { look: { seat: 'd:dept-1:3', name: '서진' } }]);
  await refused(office.saveSettings({ skin: 'hanok' }), 'an unknown skin');
  await refused(office.saveSettings({ skin: 'walnut', view: 'top' }), 'a skin mixed with another setting');
  await refused(office.saveSettings({ skin: 'walnut', look: { seat: 'lobby:0', hat: 'gat' } }), 'a skin and a look together');
  // 부서의 책상(사무실책상 README 5절): 부서 하나의 칸 하나만 건너간다
  for (const v of [{ size: 1 }, { size: 4 }, { count: 6 }, { finish: 'walnut' }, { finish: null }]) {
    await office.saveSettings({ desk: { department: 'dept1', ...v, extra: 1 }, other: 2 });
    assert.deepEqual(last(), ['synk:office-settings-save', { desk: { department: 'dept1', ...v } }]);
  }
  for (const bad of [{ size: 5 }, { size: '2' }, { count: 0 }, { count: 7 }, { count: 2.5 }, { finish: 'glass' }, { size: null }, { size: 2, count: 2 }, {}]) await refused(office.saveSettings({ desk: { department: 'dept1', ...bad } }), 'a desk value ' + JSON.stringify(bad));
  await refused(office.saveSettings({ desk: { department: '../x', size: 2 } }), 'a desk of a bad department');
  await refused(office.saveSettings({ desk: null }), 'no desk');
  await refused(office.saveSettings({ desk: { department: 'dept1', size: 2 }, skin: 'black' }), 'a desk and a skin together');
  await refused(office.saveSettings({ desk: { department: 'dept1', size: 2 }, view: 'top' }), 'a desk mixed with another setting');
  await refused(office.saveSettings({ look: { seat: 'd:dept-1:01', hat: 'gat' } }), 'a seat number with a leading zero');
  await refused(office.saveSettings({ look: { seat: 'other:0', hat: 'gat' } }), 'an unknown seat zone');
  await refused(office.saveSettings({ look: { seat: 'd:dept-1:0', hat: 'crown' } }), 'an unknown hat');
  await refused(office.saveSettings({ look: { seat: 'd:dept-1:0', hat: 'gat', name: '서진' } }), 'a hat and a name together');
  await refused(office.saveSettings({ look: { seat: 'd:dept-1:0' } }), 'nothing to change in the look');
  await refused(office.saveSettings({ look: { seat: 'd:dept-1:0', name: 3 } }), 'a name that is not text');

  await office.addRoot('C:\\Users\\a\\.claude-work'); assert.deepEqual(last(), ['synk:office-roots-add'], 'adding a root carries no path');
  await office.removeRoot(ADDED); assert.deepEqual(last(), ['synk:office-roots-remove', ADDED]);
  await refused(office.removeRoot(5), 'remove takes a folder string');
  await refused(office.removeRoot(''), 'an empty folder');

  await office.seen(null); assert.deepEqual(last(), ['synk:office-seen', null]);
  await office.seen('dept-1'); assert.deepEqual(last(), ['synk:office-seen', 'dept-1']);
  await refused(office.seen(), 'seen needs a department or null');

  const paths = /[A-Za-z]:\\|\\\\|^\//;
  for (const [channel, ...args] of calls) {
    if (channel === 'synk:office-roots-remove') continue;
    assert.ok(!paths.test(JSON.stringify(args)) && !JSON.stringify(args).includes('C:'), `${channel} carries no path`);
  }

  const heard = [];
  const off = office.onChanged(value => heard.push(value));
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0][0], 'synk:office-changed');
  listeners[0][1]({}, undefined);
  assert.deepEqual(heard, [undefined]);
  off();
  assert.equal(listeners.length, 0);
  assert.throws(() => office.onChanged('nope'), /callback/);
  // 공동 템플릿 카탈로그 알림도 같은 꼴로 듣고 끊는다
  // 알림은 인자 0개로만 건넌다(이벤트 · 실린 값은 넘기지 않는다). 끊으면 그 듣기 함수가 실제로 빠진다
  const woke = [];
  const stop = office.onHomepageCatalog(function () { woke.push(arguments.length); });
  assert.deepEqual([listeners.length, listeners[0][0]], [1, 'synk:office-homepage-catalog']);
  const heardFn = listeners[0][1];
  heardFn({ sender: { id: 1 } }, { secret: 'sk-x', member: 'owner-1234567890' });
  heardFn({}, undefined);
  assert.deepEqual(woke, [0, 0]);
  stop();
  assert.equal(listeners.length, 0);
  for (const [, fn] of listeners) fn({}, {});
  assert.deepEqual(woke, [0, 0], 'no callback after unsubscribe');
  assert.throws(() => office.onHomepageCatalog('nope'), /callback/);

  // 홈페이지 제작의 새 인자(I3): tpl_* · 12자리 주소 번호 8개까지, 희소 배열 차단, proceedWithoutReferences · expectedReferenceIds
  const eight = ['tpl_builtin_dark_tech', 'tpl_server_a1', 'tpl_server_a2', 'tpl_server_a3', 'a'.repeat(12), 'b'.repeat(12), 'c'.repeat(12), 'd'.repeat(12)];
  const home = async (action, args) => { await office.featureAction('homepage', 'dev001', action, args); assert.deepEqual(last(), ['synk:office-feature-action', 'homepage', 'dev001', action, plain(args)], action); };
  await home('references-select', { referenceIds: eight });
  await home('references-select', { referenceIds: ['tpl_builtin_dark_tech'] });
  await home('generate', { proceedWithoutReferences: true });
  await home('generate', { proceedWithoutReferences: false, expectedReferenceIds: eight.slice(0, 5) });
  await home('generate', { expectedReferenceIds: eight });
  await home('source-add', { url: 'https://example.com', expectedReferenceIds: eight });
  await home('about-save', { goal: '목표', expectedReferenceIds: eight.slice(0, 6) });
  await home('catalog-refresh', {});
  await home('recommended-apply', { siteType: 'all' });
  const nine = [...eight, 'e'.repeat(12)];
  for (const [action, args, why] of [
    ['references-select', { referenceIds: nine }, 'nine references'],
    ['references-select', { referenceIds: Array(1) }, 'a sparse Array(1)'],
    // eslint-disable-next-line no-sparse-arrays
    ['references-select', { referenceIds: ['tpl_builtin_dark_tech', ,] }, 'a sparse array with a hole'],
    ['references-select', { referenceIds: ['tpl_builtin_dark_tech', 'tpl_builtin_dark_tech'] }, 'a duplicate'],
    ['references-select', { referenceIds: ['TPL_X'] }, 'a bad template id'],
    ['generate', { expectedReferenceIds: nine }, 'nine expected ids'],
    ['generate', { expectedReferenceIds: Array(2) }, 'sparse expected ids'],
    ['generate', { proceedWithoutReferences: 'yes' }, 'a non-boolean proceed'],
    ['source-add', { url: 'https://example.com', expectedReferenceIds: nine }, 'nine expected ids on source-add'],
    ['catalog-refresh', { force: true }, 'an extra refresh field'],
  ]) await refused(office.featureAction('homepage', 'dev001', action, args), why);
});

/* ── 첫 조각에는 훅이 없다(11-21 유호님 「훅 빼고 내기」, 구현설계.md 0절 · 3.4 · 12.3) ── */
test('main and preload have no hooks: no hooks module, no hooks channel or bridge, no server start', () => {
  assert.doesNotMatch(main, /office-hooks|createOfficeHooks|officeHooks|runOfficeUnhook|officeUnhookAsked|synk:office-hooks/);
  // 훅 소식의 입구(office.cjs ingest)는 첫 조각에서 부르는 곳이 없다. 넷째 검수의 GA8 · GA11(늦은 SessionEnd)을 둘째 조각으로 미룬 근거다.
  // 둘째 조각에서 이을 때는 그 둘을 먼저 고치고 이 줄을 바꾼다(구현설계 8절)
  assert.doesNotMatch(main, /\.ingest\(/, 'nothing in main feeds hook news to the office');
  // 일 맡기기 실행(office-task-*.cjs)도 사무실 서비스를 통째로 받으므로 본체의 모든 .cjs를 본다(설계 검토 solio-office-model-20261122 고칠 것 2)
  const srcDir = new URL('../src/', import.meta.url);
  for (const name of fs.readdirSync(srcDir).filter(n => n.endsWith('.cjs') && n !== 'office.cjs')) {
    const text = fs.readFileSync(new URL(name, srcDir), 'utf8');
    assert.doesNotMatch(text, /\.ingest\(|officeReduce/, name + ' does not feed hook news into the office state');
  }
  assert.doesNotMatch(preloadSource, /ingest/);
  assert.doesNotMatch(preloadSource, /office-hooks|hooksSet|hooksOff|hooksStatus/);
  assert.equal(fs.existsSync(new URL('../src/office-hooks.cjs', import.meta.url)), false);
});

/* 9ae0365423부터 이 저장소에서 구운 설치기(공개하지 않았다)는 앱을 --office-unhook으로 돌렸다. 이 판은 지울 것이 없어 바로 끝난다 */
function startLines({ argv, clientId = 'platform', smoke = false }) {
  const ctx = {
    runtime: { clientId }, smoke, process: { argv }, exits: [], locks: 0, quits: 0,
    app: { exit: code => ctx.exits.push(code), requestSingleInstanceLock: () => { ctx.locks += 1; return true; }, quit: () => { ctx.quits += 1; } },
  };
  vm.runInNewContext([source('const officeUnhook='), source('if(officeUnhook)app.exit(0);'), 'const yielded=false;', source('if(officeUnhook||yielded)'), source('else if(!app.requestSingleInstanceLock())app.quit();')].join('\n'), ctx);
  return ctx;
}
test('an --office-unhook run ends at once with 0: no lock, no update hand-off, no window and no services; other runs start as before', () => {
  const at = name => lines.findIndex(l => l.startsWith(name));
  assert.equal(lines[at('const officeUnhook=')], "const officeUnhook=runtime.clientId==='platform'&&!smoke&&process.argv.includes('--office-unhook');");
  assert.equal(lines[at('if(officeUnhook)')], 'if(officeUnhook)app.exit(0);');
  assert.match(lines[at('const yielded=')], /^const yielded=!officeUnhook&&/, 'the update hand-off does not run for it');
  assert.match(lines[at('if(officeUnhook||yielded)')], /^if\(officeUnhook\|\|yielded\)\{\/\*.*\*\/\}$/, 'no lock, no window, no services');
  const old = startLines({ argv: ['SYNK Platform.exe', '--office-unhook'] });
  assert.deepEqual([old.exits, old.locks, old.quits], [[0], 0, 0]);
  for (const [label, options] of [['a normal start', { argv: ['SYNK Platform.exe'] }], ['WORLD with the flag', { argv: ['SYNK World.exe', '--office-unhook'], clientId: 'world' }], ['a smoke run', { argv: ['x', '--office-unhook'], smoke: true }]]) {
    const c = startLines(options);
    assert.deepEqual([c.exits, c.locks], [[], 1], label);
  }
});
test('the running app opens no window for an --office-unhook second instance and shows it for a normal one', () => {
  const app = new EventEmitter();
  const ctx = { app, runtime: { clientId: 'platform' }, appLocationReady: true, windows: 0, requestPlatformWindow: () => { ctx.windows += 1; }, receiveSolioTopic: () => false, receiveSolioQuote: argv => argv.at(-1).startsWith('synk-solio:quote'), window: null, pendingTeachingView: false, sendTeachingView() {}, connectionRecovery: null };
  vm.runInNewContext(source("  app.on('second-instance',"), ctx);
  app.emit('second-instance', {}, ['C:\\Program Files\\SYNK Platform\\SYNK Platform.exe', '--office-unhook'], 'C:\\', { officeUnhook: '0'.repeat(32) });
  assert.equal(ctx.windows, 0);
  app.emit('second-instance', {}, ['SYNK Platform.exe'], 'C:\\', {});
  assert.equal(ctx.windows, 1);
  app.emit('second-instance', {}, ['SYNK Platform.exe', '--', 'synk-solio:quote?q=x'], 'C:\\', {});
  assert.equal(ctx.windows, 1, 'a quote from the web opens the window itself');
});

/* ── 사무실을 켜는 자리(officeShipped). 0.5.2는 꺼 둔 채 냈고(11-20), 11-21에 켠다 ── */
/* 사무실과 채널 줄을 한 자리에 이어 돌린다. packaged · shipped만 바꾼다 */
function wired({ packaged, shipped }) {
  const ctx = {
    process:{platform:'win32'}, officeReports:()=>null, officeTasks:()=>null, officeHandoff:()=>null, officeHandoffInto: view => view,
    // 직원 규칙(12-04)은 이 가짜 판에서 서지 않는다(일 맡기기 · 기능처럼 ok:false)
    officeRules: () => new Proxy({}, { get: () => () => ({ ok: false, code: 'NOT_AVAILABLE' }) }),
    officeTaskSource: false,
    packaged, officeShipped: shipped, smoke: false, runtime: { clientId: 'platform', mode: 'release' }, status: signedIn(YUHO),
    paths: [], loads: 0, offices: [], calls: [],
    accountStatus: () => ctx.status, renewingAccount: () => null, handRefusal: () => null, writeGuard: { outside: work => work() },
    app: { getPath: name => { ctx.paths.push(name); return 'C:\\synthetic\\' + name; } },
    sendDesktop() {},
    loadOfficeModel: async () => { ctx.loads += 1; return MODEL; },
    createOffice: options => {
      ctx.offices.push(options);
      const did = name => () => { ctx.calls.push(name); return name === 'snapshot' ? { ok: true, available: true } : { ok: true }; };
      return { accountChanged() {}, ...Object.fromEntries(['snapshot', 'watch', 'removeDepartment', 'assign', 'saveSettings', 'seen'].map(name => [name, did(name)])) };
    },
    officeSaveDepartment: () => { ctx.calls.push('officeSaveDepartment'); return { ok: true }; },
    officeAddRoot: () => { ctx.calls.push('officeAddRoot'); return { ok: true }; },
    officeRemoveRoot: () => { ctx.calls.push('officeRemoveRoot'); return { ok: true }; },
  };
  const start = lines.findIndex(l => l.trim() === 'const handlers={');
  const handlerLines = lines.slice(start).filter(l => /^ {4}'synk:office-/.test(l));
  vm.runInNewContext([
    source('const officeOff='), source('let officeService=null,officeLoading=null;'), source('const officeAccountOf='), source('const officeLoginOf='), source('function office(){'),
    source('const officeMailOnly='), source('async function officeWithTasks('), source('async function officeCall(work){'), source('function officeIdeaCall('), `globalThis.handlers=({\n${handlerLines.join('\n')}\n});`,
  ].join('\n'), ctx);
  return ctx;
}
const ARGS = {
  'synk:office-watch': [true], 'synk:office-department-save': [{ name: '법무부', folder: 'choose' }], 'synk:office-department-remove': ['dept-1'],
  'synk:office-session-assign': [S1, null], 'synk:office-settings-save': [{ view: 'top' }], 'synk:office-roots-remove': [ADDED], 'synk:office-seen': [null],
};
const ask = (ctx, channel) => Promise.resolve(ctx.handlers[channel](...(ARGS[channel] || []))).then(plain);

test('the office ships on (officeShipped), and a packaged build with the switch off answers NOT_AVAILABLE everywhere and makes nothing', async () => {
  assert.match(main, /^const officeShipped=true;$/m, '11-21: the first piece ships without hooks (turning it off is this one line)');
  assert.match(main, /^const officeOff=\(\)=>packaged&&!officeShipped;$/m);
  const off = wired({ packaged: true, shipped: false });
  for (const channel of CHANNELS) assert.deepEqual(await ask(off, channel), { ok: false, code: 'NOT_AVAILABLE' }, channel);
  off.status = { signedIn: false, account: null };
  assert.deepEqual(plain(await off.officeCall(work)), { ok: false, code: 'NOT_AVAILABLE' }, 'answered before the sign-in check');
  assert.deepEqual([off.loads, off.offices.length, off.paths.length, off.calls], [0, 0, 0, []], 'no model, no office (so no viewers.json read), no userData path');
  // 화면 쪽: 이 답이면 사무실 오브제와 방이 서지 않는다(office-room.mjs의 장면은 ok:false나 available이 참이 아니면 보이지 않는다)
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  const room = createOfficeRoom({ api: null, snapshot: () => null, reread() {}, changed() {} });
  assert.equal(room.scene({ ok: false, code: 'NOT_AVAILABLE' }, Date.now(), null).visible, false);
  for (const [label, options] of [['source run', { packaged: false, shipped: false }], ['packaged, office shipped', { packaged: true, shipped: true }]]) {
    const on = wired(options);
    const probe = wired(options);
    assert.equal((await ask(probe, 'synk:office-snapshot')).mailBriefOnly, options.packaged ? true : undefined);
    for (const channel of CHANNELS) assert.equal((await ask(on, channel)).ok, !/^synk:office-(task|mail|feature|idea|handoff|rules)-/.test(channel), `${label}: ${channel}`);
    assert.deepEqual([on.loads, on.offices.length], [1, 1], `${label}: one office`);
    assert.deepEqual(on.calls, ['snapshot', 'watch', 'officeSaveDepartment', 'removeDepartment', 'assign', 'saveSettings', 'officeAddRoot', 'officeRemoveRoot', 'seen'], label);
  }
});

test('설치된 Windows의 실제 IPC 네 곳은 읽기용 실행기를 공유하고 작업과 발송은 계속 닫혀 있다',async()=>{
  const ctx=wired({packaged:true,shipped:true}), events=[];
  const record=key=>async()=>{events.push(key);return {ok:true};};
  Object.assign(ctx,{mailReportReady(){},subscriptionSecrets:{},require(file){
    assert.equal(file,'./office-packaged-mail.cjs');
    return {createPackagedMail(options){
      events.push('new');
      assert.equal(options.current().synk_user_id,YUHO.synk_user_id);
      return {features:{snapshot:record('snapshot'),act:record('act')},mail:{connect:record('connect'),disconnect:record('disconnect')}};
    }};
  }});
  vm.runInNewContext([source('let officeEmployeeTasks=null;'),source('function officeReports(){')].join('\n'),ctx);
  for(const id of ['mail-connect','mail-disconnect','feature-snapshot','feature-action'])
    assert.equal((await ask(ctx,'synk:office-'+id)).ok,true);
  assert.equal((await ask(ctx,'synk:office-task-submit')).ok,false);
  assert.deepEqual(events,['new','connect','disconnect','snapshot','act']);
});

test('설치판 치프는 회사 메일 조회만 호출하고 보고 본문과 계정 정보를 돌려주지 않는다', async () => {
  const start = main.indexOf('  office:{',main.indexOf('function solioChief(){'));
  const end = main.indexOf('  departments:',start);
  assert.ok(start > 0 && end > start);
  const calls = [], features = {
    snapshot: async () => ({ok:true,brief:{report:{},providers:[]}}),
    act: async (_a, input) => { calls.push(input.action);return {ok:true,total:3}; }
  };
  const host = vm.runInNewContext('({' + main.slice(start,end) + '})', {
    officeMailOnly:true, SOLIO_CHIEF_NA:{ok:false,code:'NOT_AVAILABLE'},
    officeReports:()=>({features}), solioChiefDeptOk:async()=>true,
    solioChiefDept:async()=>({name:'운영부'}), require:()=>({prohibited:()=>false})
  }).office;
  const input = {feature:'auto-reply',departmentId:'room01'}, company={compartment:'company'};
  assert.deepEqual(plain(await host.snapshot({},input,company)),{ok:true});
  assert.equal((await host.snapshot({},{...input,feature:'oss'},company)).code,'NOT_AVAILABLE');
  for (const action of ['mail-brief-clear','mail-brief-open','mail-brief-schedule','mail-brief-draft','draft-send']) {
    assert.equal((await host.act({},{...input,action},()=>true,company)).code,'NOT_AVAILABLE');
  }
  const run = {...input,action:'mail-brief'};
  assert.equal((await host.act({},run,()=>false,company)).code,'AUTH_CHANGED');
  assert.equal((await host.act({},run,()=>true,company)).total,3);
  assert.deepEqual(calls,['mail-brief']);
});

test('preload: the feature bridge passes only the feature name, department, an agreed action and its typed fields (no paths)', async () => {
  const { office, calls } = bridge();
  const last = () => calls.at(-1);
  const refused = async (p, why) => { const before = calls.length; assert.deepEqual(plain(await p), { ok: false, code: 'VALUE' }, why); assert.equal(calls.length, before, `${why}: nothing crosses`); };
  await office.featureSnapshot('bizplan', 'plan01');
  assert.deepEqual(last(), ['synk:office-feature-snapshot', 'bizplan', 'plan01']);
  await office.featureAction('bizplan', 'plan01', 'choose', { key: 'n2', kind: 'edit', text: '고친 문장' });
  assert.deepEqual(last(), ['synk:office-feature-action', 'bizplan', 'plan01', 'choose', { key: 'n2', kind: 'edit', text: '고친 문장' }]);
  await office.featureAction('bizplan', 'plan01', 'pick-plan');
  assert.deepEqual(last(), ['synk:office-feature-action', 'bizplan', 'plan01', 'pick-plan', {}]);
  await office.featureAction('bizplan', 'plan01', 'handoff', { key: 'n1', departmentId: 'dev001', provider: 'claude', extra: '급하지 않아요' });
  assert.deepEqual(last()[4], { key: 'n1', departmentId: 'dev001', provider: 'claude', extra: '급하지 않아요' });
  await refused(office.featureAction('bizplan', 'plan01', 'pick-plan', { path: 'C:\Users\a\plan.docx' }), 'a path field');
  await refused(office.featureAction('bizplan', 'plan01', 'delete-all', {}), 'an unknown action');
  await refused(office.featureAction('Biz Plan', 'plan01', 'save', {}), 'a bad feature name');
  await refused(office.featureAction('bizplan', '../x', 'save', {}), 'a bad department');
  await refused(office.featureAction('bizplan', 'plan01', 'choose', { key: 'n1', kind: 'edit', text: 'a\u0001b' }), 'a control character');
  await refused(office.featureAction('bizplan', 'plan01', 'draft', { item: '성장 전략', answers: [0, 9] }), 'an answer out of range');
  await refused(office.featureAction('bizplan', 'plan01', 'criteria', { mode: 'pasted', text: 'x'.repeat(4001) }), 'criteria too long');
  // 직접 쓰기(사업계획서_설계.md 14.2): 장 번호와 글만, 장은 일곱 안에서
  await office.featureAction('bizplan', 'plan01', 'write-save', { chapter: 3, text: '', skipped: true });
  assert.deepEqual(last(), ['synk:office-feature-action', 'bizplan', 'plan01', 'write-save', { chapter: 3, text: '', skipped: true }]);
  await office.featureAction('bizplan', 'plan01', 'write-done');
  assert.deepEqual(last(), ['synk:office-feature-action', 'bizplan', 'plan01', 'write-done', {}]);
  await refused(office.featureAction('bizplan', 'plan01', 'write-save', { chapter: 7, text: 'a' }), 'a chapter out of range');
  await refused(office.featureAction('bizplan', 'plan01', 'write-save', { chapter: 0, text: 'x'.repeat(4001) }), 'a chapter too long');
  await refused(office.featureSnapshot('bizplan', 'x'), 'a short department id');
  await office.featureAction('competitors','dept01','page-add',{url:'https://example.org/',kind:'product'});
  assert.deepEqual(last(),['synk:office-feature-action','competitors','dept01','page-add',{url:'https://example.org/',kind:'product'}]);
  await office.featureAction('competitors','dept01','weekly',{on:true,day:1,hour:9});
  assert.deepEqual(last(),['synk:office-feature-action','competitors','dept01','weekly',{on:true,day:1,hour:9}]);
  const requestId='550e8400-e29b-41d4-a716-446655440000';
  for(const [action,args] of [
    ['page-edit',{owner:'r1',page:'p1',label:'상품'}],['page-remove',{owner:'r1',page:'p1'}],
    ['owner-rename',{owner:'r1',name:'두루상점'}],['owner-remove',{owner:'r1'}],
    ['read',{requestId}],['seen',{}],['clear',{}],['clear',{confirm:requestId}],
    ['response-draft',{ref:'20261202T090000Z-'+requestId,index:0}],
    ['response-submit',{confirm:true,text:'배송비 변경에 대응할 문구를 적어 주세요.'}]
  ]){
    await office.featureAction('competitors','dept01',action,args);
    assert.deepEqual(last(),['synk:office-feature-action','competitors','dept01',action,args]);
  }
  await refused(office.featureAction('competitors','dept01','weekly',{on:true,day:7,hour:9}),'invalid weekday');
  await refused(office.featureAction('competitors','dept01','page-add',{url:'x'.repeat(2049)}),'oversized URL');
  await refused(office.featureAction('competitors','dept01','page-add',{url:'https://example.org',headers:{}}),'unexpected request options');
  await refused(office.featureAction('competitors','dept01','response-submit',{confirm:true,text:'x'.repeat(2001)}),'oversized response');
  await refused(office.featureAction('competitors','dept01','response-submit',{confirm:false,text:'초안'}),'no confirmation');
});

test('the office snapshot carries the features a department has used, so a renamed department keeps its row (오픈소스 설계 2절)', async () => {
  const fakeTasks = { snapshot: async () => ({ ok: true, tasks: [] }), features: { used: async a => (a.synk_user_id === YUHO.synk_user_id ? new Set(['oss/dev01', 'bizplan/plan01']) : new Set()) } };
  const ctx = { officeMailOnly:false, officeTasks: () => fakeTasks, officeHandoffInto: view => view, setTimeout, clearTimeout };
  const withTasks = vm.runInNewContext(source('async function officeWithTasks(') + '\nofficeWithTasks', ctx);
  const service = { snapshot: async () => ({ ok: true, available: true, departments: [{ id: 'dev01', name: '마케팅부' }] }) };
  assert.deepEqual(plain(await withTasks(service, YUHO)).tasking.used, ['bizplan/plan01', 'oss/dev01']);
  // 읽지 못하면 빈 목록이고 판은 그대로 선다
  fakeTasks.features.used = async () => { throw Object.assign(Error('denied'), { code: 'EACCES' }); };
  const failed = plain(await withTasks(service, YUHO));
  assert.equal(failed.available, true);
  assert.deepEqual(failed.tasking.used, []);
  // 읽기가 끝나지 않아도 2초 뒤 빈 목록으로 판이 선다(GPT 검수 GA1)
  fakeTasks.features.used = () => new Promise(() => {});
  const t0 = Date.now(), hung = plain(await withTasks(service, YUHO));
  assert.deepEqual(hung.tasking.used, []);
  assert.ok(Date.now() - t0 < 4000);
  // 기능 틀이 없는 판(옛 런타임)도 빈 목록이다
  delete fakeTasks.features;
  assert.deepEqual(plain(await withTasks(service, YUHO)).tasking.used, []);
});

test('the workflow map asks the same viewer list as the office, and a closed office refuses everyone', async () => {
  const run = (off, answer) => {
    const asked = [], made = [];
    const ctx = { officeOff: () => off, office: async () => ({ allowed: async a => { asked.push(a); return answer; } }), accountStatus: () => signedIn(YUHO), solioWorkflowConnected: async () => null, sendDesktop() {},
      app: { getPath: () => 'D:/nowhere' }, require: () => ({ createSolioWorkflowConfig: o => { made.push(o); return o; } }), solioWorkflowService: null };
    vm.runInNewContext([source('async function solioWorkflowAllowed('), source('function solioWorkflow(){')].join('\n') + '\nsolioWorkflow();', ctx);
    return { asked, allowed: made[0].allowed };
  };
  const account = { synk_user_id: YUHO.synk_user_id, sessionGeneration: 1 };
  let w = run(false, true);
  assert.equal(await w.allowed(account), true);
  assert.deepEqual(w.asked, [account]);
  assert.equal(await run(false, false).allowed(account), false);
  w = run(true, true);
  assert.equal(await w.allowed(account), false);
  assert.deepEqual(w.asked, []);
});

test('a member outside the viewer list gets NOT_ALLOWED from every workflow host call', async () => {
  const { createRequire } = await import('node:module');
  const { createSolioWorkflowConfig } = createRequire(import.meta.url)('../src/solio-workflow-config.cjs');
  const wf = createSolioWorkflowConfig({ userData: 'D:/nowhere-' + Date.now(), getAuthState: () => signedIn(YUHO), allowed: async () => false });
  for (const r of [await wf.snapshot(), await wf.setAssignment({ nodeId: 'writer', modelId: 'gpt-6-luna' }), await wf.applyPreset('gpt_lead'), await wf.reset()]) assert.deepEqual(r, { ok: false, code: 'NOT_ALLOWED' });
});
