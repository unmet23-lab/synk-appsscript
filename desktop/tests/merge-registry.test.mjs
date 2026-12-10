// 등록부, 작업 표, 모티프 포트(솔리오 통합 합류 설계 3-2절, 4-1절, 5-3절).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {createRegistry} = require('../src/registry.cjs');
const {createLifecycle} = require('../src/lifecycle.cjs');
const {createWorkTable} = require('../src/work-table.cjs');
const {createMotifPort} = require('../src/motif-port.cjs');
const writeGuard = require('../src/write-guard.cjs');

const manifest = (key, more = {}) => ({key, form: 'room', owner: 'test', compartments: ['company'], service: () => ({key}),
  ipc: {prefix: `solio-${key}`, verbs: {ping: (s, i) => ({ok: true, key: s.key, i})}, validate: {ping: i => i ?? true}}, ...more});
function bench(manifests, {fallback, handChannels, motif, productMs = 40, totalMs = 100} = {}) {
  writeGuard.resetForTest();
  let state = {signedIn: true, account: {synk_user_id: 'A'}, sessionGeneration: 1}, accepting = true;
  const key = () => ({generation: state.sessionGeneration, member: state.account?.synk_user_id ?? null});
  const sent = [], workTable = createWorkTable({readKey: key});
  const registry = createRegistry({manifests, fallback, handChannels, motif, workTable, writeGuard, productMs, totalMs, log: () => {}, switching: () => bus.switching(),
    host: {userData: 'X', accountStatus: () => state, liveKey: key, platform: () => true, checkSender: e => { if (e === 'bad') throw Error('UNTRUSTED_SENDER'); }, accepting: () => accepting, send: (c, v, k) => bus.send(c, v, k)}});
  const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, registry, workTable, log: () => {}, deliver: (c, v) => sent.push([c, v])});
  writeGuard.configure({currentKey: key, blockedProduct: k => registry.isDisabled(k)});
  const handlers = new Map(), ipc = {handle: (c, fn) => { assert.equal(handlers.has(c), false, c); handlers.set(c, fn); }};
  registry.register(ipc);
  return {registry, bus, handlers, sent, ipc, workTable, key, call: (c, ...args) => handlers.get(c)({}, {authKey: key(), args}), raw: (c, p, e = {}) => handlers.get(c)(e, p),
    go(next) { state = next; bus.publish(next); }, quit() { accepting = false; }};
}
const user = (g, id) => ({signedIn: !!id, account: id ? {synk_user_id: id} : null, sessionGeneration: g});

test('틀린 명세는 그 제품만 끄고, 겹친 키와 이미 주인이 있는 채널은 뒤의 것을 끈다', () => {
  const b = bench([manifest('good'), manifest('good'), manifest('Bad'), manifest('hand'), manifest('noval', {ipc: {prefix: 'noval', verbs: {go() {}}}}), manifest('lost', {needs: ['nowhere']})], {handChannels: ['synk:solio-hand-ping']});
  assert.deepEqual([...b.handlers.keys()], ['synk:solio-good-ping', 'synk:solio-lost-ping']);
  assert.deepEqual(b.registry.rejected().map(r => r.reason), ['DUPLICATE_KEY', 'KEY', 'CHANNEL_OWNED', 'IPC_VALIDATE', 'NEEDS_MISSING']);
  assert.equal(b.registry.ownerOf('synk:solio-good-ping'), 'good'); assert.equal(b.registry.ownerOf('synk:solio-hand-ping'), 'hand');
  assert.equal(b.registry.register(b.ipc), false, '창을 다시 만들어도 한 번만 건다');
});

test('accountCall이 보낸 쪽, 로그인, 옛 열쇠, 전환 뒤 결과를 거른다', async () => {
  let release;
  const b = bench([manifest('one', {ipc: {prefix: 'one', verbs: {ping: () => ({ok: true}), wait: () => new Promise(r => { release = r; }), boom: () => { throw Error('secret path'); }}, validate: {ping: () => true, wait: () => true, boom: () => true}}})]);
  assert.deepEqual(await b.call('synk:one-ping'), {ok: true});
  await assert.rejects(b.raw('synk:one-ping', {}, 'bad'), /UNTRUSTED_SENDER/);
  assert.equal((await b.raw('synk:one-ping', {args: []})).code, 'AUTH_CHANGED');
  assert.equal((await b.call('synk:one-boom')).code, 'NOT_AVAILABLE');
  const old = b.key(), slow = b.call('synk:one-wait'); await new Promise(setImmediate);
  b.go(user(2, 'B')); release({ok: true, secret: 'A'});
  assert.deepEqual(await slow, {ok: false, code: 'AUTH_CHANGED'});
  assert.equal((await b.raw('synk:one-ping', {authKey: old, args: []})).code, 'AUTH_CHANGED', '전환 전에 예약한 콜백');
  b.go(user(3, null)); assert.equal((await b.call('synk:one-ping')).code, 'SIGN_IN_REQUIRED');
});

test('명세를 올렸다 내리면 채널도 따라가고, 수명 함수는 기대는 차례로 돈다', () => {
  const seen = [], life = key => ({lifecycle: {eager: true, accountChanged: () => { seen.push(`change:${key}`); }, wipeVolatile: () => { seen.push(`wipe:${key}`); }, quit: () => { seen.push(`quit:${key}`); }}});
  const b = bench([manifest('child', {...life('child'), needs: ['base']}), manifest('base', life('base'))]);
  b.go(user(1, 'A')); b.go(user(2, 'A'));
  return b.bus.settled().then(() => {
    assert.deepEqual(seen, ['change:base', 'change:child', 'wipe:child', 'wipe:base', 'change:base', 'change:child']);
    seen.length = 0; for (const s of b.registry.quitSteps()) s.run();
    assert.deepEqual(seen, ['quit:child', 'quit:base']);
    assert.deepEqual([...bench([]).handlers.keys()], []);
  });
});

test('끝나지 않는 accountChanged는 마감에서 그 제품과 기대는 제품을 끄고, 7번과 다음 상태가 돈다', async () => {
  let late, ctxOf;
  const dir = fs.mkdtempSync(`${process.env.TEMP || '/tmp'}/merge-registry-`);
  const b = bench([
    manifest('hang', {events: ['progress'], motif: {read: ['work_biz']}, service: ctx => { ctxOf = ctx; return {ctx}; }, lifecycle: {eager: true, accountChanged: async () => { await new Promise(r => { late = r; }); ctxOf.notify('progress', 1); await ctxOf.fsp.writeFile(`${dir}/late.json`, 'x'); }}}),
    manifest('child', {needs: ['hang']}), manifest('fine')]);
  writeGuard.configure({classifyPath: () => ({owns: () => true, compartment: 'company', product: null, keyed: true})});
  const start = Date.now();
  b.go(user(2, 'B'));
  assert.equal((await b.call('synk:solio-fine-ping')).code, 'ACCOUNT_SWITCHING', '정착 직후 첫 호출은 6번이 끝날 때까지 기다리게 한다');
  await b.bus.settled();
  assert.ok(Date.now() - start < 500);
  assert.deepEqual(b.sent.map(([c, v]) => [c, v.disabledProducts]), [['synk:auth-changed', ['hang', 'child']]]);
  assert.equal((await b.call('synk:solio-hang-ping')).code, 'NOT_AVAILABLE'); assert.equal((await b.call('synk:solio-child-ping')).code, 'NOT_AVAILABLE');
  late(); await new Promise(r => setTimeout(r, 20));
  assert.equal(b.sent.length, 1, '늦게 끝난 전환의 알림은 나가지 않는다'); assert.equal(fs.existsSync(`${dir}/late.json`), false);
  assert.equal((await ctxOf.motif.readBrief({workId: 'x', intentEnum: 'work_biz'})).code, 'NOT_AVAILABLE');
  b.go(user(3, 'A')); await b.bus.settled(); assert.equal(b.sent.length, 2);
  assert.equal((await b.call('synk:solio-fine-ping')).ok, true);
  fs.rmSync(dir, {recursive: true, force: true});
});

test('비우기에 늦게 실패한 인스턴스는 버려지고, 버린 인스턴스는 쓰지도 알리지도 못한다', async () => {
  const made = []; let fail;
  const b = bench([manifest('ram', {events: ['progress'], service: ctx => { made.push(ctx); return {key: 'ram'}; }, lifecycle: {wipeVolatile: () => new Promise((_ok, no) => { fail = no; })}})]);
  await b.call('synk:solio-ram-ping'); assert.equal(made.length, 1);
  assert.equal(made[0].notify('progress', 1), false, '누가 시작했는지 모르는 알림은 보내지 않는다');
  const asUser = work => writeGuard.run(writeGuard.capture({key: b.key(), product: 'ram'}), work);
  assert.equal(asUser(() => made[0].notify('progress', 1)), true);
  b.registry.wipeVolatile(); fail(Error('STUCK')); await new Promise(setImmediate);
  await b.call('synk:solio-ram-ping'); assert.equal(made.length, 2, '다음 부름은 새로 만든다');
  assert.equal(asUser(() => made[0].notify('progress', 1)), false);
  assert.throws(() => made[0].fs.writeFileSync('없는 자리/x', 'x'), {code: 'NOT_AVAILABLE'});
  assert.throws(() => made[0].fsp.writeFile('없는 자리/x', 'x'), {code: 'NOT_AVAILABLE'});
  assert.equal(made[0].fs.existsSync('없는 자리/x'), false, '읽기는 그대로다');
});

test('전체 마감에 닿으면 남은 제품도 끄고 7번으로 간다', async () => {
  const hang = key => manifest(key, {lifecycle: {eager: true, accountChanged: () => new Promise(() => {})}});
  const b = bench([hang('a'), hang('b'), hang('c'), hang('d')], {productMs: 40, totalMs: 60});
  const start = Date.now(); b.go(user(2, 'B')); await b.bus.settled();
  assert.ok(Date.now() - start < 300); assert.deepEqual(b.sent[0][1].disabledProducts, ['a', 'b', 'c', 'd']);
});

test('선택 칸이 null이거나 객체가 아닌 명세는 그 제품만 거절하고 등록부는 선다', () => {
  const bad = [['a', {provides: null}, 'PROVIDES'], ['b', {lifecycle: null}, 'LIFECYCLE'], ['c', {relay: null}, 'RELAY'], ['d', {relay: {sends: null}}, 'RELAY'], ['e', {ipc: {prefix: 'e', verbs: {go() {}}, validate: null}}, 'IPC_VALIDATE'], ['f', {ipc: {prefix: 'f', verbs: null}}, 'IPC_VERB'], ['g', {ipc: null}, 'IPC_PREFIX']];
  const b = bench([...bad.map(([key, over]) => manifest(key, over)), manifest('good')]);
  assert.deepEqual(b.registry.rejected().map(r => [r.key, r.reason]), bad.map(([key, , reason]) => [key, reason]));
  assert.ok(b.registry.service('good'));
});

test('대체 제공자는 같은 이름의 명세가 없을 때만 쓴다', () => {
  let needs;
  const user1 = manifest('short', {needs: ['solio-chief'], service: ctx => { needs = ctx.needs; return {}; }});
  const fallback = {'solio-chief': {turn: () => 'fallback'}};
  let b = bench([user1], {fallback}); b.registry.service('short'); assert.equal(needs['solio-chief'].turn(), 'fallback');
  b = bench([user1, manifest('solio-chief', {ipc: undefined, provides: {turn: () => () => 'manifest'}})], {fallback}); b.registry.service('short'); assert.equal(needs['solio-chief'].turn(), 'manifest');
});

test('작업 표: 물려받기, 올라가기만 하는 등급, 다른 창과 앞 세대 표 거절, 만료', () => {
  let key = {generation: 1, member: 'A'}, at = 0;
  const t = createWorkTable({readKey: () => key, now: () => at});
  const one = t.issue({product: 'think', holder: 'companion-1', compartmentId: 'company', sensitivity: 'daily_taste', thirdParty: 'no', floor: {sensitivity: 'sensitive_derived'}});
  assert.match(one.workId, /^[0-9a-f]{32}$/); assert.equal(one.sensitivity, 'sensitive_derived'); assert.equal(one.expiresAt, null);
  assert.throws(() => t.get(one.workId, {holder: 'companion-2'}), /WORK_FORBIDDEN/); assert.throws(() => t.get(one.workId), /WORK_FORBIDDEN/);
  assert.equal(t.raise(one.workId, {sensitivity: 'daily_taste', thirdParty: 'yes'}, {holder: 'companion-1'}).sensitivity, 'sensitive_derived');
  assert.equal(t.raise(one.workId, {thirdParty: 'unknown'}, {holder: 'companion-1'}).thirdParty, 'yes');
  const mail = {...one, scopeKind: 'client', projectId: 'kim-cafe'}; t.dropHolder('companion-1');
  const got = t.inherit(mail, {product: 'proof'}); assert.deepEqual([got.projectId, got.sensitivity, got.source], ['kim-cafe', 'sensitive_derived', 'relay']);
  assert.throws(() => t.issue({product: 'x', compartmentId: 'company', scopeKind: 'client', projectId: '../a'}), /VALUE/);
  at = 2 * 60 * 60 * 1000; assert.throws(() => t.get(got.workId), /WORK_EXPIRED/);
  const b = t.issue({product: 'x', compartmentId: 'personal'}); key = {generation: 2, member: 'A'}; assert.throws(() => t.get(b.workId), /WORK_EXPIRED/);
});

test('작업 표: 모르는 등급과 글이 아닌 값은 낮은 등급으로 흘리지 않고 거절한다', () => {
  const t = createWorkTable({readKey: () => ({generation: 1, member: 'A'})}), row = {product: 'x', compartmentId: 'company'};
  for (const bad of [{floor: {sensitivity: '민감'}}, {floor: {thirdParty: true}}, {sensitivity: '민감', floor: {sensitivity: 'sensitive_raw'}}, {product: ['chief']}, {scopeKind: 'client', projectId: 123},
    {origin: {product: ['chief'], itemRef: 'a', version: 'a'.repeat(64)}}]) assert.throws(() => t.issue({...row, ...bad}), /VALUE/, JSON.stringify(bad));
  assert.equal(t.size(), 0);
});

test('모티프 포트의 하루 몫은 회원과 칸마다 따로 센다', async () => {
  let member = 'A'; const workTable = createWorkTable({readKey: () => ({generation: 1, member})});
  const port = createMotifPort({product: 'pick', motif: () => ({recordEvidence: async () => ({ok: true})}), workTable, grant: {evidence: {slotKeys: ['plan'], perDay: 1}}});
  const send = async (compartmentId, id) => port.recordEvidence({workId: workTable.issue({product: 'pick', compartmentId}).workId, kind: 'adopted', slotKey: 'plan', sourceEventId: id});
  assert.equal((await send('company', 'e1')).ok, true); assert.equal((await send('company', 'e2')).code, 'DAILY_LIMIT');
  assert.equal((await send('personal', 'e2')).ok, true);
  member = 'B'; assert.equal((await send('company', 'e2')).ok, true);
});

test('모티프 포트 C1~C3: client 쓰기는 거절하고 읽기는 형식 슬롯 다섯만 준다. self에서는 한 번 반영한다', async () => {
  const calls = [], workTable = createWorkTable({readKey: () => ({generation: 1, member: 'A'})});
  const items = [['universal_core', '출력 길이 선호: 짧게'], ['universal_core', '의사결정 참고 기준: 빠르게'], ['domain', '출력 길이 선호: 흉내'], ['domain', '문체: 다정하게'], ['universal_core', '호칭 선호: 기본 높임말 유지']].map(([layer, text]) => ({layer, text}));
  const motif = {previewBrief: async i => ({ok: true, brief: {ok: true, items, total_tokens: 9}, card_text: ['[머리]', '', ...items.map(i2 => `- [${i2.layer === 'universal_core' ? '공통' : '맞춤'}] ${i2.text}`)].join('\n'), i}),
    upsertOverlay: async i => { calls.push(i); return {ok: true}; }, deleteOverlay: async i => { calls.push(i); return {ok: true}; }, recordEvidence: async i => { calls.push(i); return {ok: true}; }};
  const port = createMotifPort({product: 'pick', motif: () => motif, workTable, grant: {read: ['work_biz', 'routine_life'], overlay: {marker: 'Pick', slots: {copy_tone: {guideDomain: 'creative_leisure', slotKey: 'tone'}}}, evidence: {slotKeys: ['plan'], perDay: 2}}});
  const self = workTable.issue({product: 'pick', compartmentId: 'company'}), client = workTable.issue({product: 'pick', compartmentId: 'company', scopeKind: 'client', projectId: 'a'});
  const read = await port.readBrief({workId: client.workId, intentEnum: 'work_biz'});
  assert.deepEqual(read.brief.items.map(i => i.text), ['출력 길이 선호: 짧게', '호칭 선호: 기본 높임말 유지']); assert.doesNotMatch(read.card_text, /다정하게|빠르게|흉내/); assert.equal(read.brief.total_tokens, undefined);
  assert.equal((await port.readBrief({workId: self.workId, intentEnum: 'work_biz'})).brief.items.length, 5);
  assert.equal((await port.readBrief({workId: self.workId, intentEnum: 'routine_life'})).code, 'COMPARTMENT_FORBIDDEN');
  assert.equal((await port.readBrief({workId: self.workId, intentEnum: 'study'})).code, 'NOT_ALLOWED');
  const rule = {domain: 'copy_tone', value: '[Pick] 담백하게 [/Pick]'};
  assert.equal((await port.overlay.upsert({...rule, workId: client.workId})).code, 'PROJECT_SCOPE_ISOLATED');
  assert.equal((await port.recordEvidence({workId: client.workId, kind: 'adopted', slotKey: 'plan', sourceEventId: 'e1'})).code, 'PROJECT_SCOPE_ISOLATED');
  assert.equal(calls.length, 0);
  assert.equal((await port.overlay.upsert({...rule, workId: self.workId})).ok, true);
  assert.deepEqual(calls[0], {guideDomain: 'creative_leisure', slotKey: 'tone', value: '[Pick] 담백하게 [/Pick]', compartmentId: 'company'});
  assert.equal((await port.overlay.upsert({...rule, value: '마커 없음', workId: self.workId})).code, 'VALUE');
  assert.equal((await port.overlay.upsert({...rule, domain: 'other', workId: self.workId})).code, 'NOT_ALLOWED');
  const evidence = {workId: self.workId, kind: 'adopted', slotKey: 'plan', adopted: true};
  assert.equal((await port.recordEvidence({...evidence, sourceEventId: 'e1'})).ok, true); assert.equal((await port.recordEvidence({...evidence, sourceEventId: 'e1'})).duplicate, true);
  await port.recordEvidence({...evidence, sourceEventId: 'e2'}); assert.equal((await port.recordEvidence({...evidence, sourceEventId: 'e3'})).code, 'DAILY_LIMIT');
  workTable.raise(self.workId, {sensitivity: 'sensitive_raw'}); assert.equal((await port.overlay.upsert({...rule, workId: self.workId})).code, 'SENSITIVE_RAW');
});

test('모티프 직접 호출(C4)은 적어 둔 자리뿐이다', () => {
  const src = new URL('../src/', import.meta.url), found = [];
  for (const name of fs.readdirSync(src, {recursive: true})) if (String(name).endsWith('.cjs')) fs.readFileSync(new URL(String(name).replaceAll('\\', '/'), src), 'utf8').split('\n').forEach(line => { for (const m of line.replace(/^\s*(\/\/|\/?\*).*$/, '').matchAll(/(?<!function )solioMotif\(\)\.(\w+)/g)) found.push(`${name}:${m[1]}`); });
  const counts = {}; for (const f of found) counts[f] = (counts[f] || 0) + 1;
  const allowed = JSON.parse(fs.readFileSync(new URL('./motif-direct-calls.json', import.meta.url), 'utf8')).calls;
  assert.deepEqual(counts, Object.fromEntries(Object.entries(allowed).map(([k, v]) => [k, v.count])));
});
