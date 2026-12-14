'use strict';
// Windows 미리보기의 패키지 코드를 읽는다. 앱을 실행하거나 기존 사용자 폴더를 열지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {setTimeout: delay} = require('node:timers/promises');
const desktop = path.resolve(__dirname, '../../../desktop');

if (!process.versions.electron) {
  assert.equal(process.platform, 'win32');
  const exe = path.join(desktop, 'node_modules/electron/dist/electron.exe');
  const {LOCALAPPDATA, SystemRoot, TEMP, TMP} = process.env;
  const child = require('node:child_process').spawnSync(exe, [__filename], {
    windowsHide: true, stdio: 'inherit', timeout: 60000,
    env: {LOCALAPPDATA, SystemRoot, TEMP, TMP, ELECTRON_RUN_AS_NODE: '1'},
  });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
  return;
}

const asar = path.join(process.env.LOCALAPPDATA, 'Programs/SYNKPlatformPreview/resources/app.asar');
const installed = name => require(path.join(asar, 'src', name));
const runtime = require(path.join(asar, 'runtime.json'));
const account = {synk_user_id: '11111111-1111-4111-8111-111111111111'};
const login = (account, sessionGeneration) => ({signedIn: true, account, sessionGeneration});

// office-main.test.mjs와 같은 방식으로 패키지의 해당 함수와 IPC 핸들러만 실행한다.
async function checkOffice(root) {
  const main = fs.readFileSync(path.join(root, 'src/main.cjs'), 'utf8');
  const lines = main.split(/\r?\n/);
  function source(prefix) {
    const i = lines.findIndex(line => line.trimStart().startsWith(prefix));
    assert.ok(i >= 0, prefix);
    if (!lines[i].endsWith('{')) return lines[i];
    const end = lines.indexOf('}', i);
    assert.ok(end > i, prefix);
    return lines.slice(i, end + 1).join('\n');
  }
  const names = ['office-feature-snapshot', 'office-feature-action'];
  if (main.includes("'synk:solio-collect-snapshot'")) names.push('solio-collect-snapshot', 'solio-collect-act');
  const code = ['const packaged=', 'const officeShipped=', 'const officeOff=', 'const officeTaskSource=',
    'function officeTasks()', 'const officeAccountOf=', 'async function officeCall('].map(source).join('\n');
  const ipc = names.map(name => source("'synk:" + name + "'")).join('\n');
  const result = vm.runInNewContext(code + '\n({officeTaskSource, handlers:{' + ipc + '}})', {
    app: {isPackaged: true}, runtime, smoke: false, process: {platform: process.platform},
    officeTasksEnabled: require(path.join(root, 'src/office-task-runtime.cjs')).enabled, accountStatus: () => login(account, 1),
    handRefusal: () => null, office: async () => ({}),
  });
  assert.equal(result.officeTaskSource, false);
  const codes = {};
  for (const name of names) {
    const args = name.startsWith('solio-') ? [{action: 'nudge'}] : ['contests', 'solio', 'scan', {}];
    const reply = await result.handlers['synk:' + name](...args);
    assert.equal(reply.ok, false);
    assert.equal(reply.code, 'NOT_AVAILABLE');
    codes[name] = reply.code;
  }
  return {officeTaskSource: result.officeTaskSource, codes};
}

// 실제 심사 요청 없이, 회사 서버의 응답 형식만 흉내 낸다.
async function importPlan(userData) {
  const plan = path.join(userData, 'sample.md');
  fs.writeFileSync(plan, '# 가상 사업계획서\n업종: 제조업\n상품: 원목 가구\n대상 고객: 소형 매장\n');
  const free = {limit: 3, used: 0, left: 3};
  const server = {
    status: async () => ({free, ready: true, maxChars: 50000}),
    start: async () => ({ticket: 'mock', free}),
    async turn(_ticket, _prompt, schema) {
      const {scores, notes} = schema.properties;
      if (scores) return {value: {scores: scores.items.properties.crit.enum.map(crit =>
        ({crit, score: 2, strong: false, why: '시험', para: 0, quote: ''})), line: '시험', reacts: []}};
      return {value: notes ? {notes: []} : {items: []}};
    },
    finish: async () => ({counted: false, free}),
  };
  const service = installed('solio-bizplan.cjs').createSolioBizplan({
    userData, current: () => account, server, pick: async () => [plan],
  });
  const placed = await service.act(account, 'pick');
  assert.equal(placed.ask, 'consent');
  const {pending} = await service.snapshot(account);
  const accepted = await service.act(account, 'consent', {dataSignature: pending.dataSignature});
  assert.equal(accepted.ok, true, accepted.code);
  const until = Date.now() + 25000;
  while ((await service.snapshot(account)).busy) {
    assert.ok(Date.now() < until, 'mock review timeout');
    await delay(20);
  }
  const canon = openCanon(userData, account, 1);
  const {expectedVersion, sessionStamp} = await canon.snapshot();
  const saved = await canon.importBizplan({mode: 'fill-empty', expectedVersion, sessionStamp});
  assert.equal(saved.ok, true, saved.code);
  assert.equal(saved.imported.source, 'oneclick');
}

function openCanon(userData, member, generation) {
  return installed('solio-canon.cjs').createSolioCanon({userData, getAuthState: () => login(member, generation)});
}

async function run(userData) {
  assert.equal(runtime.clientId, 'platform');
  const packageGate = await checkOffice(asar);
  const sourceGate = await checkOffice(desktop);
  await importPlan(userData);
  const reopened = openCanon(userData, account, 2);
  const snap = await reopened.snapshot();
  assert.equal(snap.ok, true);
  assert.equal(snap.canon.identity.industry, '제조업');
  assert.equal(snap.canon.essence.products, '원목 가구');
  // 여기부터는 시험이 계산 모듈을 직접 부른다. 설치판에 연결된 기능이 아니다.
  const {compareNotice} = require(path.join(desktop, 'src/solio-notice-compare.cjs'));
  const compare = ({canon}, text) => compareNotice({
    industry: canon.identity.industry, products: canon.essence.products,
  }, text);
  const example = '업종: 제조업\n상품: 원목 가구\n본점 소재지 확인\n제출서류: 신청서, 해당 시 증빙';
  const first = compare(snap, example);
  assert.deepEqual(first.comparisons.map(c => c.status), ['sameText', 'sameText']);
  assert.deepEqual(first.preparation.map(c => c.kind), ['condition', 'condition', 'source', 'documents']);
  // 기업마당 PBLN_000000000121516에서 업태와 첨부파일 이름만 발췌.
  const publicExcerpt = '※ 업태 :\u00a0\u00a0제조업 및 지식서비스산업\n2.제출서류.zip';
  const second = compare(await reopened.snapshot(), publicExcerpt);
  assert.deepEqual(second.comparisons, [{line: 1, field: 'industry', status: 'differentText'}]);
  assert.deepEqual(second.preparation.at(-1), {line: null, kind: 'documents'});
  assert.deepEqual(compare(await reopened.snapshot(), example), first);
  const changed = await reopened.save({canon: {identity: {industry: '소매업'}},
    expectedVersion: snap.expectedVersion, sessionStamp: snap.sessionStamp});
  assert.equal(changed.ok, true);
  const fresh = await openCanon(userData, account, 3).snapshot();
  assert.equal(fresh.expectedVersion, snap.expectedVersion + 1);
  const after = compare(fresh, example);
  assert.deepEqual(after.comparisons.map(c => c.status), ['differentText', 'sameText']);
  const other = await openCanon(userData, {synk_user_id: '22222222-2222-4222-8222-222222222222'}, 4).snapshot();
  assert.equal(other.ok, true);
  assert.equal(other.expectedVersion, 0);
  assert.equal(other.canon.identity.industry, '');
  assert.equal(other.canon.essence.products, '');
  assert.deepEqual(compare(other, example), {ok: false, code: 'NO_PLAN'});
  console.log(JSON.stringify({version: require(path.join(asar, 'package.json')).version,
    electron: process.versions.electron, mode: runtime.mode, packageGate, sourceGate,
    reloadedVersion: snap.expectedVersion, editedVersion: fresh.expectedVersion, otherVersion: other.expectedVersion,
    testOnly: {first, second, after: after.comparisons, other: compare(other, example)}}, null, 2));
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-notice-replay-'));
run(root).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  assert.match(path.basename(root), /^solio-notice-replay-[a-zA-Z0-9]{6}$/);
  fs.rmSync(root, {recursive: true, maxRetries: 3});
});
