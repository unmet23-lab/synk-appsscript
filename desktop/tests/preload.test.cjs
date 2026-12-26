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

/* 계정 열쇠(솔리오 통합 합류 설계 5-2절): 창이 뜨며 한 번 받고, 알림마다 화면보다 먼저 확인을 보낸다 */
test('the first account key is read once, and every auth change is acknowledged before the page hears it', async () => {
  const {exposed, calls, listeners} = load();
  const api = exposed[0][1], order = [];
  assert.deepEqual(plain(calls), [['synk:auth-key']]);
  assert.equal(await api.authKey(), null, '본체가 열쇠를 주지 않으면 null이다');
  api.onAuthChanged(status => order.push([calls.at(-1)[0], plain(status)]));
  const tell = status => { for (const [channel, fn] of [...listeners]) if (channel === 'synk:auth-changed') fn({}, status); };
  const key = {generation: 2, member: 'm-1'}, status = {status: 'signed-in', authKey: key, disabledProducts: ['calm']};
  tell(status);
  assert.deepEqual(order, [['synk:auth-ack', status]]);
  assert.deepEqual(plain(calls.at(-1)), ['synk:auth-ack', key]);
  assert.deepEqual(plain(await api.authKey()), {authKey: key, disabledProducts: ['calm']});
  const n = calls.length;
  tell({status: 'signed-out'});
  assert.equal(calls.length, n, '열쇠가 없는 알림에는 확인을 보내지 않는다');
});

test('the wipe doors take nothing but the two compartment names', async () => {
  const {exposed, calls} = load();
  const {dataWipe} = exposed[0][1];
  assert.deepEqual(Object.keys(dataWipe), ['member', 'compartment']);
  calls.length = 0;
  await dataWipe.member('C:\secret'); await dataWipe.compartment('personal', 'extra'); await dataWipe.compartment('company');
  for (const bad of [undefined, null, 'all', '../personal', {id: 'personal'}]) assert.deepEqual(plain(await dataWipe.compartment(bad)), {ok: false, code: 'VALUE'});
  assert.deepEqual(plain(calls), [['synk:data-wipe-member'], ['synk:data-wipe-compartment', 'personal'], ['synk:data-wipe-compartment', 'company']]);
});

test('every channel the preload invokes or listens to is handled by the main process', () => {
  const main = fs.readdirSync(SRC).filter(n => n.endsWith('.cjs') && n !== 'preload.cjs').map(n => fs.readFileSync(path.join(SRC, n), 'utf8')).join('\n');
  // 등록부 제품의 통로는 생성 구역에 있고, 이름은 명세에서 나온다(preload-build.test.cjs와 solio-standard-host.test.cjs가 본다)
  const hand = preloadSource.replace(/\/\/ <등록부 조각[\s\S]*?\/\/ <\/등록부 조각>/, '');
  assert.ok(hand.length < preloadSource.length);
  const invoked = [...new Set([...hand.matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\('([^']+)'/g)].map(m => m[1]))];
  const heard = [...new Set([...hand.matchAll(/subscribe\('([^']+)'|ipcRenderer\.on\('([^']+)'/g)].map(m => m[1] || m[2]))];
  assert.ok(invoked.length > 100);
  for (const channel of [...invoked, ...heard]) {
    assert.match(channel, /^synk:[a-z0-9-]+$/, channel);
    assert.ok(main.includes("'" + channel + "'"), channel + ' is handled or sent by main');
  }
});

test('subscriptions need a callback and hand back an unsubscribe that removes exactly their listener', () => {
  const {exposed, listeners} = load();
  const api = exposed[0][1];
  for (const [name, subscribe] of [['office', api.office.onChanged], ['pcAudit', api.pcAudit.onChanged], ['oneclickInspect', api.oneclickInspect.onChanged]]) {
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
  for (const ns of ['solioExport', 'pcAudit', 'oneclickInspect']) {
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

test('auto-reply official mail send: connect, disconnect and send cross only rebuilt, allowed fields', async () => {
  const {exposed, calls} = load();
  const {office} = exposed[0][1];
  const id = '11111111-2222-4333-8444-555555555555';
  const crosses = async (action, args) => { const n = calls.length; await office.featureAction('auto-reply', 'mkt001', action, args); return calls.length > n ? calls.at(-1) : null; };
  for (const action of ['channel-connect', 'channel-disconnect']) {
    for (const ok of [{channelId: 'mail', provider: 'gmail'}, {channelId: 'mail', provider: 'outlook'}, {channelId: 'sns', provider: 'gmail'}]) {
      const sent = await crosses(action, ok);
      assert.deepEqual(plain(sent), ['synk:office-feature-action', 'auto-reply', 'mkt001', action, ok], action);
      assert.notEqual(sent[4], ok, 'a new object crosses');
    }
    for (const bad of [{channelId: 'mail'}, {channelId: 'mail', provider: 'yahoo'}, {channelId: 'kakao', provider: 'gmail'}, {channelId: 'mail', provider: 'gmail', token: 'x'}, {channelId: 'mail', provider: 'gmail', refreshToken: 'x'}, null, 'mail'])
      assert.equal(await crosses(action, bad), null, action + ' ' + JSON.stringify(bad));
  }
  const send = {draftId: id, to: 'guest@example.com', subject: 'Re: 문의', provider: 'gmail', fromAddress: 'office@example.test', approvalHash: 'a'.repeat(64), confirm: true};
  for (const ok of [send, {...send, provider: 'outlook', fromAddress: 'desk@example.test'}]) assert.deepEqual(plain(await crosses('draft-send', ok)), ['synk:office-feature-action', 'auto-reply', 'mkt001', 'draft-send', ok]);
  const without = k => { const c = {...send}; delete c[k]; return c; };
  for (const bad of [{...send, confirm: false}, {...send, confirm: 'true'}, without('confirm'), {...send, to: 'guest@example.com\r\nBcc: spy@evil.test'}, {...send, to: 'a@example.com, b@example.com'},
    {...send, to: '김 <guest@example.com>'}, {...send, to: 'x'.repeat(250) + '@example.com'}, {...send, subject: '제목\r\nBcc: x@y.z'}, {...send, subject: '가'.repeat(201)}, {...send, subject: ''},
    {...send, draftId: '../x'}, {...send, provider: 'yahoo'}, {...send, body: '바꾼 본문'}, {...send, from: 'boss@example.com'},
    // P1-3: 확인 창에 고정한 제공자 · 보내는 주소 · 승인 판본이 빠지거나 꼴이 틀리면 건너가지 않는다
    without('provider'), without('fromAddress'), without('approvalHash'), {...send, fromAddress: 'office@example.test\r\nBcc: x@y.z'}, {...send, approvalHash: 'A'.repeat(64)}, {...send, approvalHash: 'a'.repeat(63)}])
    assert.equal(await crosses('draft-send', bad), null, JSON.stringify(bad));
  // P1-1: 보냈는지 모르는 답장의 정리
  for (const resolution of ['mark-sent', 'reopen-approved'])
    assert.deepEqual(plain(await crosses('draft-resolve-uncertain', {draftId: id, resolution})), ['synk:office-feature-action', 'auto-reply', 'mkt001', 'draft-resolve-uncertain', {draftId: id, resolution}]);
  for (const bad of [{draftId: id}, {draftId: id, resolution: 'resend'}, {draftId: '../x', resolution: 'mark-sent'}, {draftId: id, resolution: 'mark-sent', to: 'x@y.z'}])
    assert.equal(await crosses('draft-resolve-uncertain', bad), null, JSON.stringify(bad));
});

test('P2-1: 받는 사람 주소 규칙이 화면 · preload · 발송 본체 세 곳에서 같다', async () => {
  const {exposed, calls} = load();
  const {office} = exposed[0][1];
  const model = await import('../renderer/office-auto-reply-model.mjs');
  const mailSend = require('../src/office-auto-reply-mail-send.cjs');
  const base = {draftId: '11111111-2222-4333-8444-555555555555', subject: 'Re: 문의', provider: 'gmail', fromAddress: 'office@example.test', approvalHash: 'a'.repeat(64), confirm: true};
  const crosses = async to => { const n = calls.length; await office.featureAction('auto-reply', 'mkt001', 'draft-send', {...base, to}); return calls.length > n; };
  const cases = {"o'connor@example.test": true, 'first.last+tag@sub.example.co.kr': true, 'person@example..test': false, '.person@example.test': false, 'person.@example.test': false,
    'per..son@example.test': false, 'person@-example.test': false, 'a b@example.test': false, '<a@example.test>': false, 'a@example': false, 'a@example.123': false, 'a@@example.test': false,
    ['a@example.test' + String.fromCharCode(0x2028)]: false, ['x'.repeat(65) + '@example.test']: false};
  for (const [v, want] of Object.entries(cases)) {
    assert.equal(model.replyAddressOK(v), want, 'model ' + v);
    assert.equal(mailSend.addressOK(v), want, 'mail-send ' + v);
    assert.equal(await crosses(v), want, 'preload ' + v);
  }
});

test('CA5: officeRules.saveDepartmentRules forwards a valid 64-hex expectedRulesSha256 and refuses malformed ones', async () => {
  const {exposed, calls} = load();
  const {officeRules} = exposed[0][1];
  const sha = 'a'.repeat(64);
  const before = calls.length;
  await officeRules.saveDepartmentRules({departmentId: 'mkt001', role: '역할', expectedRulesSha256: sha});
  assert.deepEqual(plain(calls[before]), ['synk:office-rules-save-dept', {departmentId: 'mkt001', role: '역할', expectedRulesSha256: sha}]);
  for (const bad of ['A'.repeat(64), 'a'.repeat(63), 'z'.repeat(64), '', null, 123, {}]) {
    const n = calls.length;
    const res = await officeRules.saveDepartmentRules({departmentId: 'mkt001', role: '역할', expectedRulesSha256: bad});
    assert.deepEqual([calls.length, res.ok, res.code], [n, false, 'VALUE'], JSON.stringify(bad));
  }
});

test('oneclickInspect is frozen, uses its own channels, and passes only rebuilt whitelisted values', async () => {
  const {exposed, calls, listeners} = load();
  const {oneclickInspect} = exposed[0][1];
  assert.ok(Object.isFrozen(oneclickInspect));
  assert.equal(exposed[0][1].siteProbe, undefined, '내 사이트 점검은 솔리오 표준의 한 길(solioStd)로만 간다');
  assert.deepEqual(Object.keys(oneclickInspect), ['snapshot', 'run', 'refreshOffice', 'onChanged']);
  // 건너간 호출이 있으면 그 [채널, 값], 없으면 preload가 바로 돌려준 답. 호출은 차례로 기다리므로 지난번 뒤에 쌓인 것만 본다
  let seen = calls.length;
  const sent = async p => { const out = await p; const fresh = calls.length > seen; seen = calls.length; return fresh ? plain(calls.at(-1)) : plain(out); };
  const VALUE = {ok: false, code: 'VALUE'};

  assert.deepEqual(await sent(oneclickInspect.snapshot()), ['synk:oneclick-inspect-snapshot']);
  assert.deepEqual(await sent(oneclickInspect.run()), ['synk:oneclick-inspect-run', {scope: 'all'}]);
  for (const scope of ['ai-runtime', 'pc-hygiene', 'all']) assert.deepEqual(await sent(oneclickInspect.run({scope, extra: 'C:\\x'})), ['synk:oneclick-inspect-run', {scope}]);
  for (const bad of [{scope: 'everything'}, {scope: 'C:\\x'}, 'all', 5, null, []]) assert.deepEqual(await sent(oneclickInspect.run(bad)), VALUE, JSON.stringify(bad));
  for (const target of ['sns', 'visits']) assert.deepEqual(await sent(oneclickInspect.refreshOffice({target, script: 'x.js'})), ['synk:oneclick-refresh-office', {target}]);
  for (const bad of [undefined, 'sns', {target: 'rsi'}, {target: '../tools/계정건강.js'}, null]) assert.deepEqual(await sent(oneclickInspect.refreshOffice(bad)), VALUE, JSON.stringify(bad));

  oneclickInspect.onChanged(() => {});
  assert.equal(listeners.at(-1)[0], 'synk:oneclick-inspect-changed');
});

test('solioBots crosses only its fixed acts with the page key, each rebuilt with its own fields (12-17)', async () => {
  const {exposed, calls, listeners} = load();
  const {solioBots} = exposed[0][1];
  assert.ok(Object.isFrozen(solioBots));
  assert.deepEqual(Object.keys(solioBots), ['snapshot', 'act', 'devCaps', 'onChanged']);
  // 부를 때마다 건너간 IPC를 모두 센다. 받은 부탁은 정확히 한 번, 거절한 부탁은 한 번도 건너가지 않는다
  const crossed = async run => { const from = calls.length; const out = await run(); return {out: plain(out), went: calls.slice(from).map(plain)}; };
  const once = async (run, expected, label = '') => assert.deepEqual((await crossed(run)).went, [expected], label);
  const VALUE = {ok: false, code: 'VALUE'}, act = 'synk:solio-bots-act', place = {sido: '경기', sigungu: '수원시'}, no = 'PBLN_000000000000001';
  const key = '7c0e2b9a-5f1d-4e3a-9b8c-2d4f6a1e3c5b';

  await once(() => solioBots.snapshot('x'), ['synk:solio-bots-snapshot']);
  // 개발판의 봇 기능 목록은 받은 값을 넘기지 않고 제 길 하나로만 묻는다
  await once(() => solioBots.devCaps({path: '../x'}), ['synk:solio-bots-dev']);
  const on = {type: 'on', ...place, consent: 1, key, url: 'https://example.com/'};
  await once(() => solioBots.act(on), [act, {type: 'on', ...place, consent: 1, key}]);
  assert.notEqual(calls.at(-1)[1], on, 'a new object crosses');
  await once(() => solioBots.act({type: 'place', sido: '서울', sigungu: '', consent: 1, key}), [act, {type: 'place', sido: '서울', sigungu: '', key}]);
  await once(() => solioBots.act({type: 'off', no, key}), [act, {type: 'off', key}]);
  for (const type of ['skip', 'unskip', 'source']) await once(() => solioBots.act({type, no, key, url: 'https://example.com/'}), [act, {type, no, key}], type);
  for (const bad of [undefined, null, 'on', [], {}, {type: 'run', key}, {type: 'on', ...place, key}, {type: 'on', ...place, consent: '1', key}, {type: 'place', sido: '경기', key},
    {type: 'place', sido: '경기', sigungu: '가'.repeat(21), key}, {type: 'place', sido: '경기', sigungu: '수원\n시', key}, {type: 'source', key}, {type: 'source', no: 'https://example.com/', key},
    {type: 'skip', no: '../x', key}, {type: 'skip', no: 'a'.repeat(61), key}, {type: 'unskip', no: 5, key},
    // 판의 열쇠가 없거나 꼴이 틀리면 어떤 부탁도 건너가지 않는다
    {type: 'off'}, {type: 'off', key: ''}, {type: 'off', key: 'short'}, {type: 'off', key: 'a'.repeat(65)}, {type: 'off', key: 'a b c d e f'},
    {type: 'off', key: 12345678}, {type: 'on', ...place, consent: 1, key: '../../x/y'}, {type: 'skip', no, key: {toString: () => key}}]) {
    const {out, went} = await crossed(() => solioBots.act(bad));
    assert.deepEqual([out, went], [VALUE, []], JSON.stringify(bad));
  }

  solioBots.onChanged(() => {});
  assert.equal(listeners.at(-1)[0], 'synk:solio-bots-changed');
});

test('손님 메일의 답장은 정해진 동작과 제 칸만 새 객체로 건너가고, 판(revision)을 요구하지 않는다', async () => {
  const {exposed, calls, listeners} = load();
  const {solioOps} = exposed[0][1];
  assert.deepEqual(Object.keys(solioOps), ['snapshot', 'onChanged', 'run']);
  const crossed = async run => { const from = calls.length; const out = await run(); return {out: plain(out), went: calls.slice(from).map(plain)}; };
  const mark = '0123456789abcdef01234567', token = '7c0e2b9a-5f1d-4e3a-9b8c-2d4f6a1e3c5b', extra = {revision: 'f'.repeat(24), to: 'someone@example.com', note: 'drop me'};
  for (const [input, value = input] of [
    [{op: 'send', mark}], [{op: 'send', mark, text: '고친 글', first: true, quote: false}],
    [{op: 'send', mark, text: '고친 글', quote: true}], [{op: 'send', mark, text: '35,000원입니다.', price: 35000}],
    // 참과 거짓이 아닌 말은 건너가지 않는다
    [{op: 'send', mark, first: 1, quote: 1}, {op: 'send', mark}],
    [{op: 'draft', mark, text: ''}], [{op: 'draft', mark, text: '적는 중', first: true}, {op: 'draft', mark, text: '적는 중'}],
    [{op: 'draft', mark, text: '적는 중', late: true}], [{op: 'draft', mark, text: '적는 중', late: 1}, {op: 'draft', mark, text: '적는 중'}], [{op: 'send', mark, late: true}, {op: 'send', mark}],
    [{op: 'draft', mark, text: '적던 글', price: 0}], [{op: 'draft', mark, text: '', price: 3800}],
    [{op: 'fill', mark, price: 45000}], [{op: 'open', mark, text: '글'}, {op: 'open', mark}], [{op: 'sent', mark}], [{op: 'unsent', mark}], [{op: 'unsend', token, mark}, {op: 'unsend', token}],
  ]) {
    const given = {action: 'reply', ...input, ...extra};
    assert.deepEqual((await crossed(() => solioOps.run(given))).went, [['synk:solio-ops-run', {action: 'reply', ...value}]], JSON.stringify(input));
    assert.notEqual(calls.at(-1)[1], given, 'a new object crosses');
  }
  for (const bad of [{}, {op: 'send'}, {op: 'send', mark: 'A'.repeat(24)}, {op: 'send', mark: mark + '0'}, {op: 'send', mark, text: 5}, {op: 'send', mark, price: 0}, {op: 'send', mark, price: '35000'}, {op: 'send', mark, text: '가'.repeat(12001)}, {op: 'draft', mark}, {op: 'draft', mark, text: '글', price: -1}, {op: 'draft', mark, text: '글', price: '0'},
    {op: 'fill', mark}, {op: 'fill', mark, price: 0}, {op: 'fill', mark, price: 1.5}, {op: 'fill', mark, price: '45000'}, {op: 'unsend', token: mark}, {op: 'unsend', mark}, {op: 'delete', mark}, {op: ['send'], mark}]) {
    const {out, went} = await crossed(() => solioOps.run({action: 'reply', ...bad, ...extra}));
    assert.deepEqual([out, went], [{ok: false, code: 'VALUE'}, []], JSON.stringify(bad));
  }
  solioOps.onChanged(() => {});
  assert.equal(listeners.at(-1)[0], 'synk:solio-ops-changed');
});

test('복사해 두신 글을 한 번 봐 달라는 부탁에는 이미 본 글의 지문만 건너간다', async () => {
  const {exposed, calls} = load();
  const {solioOps} = exposed[0][1];
  const crossed = async run => { const from = calls.length; const out = await run(); return {out: plain(out), went: calls.slice(from).map(plain)}; };
  const print = '1k2j3h4g5f6', most = Array.from({length: 24}, (_, i) => 'p' + i);
  for (const seen of [[], [print], most]) {
    assert.deepEqual((await crossed(() => solioOps.run({action: 'copied', seen, text: '토요일에 케이크 될까요?', revision: 'f'.repeat(24)}))).went, [['synk:solio-ops-run', {action: 'copied', seen}]]);
    assert.notEqual(calls.at(-1)[1].seen, seen, 'a new list crosses');
  }
  for (const on of [true, false]) assert.deepEqual((await crossed(() => solioOps.run({action: 'copied', on, seen: [print], text: '글'}))).went, [['synk:solio-ops-run', {action: 'copied', on}]]);
  for (const on of [1, 'on', null]) assert.deepEqual((await crossed(() => solioOps.run({action: 'copied', on}))).went, [], String(on));
  for (const seen of [undefined, 'x', {}, [5], [''], ['토요일에 케이크 될까요?'], ['a'.repeat(17)], ['A1'], [...most, print]]) {
    const {out, went} = await crossed(() => solioOps.run({action: 'copied', seen}));
    assert.deepEqual([out, went], [{ok: false, code: 'VALUE'}, []], JSON.stringify(seen));
  }
});

test('solioPlan crosses only the plan acts the main process accepts, each rebuilt with its own fields and the page key (2단계 설계 10장)', async () => {
  const {exposed, calls, listeners} = load();
  const {solioPlan} = exposed[0][1];
  assert.ok(Object.isFrozen(solioPlan));
  assert.deepEqual(Object.keys(solioPlan), ['snapshot', 'act', 'terms', 'onChanged']);
  const crossed = async run => { const from = calls.length; const out = await run(); return {out: plain(out), went: calls.slice(from).map(plain)}; };
  const once = async (run, expected, label = '') => assert.deepEqual((await crossed(run)).went, [expected], label);
  const VALUE = {ok: false, code: 'VALUE'}, act = 'synk:solio-plan-act', key = '7c0e2b9a-5f1d-4e3a-9b8c-2d4f6a1e3c5b';
  const pay = 'so-' + 'a1'.repeat(16) + '-3-1', charge = 'sc-' + 'b2'.repeat(16) + '-1', was = '0123456789abcdef', card = 'fedcba9876543210';

  // 새로 묻기는 참일 때만 참으로 건너간다
  await once(() => solioPlan.snapshot(true), ['synk:solio-plan-snapshot', true]);
  await once(() => solioPlan.snapshot('yes'), ['synk:solio-plan-snapshot', false]);
  await once(() => solioPlan.terms('https://example.com/'), ['synk:solio-plan-terms']);
  const good = [
    [{op: 'stop', pay, was}], [{op: 'keep', pay, do: 'up', was}], [{op: 'forget', card}],
    [{op: 'buy', pack: 300, won: 30000, terms: 'plan-v1', card}], [{op: 'up', won: 79100, terms: 'plan-v1', pay, was}], [{op: 'down', won: 0, terms: 'plan-v1', pay, was}],
    [{op: 'quit', pay, back: 12300}], [{op: 'refund', pay: charge, won: 19900}],
    [{op: 'ticket', for: 'card'}], [{op: 'ticket', for: 'join', plan: 'ultra', won: 99000, terms: 'plan-v1'}], [{op: 'ticket', for: 'credits', pack: 1000, won: 100000, terms: 'plan-v1'}],
  ];
  for (const [body] of good) {
    const input = {version: 1, ...body, key, note: 'drop me', url: 'https://example.com/'};
    await once(() => solioPlan.act(input), [act, {version: 1, ...body, key}], body.op + (body.for ? ':' + body.for : ''));
    assert.notEqual(calls.at(-1)[1], input, 'a new object crosses');
  }
  for (const bad of [undefined, null, 'stop', [], {}, {version: 1, op: 'stop', pay, was},
    {version: 2, op: 'stop', pay, was, key}, {version: 1, op: 'run', key}, {version: 1, op: 'ticket', for: 'nope', key}, {version: 1, op: 'ticket', key},
    {version: 1, op: '__proto__', key}, {version: 1, op: 'ticket', for: 'constructor', key}, {version: 1, op: 'toString', key},
    // 달마다 내는 기간의 번호와 한 번 낸 결제의 번호는 서로 바꿔 쓸 수 없다
    {version: 1, op: 'stop', pay: charge, was, key}, {version: 1, op: 'refund', pay, won: 1, key}, {version: 1, op: 'stop', pay: pay + '\n', was, key},
    {version: 1, op: 'stop', pay, was: 'ABCDEF0123456789', key}, {version: 1, op: 'keep', pay, do: 'quit', was, key}, {version: 1, op: 'forget', card: '1234 5678 9012 3456', key},
    {version: 1, op: 'buy', pack: 0, won: 0, terms: 'plan-v1', card, key}, {version: 1, op: 'buy', pack: 1.5, won: 150, terms: 'plan-v1', card, key},
    {version: 1, op: 'up', won: -1, terms: 'plan-v1', pay, was, key}, {version: 1, op: 'up', won: '79100', terms: 'plan-v1', pay, was, key}, {version: 1, op: 'up', won: 1, terms: 'plan v1', pay, was, key},
    {version: 1, op: 'quit', pay, back: -5, key}, {version: 1, op: 'ticket', for: 'join', plan: 'free', won: 0, terms: 'plan-v1', key},
    {version: 1, op: 'ticket', for: 'credits', pack: 100, won: 10000, key},
    // 판의 열쇠가 없거나 꼴이 틀리면 어떤 부탁도 건너가지 않는다
    {version: 1, op: 'forget', card}, {version: 1, op: 'forget', card, key: ''}, {version: 1, op: 'forget', card, key: 'short'}, {version: 1, op: 'forget', card, key: 'a'.repeat(65)},
    {version: 1, op: 'forget', card, key: '../../x/y'}, {version: 1, op: 'forget', card, key: {toString: () => key}}]) {
    const {out, went} = await crossed(() => solioPlan.act(bad));
    assert.deepEqual([out, went], [VALUE, []], JSON.stringify(bad));
  }

  solioPlan.onChanged(() => {});
  assert.equal(listeners.at(-1)[0], 'synk:solio-plan-changed');
});

test('solioHand crosses only the order acts the company server takes, each rebuilt with its own fields and the page key, and opens a result by order number only (3단계 설계 10장)', async () => {
  const {exposed, calls, listeners} = load();
  const {solioHand} = exposed[0][1];
  assert.ok(Object.isFrozen(solioHand));
  assert.deepEqual(Object.keys(solioHand), ['snapshot', 'act', 'open', 'onChanged']);
  const crossed = async run => { const from = calls.length; const out = await run(); return {out: plain(out), went: calls.slice(from).map(plain)}; };
  const once = async (run, expected, label = '') => assert.deepEqual((await crossed(run)).went, [expected], label);
  const VALUE = {ok: false, code: 'VALUE'}, act = 'synk:solio-hand-act', key = '7c0e2b9a-5f1d-4e3a-9b8c-2d4f6a1e3c5b', id = '0123456789abcdef'.repeat(2);
  const brief = {name: '달빛 베이커리', line: '동네 빵집', field: '제과점', goods: '식빵', guests: '근처 직장인', where: '인스타그램', mood: '따뜻하게', avoid: ''};

  await once(() => solioHand.snapshot(true), ['synk:solio-hand-snapshot', true]);
  await once(() => solioHand.snapshot('yes'), ['synk:solio-hand-snapshot', false]);
  const good = [
    {op: 'ask', kind: 's15', brief}, {op: 'ask', kind: 'photo', brief}, {op: 'withdraw', id, rev: 0}, {op: 'refuse', id, rev: 2}, {op: 'confirm', id, rev: 4}, {op: 'reclaim', id, rev: 3},
    {op: 'take', id, rev: 2, n: 2900, due: '2026-12-29'}, {op: 'trouble', id, rev: 4, why: 'fix'},
  ];
  for (const body of good) {
    const input = {...body, key, rid: 'r'.repeat(16), note: 'drop me', url: 'https://example.com/'};
    await once(() => solioHand.act(input), [act, {...body, key}], body.op);
    assert.notEqual(calls.at(-1)[1], input, 'a new object crosses');
  }
  // 요청서는 여덟 칸만 새 객체로 건너간다
  const sent = {op: 'ask', kind: 's15', brief: {...brief, extra: 'x'}, key};
  await once(() => solioHand.act(sent), [act, {op: 'ask', kind: 's15', brief, key}]);
  assert.notEqual(calls.at(-1)[1].brief, sent.brief, '넘긴 요청서 객체가 아니라 새 객체가 건너간다');
  assert.equal(sent.brief.extra, 'x', '넘긴 객체는 고치지 않는다');
  for (const bad of [undefined, null, 'ask', [], {}, {op: 'ask', kind: 's15', brief},
    {op: 'status', key}, {op: 'ask', kind: 'reel', brief, key}, {op: 'ask', kind: 's15', key}, {op: 'ask', kind: 's15', brief: {...brief, mood: 1}, key},
    {op: 'ask', kind: 's15', brief: {...brief, goods: '가'.repeat(301)}, key}, {op: 'ask', kind: 's15', brief: {name: '달빛'}, key}, {op: '__proto__', key}, {op: 'toString', key},
    {op: 'confirm', id: 'ABCDEF0123456789'.repeat(2), rev: 0, key}, {op: 'confirm', id, rev: -1, key}, {op: 'confirm', id, rev: 1.5, key}, {op: 'confirm', id, key},
    {op: 'take', id, rev: 2, n: 0, due: '2026-12-29', key}, {op: 'take', id, rev: 2, n: 30001, due: '2026-12-29', key}, {op: 'take', id, rev: 2, n: 2900, due: '12/29', key},
    {op: 'take', id, rev: 2, n: '2900', due: '2026-12-29', key}, {op: 'trouble', id, rev: 4, why: 'other', key}, {op: 'trouble', id, rev: 4, key},
    {op: 'confirm', id, rev: 0}, {op: 'confirm', id, rev: 0, key: ''}, {op: 'confirm', id, rev: 0, key: 'short'}, {op: 'confirm', id, rev: 0, key: 'a'.repeat(65)},
    {op: 'confirm', id, rev: 0, key: '../../x/y'}, {op: 'confirm', id, rev: 0, key: {toString: () => key}}]) {
    const {out, went} = await crossed(() => solioHand.act(bad));
    assert.deepEqual([out, went], [VALUE, []], JSON.stringify(bad));
  }
  // 결과물 열기: 주문 번호와 판의 열쇠만 건너가고, 주소는 건너가지 않는다
  await once(() => solioHand.open({key, id, url: 'https://evil.example/'}), ['synk:solio-hand-open', {key, id}]);
  for (const bad of [undefined, {key}, {id}, {key, id: 'x'}, {key: 'short', id}, {key, id: 'https://synk.im/'}]) {
    const {out, went} = await crossed(() => solioHand.open(bad));
    assert.deepEqual([out, went], [VALUE, []], JSON.stringify(bad));
  }

  solioHand.onChanged(() => {});
  assert.equal(listeners.at(-1)[0], 'synk:solio-hand-changed');
});

test('solioCanon and solioDesign are frozen, use their own channels, and pass only rebuilt whitelisted values (디자인실 12-08)', async () => {
  const {exposed, calls, listeners} = load();
  const {solioCanon, solioDesign} = exposed[0][1];
  assert.ok(Object.isFrozen(solioCanon) && Object.isFrozen(solioDesign));
  assert.deepEqual(Object.keys(solioCanon), ['snapshot', 'noticeBoard', 'compareNotice', 'save', 'importBizplan', 'guideDraft', 'strengthen', 'revert', 'exportMarkdown', 'sendToBizplan', 'onChanged']);
  assert.deepEqual(Object.keys(solioDesign), ['snapshot', 'generate', 'selectDraft', 'revise', 'revert', 'exportHtml', 'exportReact', 'checkSlop', 'setPreference',
    'brandGenerate', 'brandConfirm', 'brandImportOffice', 'refsSelect', 'refsApplyPreset', 'refsAutoPick', 'refsAdd', 'refsRemove', 'packGenerate', 'packUpdate', 'packExport', 'mcpConnect', 'mcpDisconnect', 'mcpRotateToken',
    'mcpSkillText', 'mcpSaveSkill', 'onChanged']);
  let seen = calls.length;
  const sent = async p => { const out = await p; const fresh = calls.length > seen; seen = calls.length; return fresh ? plain(calls.at(-1)) : plain(out); };
  const VALUE = {ok: false, code: 'VALUE'};

  // 정본 (r6 A1·GA1: 전역 lastCanonStamp 폴백 없이 명시적 sessionStamp 필수)
  const ST = 'a'.repeat(32);
  assert.deepEqual(await sent(solioCanon.snapshot()), ['synk:solio-canon-snapshot']);
  const board = {op:'list', expectedVersion:3, sessionStamp:ST};
  const entry = {id:'', title:'공고', text:'제출서류: 계획서', deadline:'', sourceId:'', remind:false, checked:[]};
  const put = {...board,op:'put',item:entry,revision:0};
  for(const req of [board,{...board,op:'recommend'},{...board,op:'open',sourceId:'PBLN_000000000128381'},put]){
    assert.deepEqual(await sent(solioCanon.noticeBoard(req)),['synk:solio-canon-act','noticeBoard',req]);
  }
  for(const bad of [{...board,sessionStamp:''},{...board,memberId:'x'},{...board,op:'open',sourceId:'https://invalid.example'},
    {...put,item:{...entry,extra:'x'}},{...put,item:{...entry,checked:['x'.repeat(21)]}},{...put,revision:-1}]){
    assert.deepEqual(await sent(solioCanon.noticeBoard(bad)),VALUE);
  }
  const notice = {text: '\r\n'.repeat(299) + '가'.repeat(19402), expectedVersion: 3, sessionStamp: ST};
  assert.deepEqual(await sent(solioCanon.compareNotice(notice)), ['synk:solio-canon-act', 'compareNotice', notice]);
  for (const bad of [null, {}, {...notice, text: ' '}, {...notice, expectedVersion: '3'}, {...notice, sessionStamp: ''},
    {...notice, text: notice.text + '가'}, {...notice, text: '\n'.repeat(300) + '가'}, {...notice, text: '가\u0000'},
    {...notice, owner: 'x'}, {...notice, canon: {}}, {...notice, path: 'plan.md'}]) {
    assert.deepEqual(await sent(solioCanon.compareNotice(bad)), VALUE);
  }
  const canon = {identity: {brandName: '달빛', stage: 'idea'}, taste: {visualKeywords: ['따뜻함']}, competitors: [{name: 'A', url: 'https://a.example'}]};
  assert.deepEqual(await sent(solioCanon.save({canon, expectedVersion: 3, sessionStamp: ST, owner: 'x'})), ['synk:solio-canon-act', 'save', {canon, expectedVersion: 3, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.save({canon, expectedVersion: 3})), VALUE, 'r6 A1·GA1: sessionStamp 생략 시 거절');
  for (const bad of [{canon, expectedVersion: -1, sessionStamp: ST}, {canon, expectedVersion: '3', sessionStamp: ST}, {canon: 'x', expectedVersion: 1, sessionStamp: ST}, {canon: {a: () => 1}, expectedVersion: 1, sessionStamp: ST},
    {canon: {big: 'x'.repeat(4001)}, expectedVersion: 1, sessionStamp: ST}, {canon: {deep: {a: {b: {c: {d: {e: {f: 1}}}}}}}, expectedVersion: 1, sessionStamp: ST}, null, 'canon'])
    assert.deepEqual(await sent(solioCanon.save(bad)), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioCanon.importBizplan({expectedVersion: 0, sessionStamp: ST})), ['synk:solio-canon-act', 'importBizplan', {mode: 'fill-empty', expectedVersion: 0, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.importBizplan({mode: 'overwrite', expectedVersion: 2, sessionStamp: ST})), ['synk:solio-canon-act', 'importBizplan', {mode: 'overwrite', expectedVersion: 2, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.importBizplan({mode: 'replace-all', expectedVersion: 2, sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioCanon.guideDraft({expectedVersion: 1, sessionStamp: ST})), ['synk:solio-canon-act', 'guideDraft', {expectedVersion: 1, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.strengthen({section: 'taste', expectedVersion: 1, sessionStamp: ST})), ['synk:solio-canon-act', 'strengthen', {section: 'taste', expectedVersion: 1, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.strengthen({section: 'secrets', expectedVersion: 1, sessionStamp: ST})), VALUE);
  const hid = '20261208T010203Z-12345678-1234-4234-8234-123456789abc';
  assert.deepEqual(await sent(solioCanon.revert({historyId: hid, expectedVersion: 4, sessionStamp: ST})), ['synk:solio-canon-act', 'revert', {historyId: hid, expectedVersion: 4, sessionStamp: ST}]);
  for (const bad of ['../x', 'C:\\x', hid + 'x']) assert.deepEqual(await sent(solioCanon.revert({historyId: bad, expectedVersion: 1, sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioCanon.exportMarkdown('C:\\x.md')), ['synk:solio-canon-act', 'exportMarkdown', {}], '경로는 건너가지 않는다');
  assert.deepEqual(await sent(solioCanon.sendToBizplan({sessionStamp: ST, paths: ['/etc/passwd']})), ['synk:solio-canon-act', 'sendToBizplan', {sessionStamp: ST}]);
  assert.deepEqual(await sent(solioCanon.sendToBizplan({})), VALUE, 'r6 GA2: sendToBizplan도 sessionStamp 필수');

  // 디자인실 (r6 GA2: 변경 요청에 sessionStamp 필수)
  assert.deepEqual(await sent(solioDesign.snapshot()), ['synk:solio-design-snapshot']);
  assert.deepEqual(await sent(solioDesign.generate({format: 'landing', brief: '빵집\n랜딩', sessionStamp: ST})), ['synk:solio-design-act', 'generate',
    {format: 'landing', brief: '빵집\n랜딩', useCanon: true, useBrand: true, useRefs: true, slopCheck: true, includeImages: false, provider: null, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.generate({format: 'landing'})), VALUE, 'r6 GA2: 디자인 생성 sessionStamp 생략 거절');
  assert.deepEqual((await sent(solioDesign.generate({format: 'slides', includeImages: true, provider: 'byok:gemini', sessionStamp: ST})))[2].provider, 'byok:gemini');
  for (const bad of [{format: 'poster', sessionStamp: ST}, {format: 'landing', brief: 'x'.repeat(2001), sessionStamp: ST}, {format: 'landing', brief: 'a\u0000b', sessionStamp: ST}, {format: 'landing', includeImages: 'yes', sessionStamp: ST},
    {format: 'landing', provider: 'gpt', sessionStamp: ST}, {format: 'landing', path: 'C:\\x', sessionStamp: ST}, null, 'landing'])
    assert.deepEqual(await sent(solioDesign.generate(bad)), VALUE, JSON.stringify(bad));
  const rid = 'rev-abc123-12345678';
  assert.deepEqual(await sent(solioDesign.selectDraft({runId: 'run-abc123-12345678', draftId: 'B', sessionStamp: ST})), ['synk:solio-design-act', 'selectDraft', {runId: 'run-abc123-12345678', draftId: 'B', sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.selectDraft({runId: '../x', draftId: 'A', sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioDesign.revise({revisionId: rid, instruction: '단추를 크게', sessionStamp: ST})), ['synk:solio-design-act', 'revise', {revisionId: rid, instruction: '단추를 크게', slopCheck: true, provider: null, sessionStamp: ST}]);
  for (const bad of [{revisionId: rid, instruction: '  ', sessionStamp: ST}, {revisionId: 'REV', instruction: 'x', sessionStamp: ST}, {revisionId: rid, instruction: 'x', slopCheck: 1, sessionStamp: ST}])
    assert.deepEqual(await sent(solioDesign.revise(bad)), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioDesign.revert({revisionId: rid, sessionStamp: ST})), ['synk:solio-design-act', 'revert', {revisionId: rid, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.exportHtml({revisionId: rid})), ['synk:solio-design-act', 'exportHtml', {revisionId: rid}]);
  assert.deepEqual(await sent(solioDesign.exportHtml({revisionId: rid, target: '/tmp/x.html'})), VALUE, '저장 위치는 본체 저장 창만 정한다');
  assert.deepEqual(await sent(solioDesign.exportReact({revisionId: rid})), ['synk:solio-design-act', 'exportReact', {revisionId: rid, save: false}]);
  assert.deepEqual(await sent(solioDesign.checkSlop({html: '<p>x</p>'})), ['synk:solio-design-act', 'checkSlop', {html: '<p>x</p>', format: 'landing'}]);
  assert.deepEqual(await sent(solioDesign.checkSlop({html: '가'.repeat(70 * 1024)})), VALUE, '200KB 넘는 HTML');
  assert.deepEqual(await sent(solioDesign.setPreference({allowMcpImages: true, sessionStamp: ST})), ['synk:solio-design-act', 'setPreference', {allowMcpImages: true, sessionStamp: ST}]);
  for (const bad of [{sessionStamp: ST}, {allowMcpImages: true}, {preferredProvider: 'gpt', sessionStamp: ST}, {allowMcpImages: 'true', sessionStamp: ST}, {secret: 1, sessionStamp: ST}]) assert.deepEqual(await sent(solioDesign.setPreference(bad)), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioDesign.brandGenerate({about: {brandName: '달빛', work: '빵'}, sessionStamp: ST})), ['synk:solio-design-act', 'brandGenerate', {about: {brandName: '달빛', work: '빵'}, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.brandGenerate({about: {password: 'x'}, sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioDesign.brandConfirm({readId: 'brand-12345678', optionId: 'a1b2c3d4e5f6', custom: {palette: {primary: '#112233'}}, sessionStamp: ST})),
    ['synk:solio-design-act', 'brandConfirm', {readId: 'brand-12345678', optionId: 'a1b2c3d4e5f6', custom: {palette: {primary: '#112233'}}, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.brandConfirm({readId: 'brand-12345678', optionId: 'a1b2c3d4e5f6', custom: {palette: {primary: 'red'}}, sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioDesign.brandImportOffice({sessionStamp: ST})), ['synk:solio-design-act', 'brandImportOffice', {sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.refsSelect({ids: ['dark_tech', 'url-0123456789ab'], sessionStamp: ST})), ['synk:solio-design-act', 'refsSelect', {ids: ['dark_tech', 'url-0123456789ab'], sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.refsSelect({ids: ['a', 'b', 'c', 'd', 'e'], sessionStamp: ST})), VALUE);
  assert.deepEqual(await sent(solioDesign.refsApplyPreset({packId: 'warm_craft', sessionStamp: ST})), ['synk:solio-design-act', 'refsApplyPreset', {packId: 'warm_craft', sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.refsAutoPick({sessionStamp: ST})), ['synk:solio-design-act', 'refsAutoPick', {sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.refsAdd({url: 'https://example.com/a', label: '참고', sessionStamp: ST})), ['synk:solio-design-act', 'refsAdd', {url: 'https://example.com/a', label: '참고', sessionStamp: ST}]);
  for (const bad of [{url: 'http://example.com/', sessionStamp: ST}, {url: 'file:///etc/passwd', sessionStamp: ST}, {url: 'C:\\x', sessionStamp: ST}, {url: 'https://example.com/', label: 'a\nb', sessionStamp: ST}])
    assert.deepEqual(await sent(solioDesign.refsAdd(bad)), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioDesign.refsRemove({id: 'url-0123456789ab', sessionStamp: ST})), ['synk:solio-design-act', 'refsRemove', {id: 'url-0123456789ab', sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.refsRemove({id: 'dark_tech', sessionStamp: ST})), VALUE);
  for (const action of ['mcpConnect', 'mcpDisconnect', 'mcpRotateToken']) {
    assert.deepEqual(await sent(solioDesign[action]({hostId: 'cursor', sessionStamp: ST})), ['synk:solio-design-act', action, {hostId: 'cursor', sessionStamp: ST}]);
    assert.deepEqual(await sent(solioDesign[action]({hostId: 'vscode', sessionStamp: ST})), VALUE);
  }
  assert.deepEqual(await sent(solioDesign.mcpSkillText()), ['synk:solio-design-act', 'mcpSkillText', {}]);
  assert.deepEqual(await sent(solioDesign.mcpSaveSkill({path: '/tmp/SKILL.md'})), VALUE, '스킬 저장 위치도 본체 저장 창만 정한다');

  // 브랜드 팩(12-08 6번째 방): 쓰기 둘은 sessionStamp 필수, 내보내기는 정해진 형식 이름만, 경로와 여분 칸은 건너지 않는다
  assert.deepEqual(await sent(solioDesign.packGenerate({sessionStamp: ST})), ['synk:solio-design-act', 'packGenerate', {module: 'all', useAi: false, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.packGenerate({module: 'hooks', useAi: true, sessionStamp: ST})), ['synk:solio-design-act', 'packGenerate', {module: 'hooks', useAi: true, sessionStamp: ST}]);
  for (const bad of [{module: 'all'}, {module: 'all', sessionStamp: 'x'.repeat(32)}, {module: 'logo', sessionStamp: ST}, {useAi: 'yes', sessionStamp: ST}, {module: 'all', path: 'C:\\x', sessionStamp: ST}, null, 'all'])
    assert.deepEqual(await sent(solioDesign.packGenerate(bad)), VALUE, JSON.stringify(bad));
  const faqs = [{q: '배송은요?', a: '매달 첫째 주에\n보냅니다.'}];
  assert.deepEqual(await sent(solioDesign.packUpdate({module: 'ambassador', patch: {targetUrl: 'https://shop.example.com', faqs}, sessionStamp: ST})),
    ['synk:solio-design-act', 'packUpdate', {module: 'ambassador', patch: {targetUrl: 'https://shop.example.com', faqs}, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.packUpdate({module: 'sound', patch: {tempoBpm: 120, keySignature: 'A minor'}, sessionStamp: ST})),
    ['synk:solio-design-act', 'packUpdate', {module: 'sound', patch: {tempoBpm: 120, keySignature: 'A minor'}, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.packUpdate({module: 'certificate', patch: {similarityChecked: true}, sessionStamp: ST})),
    ['synk:solio-design-act', 'packUpdate', {module: 'certificate', patch: {similarityChecked: true}, sessionStamp: ST}]);
  for (const bad of [{module: 'hooks', patch: {aspect: '1:1'}}, {module: 'hooks', patch: {aspect: '1:1'}, sessionStamp: ST, extra: 1}, {module: 'hooks', patch: {}, sessionStamp: ST},
    {module: 'hooks', patch: {path: 'C:\\x'}, sessionStamp: ST}, {module: 'presets', patch: {aspect: '1:1'}, sessionStamp: ST}, {module: 'certificate', patch: {similarityChecked: 'yes'}, sessionStamp: ST},
    {module: 'hooks', patch: {productFocus: 'a\nb'}, sessionStamp: ST}, {module: 'ambassador', patch: {faqs: []}, sessionStamp: ST}, {module: 'ambassador', patch: {faqs: [{q: 'x', a: 'y', z: 1}]}, sessionStamp: ST},
    {module: 'ambassador', patch: {faqs: new Array(6).fill({q: 'x', a: 'y'})}, sessionStamp: ST}, {module: 'nope', patch: {a: 'b'}, sessionStamp: ST}, {module: 'hooks', patch: 'x', sessionStamp: ST}])
    assert.deepEqual(await sent(solioDesign.packUpdate(bad)), VALUE, JSON.stringify(bad));
  for (const format of ['presets-json', 'presets-md', 'hooks-md', 'certificate-html', 'sound-md', 'ambassador-html', 'ambassador-qr-svg'])
    assert.deepEqual(await sent(solioDesign.packExport({format})), ['synk:solio-design-act', 'packExport', {format}]);
  for (const bad of [{format: 'exe'}, {format: 'hooks-md', path: '/tmp/x.md'}, {format: 'hooks-md', sessionStamp: ST}, {}, null])
    assert.deepEqual(await sent(solioDesign.packExport(bad)), VALUE, JSON.stringify(bad));

  solioCanon.onChanged(() => {});
  solioDesign.onChanged(() => {});
  assert.deepEqual(listeners.slice(-2).map(x => x[0]), ['synk:solio-canon-changed', 'synk:solio-design-changed']);
});

test('solioDesign brand pack 10 (12-08): the five new modules pass strict whitelists for packGenerate, packUpdate and packExport, and refuse bad values, paths and missing stamps', async () => {
  const {exposed, calls} = load();
  const {solioDesign} = exposed[0][1];
  let seen = calls.length;
  const sent = async p => { const out = await p; const fresh = calls.length > seen; seen = calls.length; return fresh ? plain(calls.at(-1)) : plain(out); };
  const VALUE = {ok: false, code: 'VALUE'};
  const ST = 'd'.repeat(32);
  for (const module of ['goods', 'stickers', 'compliance', 'localization', 'rulebook'])
    assert.deepEqual(await sent(solioDesign.packGenerate({module, sessionStamp: ST})), ['synk:solio-design-act', 'packGenerate', {module, useAi: false, sessionStamp: ST}], module);
  assert.deepEqual(await sent(solioDesign.packGenerate({module: 'localization', useAi: true, sessionStamp: ST})), ['synk:solio-design-act', 'packGenerate', {module: 'localization', useAi: true, sessionStamp: ST}]);
  assert.deepEqual(await sent(solioDesign.packGenerate({module: 'goods'})), VALUE, '새 모듈도 sessionStamp 필수');
  const good = {
    goods: {itemName: '달이', productTypes: '컵홀더, 택배 박스', stickerShape: 'arch', bleedMm: 4, stampInk: '#0A3D62'},
    stickers: {characterName: '달이', speechStyle: 'polite', channels: '카카오톡 채널'},
    compliance: {brandName: '달빛 공방', adChannels: '쿠팡', aiUsageScope: '모델 이미지', disclosureStyle: 'detailed', hasHealthClaim: true},
    localization: {brandName: '달빛 공방', heroProduct: '손잡이 머그', keyBenefit: '손에 꼭\n맞는 곡선', pricePoint: '19달러', activeLang: 'zh'},
    rulebook: {brandName: '달빛 공방', modelName: '달이', allowedAngles: '정면과 45도', forbiddenLook: '네온\n조명', captionRule: '한 줄 16자', tuningIncluded: false},
  };
  for (const [module, patch] of Object.entries(good))
    assert.deepEqual(await sent(solioDesign.packUpdate({module, patch, sessionStamp: ST})), ['synk:solio-design-act', 'packUpdate', {module, patch, sessionStamp: ST}], module);
  for (const stickerShape of ['round', 'rounded', 'arch', 'diecut']) assert.equal((await sent(solioDesign.packUpdate({module: 'goods', patch: {stickerShape}, sessionStamp: ST})))[1], 'packUpdate');
  for (const bleedMm of [2, 3, 4, 5]) assert.equal((await sent(solioDesign.packUpdate({module: 'goods', patch: {bleedMm}, sessionStamp: ST})))[1], 'packUpdate');
  for (const bad of [
    {module: 'goods', patch: {bleedMm: 9}}, {module: 'goods', patch: {bleedMm: 1}}, {module: 'goods', patch: {bleedMm: 3.5}}, {module: 'goods', patch: {bleedMm: '3'}},
    {module: 'goods', patch: {stampInk: 'red'}}, {module: 'goods', patch: {stampInk: '#12345'}}, {module: 'goods', patch: {stampInk: '#GGGGGG'}}, {module: 'goods', patch: {stampInk: '#0A3D62;x'}},
    {module: 'goods', patch: {stickerShape: 'star'}}, {module: 'goods', patch: {path: 'C:/x'}}, {module: 'goods', patch: {speechStyle: 'polite'}},
    {module: 'stickers', patch: {speechStyle: 'casual'}}, {module: 'stickers', patch: {characterName: 'a\nb'}},
    {module: 'compliance', patch: {disclosureStyle: 'none'}}, {module: 'compliance', patch: {hasHealthClaim: 'yes'}},
    {module: 'localization', patch: {activeLang: 'fr'}}, {module: 'localization', patch: {activeLang: 'en', file: '/tmp/x'}}, {module: 'localization', patch: {heroProduct: 'a\nb'}},
    {module: 'rulebook', patch: {tuningIncluded: 1}}, {module: 'rulebook', patch: {captionRule: 'x'.repeat(513)}}, {module: 'rulebook', patch: {}},
  ]) assert.deepEqual(await sent(solioDesign.packUpdate({...bad, sessionStamp: ST})), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioDesign.packUpdate({module: 'goods', patch: {bleedMm: 3}})), VALUE, '쓰기는 sessionStamp 필수');
  assert.deepEqual(await sent(solioDesign.packUpdate({module: 'goods', patch: {bleedMm: 3}, sessionStamp: 'z'.repeat(32)})), VALUE);
  for (const format of ['goods-html', 'goods-diecut-svg', 'goods-stamp-svg', 'stickers-html', 'stickers-json', 'compliance-html', 'compliance-md', 'localization-md', 'localization-json', 'rulebook-html', 'rulebook-md'])
    assert.deepEqual(await sent(solioDesign.packExport({format})), ['synk:solio-design-act', 'packExport', {format}], format);
  for (const bad of [{format: 'goods-png'}, {format: 'goods-html', path: '/tmp/x.html'}, {format: 'rulebook-pdf'}])
    assert.deepEqual(await sent(solioDesign.packExport(bad)), VALUE, JSON.stringify(bad));
});

test('solioCanon.guideDraft passes an optional unsaved draft rebuilt to the four canon sections and competitors only (GA8 · GA10)', async () => {
  const {exposed, calls} = load();
  const {solioCanon} = exposed[0][1];
  let seen = calls.length;
  const sent = async p => { const out = await p; const fresh = calls.length > seen; seen = calls.length; return fresh ? plain(calls.at(-1)) : plain(out); };
  const VALUE = {ok: false, code: 'VALUE'};
  const ST = 'b'.repeat(32);
  // 생략하면 예전처럼 판 번호와 세션 도장만 건너간다
  assert.deepEqual(await sent(solioCanon.guideDraft({expectedVersion: 2, sessionStamp: ST})), ['synk:solio-canon-act', 'guideDraft', {expectedVersion: 2, sessionStamp: ST}]);
  // 정해진 네 칸과 경쟁사(competitors)의 정해진 이름만 새 객체로 다시 지어 건넌다(다른 칸 · 다른 이름은 건너가지 않는다)
  const draft = {identity: {brandName: '달빛', stage: 'idea', owner: 'x'}, essence: {problem: '아침 빵이 없다'}, audience: {},
    taste: {visualKeywords: ['따뜻함', '손글씨']}, competitors: [{name: 'A', extra: 1}], secrets: {token: 'sk-xxx'}};
  const [channel, action, value] = await sent(solioCanon.guideDraft({expectedVersion: 3, sessionStamp: ST, draft, other: 1}));
  assert.deepEqual([channel, action], ['synk:solio-canon-act', 'guideDraft']);
  assert.deepEqual(value, {expectedVersion: 3, sessionStamp: ST, draft: {identity: {brandName: '달빛', stage: 'idea'}, essence: {problem: '아침 빵이 없다'}, audience: {},
    taste: {visualKeywords: ['따뜻함', '손글씨']}, competitors: [{name: 'A', url: '', note: ''}]}});
  assert.notEqual(calls.at(-1)[2].draft, draft, '화면이 준 객체를 그대로 넘기지 않는다');
  assert.notEqual(calls.at(-1)[2].draft.identity, draft.identity);
  // 꼴이 틀린 초안은 통째로 거절한다
  for (const bad of ['x', [], null, {identity: 'x'}, {identity: {brandName: 1}}, {identity: {stage: 'boss'}}, {taste: {visualKeywords: '따뜻함'}},
    {taste: {visualKeywords: [1]}}, {essence: {problem: 'x'.repeat(4001)}}, {taste: {visualKeywords: Array(41).fill('a')}}, {essence: {problem: () => 1}},
    {essence: {problem: {deep: 'x'}}}])
    assert.deepEqual(await sent(solioCanon.guideDraft({expectedVersion: 1, sessionStamp: ST, draft: bad})), VALUE, JSON.stringify(bad));
  assert.deepEqual(await sent(solioCanon.guideDraft({expectedVersion: -1, sessionStamp: ST, draft: {}})), VALUE);
});

test('솔리오 수집은 네 동작과 계정 열쇠, 나라 코드만 보내고 기존 자료와 본 표시를 연다',async()=>{
  const {exposed,calls}=load(),{office}=exposed[0][1],accountKey='member_001';
  calls.length=0;
  await office.collectSnapshot();
  await office.collectAct('on',{accountKey});
  await office.collectAct('off',{accountKey});
  await office.collectAct('country',{accountKey,code:'KR'});
  await office.collectAct('nudge');
  await office.collectAct('nudge',{accountKey});
  await office.featureSnapshot('contests','solio');
  await office.featureAction('competitors','solio','seen',{});
  assert.deepEqual(plain(calls),[
    ['synk:solio-collect-snapshot'],['synk:solio-collect-act',{action:'on',accountKey}],
    ['synk:solio-collect-act',{action:'off',accountKey}],['synk:solio-collect-act',{action:'country',accountKey,code:'KR'}],
    ['synk:solio-collect-act',{action:'nudge'}],['synk:solio-collect-act',{action:'nudge',accountKey}],['synk:office-feature-snapshot','contests','solio'],
    ['synk:office-feature-action','competitors','solio','seen',{}],
  ]);
  for(const [action,args] of [['on'],['off',{accountKey:123}],['on',{accountKey,confirm:true}],['read',{accountKey}],
    ['country',{accountKey,code:'KOR'}],['country',{code:'KR'}],['nudge',{provider:'codex'}],['nudge',null]]){
    assert.deepEqual(plain(await office.collectAct(action,args)),{ok:false,code:'VALUE'});
  }
  assert.equal(calls.length,8);
});

/* 사업계획서 동의(2026-12-26): 화면이 띄운 목록의 지문만 건너간다. 이것을 떨어뜨리면 본체가 늘 거절해 심사가 시작되지 않는다 */
test('the consent signature reaches the main process alone, and a malformed one never leaves the page', async () => {
  const {exposed, calls} = load(), act = exposed[0][1].solioBizplan.act, at = calls.length, sig = 'a'.repeat(64);
  await act('consent', {dataSignature: sig, path: 'C:/x'});
  await act('consent', {dataSignature: 'none'});
  await act('cancel', {dataSignature: sig});
  assert.deepEqual(plain(calls.slice(at)), [['synk:solio-bizplan-action', 'consent', {dataSignature: sig}], ['synk:solio-bizplan-action', 'consent', {dataSignature: 'none'}], ['synk:solio-bizplan-action', 'cancel', {}]]);
  for (const bad of [undefined, {}, {dataSignature: 'A'.repeat(64)}, {dataSignature: ['none']}, {dataSignature: 'a'.repeat(63)}]) assert.deepEqual(plain(await act('consent', bad)), {ok: false, code: 'VALUE'});
  assert.equal(calls.length, at + 3);
});
