'use strict';

const motifCrypto = require('../solio-motif-crypto.cjs');
const { randomUUID } = require('node:crypto');
const { withFileLock } = require('../solio-motif-lock.cjs');
const {
  VALID_COMPARTMENTS, finalizedEpochOf, WIPE_HEADER_KINDS, LOCAL_ONLY_SYNC_KINDS, wipeHeadersFirst,
  stampWipeEpoch, eventSignature,
} = require('./storage.cjs');
const { MAX_SYNC_ATTEMPTS } = require('./remote.cjs');

const CAS_RETRY_CODES = new Set(['SYNC_CONFLICT', 'CONFIRM_SEQ_STALE', 'CONFIRM_SEQ_CONFLICT', 'WIPE_EPOCH_STALE', 'E2E_MODE_LOCKED']);

const CASCADE_CHUNK = 200; // GB4: /sync 한 번에 보내는 연쇄 삭제 ID 수
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i; // 서버 개인 파기 표식 ID 형식(C1)
const MAX_SYNC_ROUNDS = 25;
const REMOTE_WIPE_RETRY_MS = 15_000;

function createSync({ host, store, guards, wipe, remote }) {
  const {
    onChanged, now, storeDir, encryptionOn, syncClient, syncingNow, remoteWipeRetryAt, sameLogin,
    loadMotifCore,
  } = host;
  const {
    cDirOf, cLockOf, readEvents, readSync, writeSync, updateSyncLocked, loadE2eKeyDoc,
    dropE2ePreviousKey, readMeta, persistDerivedState,
  } = store;
  const { syncGuardOf } = guards;
  const {
    finalizeWipeLocked, realignLocalOnlyEpochLocked, syncCompanyFromPersonalLocked, liveLedgerIdsOf,
  } = wipe;
  const {
    SAFE_REMOTE_ID, enqueueSync, failSync, revokeRemoteTokensBestEffort, refreshRemoteTokensFromServer,
    pushPendingRemoteWipe,
  } = remote;

  // GB1: 개인 칸은 서버에 올린 적이 없어 /wipe를 예약하지 않았지만 회사 칸은 동기화 중이면,
  // 로컬 회사 사본을 정리한 뒤 회사 칸 동기화를 곧바로 돌려 서버의 회사 사본도 지운다.
  // 실패하면 company/sync.json의 pending_company_resync가 남아 다음 진입 때 다시 돈다.
  async function kickCompanyResyncAfterPersonalWipe(core, who) {
    if (!who || !sameLogin(who)) return { ok: false, skipped: true };
    const cdoc = await readSync(who.subjectHash, 'company').catch(() => null);
    if (!cdoc?.pending_company_resync) return { ok: true, skipped: true };
    if (cdoc.enabled !== true) return { ok: true, skipped: true };
    const res = await enqueueSync(who, 'company', () => runSync(core, who, 'company')).catch(() => null);
    return res || { ok: false, code: 'NETWORK' };
  }

  function mergeWipeCascade(d, compartmentId, status, remoteCascade) {
    const localOnlyCascade = (Array.isArray(d.personal_cascade_wipe_ids) ? d.personal_cascade_wipe_ids : []).filter(id => !remoteCascade.includes(id));
    if (compartmentId === 'company' && status === 'wiped' && localOnlyCascade.length === 0) delete d.pending_company_resync;
    d.personal_cascade_wipe_ids = [...new Set([...remoteCascade, ...localOnlyCascade])];
  }

  // CB1: 원격 파기 예약이 남아 있으면 동기화 꺼짐 여부와 무관하게 백그라운드로 다시 보낸다(짧은 간격 반복은 막는다)
  function kickPendingRemoteWipes(who) {
    if (!who) return;
    // GB1: 앞서 실패한 개인 칸 로컬 파기 뒤 회사 칸 재동기화도 함께 다시 시도한다
    void loadMotifCore().then(core => kickCompanyResyncAfterPersonalWipe(core, who)).catch(() => {});
    for (const comp of VALID_COMPARTMENTS) {
      const key = `${who.subjectHash}:${comp}`;
      const nowMs = Date.now();
      if (syncingNow.has(key) || (remoteWipeRetryAt.get(key) || 0) > nowMs) continue;
      void (async () => {
        const doc = await readSync(who.subjectHash, comp);
        if (!doc.pending_remote_wipe) return;
        remoteWipeRetryAt.set(key, nowMs + REMOTE_WIPE_RETRY_MS);
        const r = await enqueueSync(who, comp, async () => {
          const meta = await readMeta(who.subjectHash, comp, who.initialAgeStatus);
          if (meta.pending_wipe || meta.wipe_in_progress || !sameLogin(who)) return { ok: true, skipped: true };
          return pushPendingRemoteWipe(who, comp);
        });
        if (r?.ok && !r.skipped && sameLogin(who)) { try { onChanged(); } catch { /* ignore */ } }
      })().catch(() => {});
    }
  }

  // GB4: 연쇄 삭제 대기열을 200건씩 나눠 보내야 하면 여러 번 이어서 돌린다. 끝나면 서버 원격 MCP 목록을 받아 온다(Fable F1).
  async function runSync(core, who, compartmentId) {
    let result = null;
    let modeConfirmed = false;
    for (let round = 0; round < MAX_SYNC_ROUNDS; round++) {
      result = await runSyncOnce(core, who, compartmentId);
      if (result?.ok && result.confirmedModeChange === true) modeConfirmed = true;
      if (!result?.ok || !result.moreCascade) break;
    }
    if (result?.ok) {
      delete result.moreCascade;
      await refreshRemoteTokensFromServer(who, compartmentId).catch(() => {});
    }
    // GC4: 앞 회차에서 모드 전환이 서버에 확정됐으면 뒤 회차가 실패해도 그 사실을 함께 돌려줘 오롤백을 막는다
    if (modeConfirmed && result) result = { ...result, modeConfirmed: true };
    return result;
  }

  // pull → (원격 파기 | E2E 확인 | 병합) → push. 충돌(CAS)은 최대 3회 다시 받아 합친다.

  async function runSyncOnce(core, who, compartmentId) {
    const sh = who.subjectHash;
    const guard = syncGuardOf(sh, compartmentId);
    const startDisableSeq = guard.syncDisableSeq;
    let startMutSeq = guard.mutationSeq;
    const interrupted = () => {
      if (guard.syncDisableSeq !== startDisableSeq) return { ok: false, code: 'SYNC_DISABLED' };
      if (guard.mutationSeq !== startMutSeq) return { ok: false, code: 'SYNC_CONFLICT' };
      return null;
    };
    const meta0 = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const first = await readSync(sh, compartmentId);
    // CA1: 30초 유예 중에는 아무것도 보내지 않는다(원격 파기도, 원장도)
    if (meta0.pending_wipe) return { ok: false, code: first.enabled ? 'WIPE_PENDING' : 'SYNC_DISABLED' };
    // CB1: 확정 파기 예약은 동기화 꺼짐 검사보다 먼저 보낸다
    if (first.pending_remote_wipe) {
      const w = await pushPendingRemoteWipe(who, compartmentId);
      if (!w.ok) return w;
    }
    if (!first.enabled) return { ok: false, code: 'SYNC_DISABLED' };
    if (meta0.storage_frozen_under_14 || meta0.access_quarantined || meta0.pending_under_14_confirm) {
      return { ok: false, code: 'UNDER_14_QUARANTINED' };
    }
    let lastCode = 'SYNC_CONFLICT';
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
      const pulled = await syncClient.pullCompartment(who, compartmentId);
      if (guard.syncDisableSeq !== startDisableSeq) return { ok: false, code: 'SYNC_DISABLED' };
      if (!pulled.ok) return failSync(who, compartmentId, pulled.code);
      const remote = pulled.remote;
      const e2e = encryptionOn ? await loadE2eKeyDoc(sh, compartmentId) : null;
      const remoteEpoch = Number(remote.wipeEpoch) || 0;

      const step = await withFileLock(cLockOf(sh, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        if (meta.pending_wipe || meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
        // D4 · GD5: GET을 기다리는 사이 연령 격리 · 동결 · 확인 대기가 걸렸으면 원격 병합 · 저장 · 업로드를 하지 않는다
        if (meta.storage_frozen_under_14 || meta.access_quarantined || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        const sdoc = await readSync(sh, compartmentId);
        // GC3: GET /sync를 받는 동안 사용자가 동기화를 껐으면 원격 파기 적용 · 병합을 하지 않고 멈춘다
        if (!sdoc.enabled) return { ok: false, code: 'SYNC_DISABLED' };
        if (guard.syncDisableSeq !== startDisableSeq) return { ok: false, code: 'SYNC_DISABLED' };
        // 받는 동안 끝난 일반 편집은 아래에서 읽는 원장에 들어 있으므로, 원장을 읽기 직전의 순번부터 비교한다
        startMutSeq = guard.mutationSeq;
        let events = await readEvents(sh, compartmentId);
        const localEpoch = finalizedEpochOf(events);
        const localLastWipeId = sdoc.last_wipe_id ?? null;
        // GB6: 이 회차가 시작된 파기 상태(늦게 온 응답이 새 /wipe를 덮어쓰지 않게)
        const startSig = { pendingWipeId: sdoc.pending_remote_wipe?.wipeId ?? null, lastWipeId: localLastWipeId, wipeEpoch: Number(meta.wipe_epoch) || 0 };
        // GC6: 원격 모드를 기록해 둔다(오프라인 E2E 끄기가 서버 봉인본 가능성을 판단할 때 쓴다)
        if (typeof remote.mode === 'string' && remote.status !== 'empty' && sdoc.remote_mode_seen !== remote.mode) {
          await updateSyncLocked(sh, compartmentId, d => { d.remote_mode_seen = remote.mode; return d; });
          sdoc.remote_mode_seen = remote.mode;
        }

        // C4: 서버와 한 번도 맞춘 적 없는 새 기기에 로컬 기억이 있고 서버가 과거 파기 뒤 활성 칸이면,
        // 원격의 과거 파기로 새 기기의 로컬 기억을 지우지 않고 로컬을 원격 세대 · 파기 ID에 맞춰 합친다
        const neverSynced = !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0 && !sdoc.pending_remote_wipe && !sdoc.sync_attempted;
        const hasLocalMemory = events.some(ev => ev && typeof ev === 'object' && !WIPE_HEADER_KINDS.has(ev.kind) && !LOCAL_ONLY_SYNC_KINDS.has(ev.kind) && ev.purged !== true);
        // D1 · GD1: 원격이 파기 톰스톤(wiped)이거나 로컬과 같은 세대(에포크)여도 파기 ID가 다르면 똑같이 로컬을 원격 세대에 맞춘다
        if (neverSynced && hasLocalMemory && (remote.status === 'active' || remote.status === 'wiped') && remoteEpoch >= 1 &&
          (localEpoch < remoteEpoch || (localEpoch === remoteEpoch && remote.lastWipeId && localLastWipeId !== remote.lastWipeId))) {
          await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
          return { ok: true, action: 'realigned' };
        }

        // GC2: 서버와 한 번도 맞춘 적 없는 칸이 이 기기에서만 파기돼 로컬 에포크가 더 높으면(예: 로컬 2회 파기 뒤 새 기억, 서버는 에포크 1 active)
        // 옛 원격 파기 ID가 다르다는 이유로 원격 파기를 적용하지 않는다. 먼저 로컬 에포크를 서버에 맞춰 새 기억을 지킨다
        const isPreSyncLocalEpoch = !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0 && !sdoc.pending_remote_wipe && localEpoch > remoteEpoch;
        if (isPreSyncLocalEpoch) {
          await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
          return { ok: true, action: 'realigned' };
        }

        // GB2 · CA2: 원격 확정 파기(더 높은 에포크 또는 다른 wipeId)는 E2E 복호화보다 먼저 이 기기에 적용한다(오프라인 사본 부활 0건)
        // GA21: 원격 에포크가 로컬보다 낮으면 wipeId가 달라도 절대 원격 파기를 적용하지 않는다
        if (remote.status !== 'empty' && (remoteEpoch > localEpoch ||
          (remoteEpoch === localEpoch && remoteEpoch > 0 && remote.lastWipeId && localLastWipeId !== remote.lastWipeId))) {
          await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, fromRemote: { wipeId: remote.lastWipeId ?? null, targetEpoch: remoteEpoch } });
          await updateSyncLocked(sh, compartmentId, d => {
            // C1: 파기된 원격 칸의 모드(E2E 봉인)를 보존한다
            d.mode = remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted';
            if (typeof remote.mode === 'string') d.remote_mode_seen = remote.mode;
            d.revision = Number(remote.revision) || 0;
            d.last_wipe_id = remote.lastWipeId ?? null;
            const remoteCascade = Array.isArray(remote.personalCascadeWipeIds) ? remote.personalCascadeWipeIds : [];
            mergeWipeCascade(d, compartmentId, remote.status, remoteCascade);
            d.status = 'synced';
            d.last_error = null;
            d.last_synced_at = now();
            d.last_synced_memory_version = 0;
            return d;
          });
          return { ok: true, action: 'remote_wiped' };
        }
        // CB7: 로컬 에포크가 더 높을 때
        if (localEpoch > remoteEpoch) {
          if (!sdoc.pending_remote_wipe && !sdoc.last_wipe_id && Number(sdoc.revision || 0) === 0) {
            // 동기화를 켜기 전에 이 기기에서만 파기했다. 서버(다른 PC의 기억)를 지우지 않고 로컬 에포크를 서버에 맞춘다
            await realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remote.lastWipeId ?? null);
            return { ok: true, action: 'realigned' };
          }
          if (!sdoc.pending_remote_wipe) {
            // 서버에 올린 적이 있는 칸의 로컬 확정 파기가 원격에 아직 없다. 로컬 파기를 /wipe로 밀어 올린다
            const wipeId = randomUUID();
            await updateSyncLocked(sh, compartmentId, d => {
              d.pending_remote_wipe = { wipeId, targetWipeEpoch: localEpoch, cascadeCompanyFromPersonal: compartmentId === 'personal' };
              d.last_wipe_id = wipeId;
              return d;
            });
          }
          return { ok: true, action: 'push_local_wipe' };
        }

        // CA12 · GA10: 원격이 종단간 봉인인데 이 PC에 복구 키가 없으면 병합 · 덮어쓰기를 멈춘다
        let remoteBundle = remote.status === 'active' && remote.bundle && typeof remote.bundle === 'object' ? remote.bundle : null;
        let openedWithPrevious = false;
        if (remote.status === 'active' && remote.mode === 'client_sealed') {
          if (typeof remote.clientCiphertext !== 'string') return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          // P1-4: current 키가 안 맞으면 봉인 저장된 previous 키로 열고, 아래에서 current 키로 다시 봉인해 올린다
          const keys = [
            { key: e2e?.key, previous: false },
            { key: e2e?.previous?.key, previous: true },
          ].filter(k => Buffer.isBuffer(k.key));
          if (!keys.length) return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          let opened = false;
          let lastErr = null;
          for (const k of keys) {
            try {
              remoteBundle = motifCrypto.openE2eSyncPayload(remote.clientCiphertext, k.key, { subjectHash: sh, compartmentId, wipeEpoch: remoteEpoch });
              opened = true;
              openedWithPrevious = k.previous;
              break;
            } catch (err) { lastErr = err; }
          }
          if (!opened) return { ok: false, code: lastErr?.code === 'E2E_ENVELOPE_INVALID' ? 'E2E_ENVELOPE_INVALID' : 'E2E_PASSPHRASE_REQUIRED' };
          if (!remoteBundle || typeof remoteBundle !== 'object') remoteBundle = null;
        }

        // GB5(E2E 회사 칸 정합): 서버가 알려 준 개인 칸 삭제 원본의 로컬 회사 칸 사본을 지운다
        // GC5 · C1: 로컬 원장뿐 아니라 받은(복호화한) 원격 꾸러미와 병합 결과에도 적용한다(새 PC가 봉인본을 처음 받을 때도 즉시 제거)
        const deletedSourceIds = compartmentId === 'company' && Array.isArray(remote.personalDeletedSourceEventIds)
          ? remote.personalDeletedSourceEventIds.filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id))
          : [];
        // GA11 · GA23 · GA13: 정리 전 원격 원장을 보존해 두고(재봉인 판단용), 걷어낸 사본 ID와 파생 회사 촉매 사건까지 톰스톤으로 남긴다
        const rawRemoteEvents = Array.isArray(remoteBundle?.events) ? remoteBundle.events : [];
        const cascadePurgedIds = new Set();
        if (deletedSourceIds.length) {
          const localCascade = core.cascadePersonalDeletionToCompany(events, { deletedPersonalEventIds: deletedSourceIds });
          events = localCascade.events;
          for (const id of localCascade.purgedIds || []) cascadePurgedIds.add(id);
          // GA13: 지워진 회사 미러 사본에서 파생된 회사 칸 촉매 사건도 함께 물리 파기 + 톰스톤
          if (localCascade.purgedIds?.length) {
            const localCat = core.collectCascadeCatalystEventIds(events, localCascade.purgedIds);
            if (localCat.length) {
              events = core.stripDeletedPayloads(events, localCat);
              for (const id of localCat) cascadePurgedIds.add(id);
            }
          }
          if (remoteBundle && Array.isArray(remoteBundle.events)) {
            const remoteCascade = core.cascadePersonalDeletionToCompany(remoteBundle.events, { deletedPersonalEventIds: deletedSourceIds });
            for (const id of remoteCascade.purgedIds || []) cascadePurgedIds.add(id);
            let nextRemoteEv = remoteCascade.events;
            if (remoteCascade.purgedIds?.length) {
              const remoteCat = core.collectCascadeCatalystEventIds(nextRemoteEv, remoteCascade.purgedIds);
              if (remoteCat.length) {
                nextRemoteEv = core.stripDeletedPayloads(nextRemoteEv, remoteCat);
                for (const id of remoteCat) cascadePurgedIds.add(id);
              }
            }
            remoteBundle = { ...remoteBundle, events: nextRemoteEv };
          }
        }

        const foldOpts = (ageStatus, ts) => ({ subjectId: who.id, compartmentId, initialAgeStatus: ageStatus || who.initialAgeStatus, trialTier: meta.trial_tier || 'T1', now: ts });
        const localView = core.foldLedger(events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind)), foldOpts(meta.age_status, now()));
        const local = {
          status: 'active',
          compartmentId,
          wipeEpoch: localEpoch,
          lastWipeId: localLastWipeId,
          events,
          meta: {
            subject_id: who.id,
            compartment_id: compartmentId,
            tombstones: localView.tombstones || [],
            age_status: meta.age_status || localView.age_status,
            storage_frozen_under_14: !!meta.storage_frozen_under_14,
            access_quarantined: !!meta.access_quarantined,
            confirm_seq: localView.persona.confirm_seq,
            card_checkpoint_id: localView.persona.card_checkpoint_id,
          },
          personalCascadeWipeIds: Array.isArray(sdoc.personal_cascade_wipe_ids) ? sdoc.personal_cascade_wipe_ids : [],
          ...(Array.isArray(sdoc.personal_cascade_wipe_ids) && sdoc.personal_cascade_wipe_ids.length
            ? { latestCascadeId: sdoc.personal_cascade_wipe_ids.at(-1), latestPersonalCascadeWipeId: sdoc.personal_cascade_wipe_ids.at(-1) }
            : {}),
          ...(Number(sdoc.personal_wipe_epoch) > 0 ? { personalWipeEpoch: Number(sdoc.personal_wipe_epoch) } : {}),
        };
        const remoteBundleCascade = Array.isArray(remoteBundle?.meta?.personal_cascade_wipe_ids) ? remoteBundle.meta.personal_cascade_wipe_ids : [];
        const remoteServerCascade = Array.isArray(remote.personalCascadeWipeIds) ? remote.personalCascadeWipeIds : [];
        const remoteCascadeIds = [...new Set([...remoteBundleCascade, ...remoteServerCascade])];
        const latestRemoteCascadeId = remoteCascadeIds.length ? remoteCascadeIds.at(-1) : null;
        const rawRemoteMeta = remoteBundle?.meta && typeof remoteBundle.meta === 'object' ? remoteBundle.meta : {};
        const serverSafety = remote.safetyFlags && typeof remote.safetyFlags === 'object' ? remote.safetyFlags : null;
        const AGE_RANK_LOCAL = { unknown: 0, adult: 1, minor_14_18: 2, minor_under_14: 3 };
        const rankAge = v => (Object.prototype.hasOwnProperty.call(AGE_RANK_LOCAL, v) ? AGE_RANK_LOCAL[v] : -1);
        const mergedRemoteAge = rankAge(serverSafety?.age_status) > rankAge(rawRemoteMeta.age_status)
          ? serverSafety.age_status
          : rawRemoteMeta.age_status;
        const mergedRemoteMeta = serverSafety
          ? {
            ...rawRemoteMeta,
            ...(mergedRemoteAge !== undefined ? { age_status: mergedRemoteAge } : {}),
            ...(rawRemoteMeta.minor_relocked || serverSafety.minor_relocked ? { minor_relocked: true } : {}),
            ...(rawRemoteMeta.storage_frozen_under_14 || serverSafety.storage_frozen_under_14 ? { storage_frozen_under_14: true } : {}),
            ...(rawRemoteMeta.access_quarantined || serverSafety.access_quarantined ? { access_quarantined: true } : {}),
          }
          : rawRemoteMeta;
        const remoteSide = {
          status: remote.status,
          compartmentId,
          wipeEpoch: remoteEpoch,
          lastWipeId: remote.lastWipeId ?? null,
          events: Array.isArray(remoteBundle?.events) ? remoteBundle.events : [],
          meta: mergedRemoteMeta,
          personalCascadeWipeIds: remoteCascadeIds,
          // GA3 · CA6: 개인 칸 파기 에포크와 가장 최근 연쇄 파기 ID를 넘겨 그 뒤에 만든 회사 사본만 보호한다
          personalWipeEpoch: Math.max(Number(remote.personalWipeEpoch) || 0, Number(remoteBundle?.meta?.personal_wipe_epoch) || 0),
          latestCascadeId: latestRemoteCascadeId,
          latestPersonalCascadeWipeId: latestRemoteCascadeId,
          remoteQuarantine: remote.status === 'active' && Array.isArray(remote.remoteQuarantine) ? remote.remoteQuarantine : [],
          confirmSeq: Number(remote.confirmSeq) || 0,
          cardCheckpointId: remote.cardCheckpointId ?? null,
        };
        const m = core.mergeMotifCompartments({ local, remote: remoteSide, now: now() });
        if (m.action === 'apply_remote_wipe') {
          await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, fromRemote: { wipeId: m.wipeId ?? null, targetEpoch: m.targetWipeEpoch } });
          await updateSyncLocked(sh, compartmentId, d => {
            // C1: 파기된 원격 칸의 모드(E2E 봉인)를 보존한다
            d.mode = remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted';
            if (typeof remote.mode === 'string') d.remote_mode_seen = remote.mode;
            d.revision = Number(remote.revision) || 0;
            d.last_wipe_id = m.wipeId ?? null;
            mergeWipeCascade(d, compartmentId, remote.status, remoteSide.personalCascadeWipeIds);
            d.status = 'synced';
            d.last_error = null;
            d.last_synced_at = now();
            d.last_synced_memory_version = 0;
            return d;
          });
          return { ok: true, action: 'remote_wiped' };
        }
        if (m.action !== 'merged') return { ok: false, code: 'SYNC_CONFLICT' };
        if (deletedSourceIds.length) {
          const mergedCascade = core.cascadePersonalDeletionToCompany(m.events, { deletedPersonalEventIds: deletedSourceIds });
          m.events = mergedCascade.events;
          for (const id of mergedCascade.purgedIds || []) cascadePurgedIds.add(id);
        }
        if (cascadePurgedIds.size) m.tombstones = [...new Set([...(m.tombstones || []), ...cascadePurgedIds])];

        // GA13 · GA14: 병합 직후 로컬 원장 저장 · 업로드 꾸러미 생성 전에 파생 촉매 사건과 고아 촉매 사건을 즉시 물리 파기한다
        {
          const deadSeed = new Set([...(m.tombstones || []), ...(m.cascade_purged_event_ids || [])]);
          for (const ev of m.events) {
            if (ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string') deadSeed.add(ev.payload.target_event_id);
          }
          const catPurge = new Set(core.collectCascadeCatalystEventIds(m.events, deadSeed));
          // 현재 에포크(마지막 파기 헤더 이후)에 tombstoned/missing 제안이 있으면 활성 catalyst_proposed가 없는 고아 촉매 사건도 정화한다
          let lastWipePos = -1;
          for (let i = 0; i < m.events.length; i++) {
            if (m.events[i] && WIPE_HEADER_KINDS.has(m.events[i].kind)) lastWipePos = i;
          }
          const curEpochEvents = m.events.slice(lastWipePos + 1);
          const presentIds = new Set(curEpochEvents.filter(e => e && typeof e.id === 'string').map(e => e.id));
          const hasDeadProposalOrMissingTombstone = curEpochEvents.some(e => e && e.kind === 'catalyst_proposed' && (e.purged === true || e.payload === null || deadSeed.has(e.id)))
            || [...deadSeed].some(id => !presentIds.has(id));
          if (hasDeadProposalOrMissingTombstone) {
            const liveProposalIds = new Set();
            for (const ev of curEpochEvents) {
              if (!ev || ev.kind !== 'catalyst_proposed' || ev.purged === true || ev.payload === null || deadSeed.has(ev.id) || catPurge.has(ev.id)) continue;
              const pid = ev.payload?.proposal_id || ev.ref_proposal_id;
              if (pid) liveProposalIds.add(pid);
            }
            const childCatKinds = new Set(['catalyst_accepted', 'catalyst_draft_generated', 'catalyst_draft_edited', 'catalyst_used', 'catalyst_dismissed']);
            for (const ev of curEpochEvents) {
              if (!ev || !childCatKinds.has(ev.kind) || ev.purged === true || ev.payload === null) continue;
              const pid = ev.payload?.proposal_id || ev.ref_proposal_id;
              if (pid && !liveProposalIds.has(pid)) catPurge.add(ev.id);
            }
          }
          if (catPurge.size > 0) {
            const purgeArr = [...catPurge];
            m.events = core.stripDeletedPayloads(m.events, purgeArr);
            m.tombstones = [...new Set([...(m.tombstones || []), ...purgeArr])];
            const existingDeletes = new Set(m.events
              .filter(ev => ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string')
              .map(ev => ev.payload.target_event_id));
            const curEpochNum = Math.max(Number(meta?.wipe_epoch) || 0, finalizedEpochOf(m.events));
            for (const tid of purgeArr) {
              if (existingDeletes.has(tid)) continue;
              m.events.push(core.createEvent({
                id: `ev-${randomUUID().slice(0, 12)}`,
                ts: now(),
                kind: 'event_deleted',
                subject_id: who.id,
                compartment_id: compartmentId,
                wipe_epoch: curEpochNum,
                payload: { target_event_id: tid },
              }));
            }
          }
        }

        const nextAge = rankAge(mergedRemoteMeta.age_status) > rankAge(m.age_status || meta.age_status)
          ? mergedRemoteMeta.age_status
          : (m.age_status || meta.age_status);
        const nextMeta = {
          ...meta,
          age_status: nextAge,
          storage_frozen_under_14: !!(meta.storage_frozen_under_14 || m.storage_frozen_under_14 || mergedRemoteMeta.storage_frozen_under_14),
          access_quarantined: !!(meta.access_quarantined || m.access_quarantined || mergedRemoteMeta.access_quarantined),
          // GA14 · sync6 GG1: 병합 결과 및 서버 행 평문 safetyFlags(E2E 봉인 칸 포함)의 미성년 재잠금을 영속화한다
          minor_relocked: !!(meta.minor_relocked || m.minor_relocked || m.meta?.minor_relocked || mergedRemoteMeta.minor_relocked),
        };
        const newlyQuarantined = !meta.access_quarantined && !meta.storage_frozen_under_14 && (nextMeta.access_quarantined || nextMeta.storage_frozen_under_14);
        const persisted = await persistDerivedState(core, who, compartmentId, m.events, nextMeta);
        const wipeEpoch = Math.max(localEpoch, remoteEpoch);

        // 올릴 꾸러미: 기기 안 유예 사건을 뺀 원장 + T1 민감 원사실 스트립(E2E 봉인 전에도 같음 — CA10)
        // GB5 · CB6: 파기된 칸은 비파기 사건에 지금 에포크를 채우고, 파기 머리글을 새 사건보다 앞에 둔다
        let pushEvents = m.events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind));
        if (wipeEpoch > 0) pushEvents = wipeHeadersFirst(stampWipeEpoch(pushEvents, wipeEpoch));
        const ts = now();
        const pushState = core.foldLedger(pushEvents, foldOpts(persisted.meta.age_status, ts));
        const pushPackets = core.compileMicroPackets(pushState, { now: ts, trialTier: pushState.trial_tier, allowSensitiveRaw30m: false });
        const tier = ['T0', 'T1', 'T2'].includes(remote.serverTrialTier) ? remote.serverTrialTier : 'T1';
        const prepared = core.prepareSyncPayload({
          state: pushState,
          events: pushEvents,
          meta: { tombstones: m.tombstones, personal_cascade_wipe_ids: m.personalCascadeWipeIds, minor_relocked: !!persisted.meta.minor_relocked },
          packets: pushPackets,
          effectiveTrialTier: tier,
        });

        // 모드는 이 기기가 명시적으로 바꾸는 중이 아니면 서버 정본을 따른다(다른 기기의 켜기 · 끄기를 조용히 되돌리지 않음 — GA10)
        const wantMode = sdoc.pending_mode_change === 'disable_e2e'
          ? 'server_encrypted'
          : sdoc.pending_mode_change === 'enable_e2e'
            ? 'client_sealed'
            : (remote.status === 'active' || remote.status === 'wiped')
              ? (remote.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted')
              : (sdoc.mode === 'client_sealed' ? 'client_sealed' : 'server_encrypted');
        const acks = remoteSide.remoteQuarantine.map(q => q?.id).filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id)).slice(0, 100);
        // GB4: 대기열 전체를 보관하고 보낼 때만 200건씩 나눈다
        // GA20 · GA2: sync.json에는 적었지만 원장 삭제가 끝나지 않은(아직 살아 있는) 사건은 보내지 않고 대기열에서 뺀다
        const liveLocalIds = compartmentId === 'personal' ? liveLedgerIdsOf(events, localView.tombstones) : new Set();
        const uncommittedCascade = compartmentId === 'personal' ? (sdoc.pending_cascade_ids || []).filter(id => liveLocalIds.has(id)) : [];
        if (uncommittedCascade.length) {
          await updateSyncLocked(sh, compartmentId, d => {
            d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !uncommittedCascade.includes(id));
            return d;
          });
        }
        const cascadeAll = compartmentId === 'personal' ? (sdoc.pending_cascade_ids || []).filter(id => typeof id === 'string' && SAFE_REMOTE_ID.test(id) && !liveLocalIds.has(id)) : [];
        const cascadeIds = cascadeAll.slice(0, CASCADE_CHUNK);
        const moreCascade = cascadeAll.length > CASCADE_CHUNK;
        const contentEvents = prepared.bundle.events.some(e => !WIPE_HEADER_KINDS.has(e.kind));
        let needsPush;
        if (remote.status === 'active') {
          const tombA = JSON.stringify([...(remoteSide.meta.tombstones || [])].sort());
          const tombB = JSON.stringify([...(prepared.meta.tombstones || [])].sort());
          // GA23: 걷어내기 전 원격 원장과 비교해, 삭제 사본을 지운 것만으로도 서버 봉인본을 다시 올린다
          needsPush = eventSignature(rawRemoteEvents) !== eventSignature(prepared.bundle.events) ||
            tombA !== tombB || remote.mode !== wantMode || acks.length > 0 || cascadeIds.length > 0 || !!sdoc.pending_mode_change ||
            (openedWithPrevious && wantMode === 'client_sealed');
        } else {
          // C3: 파기된 봉인 칸에 끄기 예약이 남아 있으면 내용이 없어도 서버에 disable_e2e를 확정 전송한다
          const wipedSealedDisable = remote.status === 'wiped' && remote.mode === 'client_sealed' && sdoc.pending_mode_change === 'disable_e2e';
          // C2: 빈 칸 · 파기 직후 칸에서도 E2E 켜기 예약은 서버에 client_sealed 전환을 확정 푸시한다
          // C1: 파기된 봉인 칸(본문 없음)에서도 새 솔트 · 키로 봉인 업로드를 확정해 켜기 예약을 정리한다
          const wipedEnableE2e = sdoc.pending_mode_change === 'enable_e2e' &&
            (remote.mode !== 'client_sealed' || (remote.status === 'wiped' && typeof remote.clientCiphertext !== 'string'));
          needsPush = contentEvents || cascadeIds.length > 0 || wipedSealedDisable || wipedEnableE2e;
        }
        const base = {
          ok: true,
          action: 'merged',
          memoryVersion: persisted.state.memory_version,
          // Carbon B5: 병합 전이든 병합 뒤든 회사 연동이 켜져 있었으면 회사 칸 사본을 다시 맞춘다(다른 기기가 끈 경우 즉시 비움)
          companySyncEnabled: compartmentId === 'personal' && (localView.company_sync_enabled === true || persisted.state.company_sync_enabled === true),
          remoteRevision: Number(remote.revision) || 0,
          remoteLastWipeId: remote.lastWipeId ?? null,
          remoteStatus: remote.status,
          remoteMode: remote.mode ?? null,
          cascadeWipeIds: m.personalCascadeWipeIds,
          // GA2 · A1: 이 회차가 시작될 때의 개인 파기 표식 · 회사 재동기화 표식(동기화 도중 새로 생긴 것과 구분한다)
          startCascadeWipeIds: Array.isArray(sdoc.personal_cascade_wipe_ids) ? [...sdoc.personal_cascade_wipe_ids] : [],
          startPendingCompanyResync: sdoc.pending_company_resync === true,
          wantMode,
          previousMode: sdoc.mode,
          pendingModeChange: sdoc.pending_mode_change || null,
          quarantineAdded: m.quarantine_added_ids.length,
          casDropped: m.conflicted_cas_dropped === true,
          startSig: { ...startSig, eventSig: eventSignature(m.events) },
          newlyQuarantined,
          moreCascade,
          openedWithPrevious,
        };
        if (!needsPush) return { ...base, body: null, cascadeIds: [] };

        // CA18 · GA14: 원격 확인 순번보다 낮게 올리지 않고, 같은 순번이면 이미 합친 원격 체크포인트를 그대로 잇는다
        // GB11: 같은 순번에서 이 기기의 개별 삭제 · 유예 취소로 체크포인트가 재발급됐으면 재발급 출처를 함께 밝힌다
        let confirmSeq = Number(pushState.persona.confirm_seq) || 0;
        let cardCheckpointId = pushState.persona.card_checkpoint_id || null;
        let checkpointReissuedFrom = null;
        if (remote.status === 'active' && confirmSeq <= remoteSide.confirmSeq) {
          const remoteCp = remoteSide.cardCheckpointId ?? null;
          const remoteIds = new Set(remoteSide.events.filter(e => e && typeof e === 'object').map(e => e.id));
          const reissued = confirmSeq === remoteSide.confirmSeq && remoteCp && cardCheckpointId && cardCheckpointId !== remoteCp &&
            m.events.some(e => e && (e.kind === 'event_deleted' || e.kind === 'wipe_cancelled') && !remoteIds.has(e.id));
          if (reissued && SAFE_REMOTE_ID.test(String(remoteCp))) {
            checkpointReissuedFrom = remoteCp;
          } else {
            confirmSeq = remoteSide.confirmSeq;
            cardCheckpointId = remoteCp ?? cardCheckpointId;
          }
        }
        if (cardCheckpointId !== null && !SAFE_REMOTE_ID.test(String(cardCheckpointId))) cardCheckpointId = null;
        const body = {
          compartmentId,
          expectedRevision: Number(remote.revision) || 0,
          wipeEpoch,
          basedOnWipeId: remote.lastWipeId ?? null,
          confirmSeq,
          cardCheckpointId,
          ...(checkpointReissuedFrom && cardCheckpointId ? { checkpointReissuedFrom } : {}),
          memoryVersion: Number(pushState.memory_version) || 0,
          mode: wantMode,
          ...(acks.length ? { ackedRemoteQuarantineIds: acks } : {}),
          ...(cascadeIds.length ? { cascadeDeleteSourceEventIds: cascadeIds } : {}),
        };
        // C1: 회사 칸은 어느 모드든(특히 client_sealed) 반영한 개인 파기 표식을 함께 보내 서버의 연쇄 파기 검증(A2 · GA8)과 맞춘다
        if (compartmentId === 'company') {
          const cascadeWipeIds = (Array.isArray(m.personalCascadeWipeIds) ? m.personalCascadeWipeIds : [])
            .filter(id => typeof id === 'string' && UUID_RE.test(id)).slice(-CASCADE_CHUNK);
          if (cascadeWipeIds.length) body.basedOnPersonalCascadeWipeIds = cascadeWipeIds;
        }
        if (sdoc.pending_mode_change && ((sdoc.pending_mode_change === 'enable_e2e') === (wantMode === 'client_sealed'))) {
          body.explicitModeChange = sdoc.pending_mode_change;
        }
        if (wantMode === 'client_sealed') {
          if (!e2e) return { ok: false, code: 'E2E_PASSPHRASE_REQUIRED' };
          body.clientCiphertext = motifCrypto.sealE2eSyncPayload(prepared.bundle, e2e.key, e2e.salt, { subjectHash: sh, compartmentId, wipeEpoch });
        } else {
          body.bundle = prepared.bundle;
        }
        return { ...base, body, cascadeIds };
      }, { rootBoundary: storeDir });

      if (!step.ok) return interrupted() ? step : failSync(who, compartmentId, step.code);
      if (step.action === 'remote_wiped') {
        // CA5: 개인 칸 원격 파기는 이 기기 회사 칸 연동 사본까지 personal → company 순서로 즉시 지운다
        if (compartmentId === 'personal') await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true });
        // D3 · GD6: 모드 전환(E2E 켜기 · 끄기) 예약이 남아 있으면 여기서 끝내지 않고 다음 회차에서 서버에 확정 전송한다
        const afterWipe = await readSync(sh, compartmentId);
        if (remote.status === 'wiped' && !afterWipe.pending_mode_change) return { ok: true, action: 'remote_wiped' };
        continue; // 파기 뒤 새 원장으로 다시 활성화된 원격은 다음 회차에 합친다(E2E면 그때 복구 암호를 확인한다)
      }
      if (step.action === 'realigned') continue;
      if (step.action === 'push_local_wipe') {
        const w = await pushPendingRemoteWipe(who, compartmentId);
        if (!w.ok) return w;
        continue;
      }
      if (step.companySyncEnabled) await syncCompanyFromPersonalLocked(core, who);
      if (step.newlyQuarantined) await revokeRemoteTokensBestEffort(who, compartmentId);

      let pushedRevision = step.remoteRevision;
      // 전송 뒤에 멈추면 실제 전송 여부와 서버 저장 가능성을 함께 알려, 호출자가 새 키를 잘못 되돌리지 않게 한다
      let sent = {};
      if (step.body) {
        // GB8: 받아 합치는 동안 사용자가 동기화를 껐으면 올리지 않는다
        const live = await readSync(sh, compartmentId);
        if (!live.enabled) return { ok: false, code: 'SYNC_DISABLED' };
        // GC4: POST 직전에도 칸 상태를 다시 본다(삭제 유예 · 파기 진행 · 연령 보호가 그사이 켜졌으면 올리지 않는다)
        const liveMeta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        if (liveMeta.pending_wipe || liveMeta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
        if (liveMeta.access_quarantined || liveMeta.storage_frozen_under_14 || liveMeta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        // GA22 · CA9: 토큰을 기다리는 사이 상태가 바뀔 수 있으니 HTTP 전송 바로 직전에 칸 잠금 안에서 다시 확인한다
        // GA25: 통과하면 sync_attempted를 먼저 영속화한다(첫 업로드 응답이 유실돼도 동기화 이력이 남는다)
        const beforeSend = () => withFileLock(cLockOf(sh, compartmentId), async () => {
          if (!sameLogin(who)) return { ok: false, code: 'ACCOUNT_CHANGED' };
          const gateSync = await readSync(sh, compartmentId);
          if (!gateSync.enabled) return { ok: false, code: 'SYNC_DISABLED' };
          const gateMeta = await readMeta(sh, compartmentId, who.initialAgeStatus);
          if (gateMeta.pending_wipe || gateMeta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
          if (gateMeta.access_quarantined || gateMeta.storage_frozen_under_14 || gateMeta.pending_under_14_confirm) {
            return { ok: false, code: 'UNDER_14_QUARANTINED' };
          }
          // GC3: 꾸러미를 만든 뒤 원장이 바뀌었으면(개별 삭제 등) 삭제된 사건이 서버에 올라가지 않게 멈추고 다시 받는다
          if (eventSignature(await readEvents(sh, compartmentId)) !== step.startSig.eventSig) {
            return { ok: false, code: 'SYNC_CONFLICT', retryable: true };
          }
          if (gateSync.sync_attempted !== true) {
            gateSync.sync_attempted = true;
            await writeSync(sh, compartmentId, gateSync);
          }
          return { ok: true };
        }, { rootBoundary: storeDir });
        // GD2 · GC3: beforeSend가 끝난 직후 fetcher 호출과 같은 동기 틱에서 메모리 플래그를 본다(await 0회)
        const syncGuard = () => {
          const g = syncGuardOf(sh, compartmentId);
          if (g.wipePending > 0) return { ok: false, code: 'WIPE_PENDING' };
          if (g.syncDisabled > 0) return { ok: false, code: 'SYNC_DISABLED' };
          if (g.quarantined > 0) return { ok: false, code: 'UNDER_14_QUARANTINED' };
          if (g.mutationSeq !== startMutSeq || g.busy > 0) return { ok: false, code: 'SYNC_CONFLICT', retryable: true };
          return { ok: true };
        };
        const pushed = await syncClient.pushCompartment(who, step.body, { beforeSend, syncGuard });
        const dispatched = Boolean(pushed.ok || pushed.dispatched);
        sent = { dispatched, maybeStored: dispatched && (pushed.ok || pushed.code === 'NETWORK' || pushed.code === 'ACCOUNT_CHANGED') };
        const pushInterrupted = interrupted();
        if (pushInterrupted && (pushInterrupted.code === 'SYNC_DISABLED' || dispatched)) return { ...pushInterrupted, ...sent };
        if (!pushed.ok) {
          lastCode = pushed.code;
          // 개별 삭제로 전송 전에 막힌 요청도 다음 회차가 새 원장과 새 순번으로 다시 시작한다.
          if (CAS_RETRY_CODES.has(pushed.code) && attempt < MAX_SYNC_ATTEMPTS - 1) continue;
          if (pushInterrupted) return { ok: false, code: pushed.code, dispatched: false };
          const failed = await failSync(who, compartmentId, pushed.code);
          return { ...failed, dispatched: pushed.dispatched === true };
        }
        pushedRevision = Number(pushed.result?.revision) || pushedRevision;
      }
      // GB9: 보낸 것이 없으면 모드 전환 예약을 지우지 않는다(빈 원격에서 E2E 끄기만 예외 — 서버에 봉인본이 없다)
      // A6 · GA11: 이미 server_encrypted로 파기된 원격 칸에 남은 끄기 예약도 정리한다(봉인본이 없다)
      const sentModeChange = step.body?.explicitModeChange ||
        (!step.body && step.pendingModeChange === 'disable_e2e' &&
          (step.remoteStatus === 'empty' || (step.remoteStatus === 'wiped' && step.remoteMode !== 'client_sealed')) ? 'disable_e2e' : null);
      // updateSync는 변경이 없어도 파일을 쓴다. 잠금 대기 중 삭제된 칸은 다시 만들지 않는다.
      const beforeLock = interrupted();
      if (beforeLock) return { ...beforeLock, ...sent };
      const applied = await withFileLock(cLockOf(sh, compartmentId), async () => {
        const d = await readSync(sh, compartmentId);
        // GB6: 그사이 새 /wipe가 생겼으면 늦게 온 이전 /sync 응답으로 덮어쓰지 않는다
        const metaNow = await readMeta(sh, compartmentId, who.initialAgeStatus);
        const aborted = interrupted();
        if (aborted) return aborted;
        if (!d.enabled) return { ok: false, code: 'SYNC_DISABLED' };
        if ((d.pending_remote_wipe?.wipeId ?? null) !== step.startSig.pendingWipeId ||
          (d.last_wipe_id ?? null) !== step.startSig.lastWipeId ||
          (Number(metaNow.wipe_epoch) || 0) !== step.startSig.wipeEpoch) {
          return { stale: true };
        }
        d.revision = pushedRevision;
        d.last_wipe_id = step.remoteLastWipeId ?? d.last_wipe_id;
        // GA2: 동기화 도중 새로 생긴 개인 파기 표식은 덮어쓰지 않고 합쳐 둔다
        const startCascadeSet = new Set(step.startCascadeWipeIds || []);
        const currentCascade = Array.isArray(d.personal_cascade_wipe_ids) ? d.personal_cascade_wipe_ids : [];
        const addedDuringSync = currentCascade.filter(id => !startCascadeSet.has(id));
        d.personal_cascade_wipe_ids = [...new Set([...(Array.isArray(step.cascadeWipeIds) ? step.cascadeWipeIds : []), ...addedDuringSync])];
        d.mode = step.wantMode;
        d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !step.cascadeIds.includes(id));
        if (sentModeChange && d.pending_mode_change === sentModeChange) d.pending_mode_change = null;
        if (step.wantMode === 'client_sealed') d.remote_tokens = [];
        // B6: 수동 syncNow로 회사 칸이 올라가도 회사 사본 재동기화 표식을 정리한다
        // GA2 · A1: 동기화 도중 개인 파기가 새 표식 · 재동기화를 넣었으면 지우지 않는다(다음 재동기화가 반드시 돈다)
        if (compartmentId === 'company' && d.pending_company_resync && addedDuringSync.length === 0 &&
          (step.startPendingCompanyResync || !d.pending_company_resync)) delete d.pending_company_resync;
        // GD8: 응답을 기다리는 사이 사용자가 동기화를 껐으면 '동기화됨'으로 되돌리지 않는다
        d.status = d.enabled === true ? 'synced' : 'off';
        d.last_error = null;
        d.last_synced_at = now();
        d.last_synced_memory_version = step.memoryVersion;
        await writeSync(sh, compartmentId, d);
        return { ok: true };
      }, { rootBoundary: storeDir });
      if (applied.stale) continue;
      if (!applied.ok) return { ...applied, ...sent };
      // P1-4: 새 키로 다시 봉인한 본이 서버에 확정됐거나(또는 원격이 이미 새 키였으면) 그때서야 previous를 지운다
      // A6 · GA11: 실제 푸시했거나 활성 원격 봉인본을 새 키로 연 것을 확인했을 때만 previous를 지운다
      if (e2e?.previous && step.wantMode === 'client_sealed' &&
        (step.body || (step.remoteStatus === 'active' && step.remoteMode === 'client_sealed' && !step.openedWithPrevious))) {
        await dropE2ePreviousKey(sh, compartmentId, e2e.kid);
      }
      if (sentModeChange === 'disable_e2e' || (step.previousMode === 'client_sealed' && step.wantMode === 'server_encrypted')) {
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          // GC5: 그사이 다시 켜기를 예약했거나 봉인 모드로 돌아갔으면 키 캐시를 지우지 않는다
          const latest = await readSync(sh, compartmentId);
          if (latest.mode === 'client_sealed' || latest.pending_mode_change === 'enable_e2e') return;
          await motifCrypto.deleteE2eKeyCache(cDirOf(sh, compartmentId), storeDir);
        }, { rootBoundary: storeDir });
      }
      return {
        ok: true,
        confirmedModeChange: !!sentModeChange,
        action: step.body ? 'pushed' : 'up_to_date',
        revision: pushedRevision,
        mode: step.wantMode,
        quarantine_received: step.quarantineAdded,
        cas_dropped: step.casDropped,
        moreCascade: step.moreCascade && step.cascadeIds.length > 0,
      };
    }
    return failSync(who, compartmentId, lastCode);
  }

  return { kickCompanyResyncAfterPersonalWipe, kickPendingRemoteWipes, runSync };
}

module.exports = { createSync };
