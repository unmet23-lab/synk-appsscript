'use strict';
// preload 조각 빌드(솔리오 통합 합류 설계 5-5절): 커밋된 생성본 일치, 접두 밖 채널 거절, 조각 하나의 오류가 번지지 않음, 전체 문법, 곁창 생성본.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const B = require('../tools/preload-build.cjs');

const plain = v => JSON.parse(JSON.stringify(v));
const HAND = `'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
${B.KEYS_OPEN}
${B.KEYS_CLOSE}
${B.OPEN}
${B.CLOSE}
contextBridge.exposeInMainWorld('synkDesktop',Object.freeze({
  ...SYNK_PRODUCT_BRIDGES,
  office:Object.freeze({read:()=>ipcRenderer.invoke('synk:office-read')}),
  keys:()=>SOLIO_CUSTOM_MENU_KEYS.length,
}));
`;
function fixture(t, fragments = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preload-build-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  fs.mkdirSync(path.join(root, 'src/preload'), {recursive: true});
  fs.writeFileSync(path.join(root, 'src/preload.cjs'), HAND);
  for (const [name, text] of Object.entries(fragments)) fs.writeFileSync(path.join(root, 'src/preload', name), text);
  return root;
}
const product = (key, extra = {}) => ({key, preload: {name: key + 'Api'}, ipc: {prefix: key, verbs: {'start-session': () => {}, snapshot: () => {}}}, events: ['progress'], ...extra});
const GOOD = "'use strict';\nconst name = 'same';\nmodule.exports = ({ invoke, subscribe }) => ({ start: input => invoke('start-session', input, name), other: () => invoke('wipe-all'), full: () => invoke('synk:office-read'), onProgress: cb => subscribe('progress', cb), onOther: cb => subscribe('auth-changed', cb) });\n";
function run(code, name = 'synkDesktop') {
  const exposed = {}, calls = [], listeners = new Map();
  const ipcRenderer = {invoke: async (...a) => { calls.push(a); return {ok: true}; }, on: (c, f) => listeners.set(c, f), removeListener: (c, f) => { if (listeners.get(c) === f) listeners.delete(c); }};
  vm.runInNewContext(code, {require: () => ({contextBridge: {exposeInMainWorld: (n, v) => { exposed[n] = v; }}, ipcRenderer, webUtils: {}}), process: {argv: []}});
  return {api: exposed[name], exposed, calls, listeners};
}
const KEY = {generation: 4, member: 'm-1'};

test('커밋된 생성본이 지금 명세와 카탈로그로 만든 결과와 같다', async () => {
  const files = B.buildAll({products: B.loadProducts(B.DESKTOP), keys: await B.loadKeys(B.DESKTOP)});
  assert.deepEqual(B.differences(B.DESKTOP, files), [], '다르면 node desktop/tools/preload-build.cjs를 돌린다');
});

test('제품 목록 파일이 없으면 빈 목록으로 보지 않고 멈춘다', t => {
  const root = fixture(t, {});
  assert.throws(() => B.loadProducts(root), /products\/index\.cjs/);
});

test('제품은 bind 하나만 내놓고, 묶인 열쇠로 자기 채널만 부른다', async t => {
  const root = fixture(t, {'proof.fragment.cjs': GOOD});
  const files = B.buildAll({root, products: [product('proof')], keys: ['todo', 'pc']});
  const {api, calls, listeners} = run(files.get('src/preload.cjs'));
  assert.deepEqual(Object.keys(api.proofApi), ['bind']);
  assert.equal(api.keys(), 2);
  for (const bad of [undefined, null, 'm-1', {generation: 4}, {generation: 4, member: null}]) assert.equal(api.proofApi.bind(bad), null, '정착한 회원이 없으면 묶지 않는다');
  const room = api.proofApi.bind(KEY);
  await room.start({a: 1});
  assert.deepEqual(plain(calls), [['synk:proof-start-session', {authKey: KEY, args: [{a: 1}, 'same']}]]);
  assert.deepEqual(plain(await room.other()), {ok: false, code: 'VALUE'}, '명세에 없는 동작');
  assert.deepEqual(plain(await room.full()), {ok: false, code: 'VALUE'}, '남의 채널 이름');
  assert.equal(calls.length, 1, '거절한 부름은 메인에 닿지 않는다');
  assert.throws(() => room.onOther(() => {}), /Unknown event/);
  assert.throws(() => room.onProgress(null), /callback is required/);
  const got = [], off = room.onProgress(v => got.push(v));
  assert.deepEqual([...listeners.keys()], ['synk:proof-progress']);
  listeners.get('synk:proof-progress')({sender: 'secret'}, {pct: 1});
  assert.deepEqual(got, [{pct: 1}], '이벤트 객체는 넘기지 않는다');
  off();
  assert.equal(listeners.size, 0);
});

test('조각 하나가 오류여도 그 제품만 빠지고 나머지와 손으로 적은 묶음이 선다', async t => {
  const root = fixture(t, {'proof.fragment.cjs': GOOD, 'broken.fragment.cjs': "throw new Error('boom');\n", 'late.fragment.cjs': "module.exports = () => { throw new Error('late'); };\n", 'empty.fragment.cjs': '// 아무것도 내놓지 않는다\n'});
  const {api, calls} = run(B.buildAll({root, products: ['proof', 'late', 'empty', 'broken'].map(k => product(k)), keys: ['todo']}).get('src/preload.cjs'));
  assert.equal(api.brokenApi, undefined);
  assert.equal(api.emptyApi, undefined);
  assert.equal(api.lateApi.bind(KEY), null, '묶을 때 난 오류도 가둔다');
  await api.office.read(); await api.proofApi.bind(KEY).start();
  assert.deepEqual(calls.map(c => c[0]), ['synk:office-read', 'synk:proof-start-session']);
});

test('조각은 키 차례로 이어 붙어 목록 차례와 상관없이 같은 결과다', t => {
  const root = fixture(t, {'proof.fragment.cjs': GOOD, 'alpha.fragment.cjs': GOOD});
  const a = B.buildAll({root, products: [product('proof'), product('alpha')], keys: ['todo']}), b = B.buildAll({root, products: [product('alpha'), product('proof')], keys: ['todo']});
  assert.deepEqual([...a], [...b]);
  assert.ok(a.get('src/preload.cjs').indexOf('// alpha') < a.get('src/preload.cjs').indexOf('// proof'));
});

test('틀린 조각과 명세는 만들 때 멈춘다', t => {
  const root = fixture(t, {'raw.fragment.cjs': "module.exports = () => ({ go: () => ipcRenderer.invoke('synk:office-read') });\n", 'syntax.fragment.cjs': 'module.exports = ({ => ;\n', 'proof.fragment.cjs': GOOD});
  const build = products => B.buildAll({root, products, keys: ['todo']});
  assert.throws(() => build([product('raw')]), /ipcRenderer/);
  assert.throws(() => build([product('syntax')]), /문법/);
  assert.throws(() => build([product('missing')]), /조각 파일이 없다/);
  assert.throws(() => build([product('proof', {preload: {name: 'office'}})]), /손으로 적은 묶음과 이름이 겹친다/);
  assert.throws(() => build([product('proof'), product('proof')]), /제품 키가 겹친다/);
  assert.throws(() => build([product('proof', {ipc: {prefix: 'proof', verbs: ['startSession']}})]), /케밥/);
  assert.throws(() => build([product('proof', {preload: {name: 'proofApi', file: '../secret.cjs'}})]), /안의 파일 이름/);
});

test('곁창 생성본은 허용표에 적힌 함수만 제 이름으로 내놓는다', async t => {
  const root = fixture(t);
  const files = B.buildAll({root, keys: ['todo'], products: [
    {key: 'think', windows: {bridge: {relay: ['pending', 'take', 'offer'], call: ['read-note']}}},
    {key: 'proof', windows: {bridge: {relay: true, ai: ['gpt'], linkOpen: true}}},
    {key: 'calm', windows: {bridge: 'none'}},
  ]});
  assert.deepEqual([...files.keys()].filter(n => n.includes('companion')).sort(), ['src/preload/companion-proof.generated.cjs', 'src/preload/companion-think.generated.cjs']);
  const think = run(files.get('src/preload/companion-think.generated.cjs'), 'synkThink');
  assert.deepEqual(Object.keys(think.exposed), ['synkThink']);
  assert.deepEqual(Object.keys(think.api).sort(), ['call', 'relay', 'session', 'work'], 'ai, web, link가 아예 없다');
  assert.deepEqual(Object.keys(think.api.relay).sort(), ['offer', 'onArrived', 'pending', 'take']);
  await think.api.call({verb: 'read-note', workId: 'w'});
  assert.deepEqual(plain(await think.api.call({verb: 'wipe'})), {ok: false, code: 'VALUE'});
  await think.api.work.list();
  assert.deepEqual(think.calls.map(c => c[0]), ['synk:companion-call', 'synk:companion-work-list']);
  const proof = run(files.get('src/preload/companion-proof.generated.cjs'), 'synkProof');
  assert.deepEqual(Object.keys(proof.api).sort(), ['ai', 'link', 'relay', 'session', 'work']);
});

test('제품 메뉴가 붙으면 카탈로그 뒤에 서고, 명세에서 사라진 곁창의 생성본은 다른 것으로 센다', t => {
  const root = fixture(t);
  const menu = B.buildProductMenu([{key: 'think', menu: {group: 'rest', label: 'Solio Think', desc: '생각 카드를 채웁니다.', keywords: ['생각']}}, {key: 'proof'}]);
  assert.match(menu, /"key":"think"/);
  assert.ok(!menu.includes('proof'));
  const files = B.buildAll({root, products: [], keys: ['todo']});
  for (const [name, text] of files) { fs.mkdirSync(path.dirname(path.join(root, name)), {recursive: true}); fs.writeFileSync(path.join(root, name), text.replace(/\n/g, '\r\n')); }
  assert.deepEqual(B.differences(root, files), [], '줄 끝만 다른 것은 같은 것으로 본다');
  fs.writeFileSync(path.join(root, 'src/preload/companion-old.generated.cjs'), '');
  assert.deepEqual(B.differences(root, files), ['src/preload/companion-old.generated.cjs']);
});
