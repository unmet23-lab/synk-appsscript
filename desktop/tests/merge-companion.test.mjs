// 곁창 공장(솔리오 통합 합류 설계 5-7절). 실제 창에서 막히는지는 tools/solio-merge-native-qa.cjs가 보고, 여기서는 띄우는 도중에 계정, 삭제, 종료가 끼어드는 차례를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {createCompanionFactory, specProblem} = require('../src/companion-window.cjs');
const guard = require('../src/write-guard.cjs');

const SPEC = {key: 'think', entry: {kind: 'bundled', dir: os.tmpdir()}, binding: 'account', compartments: ['personal', 'company'], bridge: {call: []}, externalLinks: 'none'};
const CALM = {key: 'calm', entry: {kind: 'remote', url: 'https://synk.im/calm/'}, binding: 'none', bridge: 'none', partition: 'persist:synk-calm', permissions: ['media'], externalLinks: 'browser'};
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

function bench(t) {
  guard.resetForTest(); t.after(() => guard.resetForTest());
  const b = {key: {generation: 1, member: 'A'}, accepting: true, panels: [], sessions: new Map(), external: [], dropped: [], closing: 0, status: 200, gate: null, clearGate: null};
  class Panel extends EventEmitter {
    constructor(options) {
      super(); b.panels.push(this); this.options = options; this.dead = false; this.shown = 0;
      const frame = {url: ''}; this.frame = frame;
      this.webContents = Object.assign(new EventEmitter(), {mainFrame: frame, setWindowOpenHandler: fn => { this.popup = fn; }, setWebRTCIPHandlingPolicy: policy => { this.rtc = policy; }, getURL: () => frame.url});
    }
    isDestroyed() { return this.dead; } show() { this.shown++; } focus() {} destroy() { if (this.dead) return; this.dead = true; this.emit('closed'); }
    async loadURL(url) { await b.gate; if (this.dead) throw Error('ERR_ABORTED'); this.frame.url = url; this.webContents.emit('did-navigate', {}, url, b.status); this.emit('ready-to-show'); }
  }
  const session = {fromPartition(name) {
    if (!b.sessions.has(name)) b.sessions.set(name, Object.assign(new EventEmitter(), {name, cleared: 0, handled: 0, setPermissionRequestHandler(fn) { this.ask = fn; }, setPermissionCheckHandler(fn) { this.has = fn; }, webRequest: {onBeforeRequest(fn) { this.decide = fn; }},
      protocol: {handle: () => { b.sessions.get(name).handled++; }}, async setProxy(proxy) { this.proxy = proxy; }, async clearStorageData() { await b.clearGate; this.cleared++; }, async clearCache() {}}));
    return b.sessions.get(name);
  }};
  b.factory = createCompanionFactory({BrowserWindow: Panel, session, shell: {openExternal: async url => { b.external.push(url); }}, liveKey: () => b.key, writeGuard: guard, workTable: {dropHolder: id => b.dropped.push(id)}, accepting: () => b.accepting, onClosing: () => { b.closing++; }, log() {}});
  return b;
}

test('틀린 명세는 창을 만들지 않는다', t => {
  const b = bench(t);
  assert.equal(specProblem(SPEC), null); assert.equal(specProblem(CALM), null);
  for (const [change, reason] of [[{key: 'Think'}, 'KEY'], [{entry: {kind: 'bundled', dir: 'x'}}, 'ENTRY_DIR'], [{entry: {kind: 'remote', url: 'http://synk.im/'}}, 'ENTRY_URL'], [{entry: CALM.entry}, 'REMOTE_BRIDGE'], [{binding: 'none'}, 'BRIDGE'], [{compartments: ['x']}, 'COMPARTMENTS'], [{externalLinks: 'browser'}, 'LINKS']]) {
    assert.equal(specProblem({...SPEC, ...change}), reason);
    assert.throws(() => b.factory.createCompanionWindow({...SPEC, ...change}), {code: 'VALUE'});
  }
});

test('페이지를 띄우는 사이 계정이 바뀌거나, 그 칸을 지우거나, 앱이 끝나면 보이지 않고 닫는다', async t => {
  for (const [change, code] of [[b => { b.key = {generation: 2, member: 'A'}; }, 'AUTH_CHANGED'], [() => { guard.beginWipe({member: 'A', compartment: 'personal'}); }, 'DATA_DELETING'],
    [() => { guard.beginWipe({member: 'A', compartment: 'personal'}).unlock(); }, 'DATA_DELETING'], [b => { b.accepting = false; }, 'OPEN_FAILED']]) {
    const b = bench(t); let go; b.gate = new Promise(resolve => { go = resolve; });
    const opening = b.factory.createCompanionWindow(SPEC).open({compartmentId: 'personal'});
    await settle(); change(b); go();
    assert.equal((await opening).code, code);
    assert.equal(b.panels[0].shown, 0); assert.equal(b.panels[0].dead, true); assert.equal(b.factory.list().length, 0);
  }
  const other = bench(t); let go; other.gate = new Promise(resolve => { go = resolve; });
  const opening = other.factory.createCompanionWindow(SPEC).open({compartmentId: 'personal'});
  await settle(); guard.beginWipe({member: 'A', compartment: 'company'}).unlock(); go();
  assert.equal((await opening).ok, true, '다른 칸의 삭제는 이 창을 막지 않는다');
});

test('같은 칸 이름을 다시 쓸 때는 앞 저장소를 다 지운 뒤에 열고, 세션의 처리기는 한 번만 단다', async t => {
  const b = bench(t), companion = b.factory.createCompanionWindow(SPEC);
  await companion.open({compartmentId: 'personal'});
  const [name] = b.sessions.keys(), ses = b.sessions.get(name);
  assert.match(name, /^synk-think-m-[0-9a-f]{16}-personal$/); assert.equal(name.includes('persist:'), false);
  let cleared; b.clearGate = new Promise(resolve => { cleared = resolve; });
  companion.close(); assert.equal(b.closing, 1); assert.equal(b.dropped.length, 1);
  const again = companion.open({compartmentId: 'personal'});
  await settle(); assert.equal(b.panels.length, 1, '지우기가 끝나기 전에는 창을 만들지 않는다');
  cleared(); assert.equal((await again).ok, true);
  assert.equal(ses.cleared, 1); assert.equal(ses.handled, 1); assert.equal(b.sessions.size, 1);
  const work = await companion.open({compartmentId: 'company', scopeKind: 'client', projectId: 'cafe-1', replace: true});
  assert.equal(work.ok, true); assert.match([...b.sessions.keys()][1], /-company-p-[0-9a-f]{16}$/);
  assert.equal((await companion.open({compartmentId: 'company', scopeKind: 'client'})).code, 'VALUE');
});

test('여는 동안 온 부름이 여럿이어도 창은 하나씩만 만들고, 기록에서 빠진 창이 남지 않는다', async t => {
  const b = bench(t), companion = b.factory.createCompanionWindow(SPEC); let go; b.gate = new Promise(resolve => { go = resolve; });
  const first = companion.open({compartmentId: 'personal'}); await settle();
  const rest = [companion.open({compartmentId: 'company', replace: true}), companion.open({compartmentId: 'personal', replace: true}), companion.open({compartmentId: 'company', replace: true})];
  go(); assert.equal((await first).ok, true); for (const one of rest) assert.equal((await one).ok, true);
  assert.equal(b.panels.filter(panel => !panel.dead).length, 1); assert.equal(b.factory.list().length, 1);
  await b.factory.closeAll(); assert.equal(b.panels.every(panel => panel.dead), true);
});

test('앞 부름을 기다리는 사이 계정이 바뀌거나 그 칸을 지우면, 기다리던 부름은 새 열쇠로 창을 열지 않는다', async t => {
  for (const [change, code] of [[b => { b.key = {generation: 2, member: 'B'}; }, 'AUTH_CHANGED'], [() => { guard.beginWipe({member: 'A', compartment: 'company', product: 'think'}).unlock(); }, 'DATA_DELETING']]) {
    const b = bench(t), companion = b.factory.createCompanionWindow(SPEC); let go; b.gate = new Promise(resolve => { go = resolve; });
    const first = companion.open({compartmentId: 'personal'}); await settle();
    const second = companion.open({compartmentId: 'company', replace: true}); await settle();
    change(b); go(); await first;
    assert.equal((await second).code, code); assert.equal(b.panels.length, 1);
  }
});

test('보인 뒤에 끝내 다 뜨지 않는 쪽도 상한이 지나면 부름이 끝나 다음 부름이 된다', async t => {
  const b = bench(t), companion = b.factory.createCompanionWindow({...CALM, showWithinMs: 30});
  let go; b.gate = new Promise(resolve => { go = resolve; });
  const first = companion.open(); await settle();
  const [panel] = b.panels; panel.webContents.emit('did-navigate', {}, CALM.entry.url, 200); panel.emit('ready-to-show');
  assert.equal(panel.shown, 1); assert.equal((await first).ok, true); assert.equal(panel.dead, false);
  assert.equal((await companion.open()).ok, true); assert.equal(b.panels.length, 1); go();
});

test('입구 파일이 없는 앱 안 쪽은 빈 창을 보이지 않고 실패로 답한다', async t => {
  const b = bench(t); b.status = 404;
  const {bridge: _bridge, ...rest} = SPEC, local = {...rest, binding: 'none', bridge: 'none', partition: 'persist:synk-local'};
  assert.equal(specProblem(local), null);
  assert.equal((await b.factory.createCompanionWindow(local).open()).code, 'OPEN_FAILED');
  assert.equal(b.panels[0].shown, 0); assert.equal(b.panels[0].dead, true);
});

test('보낸 쪽은 창 기록, webContents, 주 프레임, 주소, 계정이 모두 맞아야 한다', async t => {
  const b = bench(t); await b.factory.createCompanionWindow(SPEC).open({compartmentId: 'personal'});
  const {webContents: sender, frame} = b.panels[0], event = {sender, senderFrame: frame};
  assert.deepEqual(b.factory.senderOf(event).scope, {compartmentId: 'personal', scopeKind: 'self', projectId: null});
  assert.equal(b.factory.senderOf({sender, senderFrame: {url: frame.url}}), null, '하위 프레임');
  assert.equal(b.factory.senderOf({sender: {}, senderFrame: frame}), null);
  frame.url = 'https://example.com/'; assert.equal(b.factory.senderOf(event), null);
  frame.url = 'synk-companion://think/index.html#step-2'; assert.ok(b.factory.senderOf(event));
  b.key = {generation: 1, member: 'B'}; assert.equal(b.factory.senderOf(event), null);
  b.factory.closeStale(b.key); assert.equal(b.panels[0].dead, true);
});

test('Calm은 계정이 바뀌어도 남고, 두 권한만 그 입구에서 열리며, 서버 오류 쪽은 보이지 않는다', async t => {
  const b = bench(t), calm = b.factory.createCompanionWindow(CALM);
  assert.equal((await calm.open()).ok, true);
  const ses = b.sessions.get('persist:synk-calm'), panel = b.panels[0];
  b.factory.closeStale({generation: 9, member: 'B'}); b.factory.closeScope({member: 'A'}); assert.equal(panel.dead, false);
  assert.equal(ses.has(panel.webContents, 'media', '', {requestingUrl: 'https://synk.im/calm/'}), true);
  assert.equal(ses.has(panel.webContents, 'media', '', {requestingUrl: 'https://synk.im/other/'}), false);
  assert.equal(ses.has(panel.webContents, 'geolocation', '', {requestingUrl: 'https://synk.im/calm/'}), false);
  assert.deepEqual(panel.popup({url: 'https://example.com/help'}), {action: 'deny'}); panel.popup({url: 'file:///c:/x'}); await settle();
  assert.deepEqual(b.external, ['https://example.com/help']);
  calm.close(); assert.equal(ses.cleared, 0, '이 PC 공용 저장소는 지우지 않는다');
  b.status = 503; assert.equal((await calm.open()).code, 'OPEN_FAILED'); assert.equal(b.panels[1].shown, 0); assert.equal(b.panels[1].dead, true);
});
