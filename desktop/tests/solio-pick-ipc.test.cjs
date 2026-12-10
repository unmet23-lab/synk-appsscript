'use strict';
// Solio Pick IPC 8종(WaveA_정밀계약_20261209.md 1.2절): preload의 닫힌 화이트리스트 · 스코프 필수 · 크기 상한 · 정밀 시크릿 경계와 main의 채널 등록.
// preload는 vm에서 가짜 electron으로 돌린다. 자료는 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const E = require('../src/solio-pick-engine.cjs');

function loadBridge() {
  const calls = [];
  let bridge;
  const electron = {
    contextBridge: { exposeInMainWorld(name, value) { if (name === 'synkDesktop') bridge = value; } },
    // vm 안의 객체는 다른 영역이라 평범한 값으로 옮겨 적는다
    ipcRenderer: Object.assign(new EventEmitter(), { invoke(...args) { calls.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } }),
    webUtils: { getPathForFile: () => '' },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), { require(name) { assert.equal(name, 'electron'); return electron; } });
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(calls.splice(0), [['synk:auth-key']]);
  return { pick: bridge.solioPick, calls };
}
const SELF = { compartmentId: 'personal', scopeKind: 'self' };
const CLIENT = { compartmentId: 'company', scopeKind: 'client', projectId: 'acme-1' };
const cand = (id, content = '본문 ' + id, extra = {}) => ({ id, title: '제목', revealLabel: '이름', kind: 'text', content, attrs: { copyTone: 'warm' }, ...extra });
const CHANNELS = ['synk:solio-pick-snapshot', 'synk:solio-pick-start-session', 'synk:solio-pick-record-vote', 'synk:solio-pick-apply-rubric-rule', 'synk:solio-pick-unlink-motif-rule', 'synk:solio-pick-toggle-rubric-pin', 'synk:solio-pick-delete-rubric-rule', 'synk:solio-pick-clear-history'];

test('preload exposes exactly the eight actions and sends rebuilt scope-carrying payloads on their own channels', async () => {
  const { pick, calls } = loadBridge();
  assert.deepEqual([...Object.keys(pick)], [...E.PICK_IPC_ACTIONS]);
  assert.ok(Object.isFrozen(pick));
  const key = 'copy_tone|copyTone|concise|adopt';
  await pick.snapshot({ ...SELF });
  await pick.startSession({ ...CLIENT, domain: 'copy_tone', candidates: [cand('a'), cand('b')] });
  await pick.recordVote({ ...SELF, sessionId: 'a'.repeat(24), matchId: 'm1', outcome: 'both_bad', reasonChip: 'trust' });
  await pick.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt', motif: true });
  await pick.unlinkMotifRule({ ...SELF, key });
  await pick.toggleRubricPin({ ...SELF, key, pinned: true });
  await pick.deleteRubricRule({ ...SELF, key });
  await pick.clearHistory({ ...CLIENT });
  assert.deepEqual(calls.map(c => c[0]), CHANNELS);
  assert.deepEqual(calls[0][1], SELF);
  assert.deepEqual(calls[1][1], { ...CLIENT, domain: 'copy_tone', candidates: [cand('a'), cand('b')] });
  assert.deepEqual(calls[2][1], { ...SELF, sessionId: 'a'.repeat(24), matchId: 'm1', outcome: 'both_bad', reasonChip: 'trust' });
  assert.deepEqual(calls[3][1], { ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt', motif: true });
  assert.deepEqual(calls[5][1], { ...SELF, key, pinned: true });
  assert.deepEqual(calls[7][1], CLIENT);
  for (const [, payload] of calls) assert.ok(['personal', 'company'].includes(payload.compartmentId) && ['self', 'client'].includes(payload.scopeKind));
});

test('preload refuses missing or bad scopes, reserved project ids, extra keys, free reason strings and unknown attrs without calling main', async () => {
  const { pick, calls } = loadBridge();
  const refused = [
    pick.snapshot(), pick.snapshot({}), pick.snapshot({ scopeKind: 'self' }), pick.snapshot({ compartmentId: 'team', scopeKind: 'self' }),
    pick.snapshot({ ...SELF, projectId: 'acme' }), pick.snapshot({ compartmentId: 'personal', scopeKind: 'client' }),
    ...['self', 'default', 'global', 'ACME', '../x'].map(projectId => pick.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId })),
    pick.snapshot({ ...SELF, member: 'someone' }), pick.clearHistory({ ...SELF, path: '/tmp' }),
    pick.recordVote({ ...SELF, sessionId: 'a'.repeat(24), matchId: 'm1', outcome: 'left', reasonChip: '그냥' }),
    pick.recordVote({ ...SELF, sessionId: 'nope', matchId: 'm1', outcome: 'left' }),
    pick.recordVote({ ...SELF, sessionId: 'a'.repeat(24), matchId: 'm1', outcome: 'draw' }),
    pick.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'loud', polarity: 'adopt' }),
    pick.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'toString', attrValue: 'x', polarity: 'adopt' }),
    pick.toggleRubricPin({ ...SELF, key: 'copy_tone|copyTone|concise|adopt', pinned: 'yes' }),
    pick.deleteRubricRule({ ...SELF, key: '../../etc' }),
    pick.startSession({ ...SELF, domain: 'poster', candidates: [cand('a'), cand('b')] }),
    pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), cand('b', '둘', { attrs: { mood: 'x' } })] }),
    pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), cand('a')] }),
    pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), { ...cand('b'), html: '<p>' }] }),
  ];
  for (const r of await Promise.all(refused)) assert.equal(r.code, 'VALUE');
  assert.equal((await pick.notAnAction?.({})), undefined);
  assert.deepEqual(calls, [], '본체 호출 0회');
});

test('preload size and count limits: TOO_FEW, TOO_MANY, 200,000 characters per candidate and 1.6M in total', async () => {
  const { pick, calls } = loadBridge();
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a')] })).code, 'TOO_FEW');
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: Array.from({ length: 17 }, (_, i) => cand('c' + i)) })).code, 'TOO_MANY');
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', 'x'.repeat(200001)), cand('b')] })).code, 'VALUE');
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: Array.from({ length: 9 }, (_, i) => cand('c' + i, 'y'.repeat(190000))) })).code, 'VALUE');
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', 'x'.repeat(200000)), cand('b')] })).ok, true);
  assert.equal(calls.length, 1);
});

test('preload secret boundary: real token shapes are stopped before main, mask-icon and task-list pass', async () => {
  const { pick, calls } = loadBridge();
  const secrets = ['sk-' + 'Z'.repeat(24), 'sk-ant-' + 'a1B2'.repeat(6), 'ghp_' + 'q'.repeat(24), 'github_pat_' + 'A'.repeat(30), 'AIza' + 'c'.repeat(35), 'AKIA' + 'Q'.repeat(16), '-----BEGIN PRIVATE KEY-----', 'Bearer ' + 'x'.repeat(30)];
  for (const s of secrets) {
    assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', '앞 ' + s + ' 뒤'), cand('b')] })).code, 'SECRET_DETECTED', s);
    assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', '본문', { title: s.slice(0, 100) }), cand('b')] })).code, 'SECRET_DETECTED', 'title ' + s);
  }
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a', '본문', { revealLabel: 'password=supersecret1' }), cand('b')] })).code, 'SECRET_DETECTED');
  assert.deepEqual(calls, []);
  const ok = await pick.startSession({ ...SELF, domain: 'design_visual', candidates: [cand('a', '<link rel="mask-icon" href="m.svg"><ul class="task-list">sk-telecom-brand-guidelines</ul>', { kind: 'html' }), cand('b', '대표 02-123-4567 hello@company.example')] });
  assert.equal(ok.ok, true);
  assert.equal(calls.length, 1);
  // 영속 필드(projectId)에 비밀값 꼴이 오면 막는다(꼴이 맞지 않아 VALUE이거나 SECRET_DETECTED)
  assert.notEqual((await pick.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId: 'password=abcdefgh1' })).ok, true);
});

test('GA9 · GB10: a projectId that passes the scope grammar but is a token shape is SECRET_DETECTED before main, for every action', async () => {
  const { pick, calls } = loadBridge();
  const projectId = 'sk-' + 'abcdefghijklmnopqrstuvwx';
  assert.match(projectId, /^[a-z0-9][a-z0-9_-]{0,47}$/, '스코프 문법에 맞는 합성 값');
  const scope = { compartmentId: 'personal', scopeKind: 'client', projectId };
  const key = 'copy_tone|copyTone|concise|adopt';
  const all = [pick.snapshot(scope), pick.clearHistory(scope), pick.startSession({ ...scope, domain: 'copy_tone', candidates: [cand('a'), cand('b')] }),
    pick.recordVote({ ...scope, sessionId: 'a'.repeat(24), matchId: 'm1', outcome: 'left' }), pick.applyRubricRule({ ...scope, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' }),
    pick.unlinkMotifRule({ ...scope, key }), pick.toggleRubricPin({ ...scope, key, pinned: true }), pick.deleteRubricRule({ ...scope, key }),
    pick.snapshot({ compartmentId: 'personal', scopeKind: 'self', projectId }), pick.snapshot({ compartmentId: 'team', scopeKind: 'client', projectId })];
  for (const r of await Promise.all(all)) assert.equal(r.code, 'SECRET_DETECTED');
  assert.deepEqual(calls, [], 'IPC로 건너가지 않는다');
  assert.equal((await pick.snapshot({ compartmentId: 'personal', scopeKind: 'client', projectId: 'sk-abcdefghij-guidelines' })).ok, true, '비밀값 꼴이 아닌 sk- 낱말은 지나간다');
});

test('GA10: preload refuses attrKey values that are not string own keys (arrays coerce to a key name otherwise)', async () => {
  const { pick, calls } = loadBridge();
  for (const attrKey of [['copyTone'], 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal((await pick.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey, attrValue: 'concise', polarity: 'adopt' })).code, 'VALUE', String(attrKey));
  }
  assert.equal((await pick.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: ['concise'], polarity: 'adopt' })).code, 'VALUE');
  assert.equal((await pick.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), cand('b', '둘', { attrs: JSON.parse('{"__proto__":"x"}') })] })).code, 'VALUE');
  assert.deepEqual(calls, []);
});

test('main registers the same eight channels through the platform host gate, and the preload list matches the engine', () => {
  // 주석 줄과 줄 끝 주석을 걷은 활성 코드에서만 찾는다(주석에 남은 옛 등록문으로 통과하지 않게)
  const active = src => src.split(/\r?\n/).filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
  const main = active(fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8'));
  assert.equal(active('// const SOLIO_PICK_CHANNELS=Object.freeze({})\n  /* x */\nreal()'), 'real()', '주석 줄은 빠진다');
  const table = main.match(/const SOLIO_PICK_CHANNELS=Object\.freeze\((\{[^}]*\})\)/);
  assert.ok(table, 'main의 채널 표');
  const map = JSON.parse(table[1].replace(/'/g, '"').replace(/(\w+):/g, '"$1":'));
  assert.deepEqual(Object.keys(map), [...E.PICK_IPC_ACTIONS]);
  assert.deepEqual(Object.values(map).map(n => 'synk:solio-pick-' + n), CHANNELS);
  assert.match(main, /\.\.\.Object\.fromEntries\(Object\.entries\(SOLIO_PICK_CHANNELS\)\.map\(\(\[action,name\]\)=>\['synk:solio-pick-'\+name,input=>solioHostCall\(solioPick,service=>service\[action\]\(input\)\)\]\)\)/, '활성 코드에서 8종을 한 번에 등록한다');
  assert.match(main, /solioPickService\?\.accountChanged\(\)/, '계정 전환 때 메모리의 비교를 버린다');
  assert.match(main, /createSolioPickHost\(\{userData:app\.getPath\('userData'\),getAuthState:accountStatus,/);
  // 모티프는 공개 API 넷만 건넨다
  const motif = main.match(/motif:\{([^}]*)\}/)[1];
  assert.deepEqual([...motif.matchAll(/(\w+):i=>solioMotif\(\)\.(\w+)\(i\)/g)].map(m => [m[1], m[2]]), [['snapshot', 'snapshot'], ['upsertOverlay', 'upsertOverlay'], ['deleteOverlay', 'deleteOverlay'], ['feedbackTone', 'feedbackTone']]);
  const preload = active(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'));
  const ch = preload.match(/const CH=(\{snapshot:'snapshot'[^}]*\})/)[1];
  assert.deepEqual(JSON.parse(ch.replace(/'/g, '"').replace(/(\w+):/g, '"$1":')), map, 'preload와 main의 채널 표가 같다');
});

test('the engine host re-validates what main receives: AUTH_CHANGED is the canonical code and scope is required on every action', async () => {
  const os = require('node:os'), path = require('node:path');
  const st = { signedIn: true, account: { synk_user_id: '30000000-0000-4000-8000-0000000000d1' }, sessionGeneration: 1 };
  const host = E.createSolioPickHost({ userData: fs.mkdtempSync(path.join(os.tmpdir(), 'solio-pick-ipc-')), getAuthState: () => st });
  for (const action of E.PICK_IPC_ACTIONS) assert.equal((await host[action]({})).code, 'VALUE', action);
  assert.equal((await host.snapshot({ ...SELF, extra: 1 })).code, 'VALUE');
  const s = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('a'), cand('b')] });
  st.sessionGeneration = 2;
  const res = await host.recordVote({ ...SELF, sessionId: s.sessionId, matchId: s.match.matchId, outcome: 'left' });
  assert.equal(res.code, 'AUTH_CHANGED');
});

test('wiring GA1: main only clears Solio Pick sessions when the signed-in account or sessionGeneration actually changes, not on same-account token refresh', () => {
  const src = fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8');
  assert.match(src, /const solioPickKeyOf=s=>\{const id=s\?\.signedIn===true\?s\.account\?\.synk_user_id:renewingAccount\(\);return typeof id==='string'&&id\?`\$\{id\}:\$\{s\?\.sessionGeneration\}`:'';\};/);
  assert.match(src, /if\(pickKey!==solioPickAuthKey\)\{solioPickAuthKey=pickKey;solioPickService\?\.accountChanged\(\);\}/);
  // 실제 판정식 시뮬레이션: 같은 회원·같은 세대 토큰 갱신(restoring 포함)은 accountChanged를 부르지 않고, 세대 변경·계정 전환·로그아웃만 부른다
  let renewing = null;
  const keyOf = s => { const id = s?.signedIn === true ? s.account?.synk_user_id : renewing; return typeof id === 'string' && id ? `${id}:${s?.sessionGeneration}` : ''; };
  let last = keyOf({ signedIn: true, account: { synk_user_id: 'u1' }, sessionGeneration: 1 });
  let cleared = 0;
  const onChange = s => { const k = keyOf(s); if (k !== last) { last = k; cleared += 1; } };
  renewing = 'u1';
  onChange({ signedIn: false, status: 'restoring', account: null, sessionGeneration: 1 });
  renewing = null;
  onChange({ signedIn: true, account: { synk_user_id: 'u1' }, sessionGeneration: 1 });
  assert.equal(cleared, 0, '같은 회원 · 같은 세대 토큰 갱신은 비교 세션을 지우지 않는다');
  onChange({ signedIn: true, account: { synk_user_id: 'u1' }, sessionGeneration: 2 });
  assert.equal(cleared, 1, '세대 변경 시 즉시 지운다');
  onChange({ signedIn: true, account: { synk_user_id: 'u2' }, sessionGeneration: 2 });
  assert.equal(cleared, 2, '회원 전환 시 즉시 지운다');
  onChange({ signedIn: false, account: null, sessionGeneration: 2 });
  assert.equal(cleared, 3, '로그아웃 시 즉시 지운다');
});
