'use strict';

const fs = require('../write-guard.cjs').fs;
const path = require('node:path');
const motifCrypto = require('../solio-motif-crypto.cjs');
const { randomUUID } = require('node:crypto');
const { atomicWriteFile, ensureDirSafe, readJsonSafe, withFileLock } = require('../solio-motif-lock.cjs');
const {
  finalizedEpochOf, unlinkIfExists, wipeFinalizedEpochOf, WIPE_HEADER_KINDS, wipeHeadersFirst,
  eventSignature, LOCAL_ONLY_SYNC_KINDS,
} = require('./storage.cjs');
const { REKEY_SIDECAR } = require('./mcp-tokens.cjs');

const CASCADE_QUEUE_MAX = 4000; // GB4 · GB7: 개인 → 회사 연쇄 삭제 미전송 대기열 상한(서버 deletedSourceIdsMax와 같다, 넘치면 SYNC_REQUIRED)

function createWipeOperations({ host, store, guards, tokens }) {
  const { now, storeDir, protector, encryptionOn, cryptoReady, plainCompartmentsChecked } = host;
  const {
    cDirOf, cLockOf, readEvents, writeEvents, readSync, updateSyncLocked, syncEverUsed, realSubjectId,
    readMeta, persistDerivedState,
  } = store;
  const { bumpRemoteRevokeSeq } = guards;
  const { revokeTokens } = tokens;

  // CB1/GB8: requirePending=true일 때는 pending_wipe가 실제 존재할 때만 물리 파기!
  // 2단계: fromRemote({ wipeId, targetEpoch })는 다른 기기의 확정 파기를 이 기기에 적용할 때다(원격으로 다시 보내지 않는다).
  // GB1 · CB5 순서: ① meta.wipe_in_progress 표식 → ② 원격 파기 예약(sync.json) 영속화 → ③ 새 키를 current로 둔 키링 원자 저장 →
  // ④ 새 키로 무덤 원장 원자 교체 · state/packets 삭제 → ⑤ 옛 키 파기(commit) → ⑥ 최종 meta. 어디서 멈춰도 표식으로 마저 끝낸다.
  // GB1 · GB2: 개인 칸 로컬 전용 파기를 회사 sync.json에 반영한다(회사 사본 재동기화 표식 + 연쇄 파기 ID + 개인 파기 에포크)
  function markCompanyResyncDoc(cdoc, wipeId, targetEpoch) {
    if (syncEverUsed(cdoc)) {
      cdoc.pending_company_resync = true;
      const prev = Array.isArray(cdoc.personal_cascade_wipe_ids) ? cdoc.personal_cascade_wipe_ids : [];
      if (wipeId && !prev.includes(wipeId)) cdoc.personal_cascade_wipe_ids = [...prev, wipeId];
      cdoc.personal_wipe_epoch = Math.max(Number(cdoc.personal_wipe_epoch || 0), Number(targetEpoch) || 0);
      if (cdoc.enabled === true && cdoc.status !== 'error') cdoc.status = 'dirty';
    }
    return cdoc;
  }

  async function finalizeWipeLocked(core, who, compartmentId, { requirePending = true, forceBumpEpoch = false, storageFrozenUnder14 = null, fromRemote = null, resume = null } = {}) {
    const sh = who.subjectHash;
    const dir = cDirOf(sh, compartmentId);
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    if (requirePending && !meta.pending_wipe && !resume) {
      return { ok: false, code: 'NO_PENDING_WIPE' };
    }
    // B2: 파기에 들어가는 즉시 이 칸의 '암호화 준비됨' 기억을 지운다(다음 진입 때 새 키 상태를 다시 확인)
    cryptoReady.delete(`${sh}:${compartmentId}`);
    plainCompartmentsChecked.delete(`${sh}:${compartmentId}`);
    const baseEpoch = Number(meta.wipe_epoch || 0);
    const remoteSrc = fromRemote || (resume?.from_remote && typeof resume.from_remote === 'object' ? resume.from_remote : null);
    let targetEpoch;
    if (resume && Number.isSafeInteger(Number(resume.target_wipe_epoch)) && Number(resume.target_wipe_epoch) > 0) {
      targetEpoch = Number(resume.target_wipe_epoch);
    } else if (fromRemote) {
      targetEpoch = Math.max(Number(fromRemote.targetEpoch) || 0, finalizedEpochOf(await readEvents(sh, compartmentId).catch(() => [])));
    } else if (forceBumpEpoch) {
      targetEpoch = baseEpoch + 1;
    } else {
      targetEpoch = Math.max(baseEpoch, Number(meta.pending_wipe?.target_wipe_epoch || baseEpoch));
    }
    const frozen = resume
      ? !!resume.storage_frozen_under_14
      : (storageFrozenUnder14 !== null ? !!storageFrozenUnder14 : !!meta.storage_frozen_under_14);
    const wipeId = remoteSrc ? null : (typeof resume?.wipe_id === 'string' ? resume.wipe_id : randomUUID());
    const wipedAt = now();
    const wipedEvents = core.purgeForWipe({
      subjectId: who.id,
      compartmentId,
      wipeEpoch: targetEpoch,
      wipedAt,
      storageFrozenUnder14: frozen,
    });

    // ① 진행 표식(평문 meta.json, 기억 본문 없음)
    await ensureDirSafe(dir, storeDir);
    const marker = {
      target_wipe_epoch: targetEpoch,
      storage_frozen_under_14: frozen,
      wipe_id: wipeId,
      from_remote: remoteSrc ? { wipeId: remoteSrc.wipeId ?? null, targetEpoch } : null,
      started_at: resume?.started_at || wipedAt,
    };
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, wipe_in_progress: marker }, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });

    // ② 원격 파기 예약을 파일 교체보다 먼저 영속화한다(GB3: 회사 칸만 동기화한 적이 있어도 개인 칸 파기는 연쇄 예약)
    let needCompanyResync = false;
    await updateSyncLocked(sh, compartmentId, doc => {
      // D3: 원격 파기를 적용할 때는 이 기기가 예약한 모드 전환(켜기 · 끄기)을 지우지 않고 다음 회차에 확정 전송한다
      if (!remoteSrc) doc.pending_mode_change = doc.pending_mode_change === 'disable_e2e' ? doc.pending_mode_change : null;
      doc.pending_cascade_ids = [];
      doc.remote_tokens = [];
      if (remoteSrc) {
        doc.last_wipe_id = remoteSrc.wipeId ?? null;
        doc.pending_remote_wipe = null;
      } else if (doc.pending_remote_wipe?.wipeId === wipeId || doc.last_wipe_id === wipeId) {
        // 재개: 이미 예약했거나 이미 서버에 보낸 같은 파기다
      } else if (syncEverUsed(doc)) {
        // GB1: 개인 칸이 한 번도 동기화된 적 없으면 회사 칸 이력만으로 개인 칸 원격 파기를 예약하지 않는다
        // (다른 PC의 개인 정본을 지우지 않는다. 회사 사본은 로컬 정리 뒤 회사 칸 동기화로 맞춘다)
        doc.pending_remote_wipe = { wipeId, targetWipeEpoch: targetEpoch, cascadeCompanyFromPersonal: compartmentId === 'personal' };
        doc.last_wipe_id = wipeId;
      } else if (compartmentId === 'personal') {
        // GB1: 개인 서버 /wipe는 예약하지 않고 last_wipe_id도 건드리지 않되(GC2 초기 정렬 유지),
        // 이후 새로 만드는 회사 사본이 이번 파기 뒤에 생겼음을 구분하도록 local_last_wipe_id만 기록한다
        doc.local_last_wipe_id = wipeId;
        needCompanyResync = true;
      }
      return doc;
    });
    // GB1: 개인 서버 /wipe는 보내지 않지만 회사 칸이 동기화 중이면 회사 사본 정리 뒤 회사 칸 동기화가 필요하다는 표식과
    // 연쇄 파기 ID를 남겨 서버의 회사 사본이 병합에서 되살아나지 않게 한다(personal → company 잠금 순서를 지킨다)
    // GB2: 회사 sync.json이 깨졌거나 IO 오류여도 개인 칸 원장 파기와 옛 키 폐기(③ ~ ⑤)는 멈추지 않는다.
    // 실패하면 개인 meta.json에 연쇄 파기 ID · 에포크를 남겨 회사 칸 정리(syncCompanyFromPersonalLocked) 때 다시 반영한다
    let companySyncPendingRetry = false;
    if (needCompanyResync && fs.existsSync(cDirOf(sh, 'company'))) {
      try {
        await withFileLock(cLockOf(sh, 'company'), () => updateSyncLocked(sh, 'company', cdoc => markCompanyResyncDoc(cdoc, wipeId, targetEpoch)), { rootBoundary: storeDir });
      } catch {
        companySyncPendingRetry = true;
      }
    }

    // ③ ~ ⑤ 새 키로 먼저 원자 교체한 뒤 마지막에 옛 키를 파기한다(크립토 슈레딩)
    const ring = encryptionOn ? await motifCrypto.beginWipeRotation(dir, protector, storeDir) : null;
    await writeEvents(sh, compartmentId, wipedEvents, ring);
    await unlinkIfExists(path.join(dir, 'state.json'));
    await unlinkIfExists(path.join(dir, 'packets.json'));
    await unlinkIfExists(path.join(dir, 'rate-limits.json'));
    if (encryptionOn) {
      await motifCrypto.commitKeyRotation(dir, protector, storeDir);
      await unlinkIfExists(path.join(dir, REKEY_SIDECAR)); // 파기가 새 키로 갈아 끼웠으니 밀린 회전도 끝난 셈이다
    } else {
      // GB3: 보호기가 일시적으로 없을 때 만료된 파기라도 옛 키 파일은 반드시 지운다(보호기가 돌아와도 옛 암호문을 다시 열 수 없게)
      await unlinkIfExists(path.join(dir, motifCrypto.KEYRING_FILE));
      await unlinkIfExists(path.join(dir, motifCrypto.E2E_KEY_FILE));
    }
    // GB4: 로컬 MCP 토큰 폐기(wrapped_dek 정리)를 wipe_in_progress 표식을 지우기 전에 끝낸다(중간 종료 시 재개 때 다시 폐기)
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId, { reason: 'WIPED' });
    // GC7: 파기 중에 시작된 원격 열쇠 발급은 결과를 기록하지 않게 한다
    bumpRemoteRevokeSeq(sh, compartmentId);

    // GB5 · B4: 보호기 없이 평문 무덤 원장을 쓰고 dek.enc를 지웠으면 승격 완료 표식도 지워,
    // 보호기가 돌아왔을 때 평문을 다시 승격하다 DECRYPT_FAILED로 잠기지 않게 한다
    const { wipe_in_progress: _done, rekey_due: _rekeyDue, encryption_upgraded: _encUpgraded, ...metaRest } = meta;
    const nextMeta = {
      ...metaRest,
      ...(encryptionOn ? {} : (_rekeyDue !== undefined ? { rekey_due: _rekeyDue } : {})),
      ...(encryptionOn && _encUpgraded !== undefined ? { encryption_upgraded: _encUpgraded } : {}),
      wipe_epoch: targetEpoch,
      // Pick r3 축 1: 실제 파기 확정 순번은 여기서만 하나씩 오른다(재시작 뒤에도 meta에 남는다)
      local_wipe_seq: wipeFinalizedEpochOf(meta) + 1,
      memory_version: 0,
      pending_wipe: null,
      storage_frozen_under_14: frozen,
      access_quarantined: frozen ? true : !!meta.access_quarantined,
      pending_under_14_confirm: frozen ? false : !!meta.pending_under_14_confirm,
      tombstones: [],
      last_delivery_by_host: {},
      ...(realSubjectId(who) ? { subject_id: who.id } : {}),
      // GB5 · B2: 회사 칸 사본 정리가 실제로 끝날 때까지 남겨 두는 크래시 복구 표식
      ...(compartmentId === 'personal' ? { pending_company_wipe_cascade: true } : {}),
      ...(companySyncPendingRetry ? { pending_company_cascade_wipe_id: wipeId, pending_company_cascade_wipe_epoch: targetEpoch } : {}),
    };
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    return { ok: true, meta: nextMeta, events: wipedEvents };
  }

  // CB2: 원격이 그사이 더 높은 에포크로 다시 활성화돼 있으면 로컬 파기 에포크를 올려 다시 보낸다(칸 잠금 안에서 호출)
  async function bumpLocalWipeEpochLocked(core, who, compartmentId, fromEpoch, toEpoch) {
    const sh = who.subjectHash;
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const events = await readEvents(sh, compartmentId);
    const next = events.map(ev => {
      if (!ev || typeof ev !== 'object') return ev;
      if (WIPE_HEADER_KINDS.has(ev.kind)) {
        if (Number(ev.wipe_epoch) !== fromEpoch) return ev;
        return { ...ev, id: ev.id === `wipe-header-${fromEpoch}` ? `wipe-header-${toEpoch}` : ev.id, wipe_epoch: toEpoch };
      }
      if (ev.wipe_epoch === undefined || ev.wipe_epoch === null || Number(ev.wipe_epoch) === fromEpoch) return { ...ev, wipe_epoch: toEpoch };
      return ev;
    });
    await persistDerivedState(core, who, compartmentId, wipeHeadersFirst(next), meta);
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId && Number(t.wipe_epoch) !== toEpoch, { reason: 'WIPE_EPOCH_REALIGNED', heldLock: `${sh}:${compartmentId}` });
  }

  // CB7: 동기화를 켜기 전에 이 기기에서만 파기했던 칸은 서버(다른 PC의 기억)를 지우지 않고 로컬 에포크를 서버에 맞춘다
  async function realignLocalOnlyEpochLocked(core, who, compartmentId, remoteEpoch, remoteLastWipeId) {
    const sh = who.subjectHash;
    const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
    const events = await readEvents(sh, compartmentId);
    const kept = events
      .filter(ev => !(ev && WIPE_HEADER_KINDS.has(ev.kind)))
      .map(ev => (ev && typeof ev === 'object' && (ev.wipe_epoch === undefined || ev.wipe_epoch === null || Number(ev.wipe_epoch) !== remoteEpoch)
        ? { ...ev, wipe_epoch: remoteEpoch }
        : ev));
    const next = remoteEpoch > 0
      ? [{ ...core.purgeForWipe({ subjectId: who.id, compartmentId, wipeEpoch: remoteEpoch, wipedAt: now(), storageFrozenUnder14: !!meta.storage_frozen_under_14 })[0] }, ...kept]
      : kept;
    await persistDerivedState(core, who, compartmentId, next, { ...meta, wipe_epoch: remoteEpoch });
    await updateSyncLocked(sh, compartmentId, d => { d.last_wipe_id = remoteLastWipeId ?? null; return d; });
    await revokeTokens(t => t.subject_hash === sh && t.compartment_id === compartmentId && Number(t.wipe_epoch) !== remoteEpoch, { reason: 'WIPE_EPOCH_REALIGNED', heldLock: `${sh}:${compartmentId}` });
  }

  // GB3: 항상 personal -> company 고정 중첩 락 안에서 최신 personal 원장을 직접 읽어 동기화(삭제된 본문 부활 0건!)
  // GA1: 개인 원본 삭제로 회사 칸 미러 사본이 지워질 때, 그 사본을 근거로 회사 칸에 생긴 촉매 파생 사건 전이 폐포를
  //      payload 물리 제거 + event_deleted 톰스톤으로 함께 파기한다(이미 톰스톤이 있는 사건은 다시 남기지 않는다)
  function purgeCompanyCatalystCascade(core, who, cEvents, removedMirrorIds, cMeta) {
    const seeds = Array.isArray(removedMirrorIds) ? removedMirrorIds.filter(id => typeof id === 'string') : [];
    if (!seeds.length) return cEvents;
    const ids = core.collectCascadeCatalystEventIds(cEvents, seeds);
    if (!ids.length) return cEvents;
    const tombstoned = new Set(cEvents
      .filter(ev => ev && ev.kind === 'event_deleted' && typeof ev.payload?.target_event_id === 'string')
      .map(ev => ev.payload.target_event_id));
    const stripped = core.stripDeletedPayloads(cEvents, ids);
    const epoch = Math.max(Number(cMeta?.wipe_epoch) || 0, finalizedEpochOf(cEvents));
    for (const targetId of ids) {
      if (tombstoned.has(targetId)) continue;
      stripped.push(core.createEvent({
        id: `ev-${randomUUID().slice(0, 12)}`,
        ts: now(),
        kind: 'event_deleted',
        subject_id: who.id,
        compartment_id: 'company',
        wipe_epoch: epoch,
        payload: { target_event_id: targetId },
      }));
    }
    return stripped;
  }

  async function syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds = [], wipeAllPersonal = false, onlyIfPendingCascade = false } = {}) {
    return withFileLock(cLockOf(who.subjectHash, 'personal'), async () => {
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      // GB5: 복구 경로는 잠금 안에서 표식을 다시 본다. 다른 복구가 이미 끝냈으면 파기 뒤 새 사본을 지우지 않는다
      if (onlyIfPendingCascade && (pMeta.pending_company_wipe_cascade !== true || pMeta.wipe_in_progress)) return false;
      const pEvents = await readEvents(who.subjectHash, 'personal');
      const freshPersonal = core.foldLedger(pEvents, {
        subjectId: who.id,
        compartmentId: 'personal',
        initialAgeStatus: pMeta.age_status || who.initialAgeStatus,
        trialTier: pMeta.trial_tier || 'T1',
        now: now(),
      });
      if (pMeta.pending_wipe) freshPersonal.pending_wipe = pMeta.pending_wipe;
      if (pMeta.storage_frozen_under_14) freshPersonal.storage_frozen_under_14 = true;
      // B1: 격리 중이거나 만 14세 미만 확인 대기 중인 개인 기억은 회사 칸으로 연동하지 않는다
      if (pMeta.access_quarantined) freshPersonal.access_quarantined = true;
      if (pMeta.pending_under_14_confirm) freshPersonal.pending_under_14_confirm = true;
      // B2: 개인 칸이 확정 파기 도중이면 남은 개인 원장으로 사본을 다시 만들지 않는다(회사 칸 사본은 비우기만 한다)
      const personalWiping = !!pMeta.wipe_in_progress;
      const cascadeOnly = wipeAllPersonal || personalWiping || deletedPersonalEventIds.length > 0;
      let cascadeDone = false;

      // B3: 지우기만 하는 연쇄인데 회사 칸 폴더가 아직 없으면 지울 사본도 없다. 폴더와 '연령 미확인' 메타를 새로 만들지 않는다
      const companyMissing = cascadeOnly && !fs.existsSync(cDirOf(who.subjectHash, 'company'));
      // GB2: 개인 파기 때 회사 sync.json에 못 남긴 재동기화 표식 · 연쇄 파기 ID를 회사 사본 정리 때 다시 반영한다(best-effort)
      const retryCascadeId = wipeAllPersonal && typeof pMeta.pending_company_cascade_wipe_id === 'string' ? pMeta.pending_company_cascade_wipe_id : null;
      let cascadeResyncOk = retryCascadeId === null || companyMissing;
      if (companyMissing) cascadeDone = true;
      else await withFileLock(cLockOf(who.subjectHash, 'company'), async () => {
        if (retryCascadeId !== null) {
          try {
            await updateSyncLocked(who.subjectHash, 'company', cdoc => markCompanyResyncDoc(cdoc, retryCascadeId, pMeta.pending_company_cascade_wipe_epoch));
            cascadeResyncOk = true;
          } catch { /* 표식을 남겨 다음 정리에서 다시 */ }
        }
        const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
        // B2: 회사 칸이 확정 파기 도중이면 파기 재개가 칸 전체를 지우므로 여기서 쓰지 않는다
        if (cMeta.wipe_in_progress) return;
        // GB10: 회사 칸이 삭제 유예 중이거나 연령 보호 격리 상태이면 개인 연동 쓰기를 건너뛴다!
        // GB5: 단 개인 원본 삭제 · 파기 전파는 회사 칸이 유예(pending_wipe) 중이어도 건너뛰지 않고 사본을 지운다
        //      (나중에 회사 칸 삭제를 취소해도 지운 개인 원본 사본이 되살아나지 않게). 이때 새 사본은 만들지 않는다.
        // GB4 · B1: 회사 칸이 연령 확인 대기 · 격리 중이어도 개인 개별 삭제 · 파기 연쇄(cascadeOnly)는 사본만 즉시 지운다(새 사본은 만들지 않는다)
        const companyGuarded = cMeta.access_quarantined || cMeta.storage_frozen_under_14 || cMeta.pending_under_14_confirm;
        if (companyGuarded || cMeta.pending_wipe) {
          if (!cascadeOnly) return;
          const cur = await readEvents(who.subjectHash, 'company');
          const cut = core.cascadePersonalDeletionToCompany(cur, {
            deletedPersonalEventIds,
            wipeAllPersonal: wipeAllPersonal || personalWiping,
          });
          // GA1: 지운 개인 사본에서 파생된 회사 칸 촉매 사건(제안 · 수락 · 초안 · 수정 · 사용 · 기각)도 함께 물리 파기 + 톰스톤
          const pruned = purgeCompanyCatalystCascade(core, who, cut.events, cut.purgedIds, cMeta);
          if (eventSignature(pruned) !== eventSignature(cur)) {
            const persisted = await persistDerivedState(core, who, 'company', pruned, cMeta);
            // 보호 상태 표식(meta에만 있는 연령 보호 · 격리 · 유예)은 사본 정리로 내려가지 않게 그대로 둔다
            const kept = { ...persisted.meta };
            let fix = false;
            for (const flag of ['access_quarantined', 'storage_frozen_under_14', 'pending_under_14_confirm']) {
              if (cMeta[flag] && !kept[flag]) { kept[flag] = true; fix = true; }
            }
            if (cMeta.pending_wipe && !kept.pending_wipe) { kept.pending_wipe = cMeta.pending_wipe; fix = true; }
            if (fix) await atomicWriteFile(path.join(cDirOf(who.subjectHash, 'company'), 'meta.json'), JSON.stringify(kept, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
          }
          cascadeDone = true;
          return;
        }
        let cEvents = await readEvents(who.subjectHash, 'company');

        if (wipeAllPersonal || personalWiping || deletedPersonalEventIds.length) {
          const cut = core.cascadePersonalDeletionToCompany(cEvents, { deletedPersonalEventIds, wipeAllPersonal: wipeAllPersonal || personalWiping });
          // GA1: 지운 개인 사본에서 파생된 회사 칸 촉매 사건까지 같은 쓰기에서 물리 파기 + 톰스톤
          cEvents = purgeCompanyCatalystCascade(core, who, cut.events, cut.purgedIds, cMeta);
        }
        // 기존 개인 미러 사본을 비우고 최신 personal 상태 기준으로 재계산
        cEvents = core.cascadePersonalDeletionToCompany(cEvents, { wipeAllPersonal: true }).events;
        if (!wipeAllPersonal && !personalWiping && freshPersonal.company_sync_enabled && !freshPersonal.pending_wipe && !freshPersonal.storage_frozen_under_14
          && !freshPersonal.access_quarantined && !freshPersonal.pending_under_14_confirm) {
          const mirrors = core.extractCompanySyncEvents(freshPersonal, {
            now: now(),
            idGen: slot => `sync-${slot}-${randomUUID().slice(0, 8)}`,
          });
          // GB4 정합: 개인 칸 통째 파기 이후 만든 사본임을 표기하고, 회사 칸의 지금 에포크를 단다
          const pSync = await readSync(who.subjectHash, 'personal');
          const cEpoch = Math.max(Number(cMeta.wipe_epoch) || 0, finalizedEpochOf(cEvents));
          const pWipeId = pSync.last_wipe_id || pSync.local_last_wipe_id || null;
          cEvents.push(...mirrors.map(ev => ({
            ...ev,
            wipe_epoch: cEpoch > 0 ? cEpoch : ev.wipe_epoch,
            source_personal_wipe_epoch: Number(pMeta.wipe_epoch || 0),
            ...(pWipeId ? { source_personal_wipe_id: pWipeId } : {}),
          })));
        }
        await persistDerivedState(core, who, 'company', cEvents, cMeta);
        cascadeDone = true;
      }, { rootBoundary: storeDir });
      // GB5: 회사 사본 정리가 실제로 끝난 뒤에만 개인 칸 표식을 지운다(개인 칸 잠금을 쥔 채)
      if (cascadeDone && cascadeResyncOk && wipeAllPersonal && !personalWiping) {
        const pMetaPath = path.join(cDirOf(who.subjectHash, 'personal'), 'meta.json');
        const latest = await readJsonSafe(pMetaPath, null, { strict: true });
        if (latest && typeof latest === 'object' && latest.pending_company_wipe_cascade === true && !latest.wipe_in_progress) {
          const {
            pending_company_wipe_cascade: _cleared,
            pending_company_cascade_wipe_id: _clearedId,
            pending_company_cascade_wipe_epoch: _clearedEpoch,
            ...rest
          } = latest;
          await atomicWriteFile(pMetaPath, JSON.stringify(rest, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
        }
      }
      return cascadeDone;
    }, { rootBoundary: storeDir });
  }

  // GA20 · GA2: 원장에 아직 살아 있는(삭제되지 않은) 사건 ID 집합
  function liveLedgerIdsOf(events, tombstones) {
    const tombSet = new Set(tombstones || []);
    const live = new Set();
    for (const e of events || []) {
      if (e && typeof e === 'object' && typeof e.id === 'string' && e.purged !== true && e.payload !== null && !tombSet.has(e.id)) live.add(e.id);
    }
    return live;
  }

  // A10 · GA15: sync.json에 연쇄 삭제 ID를 먼저 적은 직후 원장 교체 전에 강제 종료됐으면, 원장에 아직 살아 있는 ID를 대기열에서 뺀다.
  // 호출자가 개인 칸 잠금을 쥐고 있어야 한다(deleteEvent의 선기록과 같은 잠금이라 경합하지 않는다)
  async function reconcileUncommittedCascadeIdsLocked(core, who) {
    const sh = who.subjectHash;
    const sdoc = await readSync(sh, 'personal');
    const queue = Array.isArray(sdoc.pending_cascade_ids) ? sdoc.pending_cascade_ids : [];
    if (!queue.length) return 0;
    const meta = await readMeta(sh, 'personal', who.initialAgeStatus);
    if (meta.wipe_in_progress) return 0;
    const events = await readEvents(sh, 'personal');
    const view = core.foldLedger(events.filter(e => !LOCAL_ONLY_SYNC_KINDS.has(e?.kind)), {
      subjectId: who.id,
      compartmentId: 'personal',
      initialAgeStatus: meta.age_status || who.initialAgeStatus,
      trialTier: meta.trial_tier || 'T1',
      now: now(),
    });
    const live = liveLedgerIdsOf(events, view.tombstones);
    const uncommitted = queue.filter(id => live.has(id));
    if (!uncommitted.length) return 0;
    await updateSyncLocked(sh, 'personal', d => {
      d.pending_cascade_ids = (d.pending_cascade_ids || []).filter(id => !uncommitted.includes(id));
      return d;
    });
    return uncommitted.length;
  }

  return {
    finalizeWipeLocked, bumpLocalWipeEpochLocked, realignLocalOnlyEpochLocked,
    syncCompanyFromPersonalLocked, liveLedgerIdsOf, reconcileUncommittedCascadeIdsLocked,
  };
}

module.exports = { createWipeOperations, CASCADE_QUEUE_MAX };
