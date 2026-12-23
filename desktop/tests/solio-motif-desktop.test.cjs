'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('../src/solio-motif-crypto.cjs');
const { createStorage, subjectHashOf } = require('../src/solio-motif-desktop/storage.cjs');
const { createSession, createSyncGuards } = require('../src/solio-motif-desktop/session.cjs');
const { createWipeOperations } = require('../src/solio-motif-desktop/wipe.cjs');
const { createSnapshotStore } = require('../src/solio-motif-desktop/snapshot.cjs');
const { createDomainActions } = require('../src/solio-motif-desktop/domains.cjs');
const { createSync } = require('../src/solio-motif-desktop/sync.cjs');
const { createRemoteSync } = require('../src/solio-motif-desktop/remote.cjs');
const { createSyncSettings } = require('../src/solio-motif-desktop/sync-settings.cjs');

async function fixture(t, hostOptions = {}) {
  const core = await import('../../packages/motif/src/index.mjs');
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'motif-split-'));
  const sh = subjectHashOf('test-member');
  const who = { id: 'test-member', subjectHash: sh, initialAgeStatus: 'adult' };
  const host = {
    storeDir, now: () => '2026-12-23T00:00:00Z', login: () => who, sameLogin: () => true,
    globalLockPath: path.join(storeDir, '.global.lock'), activeSessionPath: path.join(storeDir, 'active.json'),
    loadMotifCore: async () => core, protector: {}, cryptoReady: new Set(), plainCompartmentsChecked: new Set(),
    remoteWipeRetryAt: new Map(), wipeTimers: new Map(), syncingNow: new Set(), syncClient: {}, ...hostOptions,
  };
  const guards = createSyncGuards();
  const store = createStorage(host);
  const tokens = { revokeTokens: async () => {} };
  const wipe = createWipeOperations({ host, store, guards, tokens });
  const remote = createRemoteSync({ host, store, guards, wipe });
  remote.refreshRemoteTokensFromServer = async () => {};
  const sync = createSync({ host, store, guards, wipe, remote });
  const ledger = createSnapshotStore({ host, store, wipe, remote, sync });
  const session = createSession({ host, store, guards, tokens, wipe, sync, ledger });
  session.dispose(); // 기동 타이머가 회사 칸 진입 전에 파기를 대신 끝내지 않게 한다.
  await session.flushSession();
  t.after(() => fs.rmSync(storeDir, { recursive: true, force: true }));
  return { core, sh, who, host, guards, store, tokens, wipe, remote, sync, ledger, session };
}

for (const [method, code] of [
  ['declareCore', 'HIGH_RISK_BLOCKED'], ['upsertOverlay', 'HIGH_RISK_BLOCKED'], ['upsertOverlay', 'OVERLAY_LIMIT_REACHED'],
]) {
  test('F1: ' + method + ' ' + code + ' 거절 뒤에도 미성년 재잠금만 저장한다', async t => {
    const f = await fixture(t);
    const full = code === 'OVERLAY_LIMIT_REACHED';
    const core = full ? { ...f.core, MAX_OVERLAY_SLOTS_PER_DOMAIN: 0 } : f.core;
    const actions = createDomainActions({ ...f,
      session: { runAuthorized: fn => fn({ who: f.who, compartmentId: 'personal', core }) },
    });
    const value = '저는 고등학생이에요. ' + (full ? '간단하게 설명해 주세요' : '삼성전자 주식 지금 사도 될까요');
    const result = await actions[method]({ slotKey: 'answer_length', guideDomain: 'study', value });
    assert.equal(result.code, code);
    assert.deepEqual((await f.store.readEvents(f.sh, 'personal')).map(e => e.kind), ['minor_relocked']);
    assert.equal((await f.store.readMeta(f.sh, 'personal')).minor_relocked, true);
  });
}

for (const merge of [false, true]) {
  test('G1/G2: ' + (merge ? '병합 판정' : '원격 세대 변경') + ' 뒤 서버에 없는 회사 정리 표식을 보존한다', async t => {
    const f = await fixture(t);
    const { store, sh, who, host, sync } = f;
    await store.writeSync(sh, 'company', { enabled: true, pending_company_resync: true, personal_cascade_wipe_ids: ['both', 'local'] });
    host.syncClient.pullCompartment = async () => ({ ok: true, remote: {
      status: 'wiped', wipeEpoch: merge ? 0 : 1, lastWipeId: 'wipe', personalCascadeWipeIds: ['remote', 'both'],
    } });
    const core = merge ? { ...f.core, mergeMotifCompartments: () => ({ action: 'apply_remote_wipe', targetWipeEpoch: 1, wipeId: 'wipe' }) } : f.core;
    const result = await sync.kickCompanyResyncAfterPersonalWipe(core, who);
    assert.equal(result.action, 'remote_wiped');
    const doc = await store.readSync(sh, 'company');
    assert.deepEqual(doc.personal_cascade_wipe_ids, ['remote', 'both', 'local']);
    assert.equal(doc.pending_company_resync, true);
  });
}

for (const method of ['enableE2eSync', 'unlockE2eSync']) {
  test('G3: ' + method + ' 키 유도 도중 삭제한 칸에 키와 설정을 저장하지 않는다', async t => {
    const f = await fixture(t);
    f.host.syncClient.pullCompartment = async () => ({ ok: true, remote: { status: 'wiped', mode: 'client_sealed' } });
    const settings = createSyncSettings({ ...f, host: { ...f.host, encryptionOn: true } });
    t.mock.method(crypto, 'deriveE2eSyncKey', async () => {
      f.session.wipeVolatile({ member: f.who.id, compartment: 'personal' });
      return Buffer.alloc(32);
    });
    const result = await settings[method]({ passphrase: '테스트용 복구 문구 2026' });
    assert.equal(result.code, 'SYNC_DISABLED');
    assert.equal(fs.existsSync(f.store.cDirOf(f.sh, 'personal')), false);
  });
}

test('G3: 업로드 직후 칸이 바뀌면 이전 응답의 판 번호를 기록하지 않는다', async t => {
  const { store, sh, who, host, core, sync, guards } = await fixture(t);
  await store.writeSync(sh, 'company', { enabled: true, revision: 1 });
  await store.writeEvents(sh, 'company', [core.createEvent({
    id: 'ev-local', ts: host.now(), kind: 'core_declared', subject_id: who.id, compartment_id: 'company',
    payload: { slot_key: 'answer_length', value: '짧게' },
  })]);
  host.syncClient.pullCompartment = async () => ({ ok: true, remote: { status: 'empty', wipeEpoch: 0 } });
  host.syncClient.pushCompartment = async () => {
    guards.syncGuardOf(sh, 'company').mutationSeq++;
    return { ok: true, result: { revision: 2 } };
  };
  assert.equal((await sync.runSync(core, who, 'company')).code, 'SYNC_CONFLICT');
  assert.equal((await store.readSync(sh, 'company')).revision, 1);
});

for (const field of ['pending_wipe', 'wipe_in_progress']) {
  test('G4: 회사 칸만 열어도 개인 칸의 ' + field + '와 회사 사본 정리가 먼저 끝난다', async t => {
    const { store, sh, host, who, core, session } = await fixture(t);
    const dir = store.cDirOf(sh, 'personal');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ [field]: { finalize_at: host.now(), target_wipe_epoch: 1 } }));
    await store.writeEvents(sh, 'company', [core.createEvent({
      id: 'ev-mirror', ts: host.now(), kind: 'company_sync_mirrored', subject_id: who.id, compartment_id: 'company',
      source_personal_event_id: 'ev-source', payload: { slot_key: 'answer_length', value: '개인 사본' },
    })]);
    const result = await session.runAuthorized(async () => {
      const meta = await store.readMeta(sh, 'personal');
      assert.equal(meta.wipe_epoch, 1);
      assert.ok(!meta.pending_company_wipe_cascade);
      assert.doesNotMatch(JSON.stringify(await store.readEvents(sh, 'company')), /개인 사본/);
      return { ok: true };
    }, { compartmentId: 'company' });
    assert.equal(result.ok, true);
  });
}

test('A3: 원격을 받는 동안 일반 편집이 끝나도 새 원장으로 한 번에 동기화한다', async t => {
  const { store, sh, who, host, core, sync, guards } = await fixture(t);
  await store.writeSync(sh, 'company', { enabled: true, revision: 1 });
  let pulls = 0;
  host.syncClient.pullCompartment = async () => {
    pulls++;
    await store.writeEvents(sh, 'company', [core.createEvent({
      id: 'ev-during-pull', ts: host.now(), kind: 'core_declared', subject_id: who.id, compartment_id: 'company',
      payload: { slot_key: 'answer_length', value: '짧게' },
    })]);
    guards.syncGuardOf(sh, 'company').mutationSeq++;
    return { ok: true, remote: { status: 'empty', wipeEpoch: 0 } };
  };
  let sentIds = null;
  host.syncClient.pushCompartment = async (_who, body, { beforeSend, syncGuard }) => {
    for (const gate of [await beforeSend(), syncGuard()]) if (!gate.ok) return { ...gate, dispatched: false };
    sentIds = body.bundle.events.map(e => e.id);
    return { ok: true, result: { revision: 2 } };
  };
  const result = await sync.runSync(core, who, 'company');
  assert.equal(result.ok, true);
  assert.equal(pulls, 1);
  assert.ok(sentIds.includes('ev-during-pull'));
  assert.equal((await store.readSync(sh, 'company')).revision, 2);
});

test('A3: 원격을 받는 동안 칸을 지우면 여전히 즉시 멈춘다', async t => {
  const { store, sh, who, host, core, sync, session } = await fixture(t);
  await store.writeSync(sh, 'company', { enabled: true, revision: 1 });
  host.syncClient.pullCompartment = async () => {
    session.wipeVolatile({ member: who.id, compartment: 'company' });
    return { ok: true, remote: { status: 'empty', wipeEpoch: 0 } };
  };
  host.syncClient.pushCompartment = async () => assert.fail('지운 칸을 올리면 안 된다');
  assert.equal((await sync.runSync(core, who, 'company')).code, 'SYNC_DISABLED');
});

// 동기화 이력이 있는 칸에서 종단간 암호화를 켠다. onSyncPull은 키와 예약을 저장한 뒤(runSync)의 조회에서만 불린다.
async function enableWithHistory(t, { onSyncPull = () => null, onPush }) {
  const f = await fixture(t, {
    encryptionOn: true,
    protector: { available: true, seal: s => Buffer.from(s, 'utf8'), unseal: b => Buffer.from(b).toString('utf8') },
  });
  const { store, sh, who, host, core, guards } = f;
  const dir = store.cDirOf(sh, 'company');
  const keyFile = path.join(dir, crypto.E2E_KEY_FILE);
  await store.writeSync(sh, 'company', { enabled: true, revision: 1, mode: 'server_encrypted', status: 'synced' });
  const ctx = { ...f, dir, keyFile, bump: () => { guards.syncGuardOf(sh, 'company').mutationSeq++; } };
  let pulls = 0;
  host.syncClient.pullCompartment = async () => {
    const over = ++pulls > 1 ? await onSyncPull(ctx) : null;
    return over || { ok: true, remote: { status: 'empty', wipeEpoch: 0 } };
  };
  host.syncClient.pushCompartment = async (_who, body) => {
    assert.equal(body.explicitModeChange, 'enable_e2e');
    assert.equal(fs.existsSync(keyFile), true);
    return onPush(ctx);
  };
  t.mock.method(crypto, 'deriveE2eSyncKey', async () => Buffer.alloc(32, 7));
  const settings = createSyncSettings({ ...f,
    session: { runAuthorized: fn => fn({ core, who, compartmentId: 'company' }) },
    ledger: { buildSnapshotFor: async () => ({ ok: true }) },
  });
  const result = await settings.enableE2eSync({ passphrase: '테스트용 복구 문구 2026' });
  return { ...ctx, result };
}

const accepted = { ok: true, result: { revision: 2 } };

test('A1: 키를 저장한 뒤 일반 편집이 있어도 켜기에 성공하면 성공으로 답한다', async t => {
  const { result, store, sh, keyFile } = await enableWithHistory(t, { onSyncPull: c => { c.bump(); return null; }, onPush: () => accepted });
  assert.equal(result.ok, true);
  const doc = await store.readSync(sh, 'company');
  assert.equal(doc.mode, 'client_sealed');
  assert.equal(doc.pending_mode_change, null);
  assert.equal(fs.existsSync(keyFile), true);
});

for (const [name, options, code] of [
  ['전송 전에 실패하면', { onSyncPull: c => { c.bump(); return { ok: false, code: 'NETWORK' }; }, onPush: () => assert.fail('전송하면 안 된다') }, 'NETWORK'],
  ['서버가 거절하면', { onPush: c => { c.bump(); return { ok: false, code: 'VALUE', dispatched: true }; } }, 'SYNC_CONFLICT'],
]) {
  test('A1: 일반 편집과 겹쳐도 ' + name + ' 키와 예약을 되돌린다', async t => {
    const { result, store, sh, keyFile } = await enableWithHistory(t, options);
    assert.equal(result.code, code);
    const doc = await store.readSync(sh, 'company');
    assert.equal(doc.mode, 'server_encrypted');
    assert.equal(doc.pending_mode_change, null);
    assert.equal(doc.e2e_salt, null);
    assert.equal(fs.existsSync(keyFile), false);
  });
}

for (const [name, onPush] of [
  ['서버가 받은 직후', c => { c.bump(); return accepted; }],
  ['서버가 받은 뒤 결과를 적기 전', c => { setImmediate(c.bump); return accepted; }],
  ['응답이 유실된 직후', c => { c.bump(); return { ok: false, code: 'NETWORK', dispatched: true }; }],
]) {
  test('A2: ' + name + ' 칸이 바뀌면 전송 사실을 알리고 새 키와 예약을 남긴다', async t => {
    const { result, store, sh, keyFile } = await enableWithHistory(t, { onPush });
    assert.equal(result.code, 'SYNC_CONFLICT');
    assert.equal(result.sync_result.dispatched, true);
    assert.equal((await store.readSync(sh, 'company')).pending_mode_change, 'enable_e2e');
    assert.equal(fs.existsSync(keyFile), true);
  });
}

test('A1: 키를 저장한 뒤 칸을 지우면 되돌리기로 칸을 다시 만들지 않는다', async t => {
  const { result, dir } = await enableWithHistory(t, { onPush: c => {
    c.session.wipeVolatile({ member: c.who.id, compartment: 'company' });
    fs.rmSync(c.dir, { recursive: true, force: true });
    return { ok: false, code: 'NETWORK', dispatched: false };
  } });
  assert.equal(result.code, 'SYNC_DISABLED');
  assert.equal(fs.existsSync(dir), false);
});
