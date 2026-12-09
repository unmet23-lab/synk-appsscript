'use strict';
// Solio Pick ↔ 내 모티프 브리지(WaveA_정밀계약_20261209.md 1.1절 v3.1): [Pick] 마커 보호 병합, 사용자 원문 보존 해제, unlinkMotifRule 로컬 유지,
// SLOT_USER_MODIFIED · SLOT_USER_CONTENT_FULL 영구 비재시도, pendingMotifOps 재시도, wipe_epoch 감지와 lastMotifWipeEpoch 갱신, scopeKind !== 'self' 거부.
// 모티프는 공개 API 넷(snapshot, upsertOverlay, deleteOverlay, feedbackTone)만 가진 가짜다. 자료는 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const E = require('../src/solio-pick-engine.cjs');
const B = require('../src/solio-pick-motif-bridge.cjs');

const ACCOUNT = '30000000-0000-4000-8000-0000000000b1';
const SELF = { compartmentId: 'personal', scopeKind: 'self' };
const CLIENT = { compartmentId: 'personal', scopeKind: 'client', projectId: 'acme' };
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const SLOT = 'personal|creative_leisure|draft_format';

/* 실제 solio-motif-desktop.cjs처럼 도메인당 6슬롯 상한(OVERLAY_LIMIT_REACHED)과 선택적 CAS(expectedWipeEpoch, expectedValue)를 따른다.
   wipe_finalized_epoch도 실제처럼 낸다: requestWipe는 wipe_epoch만 올리고(유예), cancelWipe는 유예만 내리며, 확정 파기(finalizeWipe)만 확정 세대를 올린다.
   hooks.snapshot · upsert · delete는 모티프가 값을 바꾸기 전에, hooks.afterUpsert는 바꾼 뒤 응답 전에 부른다 */
function fakeMotif({ epoch = 0 } = {}) {
  const slots = {}, calls = [], hooks = {};
  let failNext = null;
  const casOf = (input, key) => {
    if (typeof input.expectedWipeEpoch === 'number' && input.expectedWipeEpoch !== m.epoch[input.compartmentId]) return { ok: false, code: 'WIPE_EPOCH_STALE' };
    if ((typeof input.expectedValue === 'string' || input.expectedValue === null) && (slots[key] ?? null) !== input.expectedValue) return { ok: false, code: 'OVERLAY_CONFLICT' };
    return null;
  };
  const m = {
    epoch: { personal: epoch, company: 0 }, finalized: { personal: epoch, company: 0 }, pendingWipe: { personal: null, company: null }, slots, calls, hooks,
    fail(code) { failNext = code; },
    requestWipe(c = 'personal') { m.epoch[c] += 1; m.pendingWipe[c] = { finalize_at: '2099-01-01T00:00:00.000Z', target_wipe_epoch: m.epoch[c] }; },
    cancelWipe(c = 'personal') { m.pendingWipe[c] = null; },
    /* 확정 파기: 칸의 슬롯을 모두 지우고 wipe_epoch와 확정 세대를 함께 올린다 */
    finalizeWipe(target, c = 'personal') {
      const t = target ?? Math.max(m.epoch[c], m.finalized[c] + 1);
      m.epoch[c] = t; m.finalized[c] = t; m.pendingWipe[c] = null;
      for (const k of Object.keys(slots)) if (k.startsWith(c + '|')) delete slots[k];
    },
    async snapshot({ compartmentId }) {
      calls.push(['snapshot', compartmentId]);
      await hooks.snapshot?.();
      const ov = {};
      for (const [k, v] of Object.entries(slots)) { const [c, gd, sk] = k.split('|'); if (c === compartmentId) (ov[gd] ??= {})[sk] = { value: v }; }
      return { ok: true, wipe_epoch: m.epoch[compartmentId], wipe_finalized_epoch: m.finalized[compartmentId], pending_wipe: m.pendingWipe[compartmentId], domain_overlays: m.pendingWipe[compartmentId] ? {} : ov };
    },
    async upsertOverlay(input) {
      const { compartmentId, guideDomain, slotKey, value } = input;
      calls.push(['upsert', compartmentId, guideDomain, slotKey, value]);
      await hooks.upsert?.(input);
      if (failNext) { const code = failNext; failNext = null; return { ok: false, code }; }
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 240) return { ok: false, code: 'VALUE' };
      const key = `${compartmentId}|${guideDomain}|${slotKey}`;
      const cas = casOf(input, key);
      if (cas) return cas;
      const used = Object.keys(slots).filter(k => k.startsWith(`${compartmentId}|${guideDomain}|`));
      if (!(key in slots) && used.length >= 6) return { ok: false, code: 'OVERLAY_LIMIT_REACHED' };
      slots[key] = value.trim();
      await hooks.afterUpsert?.(input);
      return { ok: true };
    },
    async deleteOverlay(input) {
      const { compartmentId, guideDomain, slotKey } = input;
      calls.push(['delete', compartmentId, guideDomain, slotKey]);
      await hooks.delete?.(input);
      if (failNext) { const code = failNext; failNext = null; return { ok: false, code }; }
      const key = `${compartmentId}|${guideDomain}|${slotKey}`;
      const cas = casOf(input, key);
      if (cas) return cas;
      delete slots[key];
      return { ok: true };
    },
    async feedbackTone(input) { calls.push(['tone', input]); return { ok: true }; },
  };
  return m;
}
const TMP_DIRS = [];
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-pick-bridge-')); TMP_DIRS.push(d); return d; };
test.after(() => { for (const d of TMP_DIRS) fs.rmSync(d, { recursive: true, force: true }); });
const h64 = 'c'.repeat(64);
const copyMatch = (i, outcome = 'left') => ({ id: 'm' + i, ts: i, domain: 'copy_tone', left: { candidateHash: h64, attrs: { copyTone: 'concise' } }, right: { candidateHash: h64, attrs: { copyTone: 'formal' } }, outcome, reasonChip: null });
/* copy_tone에서 concise는 adopt, formal은 avoid를 넘도록 기록을 깔아 둔다 */
function setup({ epoch = 0, scope = SELF, io, matches = Array.from({ length: 3 }, (_, i) => copyMatch(i)) } = {}) {
  const ud = tmpDir();
  const st = { signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 };
  const motif = fakeMotif({ epoch });
  const host = E.createSolioPickHost({ userData: ud, getAuthState: () => st, motif, ...(io ? { io } : {}) });
  const folder = scope.scopeKind === 'self' ? 'self' : `client_${scope.projectId}`;
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', scope.compartmentId, folder);
  fs.mkdirSync(dir, { recursive: true });
  const writeMatches = list => fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: list }));
  writeMatches(matches);
  const rubric = () => JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
  return { host, motif, rubric, dir, ud, st, writeMatches };
}
const CONCISE = { domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt' };
const FORMAL = { domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'formal', polarity: 'avoid' };
const KEY_CONCISE = 'copy_tone|copyTone|concise|adopt', KEY_FORMAL = 'copy_tone|copyTone|formal|avoid';

test('first rubric.json takes the motif wipe_epoch; an empty slot gets the Pick block with no leading space and the block hash is kept', async () => {
  const { host, motif, rubric } = setup({ epoch: 4 });
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.ok, true);
  assert.equal(res.motifResult, 'OK');
  assert.equal(motif.slots[SLOT], '[Pick] 선호 간결한 말투 [/Pick]');
  const r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 4);
  assert.equal(r.motifMeta.copy_tone.lastWrittenPickBlockHash, sha('[Pick] 선호 간결한 말투 [/Pick]'));
  assert.deepEqual(r.pendingMotifOps, []);
  assert.deepEqual(r.rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, true, true]]);
  // 정본표의 칸과 슬롯만 썼다
  assert.ok(motif.calls.filter(c => c[0] === 'upsert').every(c => c[1] === 'personal' && c[2] === 'creative_leisure' && c[3] === 'draft_format'));
});

test('a user value stays whole: the Pick block is appended after it and replaced on the next write', async () => {
  const { host, motif, rubric } = setup();
  motif.slots[SLOT] = '제목은 질문형으로';
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(motif.slots[SLOT], '제목은 질문형으로 [Pick] 선호 간결한 말투 [/Pick]');
  await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(motif.slots[SLOT], '제목은 질문형으로 [Pick] 선호 간결한 말투. 피함 격식 있는 말투 [/Pick]');
  assert.equal(rubric().motifMeta.copy_tone.lastWrittenPickBlockHash, sha('[Pick] 선호 간결한 말투. 피함 격식 있는 말투 [/Pick]'));
});

test('unlinkMotifRule keeps the local rule and pin, and with a user value strips only the Pick block (no deleteOverlay)', async () => {
  const { host, motif } = setup();
  motif.slots[SLOT] = '제목은 질문형으로';
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  await host.toggleRubricPin({ ...SELF, key: KEY_CONCISE, pinned: true });
  const res = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(res.ok, true);
  assert.deepEqual(res.rules.map(r => [r.key, r.pinned, r.motifLinked, r.motifSynced]), [[KEY_CONCISE, true, false, false]]);
  assert.equal(motif.slots[SLOT], '제목은 질문형으로');
  assert.equal(motif.calls.filter(c => c[0] === 'delete').length, 0);
  assert.deepEqual(motif.calls.filter(c => c[0] === 'upsert').at(-1)[4], '제목은 질문형으로');
});

test('only a slot made of the matching Pick block alone is deleted; deleteRubricRule records dismissedKeys and reconciles the same way', async () => {
  const a = setup();
  await a.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  await a.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(a.motif.slots[SLOT], undefined);
  assert.equal(a.motif.calls.filter(c => c[0] === 'delete').length, 1);
  const b = setup();
  b.motif.slots[SLOT] = '내가 적은 기준';
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  const res = await b.host.deleteRubricRule({ ...SELF, key: KEY_CONCISE });
  assert.deepEqual(res.rules, []);
  assert.equal(b.motif.slots[SLOT], '내가 적은 기준');
  assert.equal(b.motif.calls.filter(c => c[0] === 'delete').length, 0);
  assert.deepEqual(b.rubric().dismissedKeys, [KEY_CONCISE]);
  assert.equal(b.rubric().motifMeta.copy_tone.lastWrittenPickBlockHash, null);
});

test('a Pick block the user edited is left alone with SLOT_USER_MODIFIED and is not retried', async () => {
  const { host, motif, rubric } = setup();
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.slots[SLOT] = '[Pick] 선호 간결한 말투, 그리고 내가 더함 [/Pick]';
  const before = motif.calls.filter(c => c[0] !== 'snapshot').length;
  const res = await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.ok, true);
  assert.equal(res.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], '[Pick] 선호 간결한 말투, 그리고 내가 더함 [/Pick]');
  assert.equal(motif.calls.filter(c => c[0] !== 'snapshot').length, before, '쓰기 0회');
  assert.deepEqual(rubric().pendingMotifOps, []);
  assert.ok(rubric().rules.every(r => r.motifSynced === false));
  // 해제도 그 편집본을 지우지 않는다
  const un = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], '[Pick] 선호 간결한 말투, 그리고 내가 더함 [/Pick]');
});

test('a user value over 210 characters is never overwritten: SLOT_USER_CONTENT_FULL, local rule saved, queue cleared, motifSynced false', async () => {
  const { host, motif, rubric } = setup();
  const long = '가'.repeat(211);
  motif.slots[SLOT] = long;
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.ok, true);
  assert.equal(res.motifResult, 'SLOT_USER_CONTENT_FULL');
  assert.equal(motif.slots[SLOT], long);
  assert.equal(motif.calls.filter(c => c[0] === 'upsert').length, 0);
  const r = rubric();
  assert.deepEqual(r.pendingMotifOps, []);
  assert.deepEqual(r.rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, true, false]]);
  // 다음 snapshot이 다시 시도하지 않는다
  await host.snapshot(SELF);
  assert.equal(motif.calls.filter(c => c[0] === 'upsert').length, 0);
});

test('with up to 210 user characters only whole Pick labels that fit 240 are kept', () => {
  const user = '나'.repeat(210);
  const { value, block, leadingSpace } = B.composeValue(user, [CONCISE, FORMAL]);
  assert.ok(value.trim().length <= 240);
  assert.equal(block, BLOCK_CONCISE, '들어가지 않는 둘째 라벨은 통째로 뺀다');
  assert.equal(value, user + ' ' + block);
  assert.equal(leadingSpace, true);
  assert.equal(B.composeValue('', [CONCISE]).value, BLOCK_CONCISE);
  assert.equal(B.composeValue('', [CONCISE]).leadingSpace, false);
  assert.equal(B.composeValue('', '선호 간결한 말투').value, '[Pick] 선호 간결한 말투 [/Pick]');
  // splitSlot: 해시가 맞을 때만 Pick 소유로 본다
  const blk = '[Pick] 선호 간결한 말투 [/Pick]';
  assert.deepEqual(B.splitSlot('앞 글 ' + blk, sha(blk)), { userPart: '앞 글', owned: true, modified: false, blockHash: sha(blk) });
  assert.deepEqual(B.splitSlot('앞 글 ' + blk, sha('other')), { userPart: '앞 글 ' + blk, owned: false, modified: true });
  assert.deepEqual(B.splitSlot('앞 글', null), { userPart: '앞 글', owned: false, modified: false });
});

test('a temporary motif failure stays in pendingMotifOps and the next snapshot retries and clears it', async () => {
  const { host, motif, rubric } = setup();
  motif.fail('NOT_AVAILABLE');
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'PENDING');
  const queued = rubric().pendingMotifOps;
  assert.equal(queued.length, 1);
  assert.deepEqual(Object.keys(queued[0]).sort(), ['domain', 'expectedKind', 'guideDomain', 'opId', 'queuedAt', 'slotKey']);
  assert.deepEqual([queued[0].domain, queued[0].guideDomain, queued[0].slotKey, queued[0].expectedKind], ['copy_tone', 'creative_leisure', 'draft_format', 'reconcile']);
  assert.equal(motif.slots[SLOT], undefined);
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  assert.equal(motif.slots[SLOT], '[Pick] 선호 간결한 말투 [/Pick]');
  assert.equal(rubric().rules[0].motifSynced, true);
});

test('a larger motif wipe_epoch resets motif sync, empties the queue and stores lastMotifWipeEpoch atomically', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.fail('NOT_AVAILABLE');
  await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(rubric().pendingMotifOps.length, 1);
  // 모티프 통째 삭제
  motif.finalizeWipe(3);
  const writes = motif.calls.filter(c => c[0] !== 'snapshot').length;
  const snap = await host.snapshot(SELF);
  assert.equal(snap.ok, true);
  const r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 3);
  assert.deepEqual(r.pendingMotifOps, []);
  assert.ok(r.rules.length === 2 && r.rules.every(x => x.motifSynced === false && x.motifLinked === false), '로컬 규칙은 남고 연동만 내려간다');
  assert.equal(motif.calls.filter(c => c[0] !== 'snapshot').length, writes, '지운 모티프에 다시 쓰지 않는다');
  assert.deepEqual(motif.slots, {});
});

test('client projects never touch either motif: PROJECT_SCOPE_ISOLATED, and the bridge itself refuses non-self scopes', async () => {
  const { host, motif } = setup({ scope: CLIENT });
  assert.equal((await host.applyRubricRule({ ...CLIENT, ...CONCISE, motif: true })).code, 'PROJECT_SCOPE_ISOLATED');
  const local = await host.applyRubricRule({ ...CLIENT, ...CONCISE });
  assert.equal(local.ok, true, '로컬 기준표는 쓴다');
  assert.equal(local.motifAvailable, false);
  assert.equal((await host.unlinkMotifRule({ ...CLIENT, key: KEY_CONCISE })).code, 'PROJECT_SCOPE_ISOLATED');
  await host.deleteRubricRule({ ...CLIENT, key: KEY_CONCISE });
  await host.snapshot(CLIENT);
  assert.deepEqual(motif.calls, [], '개인 · 회사 모티프 모두 호출 0회');
  const bridge = B.createPickMotifBridge({ motif });
  await assert.rejects(bridge.reconcile({ scope: { ...CLIENT, scopeKind: 'client' }, rubric: E.emptyRubric(), domain: 'copy_tone', save: async x => x }), { code: 'PROJECT_SCOPE_ISOLATED' });
  await assert.rejects(bridge.sync({ scope: { compartmentId: 'company', scopeKind: 'client', projectId: 'x' }, rubric: E.emptyRubric(), save: async x => x }), { code: 'PROJECT_SCOPE_ISOLATED' });
  await assert.rejects(bridge.feedbackTone({ scopeKind: 'client' }, {}), { code: 'PROJECT_SCOPE_ISOLATED' });
});

test('the company compartment writes only the company motif slot of the canonical table, feedbackTone included', async () => {
  const ud = tmpDir();
  const motif = fakeMotif();
  const host = E.createSolioPickHost({ userData: ud, getAuthState: () => ({ signedIn: true, account: { synk_user_id: ACCOUNT }, sessionGeneration: 1 }), motif });
  const dir = path.join(ud, 'Office', ACCOUNT, 'pick', 'company', 'self');
  fs.mkdirSync(dir, { recursive: true });
  const h = 'd'.repeat(64);
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => ({ id: 'n' + i, ts: i, domain: 'biz_strategy', left: { candidateHash: h, attrs: { charBucket: 'short' } }, right: { candidateHash: h, attrs: { charBucket: 'long' } }, outcome: 'left', reasonChip: null })) }));
  const res = await host.applyRubricRule({ compartmentId: 'company', scopeKind: 'self', domain: 'biz_strategy', attrKey: 'charBucket', attrValue: 'short', polarity: 'adopt', motif: true });
  assert.equal(res.motifResult, 'OK');
  assert.deepEqual(Object.keys(motif.slots), ['company|work_finance|priority_rule']);
  const bridge = B.createPickMotifBridge({ motif });
  assert.equal((await bridge.feedbackTone({ compartmentId: 'company', scopeKind: 'self' }, { tone: 'warmer' }, { assertAuth: () => true })).ok, true);
  const tones = motif.calls.filter(c => c[0] === 'tone');
  assert.equal(tones.length, 1);
  assert.equal(tones[0][1].compartmentId, 'company', 'feedbackTone도 회사 칸으로만 간다');
  assert.ok(motif.calls.every(c => (c[0] === 'tone' ? c[1].compartmentId === 'company' : c[1] === 'company')));
  assert.deepEqual(Object.fromEntries(Object.entries(B.MOTIF_SLOTS).map(([d, s]) => [d, `${s.guideDomain}/${s.slotKey}`])), {
    design_visual: 'creative_leisure/reference_tone', copy_tone: 'creative_leisure/draft_format', biz_strategy: 'work_finance/priority_rule', reply_voice: 'work_finance/deliverable_style', shortform_hook: 'creative_leisure/hook_preference',
  });
});

test('the bridge calls only the four public motif functions', () => {
  const src = fs.readFileSync(require.resolve('../src/solio-pick-motif-bridge.cjs'), 'utf8');
  // 공백 · 줄바꿈 · 대괄호 접근까지 잡는다(motif.refresh (), motif\n.x(), motif['x'] 모두 셈에 든다)
  const CALL = /\bmotif\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*(['"`])([^'"`]+)\2\s*\])\s*\(/g;
  const used = src2 => new Set([...src2.matchAll(CALL)].map(m => m[1] || m[3]));
  assert.deepEqual([...used(src)].sort(), ['deleteOverlay', 'feedbackTone', 'snapshot', 'upsertOverlay']);
  assert.deepEqual([...used("motif.refresh ()\nmotif\n  .wipe(x)\nmotif['rotate'](1)")].sort(), ['refresh', 'rotate', 'wipe'], '공백 · 줄바꿈 · 대괄호 표기도 놓치지 않는다');
  // 가져오는 모듈은 노드 기본과 엔진뿐이다(packages/motif와 서버 동기화 파일을 부르지 않는다). 쌍따옴표 · 백틱 · 공백 표기도 센다
  const REQ = /\brequire\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g;
  const reqs = src2 => [...src2.matchAll(REQ)].map(m => m[2]).sort();
  assert.deepEqual(reqs(src), ['./solio-pick-engine.cjs', 'node:crypto']);
  assert.deepEqual(reqs('require("node:path"); require ( `x` )'), ['node:path', 'x']);
  assert.equal(/\bimport\s*\(/.test(src), false, '동적 import도 없다');
});

/* ── GPT r1 회귀 ── */
const BLOCK_CONCISE = '[Pick] 선호 간결한 말투 [/Pick]';
const BLOCK_BOTH = '[Pick] 선호 간결한 말투. 피함 격식 있는 말투 [/Pick]';
const writes = motif => motif.calls.filter(c => c[0] === 'upsert' || c[0] === 'delete').length;

test('GC3: pendingMotifOps is on disk before upsertOverlay and deleteOverlay are called', async () => {
  const { host, motif, rubric } = setup();
  const seen = [];
  motif.hooks.upsert = () => { seen.push(['upsert', rubric().pendingMotifOps.map(o => o.domain), rubric().rules.find(r => r.key === KEY_CONCISE)?.motifLinked]); };
  motif.hooks.delete = () => { seen.push(['delete', rubric().pendingMotifOps.map(o => o.domain), rubric().rules.find(r => r.key === KEY_CONCISE)?.motifLinked]); };
  motif.fail('NOT_AVAILABLE');
  assert.equal((await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'PENDING');
  await host.snapshot(SELF);
  motif.fail('NOT_AVAILABLE');
  assert.equal((await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE })).motifResult, 'PENDING');
  assert.deepEqual(seen, [['upsert', ['copy_tone'], true], ['upsert', ['copy_tone'], true], ['delete', ['copy_tone'], false]], '규칙 변경과 큐가 모티프 호출 전에 함께 저장돼 있다');
});

test('GC4: a temporary deleteOverlay failure stays queued and the next snapshot deletes the Pick-only slot', async () => {
  const { host, motif, rubric } = setup();
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.fail('NOT_AVAILABLE');
  const res = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(res.motifResult, 'PENDING');
  assert.equal(res.pendingMotif, 1);
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE, '아직 지우지 못했다');
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  assert.equal(motif.slots[SLOT], undefined);
  assert.equal(motif.calls.filter(c => c[0] === 'delete').length, 2);
  assert.equal(rubric().motifMeta.copy_tone.lastWrittenPickBlockHash, null);
});

test('GC6: the fake honours the six-slot domain limit and OVERLAY_LIMIT_REACHED is permanent (queue cleared, not retried)', async () => {
  const { host, motif, rubric } = setup();
  for (let i = 0; i < 6; i++) motif.slots[`personal|creative_leisure|other_${i}`] = '사용자 칸 ' + i;
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'OVERLAY_LIMIT_REACHED');
  assert.equal(motif.slots[SLOT], undefined);
  assert.deepEqual(rubric().pendingMotifOps, []);
  const before = writes(motif);
  await host.snapshot(SELF);
  assert.equal(writes(motif), before);
});

test('GC5: the wipe_epoch update goes through the atomic write path, and a failure mid-write keeps rubric.json byte for byte', async () => {
  const calls = [];
  let failSync = false;
  const io = {
    ...fs,
    renameSync: (from, to) => { if (to.endsWith('rubric.json')) calls.push('renameSync'); return fs.renameSync(from, to); },
    promises: {
      ...fs.promises,
      open: async (p, flags, mode) => {
        const h = await fs.promises.open(p, flags, mode);
        if (!p.includes('.rubric.json.')) return h;
        calls.push(['open', flags, mode.toString(8)]);
        return { writeFile: async (...x) => { calls.push('writeFile'); return h.writeFile(...x); },
          sync: async () => { calls.push('sync'); if (failSync) throw Object.assign(new Error('disk'), { code: 'EIO' }); return h.sync(); },
          close: async () => { calls.push('close'); return h.close(); } };
      },
    },
  };
  const { host, motif, rubric, dir } = setup({ epoch: 1, io });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.finalizeWipe(2);
  calls.length = 0;
  assert.equal((await host.snapshot(SELF)).ok, true);
  assert.deepEqual(calls, [['open', 'wx', '600'], 'writeFile', 'sync', 'close', 'renameSync']);
  assert.equal(rubric().lastMotifWipeEpoch, 2);
  // 다음 파기 반영 쓰기가 도중에 실패하면 이전 rubric.json이 그대로 남는다
  const before = fs.readFileSync(path.join(dir, 'rubric.json'));
  motif.finalizeWipe(3);
  failSync = true;
  calls.length = 0;
  const res = await host.snapshot(SELF);
  assert.equal(res.ok, false);
  assert.ok(!calls.includes('renameSync'));
  assert.deepEqual(fs.readFileSync(path.join(dir, 'rubric.json')), before);
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')), []);
});

test('GA3 · GB1: an account switch during motif.snapshot or right after reading rubric.json stops before any motif write', async () => {
  const a = setup();
  await a.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  a.motif.hooks.snapshot = () => { a.st.sessionGeneration = 2; };
  const before = writes(a.motif);
  const res = await a.host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.equal(writes(a.motif), before, '바뀐 계정의 모티프에 쓰지 않는다');
  assert.ok(!a.rubric().rules.some(r => r.key === KEY_FORMAL), '앞 계정 기준표도 바뀌지 않는다');

  // rubric.json을 읽은 직후 바뀌면 모티프를 한 번도 부르지 않는다
  let flip = false;
  const b0 = { st: null };
  const io = { ...fs, promises: { ...fs.promises, readFile: async (p, ...r) => { const v = await fs.promises.readFile(p, ...r); if (flip && String(p).endsWith('rubric.json')) b0.st.sessionGeneration += 1; return v; } } };
  const b = setup({ io });
  b0.st = b.st;
  await b.host.snapshot(SELF);
  b.motif.calls.length = 0;
  flip = true;
  assert.equal((await b.host.snapshot(SELF)).code, 'AUTH_CHANGED');
  assert.deepEqual(b.motif.calls, []);

  // 브리지는 assertAuth 없이 부를 수 없고, 쓰기 직후 확인도 한다
  const bridge = B.createPickMotifBridge({ motif: b.motif });
  await assert.rejects(bridge.sync({ scope: SELF, rubric: E.emptyRubric(), save: async x => x }), { code: 'VALUE' });
  let ok = true;
  b.motif.hooks.afterUpsert = () => { ok = false; };
  const r0 = { ...E.emptyRubric(), rules: [{ key: KEY_CONCISE, ...CONCISE, pinned: false, motifLinked: true, motifSynced: false, addedAt: 1 }] };
  await assert.rejects(bridge.reconcile({ scope: SELF, rubric: r0, domain: 'copy_tone', save: async x => x, assertAuth: () => ok }), { code: 'AUTH_CHANGED' });
});

test('GB4: a write that landed before an account switch is recognised by its pending hash, not mistaken for SLOT_USER_MODIFIED', async () => {
  const { host, motif, rubric, st } = setup();
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.hooks.afterUpsert = () => { st.sessionGeneration += 1; };
  const res = await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.equal(motif.slots[SLOT], BLOCK_BOTH, '모티프에는 이미 저장됐다');
  const r = rubric();
  assert.equal(r.motifMeta.copy_tone.lastWrittenPickBlockHash, sha(BLOCK_CONCISE));
  assert.equal(r.motifMeta.copy_tone.pendingBlockHash, sha(BLOCK_BOTH), '쓰기 직전에 예정 해시를 남겼다');
  assert.equal(r.pendingMotifOps.length, 1);
  motif.hooks.afterUpsert = null;
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  assert.deepEqual(snap.rules.map(x => [x.key, x.motifSynced]).sort(), [[KEY_CONCISE, true], [KEY_FORMAL, true]]);
  assert.deepEqual(rubric().motifMeta.copy_tone, { lastWrittenPickBlockHash: sha(BLOCK_BOTH), leadingSpace: false, leadingSpacePrefixHash: null });
  // 그 블록은 여전히 Pick 소유라 해제하면 걷힌다
  await host.unlinkMotifRule({ ...SELF, key: KEY_FORMAL });
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
});

test('GB2: a user edit between snapshot and write is caught by OVERLAY_CONFLICT and re-evaluated on a fresh snapshot', async () => {
  const { host, motif } = setup();
  let once = true;
  motif.hooks.upsert = () => { if (once) { once = false; motif.slots[SLOT] = '방금 사용자가   적은 값'; } };
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'OK');
  assert.equal(motif.slots[SLOT], '방금 사용자가   적은 값 ' + BLOCK_CONCISE, '사용자 값을 덮지 않고 새 스냅샷 기준으로 덧붙였다');
  assert.equal(motif.calls.filter(c => c[0] === 'upsert').length, 2);
  // 쓰기마다 방금 본 epoch와 슬롯 값을 함께 넘긴다
  const seen = [];
  motif.hooks.upsert = input => { seen.push([input.expectedWipeEpoch, input.expectedValue]); };
  await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.deepEqual(seen, [[0, '방금 사용자가   적은 값 ' + BLOCK_CONCISE]]);
});

test('GB2: a wipe that lands between snapshot and write is refused by WIPE_EPOCH_STALE and nothing is written into the wiped motif', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  motif.hooks.upsert = () => { motif.hooks.upsert = null; motif.finalizeWipe(2); };
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'WIPED');
  assert.deepEqual(motif.slots, {});
  assert.equal(rubric().lastMotifWipeEpoch, 2);
  assert.ok(rubric().rules.every(r => r.motifLinked === false));
});

test('GB2: the real solio-motif-desktop upsertOverlay and deleteOverlay check expectedWipeEpoch and expectedValue inside the lock, and callers without them are unchanged', async () => {
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-cas', is_adult_verified: true } };
  const m = createDesktopSolioMotif({ userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'), platform: process.platform, getAuthState: () => st });
  const t = { compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format' };
  const val = r => r.domain_overlays?.creative_leisure?.draft_format?.value;
  assert.equal(val(await m.upsertOverlay({ ...t, value: '첫 값' })), '첫 값', '옵션 없는 기존 호출');
  assert.deepEqual(await m.upsertOverlay({ ...t, value: '둘', expectedValue: '다른 값' }), { ok: false, code: 'OVERLAY_CONFLICT' });
  assert.deepEqual(await m.upsertOverlay({ ...t, value: '둘', expectedValue: null }), { ok: false, code: 'OVERLAY_CONFLICT' });
  assert.deepEqual(await m.upsertOverlay({ ...t, value: '둘', expectedWipeEpoch: 7 }), { ok: false, code: 'WIPE_EPOCH_STALE' });
  assert.equal(val(await m.upsertOverlay({ ...t, value: '둘', expectedWipeEpoch: 0, expectedValue: '첫 값' })), '둘');
  assert.deepEqual(await m.deleteOverlay({ ...t, expectedValue: '첫 값' }), { ok: false, code: 'OVERLAY_CONFLICT' });
  assert.deepEqual(await m.deleteOverlay({ ...t, expectedWipeEpoch: 3 }), { ok: false, code: 'WIPE_EPOCH_STALE' });
  assert.equal(val(await m.deleteOverlay({ ...t, expectedWipeEpoch: 0, expectedValue: '둘' })), undefined);
  assert.equal(val(await m.upsertOverlay({ ...t, value: '새 값', expectedValue: null })), '새 값', '빈 슬롯은 null로 맞춘다');
  assert.equal((await m.deleteOverlay(t)).ok, true, '옵션 없는 기존 지우기');
});

test('GB3: while a wipe is pending nothing is written and the queue stays; a cancelled wipe keeps the links and lastMotifWipeEpoch', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  // requestWipe: 유예 중에는 wipe_epoch가 이미 올라 있지만 확정 세대는 그대로다
  motif.requestWipe();
  assert.equal(motif.epoch.personal, 2);
  const before = writes(motif);
  const res = await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.motifResult, 'PENDING');
  assert.equal(writes(motif), before, '유예 중에는 쓰지 않는다');
  let r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 1);
  assert.equal(r.pendingMotifOps.length, 1);
  assert.ok(r.rules.every(x => x.motifLinked === true));
  // cancelWipe: wipe_epoch는 되돌아가지 않지만 확정 세대가 오르지 않았으니 파기가 아니다
  motif.cancelWipe();
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 1);
  assert.ok(r.rules.every(x => x.motifLinked === true && x.motifSynced === true), '취소된 파기는 연동을 지우지 않는다');
  assert.equal(motif.slots[SLOT], BLOCK_BOTH);
});

test('GB3: requestWipe then cancelWipe on the real solio-motif-desktop keeps the Pick link', async () => {
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, is_adult_verified: true } };
  const real = createDesktopSolioMotif({ userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'), platform: process.platform, getAuthState: () => st, wipeGraceMs: 600000 });
  const motif = { snapshot: i => real.snapshot(i), upsertOverlay: i => real.upsertOverlay(i), deleteOverlay: i => real.deleteOverlay(i), feedbackTone: i => real.feedbackTone(i) };
  const host = E.createSolioPickHost({ userData: path.join(root, 'u'), getAuthState: () => st, motif });
  const dir = path.join(root, 'u', 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
  assert.equal((await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'OK');
  assert.equal((await real.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.equal((await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true })).motifResult, 'PENDING');
  assert.equal((await real.cancelWipe({ compartmentId: 'personal' })).ok, true);
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  assert.ok(snap.rules.every(r => r.motifLinked === true && r.motifSynced === true));
  const after = await real.snapshot({ compartmentId: 'personal' });
  assert.equal(after.domain_overlays.creative_leisure.draft_format.value, BLOCK_BOTH);
  assert.equal(after.wipe_finalized_epoch, 0, '유예 요청과 취소는 확정 세대를 올리지 않는다');
  assert.ok(after.wipe_epoch > after.wipe_finalized_epoch);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8')).lastMotifWipeEpoch, after.wipe_finalized_epoch);
});

test('GB5: unclosed, unmatched, nested or repeated [Pick] markers are SLOT_USER_MODIFIED and no new block is appended', async () => {
  const blk = BLOCK_CONCISE, hash = sha(blk);
  for (const v of ['[Pick] 선호 간결한 말투', '선호 간결한 말투 [/Pick]', '[/Pick] 거꾸로 [Pick]', '[Pick] 바깥 ' + blk, blk + ' ' + blk, '[Pick] a [Pick] b [/Pick] [/Pick]']) {
    assert.deepEqual(B.splitSlot(v, hash), { userPart: v.trim(), owned: false, modified: true }, v);
  }
  const { host, motif } = setup();
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.slots[SLOT] = '내 메모 [Pick] 선호 간결한 말투';
  const before = writes(motif);
  const res = await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], '내 메모 [Pick] 선호 간결한 말투');
  assert.equal(writes(motif), before);
});

test('GB6: removing the Pick block keeps the inner spacing of the user text before and after it', async () => {
  const blk = BLOCK_CONCISE, hash = sha(blk);
  assert.deepEqual(B.splitSlot('앞  글 ' + blk + '   뒤에   덧붙임', hash, { leadingSpace: true }), { userPart: '앞  글   뒤에   덧붙임', owned: true, modified: false, blockHash: hash });
  assert.deepEqual(B.splitSlot(blk + '  뒤만', hash), { userPart: '뒤만', owned: true, modified: false, blockHash: hash });
  // Pick이 붙이지 않은 글자는 더하지도 빼지도 않는다(GA8)
  assert.deepEqual(B.splitSlot('붙은' + blk + '글', hash), { userPart: '붙은글', owned: true, modified: false, blockHash: hash });
  const { host, motif } = setup();
  motif.slots[SLOT] = '제목은   질문형으로';
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(motif.slots[SLOT], '제목은   질문형으로 ' + blk);
  motif.slots[SLOT] += '    그리고  짧게';
  await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(motif.slots[SLOT], '제목은   질문형으로    그리고  짧게');
});

test('GB7: the 240 limit uses UTF-16 length like the motif, the 210 user limit counts code points, and the summary is never cut inside a surrogate pair', async () => {
  const user = '😀'.repeat(5) + '가'.repeat(199);
  assert.equal(user.length, 209);
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const rules of [[CONCISE], [CONCISE, FORMAL], [FORMAL, CONCISE]]) {
    const { value, block } = B.composeValue(user, rules);
    assert.ok(value.trim().length <= 240, String(value.length));
    assert.ok(value.startsWith(user + ' [Pick] ') && value.endsWith(' [/Pick]'));
    assert.equal(block, BLOCK_CONCISE, '라벨 단위로만 넣는다');
    assert.equal(lone.test(block), false, '서로게이트 쌍을 쪼개지 않는다');
  }
  const { host, motif, rubric } = setup();
  motif.slots[SLOT] = user;
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'OK');
  assert.ok(motif.slots[SLOT].length <= 240);
  assert.ok(motif.slots[SLOT].startsWith(user + ' [Pick] '));
  const b = setup();
  b.motif.slots[SLOT] = '😀' + '가'.repeat(210);
  assert.equal((await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'SLOT_USER_CONTENT_FULL', '코드 포인트 211자는 넘친다');
  assert.equal(b.rubric().pendingMotifOps.length, 0);
  assert.equal(rubric().pendingMotifOps.length, 0);
});

test('GA4: an 8-cap eviction or an opposite-polarity replacement of a motif-linked rule reconciles the motif even when the new rule is local only', async () => {
  const pairs = [['surfaceTone', 'dark'], ['surfaceTone', 'warm'], ['layoutStyle', 'minimal'], ['layoutStyle', 'split'], ['copyTone', 'concise'], ['copyTone', 'warm'], ['contrastGrade', 'AAA'], ['charBucket', 'short'], ['bulletBucket', 'none']];
  const m = [];
  for (const [k, v] of pairs) for (let i = 0; i < 3; i++) m.push({ id: `${k}${v}${i}`, ts: 1, domain: 'design_visual', left: { candidateHash: h64, attrs: { [k]: v } }, right: { candidateHash: h64, attrs: {} }, outcome: 'left', reasonChip: null });
  const a = setup({ matches: m });
  const DV = 'personal|creative_leisure|reference_tone';
  const apply = ([k, v], motif) => a.host.applyRubricRule({ ...SELF, domain: 'design_visual', attrKey: k, attrValue: v, polarity: 'adopt', ...(motif ? { motif: true } : {}) });
  assert.equal((await apply(pairs[0], true)).motifResult, 'OK');
  assert.equal(a.motif.slots[DV], '[Pick] 선호 어두운 바탕 [/Pick]');
  for (const p of pairs.slice(1, 8)) await apply(p, false);
  const res = await apply(pairs[8], false);
  assert.ok(!res.rules.some(r => r.attrValue === 'dark'), '연동 규칙이 퇴출됐다');
  assert.equal(res.motifResult, 'OK');
  assert.equal(a.motif.slots[DV], undefined, '퇴출된 연동 규칙의 Pick 블록을 걷었다');
  assert.equal(res.pendingMotif, 0);

  // 반대 극성 교체: concise adopt(연동) → 기록이 바뀌어 concise avoid를 로컬로만 적용
  const b = setup();
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(b.motif.slots[SLOT], BLOCK_CONCISE);
  b.writeMatches(Array.from({ length: 10 }, (_, i) => copyMatch(i, 'right')));
  const rep = await b.host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'avoid' });
  assert.deepEqual(rep.rules.map(r => [r.key, r.motifLinked]), [['copy_tone|copyTone|concise|avoid', false]]);
  assert.equal(rep.motifResult, 'OK');
  assert.equal(b.motif.slots[SLOT], undefined);
});

test('GA5: deleting a linked rule saves removal, dismissedKeys and the reconcile queue in one atomic write before any motif call', async () => {
  let renames = 0, failAt = 0;
  const io = { ...fs, renameSync: (from, to) => { if (to.endsWith('rubric.json') && ++renames === failAt) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.renameSync(from, to); } };
  const { host, motif, rubric, dir } = setup({ io });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  // 첫 쓰기가 실패하면 규칙도 dismissedKeys도 큐도 그대로이고 모티프는 부르지 않는다
  const before = fs.readFileSync(path.join(dir, 'rubric.json'));
  failAt = renames + 1;
  assert.equal((await host.deleteRubricRule({ ...SELF, key: KEY_CONCISE })).ok, false);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'rubric.json')), before);
  assert.equal(motif.calls.filter(c => c[0] === 'delete').length, 0);
  // 모티프 호출 시점에는 세 가지가 이미 함께 저장돼 있다
  const seen = [];
  motif.hooks.delete = () => { const r = rubric(); seen.push([r.rules.length, r.dismissedKeys, r.pendingMotifOps.map(o => o.domain)]); };
  // 그 뒤 쓰기(큐 정리)가 실패해도 큐가 남아 있어 다음 snapshot이 마저 맞춘다
  failAt = renames + 2;
  assert.equal((await host.deleteRubricRule({ ...SELF, key: KEY_CONCISE })).ok, false);
  assert.deepEqual(seen, [[0, [KEY_CONCISE], ['copy_tone']]]);
  let r = rubric();
  assert.deepEqual([r.rules.length, r.dismissedKeys, r.pendingMotifOps.length], [0, [KEY_CONCISE], 1]);
  motif.hooks.delete = null;
  await host.snapshot(SELF);
  r = rubric();
  assert.deepEqual(r.pendingMotifOps, []);
  assert.equal(motif.slots[SLOT], undefined);
  // 모티프 일시 실패도 큐에 남는다
  const c = setup();
  await c.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  c.motif.fail('NOT_AVAILABLE');
  assert.equal((await c.host.deleteRubricRule({ ...SELF, key: KEY_CONCISE })).pendingMotif, 1);
  await c.host.snapshot(SELF);
  assert.equal(c.motif.slots[SLOT], undefined);
});

test('GA6: every saved vote, mid-tournament included, drops unpinned rules that no longer qualify and reconciles their motif slot', async () => {
  // concise 7승 3패 = 0.70(adopt 경계)
  const seed = [...Array.from({ length: 7 }, (_, i) => copyMatch(i)), ...Array.from({ length: 3 }, (_, i) => copyMatch(7 + i, 'right'))];
  const { host, motif, rubric } = setup({ matches: seed });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  const cand = (id, copyTone) => ({ id, title: '', revealLabel: '', kind: 'text', content: '본문 ' + id, attrs: { copyTone } });
  const start = await host.startSession({ ...SELF, domain: 'copy_tone', candidates: [cand('k', 'concise'), cand('f1', 'formal'), cand('f2', 'warm')] });
  let res = start, droppedWhileRunning = false;
  while (res.status === 'running') {
    const { matchId, leftId, rightId } = res.match;
    const outcome = leftId === 'k' ? 'right' : rightId === 'k' ? 'left' : 'left';
    res = await host.recordVote({ ...SELF, sessionId: start.sessionId, matchId, outcome });
    assert.equal(res.ok, true, JSON.stringify(res));
    if (res.status === 'running' && !rubric().rules.some(r => r.key === KEY_CONCISE)) {
      droppedWhileRunning = true;
      assert.equal(motif.slots[SLOT], undefined, '대결 도중에도 모티프에서 걷었다');
      assert.deepEqual(rubric().pendingMotifOps, []);
    }
  }
  assert.ok(droppedWhileRunning, '대결이 끝나기 전에 정리됐다');
});

test('GA7: toggleRubricPin first absorbs a motif wipe and retries the queue before saving the pin', async () => {
  const a = setup();
  a.motif.fail('NOT_AVAILABLE');
  await a.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(a.rubric().pendingMotifOps.length, 1);
  const pinned = await a.host.toggleRubricPin({ ...SELF, key: KEY_CONCISE, pinned: true });
  assert.equal(pinned.pendingMotif, 0, '고정 전에 대기 작업을 반영했다');
  assert.equal(a.motif.slots[SLOT], BLOCK_CONCISE);
  assert.deepEqual(a.rubric().rules.map(r => [r.pinned, r.motifSynced]), [[true, true]]);
  const b = setup({ epoch: 1 });
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  b.motif.finalizeWipe(2);
  const res = await b.host.toggleRubricPin({ ...SELF, key: KEY_CONCISE, pinned: true });
  assert.deepEqual(res.rules.map(r => [r.pinned, r.motifLinked]), [[true, false]]);
  assert.equal(b.rubric().lastMotifWipeEpoch, 2);
});

/* ── GPT r2 지적 회귀 ── */
test('r2 GA1: after a finalized wipe, a [Pick] note the user typed into the slot is not mistaken for a cancelled wipe; links and the queue are cleared', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.fail('NOT_AVAILABLE');
  await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(rubric().pendingMotifOps.length, 1);
  motif.requestWipe();
  motif.finalizeWipe();
  motif.slots[SLOT] = '[Pick] 새 메모 [/Pick]';
  const before = writes(motif);
  const snap = await host.snapshot(SELF);
  assert.equal(snap.ok, true);
  const r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 2);
  assert.deepEqual(r.pendingMotifOps, []);
  assert.deepEqual(r.motifMeta, {});
  assert.ok(r.rules.every(x => x.motifLinked === false && x.motifSynced === false));
  assert.equal(writes(motif), before, '파기된 모티프에 다시 쓰지 않는다');
  assert.equal(motif.slots[SLOT], '[Pick] 새 메모 [/Pick]', '사용자 글은 그대로다');
});

test('r2 GA7: a first link queued on an empty slot during the grace period survives cancelWipe and is written afterwards', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  motif.requestWipe();
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'PENDING');
  assert.equal(rubric().pendingMotifOps.length, 1);
  motif.cancelWipe();
  const snap = await host.snapshot(SELF);
  assert.equal(snap.pendingMotif, 0);
  const r = rubric();
  assert.equal(r.lastMotifWipeEpoch, 1, '취소된 파기는 파기로 세지 않는다');
  assert.deepEqual(r.rules.map(x => [x.motifLinked, x.motifSynced]), [[true, true]]);
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
});

test('r2 GA1 · GA7 (r3 축 1): the real solio-motif-desktop raises local_wipe_seq only on finalizeWipe, keeps it after restart, and Pick follows it', async () => {
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, is_adult_verified: true } };
  const opts = { userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'), platform: process.platform, getAuthState: () => st, wipeGraceMs: 600000 };
  const real = createDesktopSolioMotif(opts);
  const motif = { snapshot: i => real.snapshot(i), upsertOverlay: i => real.upsertOverlay(i), deleteOverlay: i => real.deleteOverlay(i), feedbackTone: i => real.feedbackTone(i) };
  const host = E.createSolioPickHost({ userData: path.join(root, 'u'), getAuthState: () => st, motif });
  const dir = path.join(root, 'u', 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
  const rub = () => JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
  // 유예 중 빈 슬롯에 첫 연동 → 취소: 확정 세대 0 그대로, 연동 유지
  assert.equal((await real.requestWipe({ compartmentId: 'personal' })).ok, true);
  assert.equal((await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'PENDING');
  const cancelled = await real.cancelWipe({ compartmentId: 'personal' });
  assert.equal(cancelled.local_wipe_seq, 0);
  assert.equal(cancelled.wipe_finalized_epoch, 0);
  assert.equal(cancelled.wipe_epoch, 1);
  const linked = await host.snapshot(SELF);
  assert.deepEqual(linked.rules.map(r => [r.motifLinked, r.motifSynced]), [[true, true]]);
  assert.equal((await real.snapshot({ compartmentId: 'personal' })).domain_overlays.creative_leisure.draft_format.value, BLOCK_CONCISE);
  // 실제 파기 확정 → 사용자가 [Pick] 글을 직접 저장해도 파기로 본다
  assert.equal((await real.requestWipe({ compartmentId: 'personal' })).ok, true);
  const fin = await real.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(fin.ok, true);
  assert.equal(fin.wipe_epoch, 2);
  assert.equal(fin.local_wipe_seq, 1, '확정 파기 한 번에 순번이 하나 오른다');
  assert.equal((await real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: '[Pick] 새 메모 [/Pick]' })).ok, true);
  const wiped = await host.snapshot(SELF);
  assert.deepEqual(wiped.rules.map(r => r.motifLinked), [false]);
  assert.equal(rub().lastMotifWipeSeq, 1);
  assert.deepEqual(rub().pendingMotifOps, []);
  assert.equal((await real.snapshot({ compartmentId: 'personal' })).domain_overlays.creative_leisure.draft_format.value, '[Pick] 새 메모 [/Pick]');
  // 재시작 뒤에도 확정 순번이 남는다
  const again = createDesktopSolioMotif(opts);
  assert.equal((await again.snapshot({ compartmentId: 'personal' })).local_wipe_seq, 1);
});

test('r2 GA2: a permanent motif refusal also drops pendingBlockHash, so a slot the user later fills with the same words is never treated as Pick-owned', async () => {
  const { host, motif, rubric } = setup();
  motif.fail('OVERLAY_LIMIT_REACHED');
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'OVERLAY_LIMIT_REACHED');
  assert.equal(rubric().motifMeta.copy_tone?.pendingBlockHash, undefined);
  assert.deepEqual(rubric().pendingMotifOps, []);
  // 사용자가 같은 문구를 직접 적었다
  motif.slots[SLOT] = '내 메모 ' + BLOCK_CONCISE;
  const un = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], '내 메모 ' + BLOCK_CONCISE, '사용자 글을 지우지 않았다');
  // SLOT_USER_CONTENT_FULL 영구 거절도 예정 해시를 남기지 않는다
  const b = setup();
  b.motif.slots[SLOT] = '가'.repeat(211);
  assert.equal((await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'SLOT_USER_CONTENT_FULL');
  assert.equal(b.rubric().motifMeta.copy_tone?.pendingBlockHash, undefined);
});

test('r2 GA3: 209 Hangul + one emoji (210 code points, 211 UTF-16) with the concise summary fits in 236 and links', async () => {
  const user = '가'.repeat(209) + '🙂';
  assert.equal([...user].length, 210);
  assert.equal(user.length, 211);
  const { host, motif } = setup();
  motif.slots[SLOT] = user;
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'OK');
  assert.equal(motif.slots[SLOT], user + ' ' + BLOCK_CONCISE);
  assert.equal(motif.slots[SLOT].length, 236);
  // 코드 포인트 210자 안이어도 UTF-16 240 안에 요약 1글자도 못 넣으면 넘친다
  assert.equal(B.composeValue('😀'.repeat(210), '선호 간결한 말투'), null);
  const b = setup();
  b.motif.slots[SLOT] = '😀'.repeat(210);
  assert.equal((await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'SLOT_USER_CONTENT_FULL');
  assert.equal(b.motif.slots[SLOT], '😀'.repeat(210));
});

test('r2 GA8: removing the Pick block never trims spaces the user put after it', async () => {
  const blk = BLOCK_CONCISE, hash = sha(blk);
  assert.equal(B.splitSlot('첫 문장' + blk + '    둘째 문장', hash).userPart, '첫 문장    둘째 문장');
  assert.equal(B.splitSlot('첫 문장 ' + blk + '    둘째 문장', hash, { leadingSpace: true }).userPart, '첫 문장    둘째 문장', 'Pick이 붙인 앞 공백 1칸만 걷는다');
  assert.equal(B.splitSlot('첫 문장  ' + blk, hash).userPart, '첫 문장', '끝 공백은 모티프가 어차피 다듬는다');
  const { host, motif } = setup();
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.slots[SLOT] = '첫 문장' + blk + '    둘째 문장';
  await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(motif.slots[SLOT], '첫 문장    둘째 문장');
});

test('r2 GA6: an account switch after the ledger is read but before it is written stops upsertOverlay and deleteOverlay on the real motif', async () => {
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const A = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'user-ga6-a', is_adult_verified: true } };
  const OTHER_LOGIN = { signedIn: true, sessionGeneration: 2, account: { synk_user_id: 'user-ga6-b', is_adult_verified: true } };
  let st = A;
  const m = createDesktopSolioMotif({ userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'), platform: process.platform, getAuthState: () => st });
  const t = { compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format' };
  const val = r => r.domain_overlays?.creative_leisure?.draft_format?.value;
  assert.equal(val(await m.upsertOverlay({ ...t, value: '처음 값' })), '처음 값');
  // CAS 대조는 잠금 안에서 원장을 읽은 뒤에 한다. 그 순간 계정을 바꾼다
  const switching = extra => Object.defineProperty({ ...t, ...extra }, 'expectedWipeEpoch', { enumerable: true, get() { st = OTHER_LOGIN; return undefined; } });
  assert.deepEqual(await m.upsertOverlay(switching({ value: '바뀐 값' })), { ok: false, code: 'AUTH_CHANGED' });
  st = A;
  assert.equal(val(await m.snapshot({ compartmentId: 'personal' })), '처음 값', '앞 계정의 쓰기가 디스크에 남지 않았다');
  assert.deepEqual(await m.deleteOverlay(switching({})), { ok: false, code: 'AUTH_CHANGED' });
  st = A;
  assert.equal(val(await m.snapshot({ compartmentId: 'personal' })), '처음 값', '앞 계정의 지우기가 디스크에 남지 않았다');
});

/* ── r3 Fable 5.2 설계 검토(축 1~4, 구멍 1 · 2) 회귀 ── */
/* 실제 solio-motif-desktop과 Pick 호스트를 한 임시 폴더에 묶는다. fetcher를 주면 동기화 서버 대신 쓴다 */
function realRig({ fetcher = null } = {}) {
  const { createDesktopSolioMotif } = require('../src/solio-motif-desktop.cjs');
  const root = tmpDir();
  for (const d of ['u', 'h', 'a']) fs.mkdirSync(path.join(root, d));
  const st = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, is_adult_verified: true } };
  const opts = { userData: path.join(root, 'u'), homeDir: path.join(root, 'h'), appDataDir: path.join(root, 'a'), platform: process.platform, getAuthState: () => st, wipeGraceMs: 600000,
    ...(fetcher ? { fetcher, getAccessToken: async () => 'tok-test', syncBaseUrl: 'https://sync.invalid/api/motif' } : {}) };
  const real = createDesktopSolioMotif(opts);
  const motif = { snapshot: i => real.snapshot(i), upsertOverlay: i => real.upsertOverlay(i), deleteOverlay: i => real.deleteOverlay(i), feedbackTone: i => real.feedbackTone(i) };
  const host = E.createSolioPickHost({ userData: path.join(root, 'u'), getAuthState: () => st, motif });
  const dir = path.join(root, 'u', 'Office', ACCOUNT, 'pick', 'personal', 'self');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'matches.json'), JSON.stringify({ v: 1, matches: Array.from({ length: 3 }, (_, i) => copyMatch(i)) }));
  const rub = () => JSON.parse(fs.readFileSync(path.join(dir, 'rubric.json'), 'utf8'));
  /* 모티프 개인 칸 폴더(meta.json이 있는 곳) */
  const compDir = () => {
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'personal' && fs.existsSync(path.join(p, 'meta.json'))) return p; const r = walk(p); if (r) return r; } } return null; };
    return walk(root);
  };
  const slotOf = async () => (await real.snapshot({ compartmentId: 'personal' })).domain_overlays?.creative_leisure?.draft_format?.value ?? null;
  return { real, motif, host, st, root, dir, rub, compDir, slotOf };
}
/* GET /sync에 차례로 답하는 가짜 동기화 서버(첫 응답만 주고 그다음은 잠시 내려간 것으로 둔다) */
function oneShotSync(remote) {
  let served = 0;
  return async (url, init) => {
    const u = new URL(url);
    const json = (status, body) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => 'application/json' }, body: null, text: async () => JSON.stringify(body), arrayBuffer: async () => Buffer.from(JSON.stringify(body)) });
    if (init.method === 'GET' && u.pathname.endsWith('/sync') && served++ === 0) return json(200, { version: 1, compartmentId: u.searchParams.get('compartment'), ...remote });
    return json(503, { error: { code: 'UNAVAILABLE' } });
  };
}

test('r3 GA1: on a new PC the first sync realigns the local epoch to the server (a wipe header appears), and Pick does not take it for a wipe', async () => {
  const r = realRig({ fetcher: oneShotSync({ status: 'active', wipeEpoch: 1, revision: 3, lastWipeId: 'remote-wipe-1', mode: 'server_encrypted' }) });
  assert.equal((await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'OK');
  assert.equal(r.rub().lastMotifWipeSeq, 0);
  const before = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(before.wipe_epoch, 0);
  assert.equal((await r.real.setCloudSync({ enabled: true, compartmentId: 'personal' })).ok, true);
  await r.real.syncNow({ compartmentId: 'personal' });
  const after = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(after.wipe_epoch, 1, '새 PC의 로컬 에포크가 서버에 맞춰졌다(파기 머리글이 생겼다)');
  assert.equal(after.local_wipe_seq, 0, '재조정은 파기 확정 순번을 올리지 않는다');
  const snap = await r.host.snapshot(SELF);
  assert.deepEqual(snap.rules.map(x => [x.motifLinked, x.motifSynced]), [[true, true]], '연동이 그대로 남는다');
  assert.equal(r.rub().lastMotifWipeSeq, 0);
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
});

test('r3 GA3: after a local-only wipe is realigned 1 -> 0 by the first sync, the next real wipe still raises local_wipe_seq and Pick detects it', async () => {
  const r = realRig({ fetcher: oneShotSync({ status: 'active', wipeEpoch: 0, revision: 1, lastWipeId: null, mode: 'server_encrypted' }) });
  await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  // 이 기기에서만 한 번 파기를 확정한다(에포크 1, 순번 1)
  await r.real.requestWipe({ compartmentId: 'personal' });
  const fin1 = await r.real.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(fin1.wipe_epoch, 1);
  assert.equal(fin1.local_wipe_seq, 1);
  assert.deepEqual((await r.host.snapshot(SELF)).rules.map(x => x.motifLinked), [false], '첫 파기를 감지했다');
  assert.equal(r.rub().lastMotifWipeSeq, 1);
  assert.equal((await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'OK', '다시 연동한다');
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
  // 첫 동기화: 서버는 에포크 0으로 살아 있다 → 로컬 에포크를 1 → 0으로 맞춘다
  assert.equal((await r.real.setCloudSync({ enabled: true, compartmentId: 'personal' })).ok, true);
  await r.real.syncNow({ compartmentId: 'personal' });
  const realigned = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(realigned.wipe_epoch, 0, '1 → 0 재조정');
  assert.equal(realigned.local_wipe_seq, 1, '재조정은 순번을 건드리지 않는다');
  assert.deepEqual((await r.host.snapshot(SELF)).rules.map(x => x.motifLinked), [true], '재조정은 파기가 아니다');
  // 동기화를 끄고 다시 실제로 파기한다. 에포크는 다시 1이 되지만 순번은 2로 오른다
  await r.real.setCloudSync({ enabled: false, compartmentId: 'personal' });
  await r.real.requestWipe({ compartmentId: 'personal' });
  const fin2 = await r.real.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(fin2.ok, true);
  assert.equal(fin2.wipe_epoch, 1, '옛 세대 비교였다면 1 = 1로 놓쳤을 파기');
  assert.equal(fin2.local_wipe_seq, 2);
  const wiped = await r.host.snapshot(SELF);
  assert.deepEqual(wiped.rules.map(x => x.motifLinked), [false], '두 번째 파기도 감지한다');
  assert.equal(r.rub().lastMotifWipeSeq, 2);
  assert.deepEqual(r.rub().pendingMotifOps, []);
});

test('r3 GA6: an old ledger without local_wipe_seq and an old rubric without lastMotifWipeSeq, linked during a pending wipe, keep the link and queue after the wipe is cancelled', async () => {
  const r = realRig();
  // 옛 모티프가 한 번 파기를 확정했다: meta에는 옛 칸(wipe_finalized_epoch)만 있고 local_wipe_seq는 없다
  await r.real.requestWipe({ compartmentId: 'personal' });
  await r.real.finalizeWipe({ compartmentId: 'personal' });
  const metaPath = path.join(r.compDir(), 'meta.json');
  const { local_wipe_seq: _drop, ...oldMeta } = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  fs.writeFileSync(metaPath, JSON.stringify({ ...oldMeta, wipe_finalized_epoch: 1 }, null, 2));
  assert.equal((await r.real.snapshot({ compartmentId: 'personal' })).local_wipe_seq, 0, '옛 meta는 0으로 읽는다(원장 머리글을 보지 않는다)');
  // 옛 기준표(lastMotifWipeEpoch: 1만 있다)
  fs.writeFileSync(path.join(r.dir, 'rubric.json'), JSON.stringify({ v: 1, rules: [], dismissedKeys: [], pendingMotifOps: [], lastMotifWipeEpoch: 1, motifMeta: {} }));
  await r.real.requestWipe({ compartmentId: 'personal' });
  assert.equal((await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'PENDING');
  assert.equal(r.rub().lastMotifWipeSeq, 0, '옛 기준표 첫 읽기는 파기로 보지 않고 관측값을 기준으로 삼는다');
  assert.equal(r.rub().pendingMotifOps.length, 1);
  assert.deepEqual(r.rub().rules.map(x => x.motifLinked), [true]);
  await r.real.cancelWipe({ compartmentId: 'personal' });
  const snap = await r.host.snapshot(SELF);
  assert.deepEqual(snap.rules.map(x => [x.motifLinked, x.motifSynced]), [[true, true]]);
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
  assert.deepEqual(r.rub().pendingMotifOps, []);
});

test('r3 GA4: when the user wrote the very same block first (OVERLAY_CONFLICT), pendingBlockHash is dropped and the slot is protected as SLOT_USER_MODIFIED', async () => {
  const { host, motif, rubric } = setup();
  let once = true;
  motif.hooks.upsert = input => { if (once) { once = false; motif.slots[SLOT] = input.value; } };
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE, '사용자가 적은 글 그대로');
  const m = rubric().motifMeta.copy_tone || {};
  assert.equal(m.pendingBlockHash, undefined);
  assert.equal(m.lastWrittenPickBlockHash ?? null, null, '사용자 블록을 Pick 소유로 삼지 않는다');
  const un = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'SLOT_USER_MODIFIED');
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE, '해제해도 사용자 글을 걷지 않는다');
  // 쓰기 전 거절 목록에는 AUTH_CHANGED가 없다(결과를 모르니 예정 해시를 지우지 않는다)
  assert.equal(B.PRE_COMMIT_REJECT.has('AUTH_CHANGED'), false);
  for (const c of ['WIPE_EPOCH_STALE', 'OVERLAY_CONFLICT', 'VALUE', 'WIPE_PENDING', 'UNDER_14_QUARANTINED', 'SIGNED_OUT']) assert.equal(B.PRE_COMMIT_REJECT.has(c), true, c);
  const b = setup();
  b.motif.fail('AUTH_CHANGED');
  assert.equal((await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'PENDING');
  assert.equal(b.rubric().motifMeta.copy_tone.pendingBlockHash, sha(BLOCK_CONCISE), '결과 미확정이면 예정 해시를 남긴다');
});

test('r3 GA5: atomicWriteFile calls beforeRename right before every rename, and a throw removes the temp file and keeps the target', async () => {
  const { atomicWriteFile } = require('../src/solio-motif-lock.cjs');
  const d = tmpDir();
  const target = path.join(d, 'ledger.jsonl');
  fs.writeFileSync(target, 'old\n');
  let calls = 0;
  await atomicWriteFile(target, 'new\n', { rootBoundary: d, beforeRename: () => { calls += 1; } });
  assert.equal(calls, 1);
  assert.equal(fs.readFileSync(target, 'utf8'), 'new\n');
  const boom = new Error('stop');
  await assert.rejects(atomicWriteFile(target, 'later\n', { rootBoundary: d, beforeRename: () => { throw boom; } }), e => e === boom);
  assert.equal(fs.readFileSync(target, 'utf8'), 'new\n');
  assert.deepEqual(fs.readdirSync(d).filter(n => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
});

test('r3 GA5: an account switch while the real motif waits on fsync and close of the new ledger stops the rename, returns AUTH_CHANGED and leaves no temp file', async t => {
  const r = realRig();
  assert.equal((await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: '처음 값' })).ok, true);
  const ledgerPath = path.join(r.compDir(), 'ledger.jsonl');
  const ledgerBefore = fs.readFileSync(ledgerPath);
  const fsp = require('node:fs/promises');
  const realOpen = fsp.open;
  t.after(() => { fsp.open = realOpen; });
  fsp.open = async (p, ...rest) => {
    const fh = await realOpen(p, ...rest);
    if (!/\.ledger\.jsonl\..*\.tmp$/.test(String(p))) return fh;
    const close = fh.close.bind(fh);
    // fsync · close를 기다리는 사이 계정 세대가 바뀐다
    fh.close = async () => { r.st.sessionGeneration += 1; return close(); };
    return fh;
  };
  const res = await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format', value: '바뀌면 안 되는 값' });
  fsp.open = realOpen;
  assert.equal(res.ok, false);
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.deepEqual(fs.readFileSync(ledgerPath), ledgerBefore, '원장이 교체되지 않았다');
  assert.deepEqual(fs.readdirSync(r.compDir()).filter(n => n.endsWith('.tmp')), [], '임시 파일을 지웠다');
  assert.equal(await r.slotOf(), '처음 값');
});

test('r3 GA7: removing the Pick block only drops the separator space Pick itself added (leadingSpace), never the spaces the user typed', async () => {
  // Pick 단독 블록(앞 공백 없음) 앞에 사용자가 문장과 공백 4칸, 뒤에 둘째 문장을 붙였다
  const a = setup();
  await a.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(a.motif.slots[SLOT], BLOCK_CONCISE);
  assert.equal(a.rubric().motifMeta.copy_tone.leadingSpace, false);
  a.motif.slots[SLOT] = '첫 문장    ' + BLOCK_CONCISE + '둘째 문장';
  assert.equal((await a.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE })).motifResult, 'OK');
  assert.equal(a.motif.slots[SLOT], '첫 문장    둘째 문장', '공백 4칸 그대로');
  // 사용자 문장 뒤에 Pick이 붙였다(leadingSpace: true) → 구분 공백 1칸만 걷는다
  const b = setup();
  b.motif.slots[SLOT] = '기존 문장';
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(b.motif.slots[SLOT], '기존 문장 ' + BLOCK_CONCISE);
  assert.equal(b.rubric().motifMeta.copy_tone.leadingSpace, true);
  b.motif.slots[SLOT] += '  덧붙임';
  await b.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(b.motif.slots[SLOT], '기존 문장  덧붙임');
  // 옛 메타(leadingSpace 없음)는 false로 본다
  assert.equal(B.splitSlot('앞 ' + BLOCK_CONCISE + '뒤', sha(BLOCK_CONCISE)).userPart, '앞 뒤');
  assert.equal(B.splitSlot('앞 ' + BLOCK_CONCISE + '뒤', sha(BLOCK_CONCISE), { leadingSpace: true }).userPart, '앞뒤');
  // 엔진 검증: 불리언이 아닌 leadingSpace는 손상으로 본다
  const c = setup();
  await c.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  const bad = { ...c.rubric(), motifMeta: { copy_tone: { lastWrittenPickBlockHash: sha(BLOCK_CONCISE), leadingSpace: 'yes' } } };
  fs.writeFileSync(path.join(c.dir, 'rubric.json'), JSON.stringify(bad));
  assert.equal((await c.host.snapshot(SELF)).ok, false);
});

test('r3 GA2: 197 Hangul + 13 emoji leave no room for a whole first label, so the slot is untouched and SLOT_USER_CONTENT_FULL comes back (never [Pick] 선 [/Pick])', async () => {
  const user = '가'.repeat(197) + '🙂'.repeat(13);
  assert.equal([...user].length, 210);
  assert.equal(B.composeValue(user, [CONCISE]), null);
  assert.equal(E.pickSummaryOf([CONCISE, FORMAL], 8), null, '첫 라벨이 안 들어가면 null');
  assert.equal(E.pickSummaryOf([CONCISE, FORMAL], 9), '선호 간결한 말투');
  assert.equal(E.pickSummaryOf([CONCISE, FORMAL], 20), '선호 간결한 말투');
  assert.equal(E.pickSummaryOf([CONCISE, FORMAL]), '선호 간결한 말투. 피함 격식 있는 말투');
  const { host, motif } = setup();
  motif.slots[SLOT] = user;
  const res = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(res.motifResult, 'SLOT_USER_CONTENT_FULL');
  assert.equal(motif.slots[SLOT], user);
  assert.equal(motif.calls.filter(c => c[0] === 'upsert').length, 0);
  // 라벨 둘 중 첫째만 들어가면 둘째를 통째로 빼고, 잘린 글자는 남기지 않는다
  for (let n = 180; n <= 212; n++) {
    const v = B.composeValue('나'.repeat(n), [CONCISE, FORMAL]);
    if (!v) continue;
    assert.ok([BLOCK_CONCISE, BLOCK_BOTH].includes(v.block), v.block);
  }
});

test('r3 hole 1: while age confirmation is pending (guarded: true) unlinking the last rule pauses and keeps the queue; after dismissUnder14 it is removed, and an under-14 frozen wipe is absorbed even though the snapshot stays guarded', async () => {
  const r = realRig();
  await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
  assert.equal((await r.real.snapshot({ compartmentId: 'personal' })).guarded, false);
  // 다른 슬롯에 만 14세 미만 단서 → 연령 확인 대기(보호 스냅샷)
  await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'memo_age', value: '저는 만 12살이에요' });
  const guarded = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(guarded.pending_under_14_confirm, true);
  assert.equal(guarded.guarded, true);
  assert.deepEqual(guarded.domain_overlays.creative_leisure, {}, '보호 스냅샷은 슬롯을 비워 보인다');
  const un = await r.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(un.motifResult, 'PENDING', '빈 슬롯으로 오인해 연동을 끝내지 않는다');
  assert.equal(r.rub().pendingMotifOps.length, 1);
  assert.equal(r.rub().motifMeta.copy_tone.lastWrittenPickBlockHash, sha(BLOCK_CONCISE), '소유 해시를 지우지 않았다');
  assert.equal((await r.real.dismissUnder14({ compartmentId: 'personal' })).ok, true);
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
  const after = await r.host.snapshot(SELF);
  assert.equal(after.pendingMotif, 0);
  assert.equal(await r.slotOf(), null, '해제가 이어서 블록을 걷었다');
  // 다시 연동한 뒤 만 14세 미만 확인 + 동결 파기: 스냅샷은 계속 guarded지만 파기는 흡수한다
  await r.host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(await r.slotOf(), '[Pick] 피함 격식 있는 말투 [/Pick]');
  await r.real.upsertOverlay({ compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'memo_age', value: '저는 만 12살이에요' });
  const frozen = await r.real.confirmUnder14({ compartmentId: 'personal', purge: true });
  assert.equal(frozen.guarded, true);
  assert.equal(frozen.storage_frozen_under_14, true);
  assert.ok(frozen.local_wipe_seq >= 1);
  const snap = await r.host.snapshot(SELF);
  assert.ok(snap.rules.every(x => x.motifLinked === false), '동결 파기를 흡수해 연동을 비웠다');
  assert.equal(r.rub().lastMotifWipeSeq, frozen.local_wipe_seq);
  assert.deepEqual(r.rub().pendingMotifOps, []);
  assert.deepEqual(r.rub().motifMeta, {});
});

test('r3 hole 2: an earlier unconfirmed write H1 that did land is promoted to lastWrittenPickBlockHash, so a refused H2 write does not lose ownership', async () => {
  const { host, motif, rubric, st } = setup();
  // H1: 모티프에는 저장됐지만 응답 전에 계정 세대가 바뀌어 미확정으로 남는다
  motif.hooks.afterUpsert = () => { st.sessionGeneration += 1; };
  assert.equal((await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).code, 'AUTH_CHANGED');
  motif.hooks.afterUpsert = null;
  st.sessionGeneration -= 1;
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  assert.equal(rubric().motifMeta.copy_tone.pendingBlockHash, sha(BLOCK_CONCISE));
  assert.equal(rubric().motifMeta.copy_tone.lastWrittenPickBlockHash ?? null, null);
  // 규칙이 바뀌어 H2를 쓰려다 영구 거절된다
  motif.fail('OVERLAY_LIMIT_REACHED');
  const res = await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  assert.equal(res.motifResult, 'OVERLAY_LIMIT_REACHED');
  const m = rubric().motifMeta.copy_tone;
  assert.equal(m.lastWrittenPickBlockHash, sha(BLOCK_CONCISE), 'H1이 마지막으로 쓴 해시로 올라갔다');
  assert.equal(m.leadingSpace, false);
  assert.equal(m.pendingBlockHash, undefined);
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  // H1 블록은 여전히 Pick 소유라 해제하면 걷힌다
  await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  await host.unlinkMotifRule({ ...SELF, key: KEY_FORMAL });
  assert.equal(motif.slots[SLOT], undefined);
  // 일시 실패(NOT_AVAILABLE)로 H2가 큐에 남아도 H1 소유는 그대로다
  const b = setup();
  b.motif.hooks.afterUpsert = () => { b.st.sessionGeneration += 1; };
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  b.motif.hooks.afterUpsert = null;
  b.st.sessionGeneration -= 1;
  b.motif.fail('NOT_AVAILABLE');
  assert.equal((await b.host.applyRubricRule({ ...SELF, ...FORMAL, motif: true })).motifResult, 'PENDING');
  assert.equal(b.rubric().motifMeta.copy_tone.lastWrittenPickBlockHash, sha(BLOCK_CONCISE));
  assert.equal(b.rubric().motifMeta.copy_tone.pendingBlockHash, sha(BLOCK_BOTH));
  await b.host.snapshot(SELF);
  assert.equal(b.motif.slots[SLOT], BLOCK_BOTH);
});

/* 옛 기준표로 되돌린다(lastMotifWipeSeq를 지우고 필요한 칸만 덮는다) */
const legacyRubric = (ctx, patch = {}) => {
  const { lastMotifWipeSeq: _s, ...old } = ctx.rubric();
  fs.writeFileSync(path.join(ctx.dir, 'rubric.json'), JSON.stringify({ ...old, ...patch }));
};

test('r4 GA1: an old rubric (lastMotifWipeEpoch 0, no lastMotifWipeSeq) with a queued op absorbs a finalized wipe (local_wipe_seq 1) instead of adopting it', async () => {
  const ctx = setup();
  const { host, motif, rubric } = ctx;
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.fail('NOT_AVAILABLE');
  assert.equal((await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true })).motifResult, 'PENDING');
  legacyRubric(ctx, { lastMotifWipeEpoch: 0 });
  assert.equal(rubric().lastMotifWipeSeq, undefined);
  assert.equal(rubric().pendingMotifOps.length, 1);
  motif.requestWipe();
  motif.finalizeWipe();
  const before = writes(motif);
  const snap = await host.snapshot(SELF);
  assert.equal(snap.ok, true);
  const r = rubric();
  assert.equal(r.lastMotifWipeSeq, 1);
  assert.equal(r.lastMotifWipeEpoch, 1);
  assert.deepEqual(r.pendingMotifOps, []);
  assert.deepEqual(r.motifMeta, {});
  assert.ok(r.rules.every(x => x.motifLinked === false && x.motifSynced === false));
  assert.equal(writes(motif), before, '대기 작업을 파기된 모티프에 실행하지 않는다');
  assert.equal(motif.slots[SLOT], undefined);
});

test('r4 GA4 (Q2): after a 1 -> 0 realignment, an old rubric with lastMotifWipeEpoch 1 and no lastMotifWipeSeq still absorbs the next finalized wipe', async () => {
  const ctx = setup();
  const { host, motif, rubric } = ctx;
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  motif.fail('NOT_AVAILABLE');
  await host.applyRubricRule({ ...SELF, ...FORMAL, motif: true });
  // 재조정 뒤 남은 옛 기준표: 에포크 1, 순번 없음, 연동과 대기 작업이 그대로다
  legacyRubric(ctx, { lastMotifWipeEpoch: 1 });
  motif.requestWipe();
  motif.finalizeWipe(1);
  await host.snapshot(SELF);
  const r = rubric();
  assert.equal(r.lastMotifWipeSeq, 1);
  assert.deepEqual(r.pendingMotifOps, []);
  assert.deepEqual(r.motifMeta, {});
  assert.ok(r.rules.every(x => x.motifLinked === false && x.motifSynced === false));
  // 흔적이 없는 옛 기준표나 순번 0은 그대로 채택한다
  const fresh = setup();
  fs.writeFileSync(path.join(fresh.dir, 'rubric.json'), JSON.stringify({ v: 1, rules: [], dismissedKeys: [], pendingMotifOps: [], lastMotifWipeEpoch: 1, motifMeta: {} }));
  fresh.motif.requestWipe(); fresh.motif.finalizeWipe(1);
  await fresh.host.snapshot(SELF);
  assert.equal(fresh.rubric().lastMotifWipeSeq, 1);
});

test('r4 GA2: a guarded (pending_wipe) reply right after the slot was stored keeps pendingBlockHash, so unlinking after cancelWipe is not SLOT_USER_MODIFIED', async () => {
  const { host, motif, rubric } = setup();
  const orig = motif.upsertOverlay;
  motif.upsertOverlay = async input => {
    const res = await orig(input);
    if (!res.ok) return res;
    motif.requestWipe();
    return { ok: true, guarded: true, pending_wipe: motif.pendingWipe.personal, wipe_epoch: motif.epoch.personal, domain_overlays: {} };
  };
  assert.equal((await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'PENDING');
  motif.upsertOverlay = orig;
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  assert.equal(rubric().motifMeta.copy_tone.pendingBlockHash, sha(BLOCK_CONCISE), '예정 해시를 지우지 않는다');
  assert.equal(rubric().pendingMotifOps.length, 1);
  motif.cancelWipe();
  const res = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(res.motifResult, 'OK');
  assert.equal(motif.slots[SLOT], undefined);
  assert.deepEqual(rubric().pendingMotifOps, []);
});

test('r4 GA3: an old rubric without leadingSpace or leadingSpacePrefixHash drops exactly one separator space: "ABC [Pick]..[/Pick]DEF" -> "ABCDEF"', async () => {
  const ctx = setup();
  ctx.motif.slots[SLOT] = 'ABC';
  await ctx.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(ctx.motif.slots[SLOT], 'ABC ' + BLOCK_CONCISE);
  const old = ctx.rubric();
  fs.writeFileSync(path.join(ctx.dir, 'rubric.json'), JSON.stringify({ ...old, motifMeta: { copy_tone: { lastWrittenPickBlockHash: sha(BLOCK_CONCISE) } } }));
  ctx.motif.slots[SLOT] += 'DEF';
  assert.equal((await ctx.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE })).motifResult, 'OK');
  assert.equal(ctx.motif.slots[SLOT], 'ABCDEF');
  // 옛 메타의 공백 2칸 이상은 사용자 공백으로 둔다
  const hash = sha(BLOCK_CONCISE);
  assert.equal(B.splitSlot('ABC  ' + BLOCK_CONCISE + 'DEF', hash, { legacySeparator: true }).userPart, 'ABC  DEF');
  assert.equal(B.splitSlot('ABC ' + BLOCK_CONCISE + 'DEF', hash, { legacySeparator: true }).userPart, 'ABCDEF');
});

test('r4 GA5 (Q6): when the user rewrites the text before the block, the spaces they typed stay; only the original prefix loses the separator', async () => {
  const a = setup();
  a.motif.slots[SLOT] = 'ABC';
  await a.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(a.rubric().motifMeta.copy_tone.leadingSpacePrefixHash, sha('ABC'));
  a.motif.slots[SLOT] = 'XYZ    ' + BLOCK_CONCISE + 'DEF';
  assert.equal((await a.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE })).motifResult, 'OK');
  assert.equal(a.motif.slots[SLOT], 'XYZ    DEF', '사용자 공백 4칸 그대로');
  const b = setup();
  b.motif.slots[SLOT] = 'ABC';
  await b.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  b.motif.slots[SLOT] += 'DEF';
  await b.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
  assert.equal(b.motif.slots[SLOT], 'ABCDEF');
  // 엔진 검증: 해시 모양이 아닌 leadingSpacePrefixHash는 손상으로 본다
  const c = setup();
  await c.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  fs.writeFileSync(path.join(c.dir, 'rubric.json'), JSON.stringify({ ...c.rubric(), motifMeta: { copy_tone: { lastWrittenPickBlockHash: sha(BLOCK_CONCISE), leadingSpacePrefixHash: 'ABC' } } }));
  assert.equal((await c.host.snapshot(SELF)).ok, false);
});

test('r5 GA1: when motif.snapshot fails before lastMotifWipeSeq is known on an already-wiped account, applyRubricRule does not queue an unbaselined link; once motif recovers, seq 1 is adopted and a new link succeeds', async () => {
  const { host, motif, rubric } = setup({ epoch: 1 });
  const origSnap = motif.snapshot;
  let outage = true;
  motif.snapshot = async input => (outage ? { ok: false, code: 'NOT_AVAILABLE' } : origSnap(input));
  // 조회 실패 중 새 연동 요청: 로컬 규칙은 저장되지만 순번 미확인 상태라 연동 표시 · 큐를 쌓지 않고 MOTIF_UNAVAILABLE를 돌려준다
  const first = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(first.ok, true);
  assert.equal(first.motifResult, 'MOTIF_UNAVAILABLE');
  assert.equal(first.pendingMotif, 0);
  const r0 = rubric();
  assert.equal(r0.lastMotifWipeSeq, null);
  assert.deepEqual(r0.pendingMotifOps, []);
  assert.deepEqual(r0.rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, false, false]]);
  // 모티프 복구 뒤 snapshot: 기존 순번 1을 파기로 오인하지 않고 기준으로 채택한다
  outage = false;
  const snap = await host.snapshot(SELF);
  assert.equal(snap.ok, true);
  assert.equal(rubric().lastMotifWipeSeq, 1);
  // 복구 뒤 연동 요청은 정상 반영된다
  const linked = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(linked.ok, true);
  assert.equal(linked.motifResult, 'OK');
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  assert.deepEqual(rubric().rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, true, true]]);
});

test('r6 GA1: replacing a linked rule with opposite polarity while lastMotifWipeSeq is unknown still returns MOTIF_UNAVAILABLE when the new link is skipped', async () => {
  const ctx = setup({ epoch: 0 });
  const { host, motif, rubric } = ctx;
  await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  assert.equal(motif.slots[SLOT], BLOCK_CONCISE);
  // 파기 순번이 없는 옛 기준표 + 반대 극성 자격 확보
  legacyRubric(ctx, { lastMotifWipeEpoch: 0 });
  ctx.writeMatches(Array.from({ length: 10 }, (_, i) => copyMatch(i, 'right')));
  const origSnap = motif.snapshot;
  let failOnce = true;
  motif.snapshot = async input => {
    if (failOnce) { failOnce = false; return { ok: false, code: 'NOT_AVAILABLE' }; }
    return origSnap(input);
  };
  const res = await host.applyRubricRule({ ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'avoid', motif: true });
  assert.equal(res.ok, true);
  assert.equal(res.motifResult, 'MOTIF_UNAVAILABLE', '기존 블록 삭제가 OK여도 새 연동 건너뜀을 숨기지 않는다');
  assert.deepEqual(rubric().rules.map(x => [x.key, x.motifLinked]), [['copy_tone|copyTone|concise|avoid', false]]);
  assert.equal(motif.slots[SLOT], undefined, '기존 블록은 정리됐다');
});

test('wiring GA2: expectedLocalWipeSeq rejects a write when local_wipe_seq rose at the same wipe_epoch, so Pick absorbs the wipe instead of leaving a block behind', async () => {
  const r = realRig();
  const t = { compartmentId: 'personal', guideDomain: 'creative_leisure', slotKey: 'draft_format' };
  await r.real.requestWipe({ compartmentId: 'personal' });
  const fin = await r.real.finalizeWipe({ compartmentId: 'personal' });
  assert.equal(fin.wipe_epoch, 1);
  assert.equal(fin.local_wipe_seq, 1);
  // 같은 wipe_epoch(1)에서 local_wipe_seq만 2로 오른 상태(동일 에포크 원격 파기 재적용)를 모사한다
  const metaPath = path.join(r.compDir(), 'meta.json');
  const m0 = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  fs.writeFileSync(metaPath, JSON.stringify({ ...m0, local_wipe_seq: 2 }, null, 2));
  assert.deepEqual(
    await r.real.upsertOverlay({ ...t, value: BLOCK_CONCISE, expectedWipeEpoch: 1, expectedLocalWipeSeq: 1, expectedValue: null }),
    { ok: false, code: 'WIPE_EPOCH_STALE' },
  );
  // 브리지 전체 경로: 스냅샷(epoch 1, seq 1) 뒤 쓰기 직전에 같은 epoch(1)의 seq만 2로 올라도 블록을 남기지 않고 파기를 흡수한다
  fs.writeFileSync(metaPath, JSON.stringify({ ...m0, local_wipe_seq: 1 }, null, 2));
  await r.host.snapshot(SELF);
  let bumped = false;
  const origUpsert = r.real.upsertOverlay;
  r.real.upsertOverlay = async input => {
    if (!bumped) {
      bumped = true;
      const curM = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      fs.writeFileSync(metaPath, JSON.stringify({ ...curM, local_wipe_seq: 2 }, null, 2));
    }
    return origUpsert(input);
  };
  const res = await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
  r.real.upsertOverlay = origUpsert;
  assert.equal(res.motifResult, 'WIPED');
  assert.equal(await r.slotOf(), null, '파기된 모티프에 블록이 남지 않는다');
  assert.equal(r.rub().lastMotifWipeSeq, 2);
});

test('wiring GA3: a transient EBUSY reading meta.json returns local_wipe_seq: null and guarded: true, so Pick pauses without clearing existing links', async t => {
  const r = realRig();
  await r.real.requestWipe({ compartmentId: 'personal' });
  await r.real.finalizeWipe({ compartmentId: 'personal' });
  assert.equal((await r.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true })).motifResult, 'OK');
  assert.equal(r.rub().lastMotifWipeSeq, 1);
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
  const fsp = require('node:fs/promises');
  const realReadFile = fsp.readFile;
  t.after(() => { fsp.readFile = realReadFile; });
  let failMeta = true;
  fsp.readFile = async (p, ...rest) => {
    if (failMeta && String(p).endsWith('meta.json')) {
      throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    }
    return realReadFile(p, ...rest);
  };
  const badSnap = await r.real.snapshot({ compartmentId: 'personal' });
  assert.equal(badSnap.ok, true);
  assert.equal(badSnap.local_wipe_seq, null);
  assert.equal(badSnap.guarded, true);
  const paused = await r.host.snapshot(SELF);
  assert.equal(paused.ok, true);
  assert.deepEqual(r.rub().rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, true, true]], 'EBUSY를 파기로 오인해 연동을 지우지 않는다');
  assert.equal(r.rub().lastMotifWipeSeq, 1);
  assert.equal(r.rub().motifMeta.copy_tone.lastWrittenPickBlockHash, sha(BLOCK_CONCISE));
  failMeta = false;
  fsp.readFile = realReadFile;
  const recovered = await r.host.snapshot(SELF);
  assert.equal(recovered.ok, true);
  assert.deepEqual(r.rub().rules.map(x => [x.key, x.motifLinked, x.motifSynced]), [[KEY_CONCISE, true, true]]);
  assert.equal(await r.slotOf(), BLOCK_CONCISE);
});

test('wiring GA4: atomicWriteFile with beforeRename uses synchronous fs.renameSync so no event-loop yield occurs between beforeRename and rename', async t => {
  const { atomicWriteFile } = require('../src/solio-motif-lock.cjs');
  const d = tmpDir();
  const target = path.join(d, 'ledger.jsonl');
  fs.writeFileSync(target, 'old\n');
  const fsp = require('node:fs/promises');
  const origAsyncRename = fsp.rename;
  let asyncCalled = false;
  t.after(() => { fsp.rename = origAsyncRename; });
  fsp.rename = async (...args) => { asyncCalled = true; return origAsyncRename(...args); };
  let checked = false;
  await atomicWriteFile(target, 'new\n', { rootBoundary: d, beforeRename: () => { checked = true; } });
  assert.equal(checked, true);
  assert.equal(asyncCalled, false, 'beforeRename이 있으면 비동기 fsp.rename 대신 동기 fs.renameSync를 쓴다');
  assert.equal(fs.readFileSync(target, 'utf8'), 'new\n');
});

test('core r9 & r10 GA1: SECURE_STORAGE_UNAVAILABLE and DECRYPT_FAILED drop pendingBlockHash when pre_commit:true and keep it when post-commit', async () => {
  for (const code of ['SECURE_STORAGE_UNAVAILABLE', 'DECRYPT_FAILED']) {
    assert.equal(B.PRE_COMMIT_REJECT.has(code), false, `${code}는 사후 스냅샷 오류일 수 있어 코드 이름만으로는 PRE_COMMIT_REJECT에 넣지 않는다`);
    // 1) 커밋 전 거절(pre_commit: true): 예정 해시를 즉시 지워 뒤이은 사용자 직접 문구를 보존한다
    const pre = setup();
    let preFail = true;
    const origPre = pre.motif.upsertOverlay.bind(pre.motif);
    pre.motif.upsertOverlay = async input => {
      if (preFail) { preFail = false; return { ok: false, code, pre_commit: true }; }
      return origPre(input);
    };
    const preRes = await pre.host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
    assert.equal(preRes.motifResult, 'PENDING', `${code} pre_commit: PENDING으로 큐 유지`);
    assert.equal(pre.motif.slots[SLOT], undefined, `${code} pre_commit: 원장에 쓰이지 않았다`);
    assert.equal(pre.rubric().motifMeta.copy_tone?.pendingBlockHash, undefined, `${code} pre_commit: 예정 해시를 즉시 지웠다`);
    pre.motif.slots[SLOT] = BLOCK_CONCISE;
    const preUnlink = await pre.host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
    assert.equal(preUnlink.motifResult, 'SLOT_USER_MODIFIED', `${code} pre_commit: 사용자 문구는 SLOT_USER_MODIFIED로 보호`);
    assert.equal(pre.motif.slots[SLOT], BLOCK_CONCISE);

    // 2) 커밋 후 스냅샷 오류(pre_commit 없음): 예정 해시를 유지해 재시도와 연동 해제가 성공한다
    const { host, motif, rubric } = setup();
    let postCommitFail = true;
    const origUpsert = motif.upsertOverlay.bind(motif);
    motif.upsertOverlay = async input => {
      const saved = await origUpsert(input);
      if (postCommitFail) {
        postCommitFail = false;
        return { ok: false, code };
      }
      return saved;
    };
    const applied = await host.applyRubricRule({ ...SELF, ...CONCISE, motif: true });
    assert.equal(applied.motifResult, 'PENDING', `${code} post-commit: PENDING으로 남는다`);
    assert.equal(motif.slots[SLOT], BLOCK_CONCISE, `${code} post-commit: 원장에는 이미 블록이 저장되어 있다`);
    assert.equal(rubric().motifMeta.copy_tone?.pendingBlockHash, sha(BLOCK_CONCISE), `${code} post-commit: 예정 해시를 유지해 자기 블록으로 식별한다`);
    // 오류 해소 뒤 재시도: SLOT_USER_MODIFIED로 막히지 않고 동기화 완료
    const recovered = await host.snapshot(SELF);
    assert.deepEqual(recovered.rules.map(x => [x.motifLinked, x.motifSynced]), [[true, true]], `${code} post-commit: 오류 해소 뒤 정상 동기화된다`);
    assert.deepEqual(rubric().pendingMotifOps, []);
    // 연동 해제도 정상적으로 자기 블록을 걷어 낸다
    const unlinked = await host.unlinkMotifRule({ ...SELF, key: KEY_CONCISE });
    assert.equal(unlinked.motifResult, 'OK', `${code} post-commit: 연동 해제도 SLOT_USER_MODIFIED 없이 성공한다`);
    assert.equal(motif.slots[SLOT], undefined);
  }
});
