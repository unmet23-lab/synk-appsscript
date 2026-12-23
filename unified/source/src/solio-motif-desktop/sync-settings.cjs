'use strict';

const motifCrypto = require('../solio-motif-crypto.cjs');
const { withFileLock } = require('../solio-motif-lock.cjs');

function createSyncSettings({ host, store, guards, tokens, remote, sync, ledger, session }) {
  const { storeDir, protector, encryptionOn, syncClient, sameLogin } = host;
  const {
    cDirOf, cLockOf, readSync, writeSync, updateSyncLocked, updateSync, syncEverUsed, loadE2eKeyDoc,
    saveE2eKeyDoc, readMeta, rotateCompartmentKeyLocked,
  } = store;
  const { syncGuardOf, bumpRemoteRevokeSeq } = guards;
  const { revokeTokens, readRekeyDueLocked, setRekeyDueLocked } = tokens;
  const { enqueueSync } = remote;
  const { runSync } = sync;
  const { buildSnapshotFor } = ledger;
  const { runAuthorized } = session;

  function withSyncResult(snap, result) {
    if (!snap || snap.ok === false) return snap;
    if (!result) return snap;
    return result.ok ? { ...snap, sync_result: result } : { ...snap, ok: false, code: result.code, sync_result: result };
  }

  async function syncNow(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const result = await enqueueSync(who, compartmentId, () => runSync(core, who, compartmentId));
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), result);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // CA9 · GA3: 새 키를 current로 먼저 저장 → 세 파일 재암호화 → 옛 키 파기. 기존 로컬 MCP 토큰은 먼저 폐기한다.
  async function rotateEncryptionKey(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      const sh = who.subjectHash;
      const res = await withFileLock(cLockOf(sh, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId, { reason: 'KEY_ROTATED', heldLock: `${sh}:${compartmentId}` });
        const done = await rotateCompartmentKeyLocked(sh, compartmentId);
        if (await readRekeyDueLocked(sh, compartmentId)) await setRekeyDueLocked(sh, compartmentId, false);
        return { ok: true, kid: done.current.kid };
      }, { rootBoundary: storeDir });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  function passphraseOk(passphrase) {
    return motifCrypto.checkE2ePassphrase(passphrase) === null;
  }

  // 큐 대기와 키 유도 중에 칸을 지우거나 동기화를 끈 경우까지 확인한다.
  // interrupted는 키를 저장하기 전에만 쓴다. 저장한 뒤의 일반 편집은 runSync가 다시 합치므로 disabled(칸 삭제 · 동기화 끄기)만 본다.
  function captureE2eGuard(who, compartmentId) {
    const guard = syncGuardOf(who.subjectHash, compartmentId);
    const { mutationSeq, syncDisableSeq } = guard;
    const disabled = () => (guard.syncDisableSeq !== syncDisableSeq ? { ok: false, code: 'SYNC_DISABLED' } : null);
    const interrupted = () => disabled() || (guard.mutationSeq !== mutationSeq ? { ok: false, code: 'SYNC_CONFLICT' } : null);
    return { interrupted, disabled };
  }

  // CA10 · CA12: 복구 암호로 유도한 키로만 봉인해 올린다. 서버는 client_sealed 전환 때 원격 MCP 열쇠를 모두 폐기한다.
  // GB10 · CB3 · Fable F2: 동기화 이력이 있으면 서버 전환(또는 원격 열쇠 폐기)이 성공한 뒤에만 확정하고, 실패하면 전부 되돌린다.
  // Carbon B3: 원격이 이미 봉인돼 있으면 같은 암호인지 확인하거나, 옛 키로 열어 새 키 · 솔트로 다시 봉인한다.
  async function enableE2eSync(input = {}) {
    const bad = motifCrypto.checkE2ePassphrase(input?.passphrase);
    if (bad) return { ok: false, code: bad };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      // GC5: 키 캐시 저장 · 예약 · runSync · 롤백을 같은 칸의 동기화 큐 안에서 직렬화한다(끄기 · 다른 동기화와 겹치지 않게)
      const e2eGuard = captureE2eGuard(who, compartmentId);
      const outcome = await enqueueSync(who, compartmentId, () => enableE2eQueued(core, who, compartmentId, input.passphrase, e2eGuard));
      if (outcome?.early) return outcome.early;
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), outcome?.result ?? null);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // A7 · GA12: 파기 유예 · 파기 진행 · 연령 보호 격리 · 계정 전환 중에는 E2E 키를 저장하거나 원격을 조회하지 않는다
  async function e2eBlockedNow(who, compartmentId) {
    if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (meta.pending_wipe || meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
    // C3: 연령 보호 격리 · 동결 · 확인 대기 중에는 키를 저장하거나 동기화를 켜지 않는다
    if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
    return null;
  }

  async function enableE2eQueued(core, who, compartmentId, passphrase, { interrupted, disabled }) {
    const early = res => ({ early: res });
    const sh = who.subjectHash;
    const dir = cDirOf(sh, compartmentId);
    const pre = interrupted() || await e2eBlockedNow(who, compartmentId);
    if (pre) return early(pre);
    const sdoc = await readSync(sh, compartmentId);
    // GD2: 서버 동기화가 켜져 있으면(이 기기 판 번호가 0이어도) 다른 기기가 올려 둔 활성 기억이 있을 수 있으니
    // 반드시 enable_e2e로 runSync를 돌려 서버 본문을 봉인 전환하고 기존 원격 MCP 자격을 폐기한다
    const hasHistory = sdoc.enabled === true || syncEverUsed(sdoc) || (Array.isArray(sdoc.remote_tokens) && sdoc.remote_tokens.length > 0);
    // GC7 · FA1: 서버 동기화 이력(또는 원격 열쇠)이 있는데 동기화가 꺼져 있으면 서버 본문(server_encrypted)을 그대로 둔 채
    // 로컬만 봉인 성공으로 확정하지 않는다(로컬 · 서버 불일치 0건). 동기화를 먼저 켜야 한다
    if (hasHistory && !sdoc.enabled) {
      return early({ ok: false, code: 'SYNC_REQUIRED', message: '먼저 서버 동기화를 켠 뒤 종단간 암호화를 켜 주세요.' });
    }
    const prevCache = await loadE2eKeyDoc(sh, compartmentId).catch(() => null);
    const backup = {
      mode: sdoc.mode,
      e2e_salt: sdoc.e2e_salt ?? null,
      pending_mode_change: sdoc.pending_mode_change ?? null,
      remote_tokens: Array.isArray(sdoc.remote_tokens) ? sdoc.remote_tokens : [],
      status: sdoc.status,
    };

    let salt = motifCrypto.newE2eSalt();
    let key = null;
    let rekeyFrom = null;
    if (hasHistory) {
      const pulled = await syncClient.pullCompartment(who, compartmentId);
      if (!pulled.ok) return early({ ok: false, code: pulled.code });
      const remote = pulled.remote;
      if (remote.status === 'active' && remote.mode === 'client_sealed' && typeof remote.clientCiphertext === 'string') {
        let env;
        try { env = motifCrypto.readE2eEnvelope(remote.clientCiphertext); } catch { return early({ ok: false, code: 'E2E_ENVELOPE_INVALID' }); }
        const ctx = { subjectHash: sh, compartmentId, wipeEpoch: Number(remote.wipeEpoch) || 0 };
        let same = null;
        try {
          const k = await motifCrypto.deriveE2eSyncKey(passphrase, env.kdf.salt);
          motifCrypto.openE2eSyncPayload(remote.clientCiphertext, k, ctx);
          same = k;
        } catch { same = null; }
        if (same) {
          key = same;
          salt = env.kdf.salt;
        } else if (prevCache?.key) {
          // 앞선 변경이 아직 서버에 안 올라갔으면 원격은 그 previous 키로 봉인돼 있을 수 있다
          const candidates = [prevCache, prevCache.previous].filter(c => c && Buffer.isBuffer(c.key));
          for (const c of candidates) {
            try { motifCrypto.openE2eSyncPayload(remote.clientCiphertext, c.key, ctx); rekeyFrom = { key: c.key, salt: c.salt }; break; } catch { /* next */ }
          }
          if (!rekeyFrom) return early({ ok: false, code: 'E2E_PASSPHRASE_REQUIRED' });
        } else {
          return early({ ok: false, code: 'E2E_PASSPHRASE_REQUIRED' });
        }
      }
    }
    if (!key) {
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
    }

    // GC8 · C2: 동기화 이력이 있고 기존 키 캐시가 있으면(끄기 예약 disable_e2e 중이어도) 옛 키를 반드시 previous로 함께 봉인한다.
    // 서버에 아직 옛 키 봉인본이 남아 있을 수 있으므로 새 키로 덮어써 잃지 않는다
    let keepPrevious = rekeyFrom;
    if (!keepPrevious && hasHistory && prevCache?.key && Buffer.isBuffer(prevCache.key) && !prevCache.key.equals(key)) {
      keepPrevious = { key: prevCache.key, salt: prevCache.salt };
    }
    // 잠금 파일을 만들면서 삭제된 칸의 폴더까지 되살리지 않도록 잠금 전에도 확인한다.
    const beforeLock = interrupted();
    if (beforeLock) return early(beforeLock);
    const savedKey = await withFileLock(cLockOf(sh, compartmentId), async () => {
      // A7 · GA12: 키 유도 · 원격 조회를 기다리는 사이 파기 · 격리 · 계정 전환이 시작됐으면 키를 저장하지 않는다
      const blocked = await e2eBlockedNow(who, compartmentId) || interrupted();
      if (blocked) return blocked;
      // P1-4: 옛 키를 메모리가 아니라 같은 봉인 파일의 previous로 함께 저장한다(크래시 뒤 재기동해도 원격을 열고 다시 봉인)
      await saveE2eKeyDoc(dir, { key, salt, previous: keepPrevious });
      await updateSyncLocked(sh, compartmentId, d => {
        // Carbon P1: 서버 이력이 있으면 POST /sync가 성공하기 전에는 mode를 미리 바꾸지 않는다(확정은 runSyncOnce가 한다)
        if (hasHistory) {
          d.mode = backup.mode;
        } else {
          d.mode = 'client_sealed';
          d.remote_tokens = [];
        }
        // GC2 · C3: 첫 동기화 전에 켜도 enable_e2e 예약을 유지한다. 첫 동기화 때 서버에 이미 server_encrypted 본문이 있어도
        // 이 기기 기억이 평문 bundle로 올라가지 않고 client_sealed 전환으로 확정 푸시된다
        d.pending_mode_change = 'enable_e2e';
        d.e2e_salt = salt;
        if (d.status === 'e2e_passphrase_required') d.status = 'dirty';
        return d;
      });
      // C4: 봉인 전환이 예약되면 진행 중인 원격 열쇠 발급 결과를 기록하지 않는다(서버도 전환 때 열쇠를 모두 폐기한다)
      bumpRemoteRevokeSeq(sh, compartmentId);
      return { ok: true };
    }, { rootBoundary: storeDir });
    if (!savedKey.ok) return early(savedKey);

    const rollback = () => withFileLock(cLockOf(sh, compartmentId), async () => {
      if (disabled()) return;
      if (prevCache?.key) await saveE2eKeyDoc(dir, { key: prevCache.key, salt: prevCache.salt, previous: prevCache.previous || null });
      else await motifCrypto.deleteE2eKeyCache(dir, storeDir);
      await updateSyncLocked(sh, compartmentId, d => {
        d.mode = backup.mode;
        d.e2e_salt = backup.e2e_salt;
        d.pending_mode_change = backup.pending_mode_change;
        d.remote_tokens = backup.remote_tokens;
        if (d.status === 'e2e_passphrase_required' && backup.status !== 'e2e_passphrase_required') d.status = backup.status === 'off' ? 'off' : 'error';
        return d;
      });
    }, { rootBoundary: storeDir });

    if (!hasHistory) return { result: null };
    // 이미 이 칸의 동기화 큐 안이므로 runSync를 직접 부른다(같은 큐에 다시 넣으면 스스로를 기다린다)
    const result = await runSync(core, who, compartmentId);
    // 칸이 지워졌거나 동기화가 꺼졌으면 되돌리기로 파일을 다시 만들지 않는다
    const aborted = disabled();
    if (aborted) return early(aborted);
    if (!result?.ok) {
      const failure = result || { ok: false, code: 'NETWORK' };
      // GC6 · GA24: 요청이 실제로 나간 뒤(dispatched) 응답이 유실됐거나 계정이 바뀐 경우만 서버가 새 키 봉인본을 받았을 수 있다.
      // 그때는 새 키 · previous(옛 키) · pending_mode_change('enable_e2e')를 남겨 다음 동기화가 수렴하게 한다(mode는 아직 그대로라 거짓 '켜짐' 표시 없음).
      // GC4: 앞 회차에서 전환이 이미 서버에 확정됐으면(modeConfirmed) 뒤 회차 실패로 되돌리지 않는다.
      // 전송 전 실패나 서버의 명시적 거절은 전면 롤백한다
      // 전송 뒤 칸이 바뀌어 SYNC_CONFLICT로 끝난 경우에는 서버가 받았을 수 있는지를 maybeStored로 가른다.
      const uncertain = failure.dispatched === true &&
        (failure.code === 'NETWORK' || failure.code === 'ACCOUNT_CHANGED' || failure.maybeStored === true);
      if (!uncertain && failure.modeConfirmed !== true) await rollback();
      return { result: failure };
    }
    bumpRemoteRevokeSeq(sh, compartmentId);
    return { result };
  }

  // GC6 · C5: 서버에 봉인본이 있을 수 있는 칸(판 번호 · 전송 시도 · 복구 암호 요구 · 원격 봉인 확인 이력)
  function maybeSealedOnServer(d) {
    return Number(d.revision) > 0 || d.sync_attempted === true || d.status === 'e2e_passphrase_required' || d.remote_mode_seen === 'client_sealed';
  }

  async function disableE2eSync(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const sh = who.subjectHash;
      // GC5: 예약 · runSync · 키 캐시 삭제를 같은 칸의 동기화 큐 안에서 직렬화한다
      const result = await enqueueSync(who, compartmentId, async () => {
        const sdoc = await readSync(sh, compartmentId);
        if (sdoc.mode !== 'client_sealed' && sdoc.pending_mode_change !== 'disable_e2e' && sdoc.pending_mode_change !== 'enable_e2e') return null;
        if (!sdoc.enabled) {
          await withFileLock(cLockOf(sh, compartmentId), async () => {
            const d = await readSync(sh, compartmentId);
            if (maybeSealedOnServer(d)) {
              // GB10 · Carbon B4 · GC6: 서버에 봉인본이 있을 수 있으니 키 캐시와 client_sealed 표시를 그대로 두고 끄기 예약만 남긴다
              // (다음 동기화가 서버에 반영한 뒤 지운다. 서버 반영 전에는 mode를 미리 server_encrypted로 바꾸지 않는다)
              d.pending_mode_change = 'disable_e2e';
              await writeSync(sh, compartmentId, d);
              return;
            }
            // 서버에 봉인본이 있을 수 없다. 예약을 먼저 남긴 뒤 같은 잠금 안에서 다시 확인하고 키 캐시를 지운다
            d.pending_mode_change = 'disable_e2e';
            await writeSync(sh, compartmentId, d);
            const recheck = await readSync(sh, compartmentId);
            if (recheck.pending_mode_change !== 'disable_e2e') return;
            await motifCrypto.deleteE2eKeyCache(cDirOf(sh, compartmentId), storeDir);
            recheck.mode = 'server_encrypted';
            recheck.pending_mode_change = null;
            await writeSync(sh, compartmentId, recheck);
          }, { rootBoundary: storeDir });
          return null;
        }
        // C3: runSync가 서버 반영을 확정하기 전에는 mode를 바꾸지 않고 끄기 예약만 세운다(확정 뒤 runSync가 mode · 키 캐시를 정리)
        // GC4: 덮기 전 예약을 기억해 두고, 실패하면 켜기 예약(enable_e2e)을 되살린다
        const prevPending = sdoc.pending_mode_change || null;
        await updateSync(sh, compartmentId, d => { d.pending_mode_change = 'disable_e2e'; return d; });
        const r = await runSync(core, who, compartmentId);
        if (!r?.ok && r?.modeConfirmed !== true) {
          // 서버에 끄기를 알리지 못했으면 예약을 거둔다(mode는 처음부터 바꾸지 않았으므로 화면이 거짓으로 '꺼짐'을 보이지 않는다)
          await updateSync(sh, compartmentId, d => {
            if (d.pending_mode_change === 'disable_e2e') d.pending_mode_change = prevPending === 'enable_e2e' ? 'enable_e2e' : null;
            return d;
          });
        }
        return r || { ok: false, code: 'NETWORK' };
      });
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), result);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // 새 기기: 원격 봉투의 솔트로 복구 암호를 검증한 뒤에만 키를 저장하고 곧바로 받아 온다(GA10)
  async function unlockE2eSync(input = {}) {
    if (!passphraseOk(input?.passphrase)) return { ok: false, code: 'E2E_PASSPHRASE_TOO_SHORT' };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      if (!encryptionOn) return { ok: false, code: 'SECURE_STORAGE_UNAVAILABLE' };
      // GA19: 큐에서 기다리는 사이 끝난 동기화 끄기도 놓치지 않도록 끄기 순번을 큐에 넣기 전에 잡는다
      const { interrupted } = captureE2eGuard(who, compartmentId);
      // D5 · GD4: 원격 조회 · 키 유도 · 키 캐시 저장 · sync.json 갱신 · runSync를 같은 칸의 동기화 큐 안에서 직렬화한다
      const outcome = await enqueueSync(who, compartmentId, () => unlockE2eQueued(core, who, compartmentId, input.passphrase, interrupted));
      if (outcome?.early) return outcome.early;
      return withSyncResult(await buildSnapshotFor(core, who, compartmentId), outcome?.result ?? null);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function unlockE2eQueued(core, who, compartmentId, passphrase, interrupted) {
    const early = res => ({ early: res });
    const sh = who.subjectHash;
    // GC5 · GA19: 잠금 해제 도중(큐 대기 포함) 동기화가 꺼지면 키를 저장하거나 enabled를 되살리지 않는다
    const blockedNow = () => e2eBlockedNow(who, compartmentId);
    const pre = interrupted() || await blockedNow();
    if (pre) return early(pre);
    const pulled = await syncClient.pullCompartment(who, compartmentId);
    if (!pulled.ok) return early({ ok: false, code: pulled.code });
    const remote = pulled.remote;
    // D2 · GD7: 서버에 봉인본이 없는 파기된 봉인 칸이면 입력한 복구 암호로 새 솔트 · 새 동기화 키를 만들어
    // enable_e2e로 다시 봉인 업로드한다(열 봉인본이 없다고 E2E_NOT_ENABLED로 막지 않는다)
    const wipedSealed = remote.status === 'wiped' && remote.mode === 'client_sealed' && typeof remote.clientCiphertext !== 'string';
    let key;
    let salt;
    if (wipedSealed) {
      salt = motifCrypto.newE2eSalt();
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
    } else {
      if (remote.status !== 'active' || remote.mode !== 'client_sealed' || typeof remote.clientCiphertext !== 'string') {
        return early({ ok: false, code: 'E2E_NOT_ENABLED' });
      }
      let env;
      try { env = motifCrypto.readE2eEnvelope(remote.clientCiphertext); } catch { return early({ ok: false, code: 'E2E_ENVELOPE_INVALID' }); }
      try { key = await motifCrypto.deriveE2eSyncKey(passphrase, env.kdf.salt); } catch (err) { return early({ ok: false, code: err?.code || 'E2E_KDF_FAILED' }); }
      try {
        motifCrypto.openE2eSyncPayload(remote.clientCiphertext, key, { subjectHash: sh, compartmentId, wipeEpoch: Number(remote.wipeEpoch) || 0 });
      } catch {
        return early({ ok: false, code: 'E2E_PASSPHRASE_INVALID' });
      }
      salt = env.kdf.salt;
    }
    const beforeLock = interrupted();
    if (beforeLock) return early(beforeLock);
    const saved = await withFileLock(cLockOf(sh, compartmentId), async () => {
      // GD4 · D5: 키 유도를 기다리는 사이 계정 전환 · 삭제 유예 · 확정 파기가 시작됐으면 키를 저장하지 않는다
      const blocked = await blockedNow() || interrupted();
      if (blocked) return blocked;
      await motifCrypto.saveE2eKeyCache(cDirOf(sh, compartmentId), protector, { key, salt }, storeDir);
      await updateSyncLocked(sh, compartmentId, d => {
        d.enabled = true;
        d.mode = 'client_sealed';
        // GC6: 원격이 봉인 칸임을 기록해 오프라인 E2E 끄기가 서버 봉인본 가능성을 놓치지 않게 한다
        d.remote_mode_seen = 'client_sealed';
        d.e2e_salt = salt;
        d.pending_mode_change = wipedSealed ? 'enable_e2e' : null;
        d.remote_tokens = [];
        if (d.status === 'e2e_passphrase_required' || d.status === 'off') d.status = 'dirty';
        d.last_error = null;
        return d;
      });
      return { ok: true };
    }, { rootBoundary: storeDir });
    if (!saved.ok) return early(saved);
    // 이미 이 칸의 동기화 큐 안이므로 runSync를 직접 부른다(같은 큐에 다시 넣으면 스스로를 기다린다)
    return { result: await runSync(core, who, compartmentId) };
  }

  return { syncNow, rotateEncryptionKey, enableE2eSync, disableE2eSync, unlockE2eSync };
}

module.exports = { createSyncSettings };
