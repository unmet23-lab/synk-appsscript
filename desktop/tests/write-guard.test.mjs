// 쓰기 확인(설계 5-1절): 지운 자리를 늦게 끝난 쓰기가 되살리지 않는지, 남의 칸과 자기 지우기는 막지 않는지 본다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const guard = require('../src/write-guard.cjs');
const {classifyPath} = require('../src/storage-roots.cjs');
const ME = 'member-aaaa-1111', OTHER = 'member-bbbb-2222';

function setup(t) {
  const home = nodeFs.realpathSync.native(nodeFs.mkdtempSync(path.join(os.tmpdir(), 'synk-guard-')));
  let live = {generation: 1, member: ME};
  guard.resetForTest();
  guard.configure({classifyPath: classifyPath(home), currentKey: () => live});
  t.after(() => { guard.resetForTest(); nodeFs.rmSync(home, {recursive: true, force: true}); });
  return {home, at: (...rest) => path.join(home, ...rest), login: next => { live = next; },
    start: (extra = {}) => guard.capture({key: {...live}, product: 'office', compartment: 'company', ...extra})};
}
const gate = () => { let open; const promise = new Promise(resolve => { open = resolve; }); return {promise, open}; };
/* node:fs/promises의 함수 하나를 잠깐 붙들어, 그 일이 늦게 끝나게 한다 */
function hold(t, name) {
  const original = nodeFs.promises[name], entered = gate(), release = gate();
  t.mock.method(nodeFs.promises, name, async (...args) => { entered.open(); await release.promise; return original.apply(nodeFs.promises, args); }, {times: 1});
  return {entered: entered.promise, release: release.open};
}
const wiped = scope => { const held = guard.beginWipe(scope); held.unlock(); return held; };

test('표를 걸기 전(단위시험)과 회원 자료 밖의 쓰기는 그대로 지나간다', async t => {
  const {home, at} = setup(t);
  await guard.fsp.mkdir(at('solio'), {recursive: true});
  guard.fs.writeFileSync(at('solio', 'pc-profile.json'), '{}');
  guard.resetForTest();
  const held = guard.beginWipe({member: ME});
  await guard.fsp.mkdir(at('Office', ME), {recursive: true});
  guard.fs.writeFileSync(at('Office', ME, 'tasks.json'), '{}');
  held.unlock();
  assert.equal(nodeFs.existsSync(path.join(home, 'Office', ME, 'tasks.json')), true);
});

test('지운 뒤 늦게 끝난 mkdir은 자기가 만든 빈 폴더를 거두고 멈춘다(taskDirectory 경로)', async t => {
  const {at, home, start} = setup(t);
  const {taskDirectory} = require('../src/office-task-runtime.cjs');
  const late = hold(t, 'mkdir');
  const pending = guard.run(start(), () => taskDirectory(home, ME, null));
  await late.entered;
  wiped({member: ME});
  late.release();
  await assert.rejects(pending, {code: 'DATA_DELETING'});
  assert.equal(nodeFs.existsSync(at('OfficeWork')), false, '부모 폴더까지 이 쓰기가 만든 것만 거둔다');
});

test('늦게 끝난 mkdir이 남의 폴더가 든 부모는 남긴다', async t => {
  const {at, start} = setup(t);
  nodeFs.mkdirSync(at('OfficeWork', OTHER), {recursive: true});
  const late = hold(t, 'mkdir');
  const pending = guard.run(start(), () => guard.fsp.mkdir(at('OfficeWork', ME), {recursive: true}));
  await late.entered;
  wiped({member: ME});
  late.release();
  await assert.rejects(pending, {code: 'DATA_DELETING'});
  assert.deepEqual(nodeFs.readdirSync(at('OfficeWork')), [OTHER]);
});

test('이름 바꾸기를 거절해도 쓰기 확인은 어떤 파일도 지우지 않는다. 임시 파일은 만든 쪽이 치운다', async t => {
  const {at, start} = setup(t), dir = at('OfficeWork', ME), old = path.join(dir, 'note.enc.pending'), mine = path.join(dir, '.a.tmp');
  nodeFs.mkdirSync(dir, {recursive: true}); nodeFs.writeFileSync(old, '앞선 글');
  await guard.run(start(), async () => {
    await guard.fsp.writeFile(mine, '쓰던 글'); wiped({member: ME});
    for (const from of [old, mine]) { await assert.rejects(guard.fsp.rename(from, path.join(dir, 'note.enc')), {code: 'DATA_DELETING'}); assert.throws(() => guard.fs.renameSync(from, path.join(dir, 'note.enc')), {code: 'DATA_DELETING'}); }
  });
  assert.deepEqual(nodeFs.readdirSync(dir).sort(), ['.a.tmp', 'note.enc.pending']);
});

test('지우는 동안 시작한 일은 잠금이 풀린 뒤에도 그 자리에 쓰지 못한다. 다른 칸과 그 뒤에 시작한 일은 쓴다', async t => {
  const {at, start} = setup(t), file = at('OfficeWork', ME, 'x.json'), other = at('SolioChief', 'm-' + require('node:crypto').createHash('sha256').update(ME).digest('hex').slice(0, 16), 'personal', 'x.json');
  const held = guard.beginWipe({member: ME, compartment: 'company'}), during = start();
  held.unlock();
  const put = target => { guard.fs.mkdirSync(path.dirname(target), {recursive: true}); guard.fs.writeFileSync(target, '{}'); };
  guard.run(during, () => { assert.throws(() => put(file), {code: 'DATA_DELETING'}); put(other); });
  assert.equal(nodeFs.existsSync(path.dirname(file)), false);
  guard.run(held.context, () => assert.throws(() => put(file), {code: 'DATA_DELETING'}));
  guard.run(start(), () => put(file)); assert.equal(nodeFs.existsSync(file), true);
});

test('지우기를 부른 호출은 자기 삭제에만 걸리지 않고, 그 앞뒤의 다른 삭제에는 걸린다', t => {
  const {start} = setup(t), target = {member: ME, compartment: 'company', product: 'office'};
  const caller = start(), held = guard.beginWipe({member: ME}); held.unlock(); assert.equal(guard.stale(target, caller), true);
  held.settle(caller); assert.equal(guard.stale(target, caller), false);
  wiped({member: ME, compartment: 'personal'}); assert.equal(guard.stale(target, caller), false);
  wiped({member: ME, compartment: 'company'}); assert.equal(guard.stale(target, caller), true);
});

test('콜백 쓰기가 인자 검사에서 바로 던져도 진행 중 쓰기로 남지 않는다', async t => {
  const {at, start} = setup(t), dir = at('OfficeWork', ME); nodeFs.mkdirSync(dir, {recursive: true});
  guard.run(start(), () => assert.throws(() => guard.fs.writeFile(path.join(dir, 'x.json'), {}, () => {}), {code: 'ERR_INVALID_ARG_TYPE'}));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await guard.quiesce({member: ME, compartment: null, product: null}, 50)).writes, 0);
});

test('회원이 비어 있을 때 시작한 일은 같은 세대에서 로그인이 정착해도 그 회원의 자리에 쓰지 못한다', () => {
  const target = {owns: id => id === ME, compartment: null, product: 'office', keyed: true};
  guard.resetForTest(); let key = {generation: 7, member: null}; guard.configure({classifyPath: null, currentKey: () => key});
  const context = guard.capture({key}); assert.equal(guard.refusal(target, context), null);
  key = {generation: 7, member: ME}; assert.equal(guard.refusal(target, context), 'AUTH_CHANGED');
  guard.resetForTest();
});

test('잠금이 풀린 뒤에야 끝난 원자 쓰기는 이름 바꾸기에서 멈추고, 지우기가 폴더째 치운 자리에 남는 것이 없다', async t => {
  const {at, start} = setup(t);
  const dir = at('Solio', 'Office', ME, 'features', 'bizplan', 'oneclick'), temp = path.join(dir, '.list.json.1.tmp');
  await guard.run(start(), async () => {
    await guard.fsp.mkdir(dir, {recursive: true});
    await guard.fsp.writeFile(temp, '{}');
    const held = guard.beginWipe({member: ME}); nodeFs.rmSync(at('Solio', 'Office', ME), {recursive: true}); held.unlock();
    for (const move of [() => guard.fsp.rename(temp, path.join(dir, 'list.json')), async () => guard.fs.renameSync(temp, path.join(dir, 'list.json'))]) await assert.rejects(move(), {code: 'DATA_DELETING'});
  });
  assert.equal(nodeFs.existsSync(dir), false);
  // 삭제 뒤에 시작한 일은 다시 쓸 수 있다
  await guard.run(start(), async () => { await guard.fsp.mkdir(dir, {recursive: true}); await guard.fsp.writeFile(path.join(dir, 'list.json'), '[]'); });
  assert.equal(nodeFs.readFileSync(path.join(dir, 'list.json'), 'utf8'), '[]');
});

test('지우는 중에는 새 쓰기를 받지 않고, 다른 칸과 다른 회원과 다른 제품은 계속 쓴다', async t => {
  const {at, start} = setup(t);
  const held = guard.beginWipe({member: ME, compartment: 'company'});
  const write = async (...rest) => { await guard.fsp.mkdir(path.dirname(at(...rest)), {recursive: true}); await guard.fsp.writeFile(at(...rest), 'x'); };
  await guard.run(start(), async () => {
    await assert.rejects(write('Office', ME, 'tasks.json'), {code: 'DATA_DELETING'});
    await assert.rejects(write('Office', ME, 'pick', 'company', 'self', 'matches.json'), {code: 'DATA_DELETING'});
    await write('Office', ME, 'pick', 'personal', 'self', 'matches.json');
    await write('Office', OTHER, 'tasks.json');
  });
  held.unlock();
  const own = guard.beginWipe({member: ME, product: 'chief'});
  await guard.run(start(), () => write('Office', ME, 'office.json'));
  own.unlock();
  assert.deepEqual(nodeFs.readdirSync(at('Office', ME)).sort(), ['office.json', 'pick']);
});

test('칸 폴더 밖의 회원 공용 자리는 한 칸을 지울 때 걸리지 않고, 회원을 통째로 지울 때 걸린다', async t => {
  const {at} = setup(t), {memberHashOf} = require('../src/solio-chief-store.cjs'), shared = at('SolioChief', 'm-' + memberHashOf(ME), 'wipe.json');
  const one = guard.beginWipe({member: ME, compartment: 'personal'});
  assert.equal(guard.check(shared).compartment, guard.NO_COMPARTMENT);
  one.unlock(); guard.beginWipe({member: ME});
  assert.throws(() => guard.check(shared), {code: 'DATA_DELETING'});
});

test('콜백 쓰기, 쓰기 흐름, mkdtempSync도 같은 확인을 지난다', async t => {
  const {at} = setup(t), dir = at('OfficeWork', ME); nodeFs.mkdirSync(dir, {recursive: true}); nodeFs.writeFileSync(path.join(dir, 'a'), 'a');
  const file = name => path.join(dir, name), cb = (name, ...args) => new Promise((ok, no) => guard.fs[name](...args, (error, out) => (error ? no(error) : ok(out))));
  await cb('writeFile', file('b'), 'b'); await cb('mkdir', path.join(dir, 'x', 'y'), {recursive: true}); await cb('rename', file('b'), file('c'));
  assert.equal(nodeFs.readFileSync(file('c'), 'utf8'), 'b'); assert.equal(nodeFs.existsSync(path.join(dir, 'x', 'y')), true);
  const stream = guard.fs.createWriteStream(file('s')), busy = await guard.quiesce({member: ME}, 30); assert.equal(busy.writes, 1, '열린 흐름도 진행 중 쓰기다');
  await new Promise(resolve => { stream.once('close', resolve); stream.end('s'); });
  assert.equal((await guard.quiesce({member: ME}, 30)).writes, 0);
  guard.beginWipe({member: ME});
  for (const [name, ...args] of [['writeFile', file('d'), 'd'], ['appendFile', file('a'), 'd'], ['mkdir', file('d')], ['mkdtemp', file('t-')], ['open', file('d'), 'w'], ['rename', file('a'), file('d')], ['copyFile', file('a'), file('d')], ['link', file('a'), file('d')]]) await assert.rejects(cb(name, ...args), {code: 'DATA_DELETING'}, name);
  assert.throws(() => guard.fs.createWriteStream(file('d')), {code: 'DATA_DELETING'}); assert.throws(() => guard.fs.mkdtempSync(file('t-')), {code: 'DATA_DELETING'});
  assert.deepEqual(nodeFs.readdirSync(dir).sort(), ['a', 'c', 's', 'x']);
  const fd = await cb('open', file('a'), 'r'); nodeFs.closeSync(fd);
});

test('자기 지우기는 자기가 올린 값으로 돌아 스스로 막히지 않는다', async t => {
  const {at, start} = setup(t);
  const {memberHashOf} = require('../src/solio-chief-store.cjs'), dir = at('SolioChief', 'm-' + memberHashOf(ME));
  await guard.run(start({product: 'chief', compartment: 'personal'}), async () => {
    const held = guard.beginWipe({member: ME, product: 'chief'});
    await guard.run(held.context, async () => { await guard.fsp.mkdir(dir, {recursive: true}); await guard.fsp.writeFile(path.join(dir, 'wipe.json'), '{}'); });
    assert.equal(guard.stale({member: ME, compartment: 'personal', product: 'chief'}, held.context), false);
    held.unlock();
    assert.equal(guard.stale({member: ME, compartment: 'personal', product: 'chief'}, held.context), true, '잠금이 풀린 뒤에 남은 삭제 명령은 옛 일이다');
    assert.equal(guard.stale({member: ME, compartment: 'personal', product: 'chief'}), true, '그 전에 시작한 호출은 걸린다');
  });
});

test('계정 열쇠: 로그인이 바뀌면 멈추되, 마무리를 적는 자리는 지금처럼 쓴다', async t => {
  const {at, start, login} = setup(t);
  const context = start();
  login({generation: 2, member: OTHER});
  await guard.run(context, async () => {
    await assert.rejects(guard.fsp.mkdir(at('OfficeWork', ME), {recursive: true}), {code: 'AUTH_CHANGED'});
    await guard.fsp.mkdir(at('Office', ME), {recursive: true});
    await guard.fsp.writeFile(at('Office', ME, 'tasks.json'), '{}');
    // 마무리 자리도 지운 뒤에는 쓰지 못한다
    wiped({member: ME});
    await assert.rejects(guard.fsp.writeFile(at('Office', ME, 'tasks.json'), '{}'), {code: 'DATA_DELETING'});
  });
  assert.equal(nodeFs.existsSync(at('OfficeWork')), false);
});

test('맥락: 되풀이 실행은 실행마다 새 세대를 잡는다', async t => {
  const {at, start} = setup(t);
  const file = at('Office', ME, 'tasks.json');
  nodeFs.mkdirSync(path.dirname(file), {recursive: true});
  await guard.run(start(), async () => {
    const line = work => guard.tick({member: ME, product: 'office', compartment: 'company'}, work);
    wiped({member: ME});
    await assert.rejects(guard.fsp.writeFile(file, '1'), {code: 'DATA_DELETING'});
    await line(() => guard.fsp.writeFile(file, '2'));
    assert.equal(guard.outside(() => guard.current()), null);
  });
  assert.equal(nodeFs.readFileSync(file, 'utf8'), '2');
});

test('삭제 차례는 열어 둔 파일과 진행 중 쓰기의 끝을 기다리고, 상한을 넘긴 쓰기는 기다리지 않는다', async t => {
  const {at, start} = setup(t);
  nodeFs.mkdirSync(at('Office', ME), {recursive: true});
  const handle = await guard.run(start(), () => guard.fsp.open(at('Office', ME, '.x.tmp'), 'wx'));
  let closed = false;
  const held = guard.beginWipe({member: ME});
  setTimeout(() => { closed = true; void handle.close(); }, 60);
  assert.deepEqual(await guard.quiesce(held.scope, 2000), {writes: 0, processes: 0});
  assert.equal(closed, true);
  held.unlock();
  const late = hold(t, 'writeFile'), pending = guard.run(start(), () => guard.fsp.writeFile(at('Office', ME, 'slow.tmp'), 'x'));
  await late.entered;
  assert.equal((await guard.quiesce({member: ME}, 50)).writes, 1);
  late.release(); await pending;
});

test('자식 프로세스: 그 범위의 것만 기다리고 상한을 넘기면 끝낸다', async t => {
  const {start} = setup(t);
  const child = () => Object.assign(new EventEmitter(), {exitCode: null, signalCode: null, killed: 0, kill() { this.killed++; this.signalCode = 'SIGTERM'; queueMicrotask(() => this.emit('close')); }});
  const mine = child(), other = child(), quick = child();
  let tree = 0;
  guard.run(start(), () => { guard.trackProcess(mine, null, c => { tree++; c.kill(); }); guard.trackProcess(quick); });
  guard.run(start({key: {generation: 1, member: OTHER}}), () => guard.trackProcess(other));
  setTimeout(() => { quick.exitCode = 0; quick.emit('close'); }, 10);
  assert.deepEqual(await guard.quiesce({member: ME}, 60), {writes: 0, processes: 0});
  assert.deepEqual([mine.killed, tree, quick.killed, other.killed], [1, 1, 0, 0]);
});

test('자식 프로세스: 지운 범위의 옛 일이 뒤늦게 띄운 것은 바로 끝내고, 지운 뒤의 새 일은 그대로 둔다', async t => {
  const {start} = setup(t);
  const child = () => Object.assign(new EventEmitter(), {exitCode: null, signalCode: null, killed: 0, kill() { this.killed++; this.signalCode = 'SIGTERM'; queueMicrotask(() => this.emit('close')); }});
  const old = start(), held = guard.beginWipe({member: ME}), late = child(), after = child(), fresh = child();
  guard.run(old, () => guard.trackProcess(late));
  held.unlock();
  guard.run(old, () => guard.trackProcess(after));
  guard.run(start(), () => guard.trackProcess(fresh));
  assert.deepEqual([late.killed, after.killed, fresh.killed], [1, 1, 0]);
});
