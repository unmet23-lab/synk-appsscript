'use strict';
// 플랫폼 창 preload(src/preload.cjs)의 보안 계약: 하나의 얼린 다리만 내보내고, Electron 객체를 넘기지 않으며,
// 부르는 채널은 모두 본체가 받고, 새 솔리오 다리는 화면이 준 값을 다시 만들어 경로 · 다른 칸을 건네지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', 'src');
const preloadSource = fs.readFileSync(path.join(SRC, 'preload.cjs'), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));

function load() {
  const exposed = [], calls = [], listeners = [];
  const ipcRenderer = {
    invoke: async (...a) => { calls.push(a); return {ok: true}; },
    send: (...a) => calls.push(a),
    on: (channel, fn) => listeners.push([channel, fn]),
    removeListener: (channel, fn) => { const i = listeners.findIndex(x => x[0] === channel && x[1] === fn); if (i >= 0) listeners.splice(i, 1); },
  };
  vm.runInNewContext(preloadSource, {require: () => ({contextBridge: {exposeInMainWorld: (name, value) => exposed.push([name, value])}, ipcRenderer, webUtils: {getPathForFile: () => ''}}), process: {argv: []}});
  return {exposed, calls, listeners, ipcRenderer};
}
function walk(value, seen = new Set(), trail = 'synkDesktop', out = []) {
  if (!value || typeof value !== 'object' || seen.has(value)) return out;
  seen.add(value);
  out.push([trail, value]);
  for (const [k, v] of Object.entries(value)) walk(v, seen, trail + '.' + k, out);
  return out;
}

test('exactly one frozen synkDesktop bridge is exposed, with no Electron object inside', () => {
  const {exposed, ipcRenderer} = load();
  assert.deepEqual(exposed.map(([name]) => name), ['synkDesktop']);
  for (const [trail, obj] of walk(exposed[0][1])) {
    assert.ok(Object.isFrozen(obj), trail + ' is frozen');
    for (const [k, v] of Object.entries(obj)) {
      assert.notEqual(v, ipcRenderer, trail + '.' + k);
      assert.ok(!['ipcRenderer', 'require', 'process', 'contextBridge'].includes(k), trail + '.' + k);
      assert.ok(typeof v === 'function' || (v && typeof v === 'object') || ['string', 'boolean', 'number'].includes(typeof v), trail + '.' + k);
    }
  }
});

test('every channel the preload invokes or listens to is handled by the main process', () => {
  const main = fs.readdirSync(SRC).filter(n => n.endsWith('.cjs') && n !== 'preload.cjs').map(n => fs.readFileSync(path.join(SRC, n), 'utf8')).join('\n');
  const invoked = [...new Set([...preloadSource.matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\('([^']+)'/g)].map(m => m[1]))];
  const heard = [...new Set([...preloadSource.matchAll(/subscribe\('([^']+)'|ipcRenderer\.on\('([^']+)'/g)].map(m => m[1] || m[2]))];
  assert.ok(invoked.length > 100);
  for (const channel of [...invoked, ...heard]) {
    assert.match(channel, /^synk:[a-z0-9-]+$/, channel);
    assert.ok(main.includes("'" + channel + "'"), channel + ' is handled or sent by main');
  }
});

test('subscriptions need a callback and hand back an unsubscribe that removes exactly their listener', () => {
  const {exposed, listeners} = load();
  const api = exposed[0][1];
  for (const [name, subscribe] of [['office', api.office.onChanged], ['pcAudit', api.pcAudit.onChanged]]) {
    assert.throws(() => subscribe('not a function'), /callback/, name);
    const heard = [];
    const off = subscribe(value => heard.push(value));
    const [channel, fn] = listeners.at(-1);
    fn({sender: 'ignored'}, {changed: true});
    assert.deepEqual(heard, [{changed: true}], name + ' passes only the value, never the event');
    off();
    assert.ok(!listeners.some(x => x[0] === channel && x[1] === fn), name + ' unsubscribes');
  }
});

test('the new Solio bridges refuse junk without crossing, and never carry absolute paths or extra fields', async () => {
  const {exposed, calls} = load();
  const api = exposed[0][1];
  const junk = [undefined, null, 'C:\\Windows\\System32', '/etc/passwd', 42, [], {__proto__: {polluted: true}}, {path: 'C:\\x'}, 'x'.repeat(100_000)];
  for (const ns of ['solioExport', 'pcAudit']) {
    for (const [name, fn] of Object.entries(api[ns])) {
      if (name === 'onChanged') continue;
      for (const a of junk) for (const b of [undefined, ...junk.slice(1, 4)]) {
        const before = calls.length;
        const out = await fn(a, b);
        assert.ok(out && typeof out === 'object', ns + '.' + name);
        for (const [channel, ...args] of calls.slice(before)) {
          const text = JSON.stringify(args);
          assert.doesNotMatch(text, /[A-Za-z]:\\\\|"\/etc|polluted|"path"/, `${ns}.${name} → ${channel}`);
          assert.ok(text.length < 2000, `${ns}.${name} → ${channel} carries a bounded value`);
        }
      }
    }
  }
});

test('office feature actions are whitelisted per feature; unknown features fall back to the shared strict list', async () => {
  const {exposed, calls} = load();
  const {office} = exposed[0][1];
  const crosses = async (...a) => { const n = calls.length; await office.featureAction(...a); return calls.length > n; };
  assert.equal(await crosses('market-demand', 'plan01', 'run', {recoverCorrupt: true}), true);
  assert.equal(await crosses('market-demand', 'plan01', 'run', {recoverCorrupt: 'yes'}), false);
  assert.equal(await crosses('market-demand', 'plan01', 'scan', {}), false, 'another feature\'s action');
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {}), false, 'paths and the folder id are required (R2A-P1-4)');
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {name: 'C:\\x.patch'}), false);
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: ['old/a.js']}), false, 'the folder id is required');
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: ['old/a.js'], rootId: '0123456789abcdef'}), true, 'the verified selection and folder cross for the main process to compare');
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: [], rootId: '0123456789abcdef'}), false);
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: ['old/a.js'], rootId: 'C:\\x'}), false);
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: ['../x'], rootId: '0123456789abcdef'}), false);
  assert.equal(await crosses('harness-clean', 'dev001', 'save-patch', {paths: ['a.js'], rootId: '0123456789abcdef', extra: 1}), false);
  assert.equal(await crosses('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: 'a'.repeat(64)}), true);
  assert.equal(await crosses('competitors', 'mkt001', 'plan-fill', {confirm: true, draftToken: 'not-a-token'}), false);
  for (const level of [1, 2, 3]) assert.equal(await crosses('competitors', 'mkt001', 'level', {level}), true);
  for (const bad of [{}, {level: 0}, {level: '2'}, {level: 1, on: true}]) assert.equal(await crosses('competitors', 'mkt001', 'level', bad), false);
  for (const ok of [{on: true, intervalDays: 3, hour: 9}, {on: false, intervalDays: 30, hour: 0, day: 6}]) assert.equal(await crosses('competitors', 'mkt001', 'schedule', ok), true);
  for (const bad of [{on: true, hour: 9}, {on: true, intervalDays: 0, hour: 9}, {on: true, intervalDays: 31, hour: 9}, {on: true, intervalDays: 3, hour: 24}, {on: true, intervalDays: 3, hour: 9, day: 7}, {on: true, intervalDays: 3, hour: 9, since: 1}])
    assert.equal(await crosses('competitors', 'mkt001', 'schedule', bad), false);
  assert.equal(await crosses('harness-clean', 'dev001', 'run', {}), false);
  assert.equal(await crosses('oss', 'dev001', 'scan', {provider: 'claude'}), true, 'existing features keep their rules');
  assert.equal(await crosses('oss', 'dev001', 'scan', {provider: 'claude', path: 'C:\\x'}), false);
  assert.equal(await crosses('__proto__', 'dev001', 'scan', {}), false);
});

test('officeRules.saveMarkdown needs the folder token and refuses a malformed one', async () => {
  const {exposed, calls} = load();
  const api = exposed[0][1], base = {departmentId: 'dept01', fileName: 'CLAUDE.md', content: '글', expectedSha256: null}, token = 'a'.repeat(64);
  await api.officeRules.saveMarkdown({...base, expectedFolderToken: token});
  assert.deepEqual(plain(calls.at(-1)), ['synk:office-rules-save-md', {...base, expectedFolderToken: token}]);
  const n = calls.length;
  assert.deepEqual(plain(await api.officeRules.saveMarkdown(base)), {ok: false, code: 'VALUE'}, 'no token');
  for (const bad of ['a', null, 'A'.repeat(64), 5]) assert.deepEqual(plain(await api.officeRules.saveMarkdown({...base, expectedFolderToken: bad})), {ok: false, code: 'VALUE'});
  const {expectedSha256, ...noSha} = base;
  assert.deepEqual(plain(await api.officeRules.saveMarkdown({...noSha, expectedFolderToken: token})), {ok: false, code: 'VALUE'});
  assert.equal(calls.length, n);
});

test('REM-R2-B1 P1-7: 경쟁사 주기는 요일 없음(null)을 받고, 요일을 쓰는 주간 설정은 받지 않는다', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'preload.cjs'), 'utf8');
  const from = source.indexOf('const officeText='), to = source.indexOf('// 기획부 「시장 수요 조사관」');
  const competitor = new Function('officeTaskId', source.slice(from, to) + '\nreturn officeCompetitorArgs;')(() => true);
  const input = {on: true, intervalDays: 7, hour: 9, day: null};
  assert.deepEqual(competitor('schedule', input), input);
  assert.equal(competitor('weekly', {on: true, hour: 9, day: null}), null);
  const S = require('../src/office-competitors-store.cjs');
  assert.equal(S.updateList(S.emptyList(), 'schedule', input, 1000).schedule.mode, 'interval');
});
