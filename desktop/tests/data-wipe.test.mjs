// 삭제 차례(설계 5-1절): 범위대로 지우는지, 한 곳이 막혀도 나머지가 끝까지 도는지, 이름만 바꾸고 꺼진 것을 다음에 켤 때 지우는지 본다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const guard = require('../src/write-guard.cjs');
const {classifyPath} = require('../src/storage-roots.cjs');
const {createDataWipe} = require('../src/data-wipe.cjs');
const ME = 'member-aaaa-1111', OTHER = 'member-bbbb-2222', SEEDS = {configFingerprint: 'fp', chatgptClientId: 'client-1'};
const sha = value => createHash('sha256').update(value).digest('hex'), subject = id => sha('synk-solio-member:' + id).slice(0, 32);
const motifSubject = require('../src/solio-motif-desktop.cjs').subjectHashOf;

function setup(t, options = {}) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wipe-'))), tmp = path.join(home, '..', path.basename(home) + '-tmp');
  fs.mkdirSync(tmp);
  guard.resetForTest();
  guard.configure({classifyPath: classifyPath(home, SEEDS), currentKey: () => ({generation: 1, member: ME})});
  t.after(() => { guard.resetForTest(); for (const dir of [home, tmp]) fs.rmSync(dir, {recursive: true, force: true}); });
  const log = [], at = (...rest) => path.join(home, ...rest);
  const put = (rest, body = 'x') => { const file = at(...rest.split('/')); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, body); return file; };
  const wipe = createDataWipe({userData: home, seeds: SEEDS, decrypt: bytes => bytes.toString('utf8'), tmpdir: () => tmp, timing: {quiesce: 200, service: 200, reload: 200, retries: 2, retryMs: 5}, ...options,
    hooks: {invalidate: scope => { log.push(['invalidate', scope]); }, reload: () => { log.push(['reload']); }, reloaded: async () => { log.push(['reloaded', guard.deleting({member: ME, compartment: null, product: null})]); },
      blockProduct: product => { log.push(['block', product]); }, notify: result => { log.push(['notify', result]); }, confirm: async () => true, ...options.hooks}});
  return {home, at, put, wipe, log, tmp, has: rest => fs.existsSync(at(...rest.split('/')))};
}
/* 두 회원의 자료를 모든 뿌리에 한 벌씩 둔다 */
function fill(put) {
  const lists = {}, tokens = {};
  for (const id of [ME, OTHER]) {
    const short = 'm-' + sha(id).slice(0, 16), m = 'm-' + sha(id), s = subject(id), mo = motifSubject(id);
    lists[id] = {
      personal: [`SolioChief/${short}/personal/index.json`, `Office/${id}/pick/personal/self/matches.json`, `Office/${id}/runs/personal/r1/out.txt`, `motif/${mo}/personal/meta.json`, `Egress/${short}/personal/consent.json`],
      company: [`SolioChief/${short}/company/index.json`, `SolioShortform/${short}/company/store/a.json`, `Office/${id}/pick/company/self/matches.json`, `Office/${id}/runs/company/r1/out.txt`, `motif/${mo}/company/meta.json`, `Egress/${short}/company/consent.json`,
        `Office/${id}/tasks.json`, `Office/${id}/answers/a.json`, `Office/${id}/features/oss/dept/list.json`, `OfficeWork/${id}/note.md`, `Solio/Office/${id}/features/bizplan/oneclick/list.json`, `OfficeMail/${id}/connections.enc`, `OfficeAutoReplyMail/${id}/send-grants.enc`,
        `OfficeHandoff/${m}/chain-1/state-0000000000000001.json`, `OfficeIdeaThinking/${m}/s-1/snapshot.json`, `SolioDesign/${s}/meta.json`, `SolioCanon/${s}/canon.json`, `OfficeTaskRuns/claude-${sha(id).slice(0, 16)}-aB3dE9/request.txt`],
      rest: [`BillingAssistant/${sha(id)}/billing.sqlite`, `BillingAssistant/${sha(id)}/Revenue/revenue.sqlite`, `BillingAssistant/${sha(id)}/Revenue/입력/자료.csv`, `Estimate/${sha(id)}/work.sqlite`, `Solio/Mentor/${sha(id)}/requests.json`, `SolioPrefs/${m}.json`, `SolioPrefs/.${m}.json.1.tmp`, `SolioWorkflowConfig/${m}.json`, `SolioSiteProbe/${m}.json`,
        `ChatGPTConnection/${sha(JSON.stringify([id, 'https://auth.openai.com', 'client-1']))}.enc`, `DraftRecovery/${sha('fp\0' + id)}.enc`, `CareNotifications/${sha('fp\0' + id)}.enc`],
    };
    Object.values(lists[id]).flat().forEach(rest => put(rest, JSON.stringify({owner: id})));
    for (const [root, of] of [['motif', mo], ['SolioDesign', s]]) (tokens[root] ??= []).push({token_id: id + '-p', subject_hash: of, compartment_id: 'personal'}, {token_id: id + '-c', subject_hash: of, compartment_id: 'company'});
  }
  for (const root of ['motif', 'SolioDesign']) put(root + '/tokens.json', JSON.stringify({v: 1, tokens: tokens[root]}));
  const pc = ['solio/pc-profile.json', 'AiSubscriptions/board.json', 'Teacher/t.enc', 'Session/x', 'desktop-preferences.json', 'auth-session.enc'];
  pc.forEach(rest => put(rest));
  return {...lists, pc};
}
const left = (has, names) => names.filter(has), ids = file => JSON.parse(fs.readFileSync(file, 'utf8')).tokens.map(t => t.token_id);

test('회원 삭제: 그 회원의 몫을 모두 지우고 다른 회원과 이 PC의 자료는 남긴다', async t => {
  const {put, wipe, has, log, at, tmp} = setup(t), data = fill(put);
  put('OfficeFeatureRun/stray.txt'); put('DraftRecovery/' + sha('old-fp\0' + ME) + '.enc', JSON.stringify({owner: ME}));
  fs.mkdirSync(path.join(tmp, 'solio-mail-plan-abc'));
  const result = await wipe.member(ME);
  assert.deepEqual(result.failed, []);
  assert.equal(result.ok, true);
  assert.deepEqual(left(has, Object.values(data[ME]).flat()), []);
  assert.equal(has('DraftRecovery/' + sha('old-fp\0' + ME) + '.enc'), false, '서버 설정이 바뀌기 전의 파일도 글 안의 owner로 가린다');
  assert.equal(has('OfficeFeatureRun/stray.txt'), false);
  const kept = [...Object.values(data[OTHER]).flat(), ...data.pc];
  assert.deepEqual(left(has, kept), kept);
  assert.deepEqual(ids(at('motif', 'tokens.json')), [OTHER + '-p', OTHER + '-c']);
  assert.deepEqual(ids(at('SolioDesign', 'tokens.json')), [OTHER + '-p', OTHER + '-c']);
  assert.deepEqual(result.leftovers, {dir: tmp, prefix: 'solio-mail-plan-', count: 1}, '누구의 것인지 모르는 폴더의 이름은 싣지 않는다');
  assert.deepEqual(log.map(row => row[0]), ['invalidate', 'reload', 'reloaded', 'notify']);
  assert.equal(log[2][1], true, '새 창이 뜰 때까지 잠금을 쥔다');
  assert.equal(guard.deleting({member: ME, compartment: null, product: null}), false);
});

test('칸 삭제: company는 사무실 자료까지, personal은 그 칸만 지운다', async t => {
  const one = setup(t), data = fill(one.put);
  const result = await one.wipe.compartment(ME, 'company');
  assert.deepEqual(result.failed, []);
  assert.deepEqual(left(one.has, data[ME].company), []);
  const kept = [...data[ME].personal, ...data[ME].rest, ...Object.values(data[OTHER]).flat()];
  assert.deepEqual(left(one.has, kept), kept);
  assert.deepEqual(ids(one.at('motif', 'tokens.json')), [ME + '-p', OTHER + '-p', OTHER + '-c']);
  const next = await one.wipe.compartment(ME, 'personal');
  assert.deepEqual(next.failed, []);
  assert.deepEqual(left(one.has, data[ME].personal), []);
  assert.deepEqual(left(one.has, data[ME].rest), data[ME].rest);
  assert.equal(next.leftovers, null);
});

test('늦게 끝난 쓰기는 지운 폴더를 되살리지 않는다', async t => {
  const {wipe, put, has, at} = setup(t);
  put(`Office/${ME}/tasks.json`);
  const context = guard.capture({key: {generation: 1, member: ME}, product: 'office', compartment: 'company'});
  assert.equal((await wipe.compartment(ME, 'company')).ok, true);
  await guard.run(context, async () => {
    await assert.rejects(guard.fsp.mkdir(at('Office', ME, 'answers'), {recursive: true}), {code: 'DATA_DELETING'});
    await assert.rejects(guard.fsp.mkdtemp(at('OfficeTaskRuns', 'claude-' + sha(ME).slice(0, 16) + '-')), {code: 'DATA_DELETING'});
  });
  assert.deepEqual(fs.existsSync(at('Office', ME)) ? fs.readdirSync(at('Office', ME)) : [], []);
  assert.equal(has(`Office/${ME}/answers`), false);
});

test('한 서비스가 실패하거나 끝나지 않아도 그 서비스만 막고 저장된 것은 모두 지운다', async t => {
  const seen = [];
  const services = () => [
    {product: 'office', compartments: ['company'], wipeVolatile: scope => { seen.push(['office', scope]); }, wipeStored: () => { throw Object.assign(new Error('x'), {code: 'STORED'}); }},
    {product: 'motif', compartments: ['personal', 'company'], wipeVolatile: () => { throw new Error('boom'); }},
    {product: 'idea', compartments: ['company'], wipeVolatile: () => new Promise(() => {})},
    {product: 'billing', compartments: ['-'], wipeVolatile: () => { seen.push(['billing']); }}];
  const {put, wipe, has, log} = setup(t, {services}), data = fill(put);
  const result = await wipe.compartment(ME, 'company');
  assert.deepEqual(left(has, data[ME].company), []);
  assert.deepEqual(result.blocked, ['motif', 'idea']);
  assert.deepEqual(result.failed.map(row => [row.product, row.code]), [['motif', 'FAILED'], ['idea', 'TIMEOUT'], ['office', 'STORED']]);
  assert.equal(result.ok, false); assert.equal(result.code, 'WIPE_INCOMPLETE');
  assert.deepEqual(log.filter(row => row[0] === 'block').map(row => row[1]), ['motif', 'idea']);
  assert.deepEqual(seen, [['office', {member: ME, compartment: 'company', product: null}]], '칸 구분 밖의 서비스는 칸 삭제에 부르지 않는다');
});

test('비우면서 뒤늦게 적는 「멈춤」은 지운 자리를 되살리지 않는다', async t => {
  let file, late;
  const services = () => [{product: 'office', compartments: ['company'], wipeVolatile: () => {
    // 일감의 schedulePark처럼, 기다리지 않고 뒤에서 적는 서비스
    late = new Promise(resolve => setTimeout(resolve, 400)).then(async () => { await guard.fsp.mkdir(path.dirname(file), {recursive: true}); await guard.fsp.writeFile(file, '[]'); });
    late.catch(() => {});
  }}];
  const {at, put, wipe, has} = setup(t, {services});
  file = at('Office', ME, 'tasks.json'); put(`Office/${ME}/tasks.json`);
  assert.equal((await wipe.compartment(ME, 'company')).ok, true);
  await assert.rejects(late, {code: 'DATA_DELETING'});
  assert.equal(has(`Office/${ME}/tasks.json`), false);
});

test('이름을 바꾸지 못한 것은 그대로 두고 알리며, 다른 것은 지운다', async t => {
  const promises = require('node:fs/promises');
  let tries = 0;
  const io = {...promises, rename: async (from, to) => { if (from.endsWith('tasks.json')) { tries++; throw Object.assign(new Error('busy'), {code: 'EBUSY'}); } return promises.rename(from, to); }};
  const {put, wipe, has} = setup(t, {io}), data = fill(put);
  const result = await wipe.compartment(ME, 'company');
  assert.equal(tries, 2);
  assert.deepEqual(result.failed, [{path: path.join('Office', ME, 'tasks.json'), code: 'EBUSY'}]);
  assert.deepEqual(left(has, data[ME].company), [`Office/${ME}/tasks.json`]);
});

test('이름만 바꾸고 앱이 꺼졌으면 다음에 켤 때 지우고, 그사이 새로 만든 자료는 남긴다', async t => {
  const promises = require('node:fs/promises');
  const io = {...promises, rm: async (file, options) => { if (path.basename(file).startsWith('.deleting-')) throw Object.assign(new Error('off'), {code: 'EIO'}); return promises.rm(file, options); }};
  const first = setup(t, {io}), data = fill(first.put);
  const result = await first.wipe.member(ME);
  assert.ok(result.later > 10);
  assert.deepEqual(left(first.has, Object.values(data[ME]).flat()), []);
  first.put(`Office/${ME}/tasks.json`, 'new'); first.put(`Office/${ME}/pick/.deleting-9-${'a'.repeat(12)}/x`); first.put(`motif/${motifSubject(ME)}/.deleting-9-${'b'.repeat(12)}/x`); const own = ['Office/.deleting-backup/x', `Office/${OTHER}/.deleting-9-aa/x`]; own.forEach(rest => first.put(rest));
  const swept = await createDataWipe({userData: first.home}).sweep();
  assert.deepEqual(swept.failed, []);
  const names = fs.readdirSync(first.home, {recursive: true}).map(String);
  assert.deepEqual(names.filter(name => /^\.deleting-\d+-[0-9a-f]{12}$/.test(path.basename(name))), []);
  assert.deepEqual(left(first.has, own), own, '우리가 짓는 이름이 아니면 지우지 않는다');
  assert.equal(fs.readFileSync(first.at('Office', ME, 'tasks.json'), 'utf8'), 'new');
  assert.deepEqual(left(first.has, data[OTHER].company), data[OTHER].company);
});

test('제품의 자기 지우기: 새로고침 없이 그 제품만 잠그고, 부른 호출이 자기 삭제를 실패로 보지 않는다', async t => {
  const {wipe, put, log, has, at} = setup(t);
  const dir = `SolioChief/m-${sha(ME).slice(0, 16)}`;
  put(dir + '/personal/index.json'); put(`Office/${ME}/tasks.json`);
  const context = guard.capture({key: {generation: 1, member: ME}, channel: 'synk:solio-chief-wipe', product: 'chief', compartment: 'personal'});
  const other = guard.capture({key: {generation: 1, member: ME}, product: 'chief', compartment: 'personal'}), target = {member: ME, compartment: 'personal', product: 'chief'};
  await guard.run(context, async () => {
    const answer = await wipe.product({member: ME, compartment: 'personal', product: 'chief'}, async () => {
      assert.equal(guard.deleting(target), true);
      assert.equal(guard.deleting({member: ME, compartment: 'company', product: 'office'}), false);
      await guard.fsp.writeFile(at(...dir.split('/'), 'wipe.json'), '{}');
      fs.rmSync(at(...dir.split('/'), 'personal'), {recursive: true});
      return {ok: true, wiped: true};
    });
    assert.deepEqual(answer, {ok: true, wiped: true});
    assert.equal(guard.refusal(target), null);
  });
  assert.equal(guard.refusal(target, other), 'DATA_DELETING', '지우기 전에 시작한 다른 호출은 걸린다');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(log.map(row => row[0]), ['invalidate', 'notify']);
  assert.equal(has(dir + '/wipe.json') && has(`Office/${ME}/tasks.json`), true);
  await assert.rejects(wipe.product({member: ME, product: 'chief'}, async () => { throw Object.assign(new Error('x'), {code: 'STORAGE'}); }), {code: 'STORAGE'});
  assert.equal(guard.deleting(target), false);
});

test('사람이 그만두면 아무것도 하지 않고, 지우는 중의 두 번째 삭제는 받지 않는다', async t => {
  const no = setup(t, {hooks: {confirm: async (kind, scope) => { assert.deepEqual([kind, scope.compartment], ['compartment', 'company']); return false; }}}), data = fill(no.put);
  assert.deepEqual(await no.wipe.compartment(ME, 'company'), {ok: false, code: 'CANCELLED'});
  assert.deepEqual(left(no.has, data[ME].company), data[ME].company);
  await assert.rejects(no.wipe.member('../x'), {code: 'VALUE'});
  await assert.rejects(no.wipe.compartment(ME, 'client'), {code: 'VALUE'});
  const held = guard.beginWipe({member: ME});
  assert.deepEqual(await no.wipe.product({member: ME, product: 'chief'}, async () => ({ok: true})), {ok: false, code: 'DATA_DELETING'});
  held.unlock();
});

test('정션으로 밖을 가리키는 뿌리는 건드리지 않는다', async t => {
  const {home, tmp, wipe} = setup(t);
  const outside = path.join(tmp, 'real'); fs.mkdirSync(path.join(outside, ME), {recursive: true}); fs.writeFileSync(path.join(outside, ME, 'note.md'), 'keep');
  fs.symlinkSync(outside, path.join(home, 'OfficeWork'), 'junction');
  const result = await wipe.member(ME);
  assert.deepEqual(result.failed, [{path: path.join('OfficeWork', ME), code: 'LINKED'}]);
  assert.equal(fs.existsSync(path.join(outside, ME, 'note.md')), true);
});

test('storedOnly는 서비스와 창 없이 저장된 것만 지운다', async t => {
  const {wipe, put, has, log} = setup(t), data = fill(put);
  const result = await wipe.storedOnly({member: ME, compartment: 'company', product: 'shortform'});
  assert.equal(result.ok, true); assert.equal(result.removed, 1);
  assert.equal(has(data[ME].company[1]), false);
  assert.equal(has(data[ME].company[0]), true);
  assert.deepEqual(log, []);
  const held = guard.beginWipe({member: ME, compartment: 'company'});
  assert.equal((await wipe.storedOnly({member: ME, compartment: 'company'})).code, 'DATA_DELETING', '지우는 중이면 겹쳐 지우지 않는다');
  held.unlock();
});

test('제품이 손대지 않고 거절한 지우기는 실패로 적지 않고 결과 창도 띄우지 않는다', async t => {
  const {wipe, log} = setup(t);
  assert.equal((await wipe.product({member: ME, product: 'chief'}, async () => ({ok: false, code: 'CHIEF_CONFIRM_TOKEN_INVALID'}))).code, 'CHIEF_CONFIRM_TOKEN_INVALID');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(log.map(row => row[0]), ['invalidate']);
});

test('누구의 것인지 모르는 파일과 옛 실행 폴더는 지우지 않고 알린다', async t => {
  const one = setup(t, {decrypt: bytes => { const text = bytes.toString('utf8'); if (text === '깨짐') throw Error('열 수 없음'); return text; }});
  const files = ['DraftRecovery/' + sha('old' + OTHER) + '.enc', 'CareNotifications/' + sha('x') + '.enc', 'OfficeTaskRuns/claude-Ab12Cd/request.txt'];
  one.put(files[0], JSON.stringify({owner: OTHER})); one.put(files[1], '깨짐'); one.put(files[2]);
  const result = await one.wipe.member(ME);
  assert.deepEqual(left(one.has, files), files);
  assert.equal(result.ok, false);
  assert.deepEqual(result.failed, [{path: 'CareNotifications', code: 'OWNER_UNKNOWN'}, {path: 'OfficeTaskRuns', code: 'OWNER_UNKNOWN'}], '다른 회원의 것으로 확인한 파일은 알리지 않는다');
});

test('앱 밖에 남긴 파일의 자리를 끝내 읽지 못해도, 다음번에 사람이 고르면 지운다. 시간 상한에 걸린 것도 먼저 남긴다', async t => {
  let answer = true; const services = () => [{product: 'shortform', compartments: ['company'], notices: true, timeoutMs: 20, wipeVolatile: () => new Promise(() => {}), wipeStored: async () => ({preserved: []})}];
  const one = setup(t, {services, hooks: {confirm: async () => answer}}), data = fill(one.put), kept = data[ME].company.filter(rest => rest.startsWith('SolioShortform/'));
  const first = await one.wipe.compartment(ME, 'company');
  assert.deepEqual(first.failed, [{product: 'shortform', code: 'NOTICES_UNREAD'}]); assert.deepEqual(left(one.has, data[ME].company), kept);
  answer = 'force'; const next = await one.wipe.compartment(ME, 'company');
  assert.deepEqual(next.unreadable, ['shortform']); assert.deepEqual(next.blocked, ['shortform'], '늦게 끝날 비우기가 남았으니 앱을 다시 켤 때까지 닫아 둔다'); assert.deepEqual(left(one.has, kept), []);
});

test('앱 밖에 남긴 파일의 자리를 다 옮겨 적지 못한 서비스는 저장된 기록을 남겨 다시 지울 수 있게 한다', async t => {
  let ready = false;
  const one = setup(t, {services: () => [{product: 'shortform', compartments: ['company'], notices: true, wipeVolatile: async () => { if (!ready) throw Object.assign(Error('NOTICES_UNREAD'), {code: 'NOTICES_UNREAD'}); }}]}), data = fill(one.put);
  const kept = data[ME].company.filter(rest => rest.startsWith('SolioShortform/'));
  const result = await one.wipe.compartment(ME, 'company');
  assert.deepEqual(result.failed, [{product: 'shortform', code: 'NOTICES_UNREAD'}]); assert.deepEqual(result.blocked, []);
  assert.deepEqual(left(one.has, data[ME].company), kept);
  ready = true;
  assert.equal((await one.wipe.compartment(ME, 'company')).ok, true); assert.deepEqual(left(one.has, kept), []);
});
