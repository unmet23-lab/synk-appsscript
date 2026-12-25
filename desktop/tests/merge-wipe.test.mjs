// 「이 PC의 내 자료 지우기」의 본체 쪽(솔리오 통합 합류 설계 5-1절 「삭제 입구」, 6-4절 0단계 줄). 실제 삭제 차례(data-wipe.cjs)를 임시 폴더에서 돌리고 창만 가짜로 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const guard = require('../src/write-guard.cjs');
const {classifyPath, ROOTS} = require('../src/storage-roots.cjs');
const {createDesktopDataWipe, confirmText, resultText, NAMES} = require('../src/data-wipe-desktop.cjs');
const main = fs.readFileSync(new URL('../src/main.cjs', import.meta.url), 'utf8');
const A = 'member-aaaa-1111', B = 'member-bbbb-2222', short = id => 'm-' + crypto.createHash('sha256').update(id).digest('hex').slice(0, 16);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function bench(t, {answer = 1, services = () => [], load = true} = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-merge-wipe-'));
  t.after(() => { guard.resetForTest(); fs.rmSync(userData, {recursive: true, force: true}); });
  let key = {generation: 1, member: A};
  const log = [], boxes = [];
  let announce = null, held = null, shown = true;
  const contents = Object.assign(new EventEmitter(), {forcefullyCrashRenderer() { log.push('crash'); setTimeout(() => contents.emit('render-process-gone'), 5); }, reload() { log.push('reload'); if (load) { contents.emit('did-finish-load'); setTimeout(() => { log.push('loaded'); contents.emit('did-navigate'); contents.emit('did-finish-load'); }, 20); } }});
  const window = {isDestroyed: () => false, webContents: contents};
  guard.configure({classifyPath: classifyPath(userData, {configFingerprint: 'f'}), currentKey: () => key});
  const wipe = createDesktopDataWipe({userData, getWindow: () => window, readKey: () => key, sameKey: (a, b) => a.generation === b.generation && a.member === b.member, services, seeds: {configFingerprint: 'f'}, loadMs: 60, crashMs: 60, settled: () => shown, onAccount: listener => { announce = listener; }, copy: text => log.push('copy:' + text.split('\n').length),
    dialog: {showMessageBox: async (_window, options) => { boxes.push(options); log.push(options.buttons[0] === '그만두기' ? 'ask' : 'tell'); if (held) return held(options); return {response: typeof answer === 'function' ? answer() : answer}; }},
    invalidate: scope => log.push('invalidate:' + (scope.compartment ?? '*')), block: product => log.push('block:' + product), republish: () => log.push('republish')});
  const put = (...parts) => { const file = path.join(userData, ...parts); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, '{}'); return file; };
  return {show: next => { shown = next; }, hold: next => { held = next; }, userData, wipe, log, boxes, put, setKey: next => { key = next; }, announce: (settled = true) => { announce(false); if (settled) announce(true); }, window, contents};
}

test('회사 칸 지우기: 묻고, 새로고침하고, 그 회원의 회사 몫만 지우고, 새 창이 뜬 뒤 잠금을 풀고 알린다', async t => {
  const b = bench(t);
  const gone = [b.put('SolioChief', short(A), 'company', 'index.json'), b.put('Office', A, 'tasks.json')];
  const kept = [b.put('SolioChief', short(A), 'personal', 'index.json'), b.put('SolioChief', short(B), 'company', 'index.json'), b.put('Office', B, 'tasks.json'), b.put('Office', A, 'pick', 'personal', 'x.json')];
  let lockedAtLoad = null;
  b.contents.on('did-finish-load', () => { lockedAtLoad = guard.deleting({member: A, compartment: 'company', product: 'chief'}); });
  assert.equal(b.wipe.reloading(), false);
  const result = await b.wipe.compartment('company');
  await tick();
  assert.equal(result.ok, true, JSON.stringify(result.failed));
  for (const file of gone) assert.equal(fs.existsSync(file), false, file);
  for (const file of kept) assert.equal(fs.existsSync(file), true, file);
  assert.equal(lockedAtLoad, true, '새 창이 다 뜰 때까지 잠겨 있다');
  assert.equal(guard.deleting({member: A, compartment: 'company', product: 'chief'}), false);
  assert.deepEqual(b.log, ['ask', 'invalidate:company', 'reload', 'loaded', 'republish', 'tell']);
  assert.equal(b.wipe.reloading(), false);
});

test('확인 창은 회사 칸이면 일감 전부가 지워진다는 것, 부서 폴더 파일은 남는다는 것, 창을 새로 띄운다는 것을 밝힌다', () => {
  const company = confirmText('compartment', 'company').detail, all = confirmText('member', null).detail, own = confirmText('compartment', 'personal').detail;
  assert.match(all, /CSV 원본과 내보낸 파일/);
  assert.doesNotMatch(company + own, /CSV 원본/);
  assert.match(company, /사무실에 맡긴 일과 결과는 하나도 남기지 않고 모두 지웁니다/);
  for (const text of [company, all]) assert.match(text, /부서로 고른 폴더의 파일은 앱 밖에 있어 지우지 않습니다/);
  for (const text of [company, all, own]) assert.match(text, /이 창을 새로 띄웁니다/);
  assert.match(own, /회사 칸의 자료와 사무실에 맡긴 일은 그대로 둡니다/);
  for (const row of ROOTS) if (row.product) assert.ok(NAMES[row.product], `${row.root}의 ${row.product}는 사람이 읽을 이름이 없다`);
});

test('그만두거나, 묻는 동안 계정이 바뀌었거나, 로그인이 없으면 아무것도 지우지 않는다', async t => {
  const stay = bench(t, {answer: 0}), file = stay.put('SolioChief', short(A), 'personal', 'x.json');
  assert.equal((await stay.wipe.member()).code, 'CANCELLED');
  assert.equal(fs.existsSync(file), true);
  guard.resetForTest();
  const moved = bench(t, {answer: () => { moved.setKey({generation: 2, member: B}); return 1; }}), other = moved.put('SolioChief', short(A), 'personal', 'x.json');
  assert.equal((await moved.wipe.member()).code, 'CANCELLED');
  assert.equal(fs.existsSync(other), true);
  moved.setKey({generation: 3, member: null});
  assert.deepEqual(await moved.wipe.member(), {ok: false, code: 'SIGN_IN_REQUIRED'});
  assert.equal((await moved.wipe.compartment('x')).code, 'VALUE');
});

test('RAM을 비우지 못한 제품은 막고 나머지는 끝까지 지우며, 창이 끝내 뜨지 않아도 잠금은 풀린다', async t => {
  const b = bench(t, {load: false, services: () => [{product: 'chief', compartments: ['personal', 'company'], wipeVolatile() { throw Object.assign(new Error('x'), {code: 'BROKEN'}); }}]});
  const file = b.put('SolioChief', short(A), 'personal', 'x.json');
  const result = await b.wipe.compartment('personal');
  await tick();
  assert.equal(result.ok, false);
  assert.ok(b.log.includes('block:chief'));
  assert.equal(fs.existsSync(file), false);
  assert.equal(guard.deleting({member: A, compartment: 'personal', product: 'chief'}), false);
  assert.match(b.boxes.at(-1).message, /다 지우지 못했습니다/);
  assert.match(b.boxes.at(-1).detail, /솔리오 치프/);
});

test('제품의 자기 지우기는 새로고침하지 않고 그 답을 그대로 돌려주며, 낡은 확인 열쇠에는 알림 창을 띄우지 않는다', async t => {
  const b = bench(t);
  const caller = guard.capture({key: {generation: 1, member: A}, channel: 'synk:solio-chief-wipe', product: 'chief', compartment: 'personal'});
  await guard.run(caller, async () => {
    assert.deepEqual(await b.wipe.product('chief', 'personal', async () => ({ok: true, handed: 2})), {ok: true, handed: 2});
    assert.equal(guard.stale({member: A, compartment: 'personal', product: 'chief'}), false, '자기가 올린 세대는 자기 실패가 아니다');
  });
  await tick();
  assert.deepEqual(b.log, ['invalidate:personal', 'republish', 'tell']);
  assert.equal(b.boxes.at(-1).message, '솔리오 치프 자료를 지웠습니다.');
  assert.equal(resultText({kind: 'product', scope: {product: 'chief'}, failed: [{product: 'chief', code: 'CHIEF_CONFIRM_TOKEN_INVALID'}]}), null);
});

test('지우는 사이 회원이 바뀌면 결과와 파일 자리를 다음 회원에게 보이지 않고, 그 회원이 돌아오면 보인다', async t => {
  const b = bench(t);
  await b.wipe.product('shortform', 'company', async () => { b.setKey({generation: 2, member: B}); return {ok: true, preserved: [{path: 'D:/A의 폴더/영상.mp4'}]}; });
  await tick(); assert.equal(b.boxes.length, 0);
  b.announce(); await tick(); assert.equal(b.boxes.length, 0, 'B에게는 알리지 않는다');
  b.setKey({generation: 3, member: A}); b.announce(false); await tick(); assert.equal(b.boxes.length, 0, '화면이 아직 B를 보일 때는 띄우지 않는다');
  b.announce(); b.announce(); await tick();
  assert.equal(b.boxes.length, 1); assert.match(b.boxes[0].detail, /A의 폴더/);
});

test('제품의 확인 열쇠를 보지 못했거나 보는 사이 계정이 바뀌면 잠그지도 지우지도 않는다', async t => {
  const b = bench(t); let worked = 0; const work = async () => { worked++; return {ok: true}; };
  assert.deepEqual(await b.wipe.product('chief', 'personal', work, async () => { throw Error('읽지 못함'); }), {ok: false, code: 'NOT_AVAILABLE'});
  for (const next of [{generation: 2, member: A}, {generation: 3, member: B}]) assert.deepEqual(await b.wipe.product('chief', 'personal', work, async () => { b.setKey(next); return true; }), {ok: false, code: 'AUTH_CHANGED'});
  await tick(); assert.equal(worked, 0); assert.deepEqual(b.log, []);
});

test('새 창이 상한까지 뜨지 않으면 옛 페이지를 끝낸 뒤에 잠금을 푼다. 이미 새 문서로 바뀌었으면 그대로 둔다', async t => {
  const b = bench(t, {load: false}); let locked = null;
  const held = () => guard.deleting({member: A, compartment: 'personal', product: 'chief'});
  b.contents.forcefullyCrashRenderer = () => { b.log.push('crash'); setTimeout(() => { locked = held(); b.contents.emit('render-process-gone'); }, 30); };
  await b.wipe.compartment('personal');
  assert.deepEqual(b.log.filter(x => x === 'crash' || x === 'reload'), ['reload', 'crash', 'reload']); assert.equal(locked, true, '옛 페이지가 끝났다는 소식까지 잠겨 있다');
  b.log.length = 0; const reload = b.contents.reload; b.contents.reload = () => { reload(); b.contents.emit('did-navigate'); };
  await b.wipe.compartment('personal');
  assert.deepEqual(b.log.filter(x => x === 'crash' || x === 'reload'), ['reload']);
});

test('지운 회원이 막 돌아왔어도 화면이 아직 앞 회원의 것이면 새 결과도 미뤄 둔다', async t => {
  const b = bench(t); b.show(false);
  await b.wipe.product('shortform', 'company', async () => ({ok: true, preserved: [{path: 'D:/A/1.mp4'}]})); await tick(); assert.equal(b.boxes.length, 0);
  b.show(true); b.announce(); await tick(); assert.equal(b.boxes.length, 1);
});

test('옛 페이지를 끝내지 못하면 다 지웠다고 하지 않고 앱을 다시 켜게 하며, 그 페이지가 사라질 때까지 그 범위를 잠가 둔다', async t => {
  const b = bench(t, {load: false}); b.contents.forcefullyCrashRenderer = () => {};
  const result = await b.wipe.compartment('personal'); await tick();
  assert.equal(result.ok, false); assert.deepEqual(result.failed, [{step: 'reload', code: 'RELOAD_STUCK'}]);
  const locked = () => guard.deleting({member: A, compartment: 'personal', product: 'chief'});
  assert.equal(locked(), true); assert.equal(guard.deleting({member: A, compartment: 'company', product: 'chief'}), false);
  assert.equal((await b.wipe.compartment('personal')).code, 'DATA_DELETING');
  b.contents.emit('render-process-gone'); await tick(); assert.equal(locked(), false);
  assert.match(b.boxes[1].detail, /앱을 껐다가 다시 켜 주세요/);
});

test('결과 알림을 보는 중에 회원이 바뀌면 알림을 닫고, 누른 답으로 복사하지 않으며, 그 회원이 돌아오면 다시 보인다', async t => {
  let opened; const b = bench(t, {answer: () => 1}), preserved = Array.from({length: 11}, (_x, i) => ({path: `D:/A/${i}.mp4`}));
  b.hold(options => new Promise(resolve => { opened = options; options.signal.addEventListener('abort', () => resolve({response: 1})); }));
  await b.wipe.product('shortform', 'company', async () => ({ok: true, preserved})); await tick(); assert.ok(opened);
  b.setKey({generation: 2, member: B}); b.announce(); await tick();
  assert.equal(opened.signal.aborted, true); assert.equal(b.log.some(x => x.startsWith('copy:')), false); assert.equal(b.boxes.length, 1);
  b.hold(null); b.setKey({generation: 3, member: A}); b.announce(); await tick();
  assert.equal(b.boxes.length, 2); assert.equal(b.log.at(-1), 'copy:11');
});

test('지우다 계정이 바뀌어 멈춘 제품의 답도 남긴 파일의 자리가 있으면 그 회원의 알림으로 남고, 깨진 기록은 깨졌다고 알린다', () => {
  const base = {kind: 'product', scope: {product: 'shortform'}, failed: [{product: 'shortform', code: 'AUTH_CHANGED'}]};
  assert.equal(resultText({...base, preserved: []}), null);
  const text = resultText({...base, preserved: [{path: 'D:/A/1.mp4'}]}); assert.match(text.detail, /1\.mp4/); assert.doesNotMatch(text.detail, /앱을 다시 켜면/); assert.equal(text.type, 'warning');
  assert.match(resultText({kind: 'member', scope: {}, failed: [], preserved: [], unreadable: ['shortform']}).detail, /깨진 기록이 있어.*\n가게 숏폼/);
});

test('안내를 읽지 못해 남긴 기능은 다음 지우기에서 읽지 못해도 지울지 고르게 하고, 고르면 자료까지 지운다', async t => {
  let answer = 1; const b = bench(t, {answer: () => answer, services: () => [{product: 'shortform', compartments: ['company'], notices: true, wipeVolatile: async () => { throw Object.assign(Error('x'), {code: 'NOTICES_UNREAD'}); }}]});
  const file = b.put('SolioShortform', short(A), 'company', 'd1', 'index.json');
  await b.wipe.compartment('company'); await tick();
  assert.equal(b.boxes[0].buttons.length, 2); assert.equal(fs.existsSync(file), true); assert.match(b.boxes[1].detail, /읽지 못해도 지우기를 고를 수 있습니다/);
  await b.wipe.compartment('personal'); await tick(); assert.equal(b.boxes[2].buttons.length, 2, '남긴 것이 없는 칸에서는 묻지 않는다');
  answer = 2; const result = await b.wipe.compartment('company'); await tick();
  const ask = b.boxes.at(-2); assert.deepEqual(ask.buttons, ['그만두기', '회사 칸 지우기', '읽지 못해도 지우기']); assert.match(ask.detail, /지우지 않은 기능이 있습니다.*\n가게 숏폼/);
  assert.equal(result.ok, true, JSON.stringify(result.failed)); assert.equal(fs.existsSync(file), false); assert.match(b.boxes.at(-1).detail, /다 확인하지 못했습니다/);
  answer = 1; await b.wipe.compartment('company'); await tick(); assert.equal(b.boxes.at(-2).buttons.length, 2);
});

test('이름만 바꾸고 아직 못 지운 것이 있으면 앱을 다시 켜면 마저 지운다고 알린다', () => {
  assert.match(resultText({kind: 'member', scope: {}, failed: [], later: 2}).detail, /앱을 다시 켜면 마저 지웁니다/);
});

test('남은 파일이 많아 줄여 보이면 모든 자리를 복사할 수 있다', async t => {
  const b = bench(t), preserved = Array.from({length: 11}, (_x, i) => ({path: `D:/매장/${i}.mp4`, classification: 'confirmed_incomplete_artifact'}));
  await b.wipe.product('shortform', 'company', async () => ({ok: true, preserved})); await tick();
  assert.match(b.boxes[0].detail, /그 밖에 3개/); assert.deepEqual(b.boxes[0].buttons, ['확인', '모든 경로 복사']); assert.equal(b.log.at(-1), 'copy:11');
  await b.wipe.product('shortform', 'company', async () => ({ok: true, preserved: preserved.slice(0, 8)})); await tick();
  assert.deepEqual(b.boxes[1].buttons, ['확인']);
});

const UNSURE_RE = /이 앱이 만든 파일인지 확인하지 못했습니다/, DONE_RE = /저장을 마친 완성 파일에 잠금이 남아 있을 수 있습니다\. 이미 저장이 끝난 파일이라 다시 저장할 필요는 없으며, 수정이나 삭제가 안 될 때만 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요\./;
const MADE_LOCK = '저장하다 멈춘 파일이 남아 있습니다. 앱 밖의 파일이라 지우지 않았으니, 필요 없으면 직접 지워 주세요. 지워지지 않으면 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.';
const MADE_PLAIN = '저장하다 멈춘 파일이 남아 있습니다. 앱 밖의 파일이라 지우지 않았으니, 필요 없으면 직접 지워 주세요.';
const UNSURE_LOCK = '저장하다 멈춘 자리에 있지만 이 앱이 만든 파일인지 확인하지 못했습니다. 열어 보고 정해 주세요. 수정이나 삭제가 안 될 때는 Mac Finder에서 파일 정보 가져오기를 열어 잠금 체크를 해제해 주세요.';
const UNSURE_PLAIN = '저장하다 멈춘 자리에 있지만 이 앱이 만든 파일인지 확인하지 못했습니다. 열어 보고 정해 주세요.';
const blocks = text => text.detail.split('\n\n');

test('저장을 마친 완성 파일의 잠금은 확인 못 한 파일로 묶지 않고 따로 잠금 해제 길을 알린다', async t => {
  const one = resultText({kind: 'product', scope: {product: 'shortform'}, failed: [], preserved: [{path: '/Users/a/영상.mp4', classification: 'exported_completed_lock_pending', lockMayRemain: true}]});
  assert.doesNotMatch(one.detail, UNSURE_RE); assert.match(one.detail, DONE_RE); assert.match(one.detail, /\/Users\/a\/영상\.mp4/); assert.equal(one.all, null);
  const b = bench(t), preserved = Array.from({length: 9}, (_x, i) => ({path: `/Users/a/${i}.mp4`, classification: 'exported_completed_lock_pending', lockMayRemain: true}));
  await b.wipe.product('shortform', 'company', async () => ({ok: true, preserved})); await tick();
  assert.doesNotMatch(b.boxes[0].detail, UNSURE_RE); assert.match(b.boxes[0].detail, DONE_RE); assert.match(b.boxes[0].detail, /그 밖에 1개/);
  assert.deepEqual(b.boxes[0].buttons, ['확인', '모든 경로 복사']); assert.equal(b.log.at(-1), 'copy:9');
});

test('미완성, 확인 못 한 파일, 잠금이 남은 완성 파일이 섞이면 세 안내로 나눠 알린다', () => {
  const text = resultText({kind: 'product', scope: {product: 'shortform'}, failed: [], preserved: [
    {path: '/m/made.mp4', classification: 'confirmed_incomplete_artifact'}, {path: '/m/unsure.mp4', classification: 'ownership_unconfirmed'}, {path: '/m/done.mp4', classification: 'exported_completed_lock_pending', lockMayRemain: true}]});
  const parts = blocks(text);
  assert.equal(parts.length, 3);
  assert.equal(parts[0], `${MADE_PLAIN}\n/m/made.mp4`);
  assert.equal(parts[1], `${UNSURE_PLAIN}\n/m/unsure.mp4`);
  assert.match(parts[2], DONE_RE); assert.ok(parts[2].endsWith('\n/m/done.mp4'));
  assert.doesNotMatch(parts[2], UNSURE_RE); assert.doesNotMatch(parts[1], /done\.mp4|made\.mp4/);
});

test('미완성 파일과 확인 못 한 파일에 잠금이 남았을 수 있을 때만 Mac 잠금 해제 길을 덧붙인다', () => {
  const at = preserved => blocks(resultText({kind: 'product', scope: {product: 'shortform'}, failed: [], preserved}));
  assert.deepEqual(at([{path: '/m/a.mp4', classification: 'confirmed_incomplete_artifact', lockMayRemain: true}, {path: '/m/b.mp4', classification: 'confirmed_incomplete_artifact'}]), [`${MADE_LOCK}\n/m/a.mp4\n/m/b.mp4`]);
  assert.deepEqual(at([{path: '/m/a.mp4', classification: 'confirmed_incomplete_artifact'}]), [`${MADE_PLAIN}\n/m/a.mp4`]);
  assert.deepEqual(at([{path: '/m/c.mp4', classification: 'ownership_unconfirmed', lockMayRemain: true}]), [`${UNSURE_LOCK}\n/m/c.mp4`]);
  assert.deepEqual(at([{path: '/m/c.mp4', classification: 'ownership_unconfirmed'}, {path: '/m/d.mp4'}]), [`${UNSURE_PLAIN}\n/m/c.mp4\n/m/d.mp4`]);
  assert.deepEqual(at([{path: '/m/c.mp4', classification: 'ownership_unconfirmed', lockMayRemain: 'yes'}]), [`${UNSURE_PLAIN}\n/m/c.mp4`], '참인 표시만 받는다');
});

/* 실제 치프 호스트를 실제 감싸개와 삭제 차례에 잇는다 */
async function chiefBench(t) {
  const vm = require('node:vm'), {createLifecycle} = require('../src/lifecycle.cjs'), {handWiredScope} = require('../src/hand-wired-scopes.cjs'), {createSolioChiefHost} = require('../src/solio-chief-host.cjs');
  const b = bench(t, {services: () => [{product: 'chief', compartments: ['personal', 'company'], wipeVolatile: scope => host.wipeVolatile(scope), wipeStored: scope => host.wipeStored(scope)}]});
  const state = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: A}};
  const bus = createLifecycle({readAuth: () => state, deliver() {}, log() {}});
  bus.publish(state); bus.ack(bus.announced());
  const host = createSolioChiefHost({userData: b.userData, getAuthState: () => state, appRoot: b.userData, departments: async () => [{id: 'dmkt01', name: '마케팅부', prohibitions: []}, {id: 'dplan01', name: '기획부'}, {id: 'pmkt01', name: '마케팅부', compartment: 'personal'}, {id: 'pplan01', name: '기획부', compartment: 'personal'}], motifBrief: async () => ({degraded_no_brief: true}),
    // 자유 목표는 계획 AI가 있을 때만 계획한다(치프 검수 e). 그 칸의 마케팅부가 경쟁사를 읽는 한 단계를 돌려준다
    plannerTurn: async x => ({steps: [{stepId: 's1', capability: 'competitors', method: 'snapshot', action: null, args: {}, departmentId: x.compartment === 'personal' ? 'pmkt01' : 'dmkt01'}]}), allowedFolders: () => [],
    office: {snapshot: async () => ({ok: false, code: 'NOT_FOUND'}), act: async () => ({ok: false, code: 'NOT_FOUND'})}, timings: {planPerMinute: 100}, onProgress() {}});
  const text = main.replace(/\r\n/g, '\n'), block = start => { const a = text.indexOf(start), line = text.slice(a, text.indexOf('\n', a)); return line.endsWith('{') ? text.slice(a, text.indexOf('\n}', a) + 2) : line; };
  const ctx = {runtime: {clientId: 'platform'}, smoke: false, quitSequence: {accepting: () => true}, lifecycle: bus, writeGuard: guard, handWiredScope, accountStatus: () => state, trackSolioServiceResult: (_k, _o, result) => result, solioErrorOwnerKey: () => '', dataWipe: () => b.wipe, solioChief: () => host, agendaService: {reset() {}}, Promise, Set};
  const handler = name => new RegExp(`'${name}':input=>solioHostCall\\(.*\\),$`, 'm').exec(text)[0];
  vm.runInNewContext([block('function handRefusal('), block('async function handWiredCall('), block('const SELF_WIPE='), block('const wipeBlocked='), block('function solioHostCall(make,work){'), `globalThis.handlers={${handler('synk:solio-chief-wipe')}};`].join('\n'), ctx);
  let n = 0; const requestId = () => 'request' + String(++n).padStart(12, '0');
  const call = (method, input) => ctx.handWiredCall(`synk:solio-chief-${method === 'approvePlan' ? 'approve-plan' : method}`, [input], () => ctx.solioHostCall(() => host, service => service[method](input)));
  const dir = compartment => path.join(b.userData, 'SolioChief', short(A), compartment);
  return {...b, wipeAll: compartment => (compartment ? b.wipe.compartment(compartment) : b.wipe.member()), host, call, dir, requestId, wipe: input => ctx.handWiredCall('synk:solio-chief-wipe', [input], () => ctx.handlers['synk:solio-chief-wipe'](input)),
    plan: compartment => call('plan', {compartment, goal: '경쟁사 조사', requestId: requestId()})};
}
const runFiles = dir => (fs.existsSync(dir) ? fs.readdirSync(dir, {recursive: true}).filter(name => /\.json$/.test(String(name)) && /run/i.test(String(name))) : []);

test('치프 방의 지우기는 실제 자료를 지우고 성공으로 답하며, 다른 칸과 다음 일은 그대로다', async t => {
  const b = await chiefBench(t);
  const made = await b.plan('company'); assert.equal(made.ok, true, JSON.stringify(made)); assert.equal((await b.plan('personal')).ok, true);
  assert.ok(runFiles(b.dir('company')).length > 0);
  const view = await b.call('snapshot', {compartment: 'company'});
  const result = await b.wipe({scope: 'compartment', compartment: 'company', confirmToken: view.wipe.compartmentToken, requestId: b.requestId()});
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(runFiles(b.dir('company')).length, 0); assert.ok(runFiles(b.dir('personal')).length > 0);
  assert.equal((await b.plan('company')).ok, true, '지운 뒤의 새 일은 저장된다');
  assert.ok(runFiles(b.dir('company')).length > 0);
});

test('확인 열쇠가 지나 거절된 지우기는 하던 일의 저장을 끊지 않는다', async t => {
  const b = await chiefBench(t);
  const running = guard.capture({key: {generation: 1, member: A}, product: 'chief', compartment: 'company', channel: 'run'});
  const result = await b.wipe({scope: 'compartment', compartment: 'company', confirmToken: 'old', requestId: b.requestId()});
  assert.equal(result.code, 'CHIEF_CONFIRM_TOKEN_INVALID');
  assert.equal(guard.stale({member: A, compartment: 'company', product: 'chief'}, running), false);
  assert.equal(b.boxes.length, 0, '방이 스스로 알린다');
});

test('앱의 지우기가 치프 기록을 비운 뒤에는, 새 기록이 같은 판본이 되어도 앞서 받은 확인 열쇠로 지워지지 않는다', async t => {
  const {createChiefStore, memberHashOf} = require('../src/solio-chief-store.cjs'), userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-chief-token-')); t.after(() => fs.rmSync(userData, {recursive: true, force: true}));
  const store = createChiefStore({userData}), hash = memberHashOf(A), rev = {personal: 1, company: 1};
  const one = {hash, scope: 'compartment', comp: 'company'}, all = {hash, scope: 'member', comp: 'company'};
  const tokens = [store.issueConfirmToken(hash, 'compartment', 'company', undefined, 1), store.issueConfirmToken(hash, 'member', 'company', undefined, rev), store.issueConfirmToken(hash, 'compartment', 'personal', undefined, 1)];
  assert.equal(store.verifyConfirmToken(tokens[0], {...one, rev: 1}), true); assert.equal(store.verifyConfirmToken(tokens[1], {...all, rev}), true);
  store.cut(hash, 'company');
  assert.equal(store.verifyConfirmToken(tokens[0], {...one, rev: 1}), false); assert.equal(store.verifyConfirmToken(tokens[1], {...all, rev}), false);
  assert.equal(store.verifyConfirmToken(tokens[2], {...one, comp: 'personal', rev: 1}), true, '다른 칸의 열쇠는 그대로다');
});

test('실제 모티프가 만든 칸 폴더와 토큰 줄이 그 칸의 지우기로 사라지고, 다른 칸과 다른 회원의 것은 남는다', async t => {
  const {createDesktopSolioMotif, subjectHashOf} = require('../src/solio-motif-desktop.cjs');
  let motif = null;
  const b = bench(t, {services: () => [{product: 'motif', compartments: ['personal', 'company'], wipeVolatile: scope => motif.wipeVolatile(scope)}]});
  const auth = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: A, is_adult_verified: true}}, home = path.join(b.userData, 'home'); fs.mkdirSync(home);
  motif = createDesktopSolioMotif({userData: b.userData, homeDir: home, appDataDir: home, platform: process.platform, getAuthState: () => auth}); t.after(() => motif.dispose());
  for (const compartmentId of ['personal', 'company']) assert.equal((await motif.declareCore({compartmentId, slotKey: 'answer_length', value: '짧게'})).ok, true);
  const dir = path.join(b.userData, 'motif', subjectHashOf(A)), table = path.join(b.userData, 'motif', 'tokens.json');
  assert.ok(fs.existsSync(path.join(dir, 'company')) && fs.existsSync(path.join(dir, 'personal')));
  const row = (token_id, member, compartment_id) => ({token_id, subject_hash: subjectHashOf(member), compartment_id});
  fs.writeFileSync(table, JSON.stringify({v: 1, tokens: [row('a-c', A, 'company'), row('a-p', A, 'personal'), row('b-c', B, 'company')]}));
  const result = await b.wipe.compartment('company'); assert.equal(result.ok, true, JSON.stringify(result.failed));
  assert.equal(fs.existsSync(path.join(dir, 'company')), false); assert.equal(fs.existsSync(path.join(dir, 'personal')), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(table, 'utf8')).tokens.map(r => r.token_id), ['a-p', 'b-c']);
});

test('앱에서 칸과 회원을 지우면 치프 자료도 사라지고, 그 뒤의 새 일은 저장된다', async t => {
  const b = await chiefBench(t);
  for (const compartment of ['company', 'personal']) { const made = await b.plan(compartment); assert.equal(made.ok, true, JSON.stringify(made)); }
  const wiped = await b.wipeAll('company');
  assert.equal(wiped.ok, true, JSON.stringify(wiped)); assert.equal(fs.existsSync(b.dir('company')), false); assert.ok(runFiles(b.dir('personal')).length > 0);
  assert.equal((await b.wipeAll()).ok, true); assert.equal(fs.existsSync(path.dirname(b.dir('personal'))), false);
  const again = await b.plan('company'); assert.equal(again.ok, true, JSON.stringify(again));
  assert.equal((await b.call('snapshot', {compartment: 'company'})).ok, true);
});

test('저장 뿌리 표의 제품마다 손 배선 서비스의 RAM 비우기가 한 줄씩 있다', () => {
  const body = main.slice(main.indexOf('function handWiredWipes(){'), main.indexOf('\n}', main.indexOf('function handWiredWipes(){')));
  const rows = [...body.matchAll(/row\('([a-z-]+)'/g)].map(m => m[1]);
  assert.equal(new Set(rows).size, rows.length);
  // 등록부의 제품(products/index.cjs)은 명세의 wipeVolatile이 맡는다
  const registered = require('../src/products/index.cjs').map(m => m.key);
  assert.deepEqual([...rows].sort(), [...new Set(ROOTS.map(row => row.product).filter(p => p && !registered.includes(p)).concat('pick'))].sort());
});
