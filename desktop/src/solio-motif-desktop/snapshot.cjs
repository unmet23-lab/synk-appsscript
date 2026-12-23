'use strict';

const fs = require('../write-guard.cjs').fs;
const path = require('node:path');
const binder = require('../solio-motif-binder.cjs');
const { readJsonSafe, withFileLock } = require('../solio-motif-lock.cjs');
const { META_READ_FAILED, wipeFinalizedEpochOf } = require('./storage.cjs');

function createSnapshotStore({ host, store, wipe, remote, sync }) {
  const {
    onChanged, platform, nodeExecutable, packaged, now, resourcesPath, motifNodeSha256, storeDir,
    globalLockPath, tokensPath, envOpts, protector, encryptionOn, syncingNow, sameLogin, loadMotifCore,
  } = host;
  const {
    cDirOf, cLockOf, keyringFor, readEvents, readSync, updateSyncLocked, compartmentLooksEncrypted,
    readMeta, persistDerivedState,
  } = store;
  const { finalizeWipeLocked, syncCompanyFromPersonalLocked, reconcileUncommittedCascadeIdsLocked } = wipe;
  const { pushPendingRemoteWipe } = remote;
  const { kickCompanyResyncAfterPersonalWipe } = sync;

  // GB5 · B2: 개인 칸 파기 뒤 회사 사본 정리가 끝나기 전에 꺼졌으면(personal/meta.json의 pending_company_wipe_cascade) 마저 지운다.
  // 보호기가 막혔거나(strict) 보호기 없이 암호화된 회사 칸을 만나면 표식을 보존해 보호기가 돌아온 뒤 마저 지운다.
  async function resumePendingCompanyCascade(who) {
    if (!who) return false;
    const pMeta = await readJsonSafe(path.join(cDirOf(who.subjectHash, 'personal'), 'meta.json'), null).catch(() => null);
    if (pMeta?.pending_company_wipe_cascade !== true || pMeta.wipe_in_progress) return false;
    if (protector.blocked) return false;
    if (!encryptionOn && await compartmentLooksEncrypted(who.subjectHash, 'company')) return false;
    try {
      const core = await loadMotifCore();
      // GB5: 잠금 밖에서 읽은 표식은 믿지 않는다. personal → company 잠금 안에서 표식이 아직 있을 때만 회사 사본을 지운다
      const done = await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true, onlyIfPendingCascade: true });
      // GB1: 회사 칸 동기화는 네트워크를 타므로 기다리지 않는다(실패하면 pending_company_resync가 남는다)
      if (done) void kickCompanyResyncAfterPersonalWipe(core, who).catch(() => {});
      return done;
    } catch {
      return false;
    }
  }

  // GB9: 개인·회사 양 칸 모두 만료된 pending_wipe가 있으면 빠짐없이 자동 물리 파기!
  async function maybeAutoFinalizePendingWipe(core, who, compartmentId) {
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (meta?.wipe_in_progress) {
      let resumed = false;
      await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        const fresh = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
        if (fresh?.wipe_in_progress) resumed = (await finalizeWipeLocked(core, who, compartmentId, { requirePending: false, resume: fresh.wipe_in_progress })).ok === true;
      }, { rootBoundary: storeDir });
      // GB2 · GB7: 회사 칸 정리 실패가 이어지는 개인 칸 원격 파기 전송을 막지 않는다
      if (resumed && compartmentId === 'personal') {
        try { await resumePendingCompanyCascade(who); } catch { /* 표식이 남아 다음 진입에서 다시 */ }
      }
      return resumed;
    }
    if (!meta?.pending_wipe?.finalize_at) return false;
    const nowMs = Date.parse(now()) || Date.now();
    const finMs = Date.parse(meta.pending_wipe.finalize_at);
    if (!Number.isFinite(finMs) || nowMs < finMs) return false;

    let wiped = false;
    await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      const fresh = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (fresh?.pending_wipe?.finalize_at && (Date.parse(now()) || Date.now()) >= Date.parse(fresh.pending_wipe.finalize_at)) {
        const r = await finalizeWipeLocked(core, who, compartmentId, { requirePending: true });
        wiped = r.ok === true;
      }
    }, { rootBoundary: storeDir });
    if (wiped && compartmentId === 'personal') {
      try { await resumePendingCompanyCascade(who); } catch { /* 표식이 남아 다음 진입에서 다시 */ }
    }
    return wiped;
  }

  async function maybeAutoFinalizeAllCompartments(core, who) {
    await maybeAutoFinalizePendingWipe(core, who, 'personal');
    await maybeAutoFinalizePendingWipe(core, who, 'company');
  }

  // GB1(P0) + CB1/GB7/GB8: 타이머는 발급 당시 heldWho.subjectHash에만 고정되어 작동하므로 로그아웃/타 계정 전환 뒤에도
  // B 계정을 건드리지 않으면서 A 계정의 만료 삭제와 회사 연동 사본 정리를 끝까지 완수한다!
  async function finalizeWipeForHeldAccount(heldWho, compartmentId) {
    const core = await loadMotifCore();
    const res = await withFileLock(cLockOf(heldWho.subjectHash, compartmentId), async () => {
      return finalizeWipeLocked(core, heldWho, compartmentId, { requirePending: true });
    }, { rootBoundary: storeDir });
    if (res.ok && compartmentId === 'personal') {
      try { await resumePendingCompanyCascade(heldWho); } catch { /* GB2: 원격 파기 전송은 이어간다 */ }
    }
    if (res.ok && sameLogin(heldWho)) {
      // 같은 로그인일 때만 그 계정 토큰으로 원격 파기를 보낸다(전환 뒤에는 다음 로그인 동기화가 먼저 보낸다)
      await pushPendingRemoteWipe(heldWho, compartmentId).catch(() => {});
      try { onChanged(); } catch { /* ignore */ }
    }
    return res;
  }

  // 2단계 스냅샷 덧붙임: 암호화 잠금 상태 · 실행 환경 · 서버 동기화 · 웹 원격 MCP(경로 · 열쇠 · 본문은 싣지 않는다)
  async function snapshotExtras(who, compartmentId, base) {
    const tokensDoc = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
    const delegated = [...new Set((tokensDoc?.tokens || [])
      .filter(t => t && !t.revoked_at && t.wrapped_dek && t.subject_hash === who.subjectHash && t.compartment_id === compartmentId)
      .map(t => t.host_id))];
    const sync = await readSync(who.subjectHash, compartmentId);
    let kid = null;
    if (encryptionOn) {
      try { kid = (await keyringFor(who.subjectHash, compartmentId, { create: false }))?.current?.kid || null; } catch { kid = null; }
    }
    const e2eEnabled = sync.mode === 'client_sealed';
    const e2eLocked = sync.status === 'e2e_passphrase_required';
    const status = !encryptionOn ? 'basic' : delegated.length ? 'os_delegated' : e2eEnabled ? 'e2e' : 'os_solo';
    const key = `${who.subjectHash}:${compartmentId}`;
    let syncStatus;
    if (!sync.enabled) syncStatus = 'off';
    else if (syncingNow.has(key)) syncStatus = 'syncing';
    else if (base?.pending_wipe) syncStatus = 'paused';
    else if (['error', 'e2e_passphrase_required'].includes(sync.status)) syncStatus = sync.status;
    // GB8 · B6: 회사 사본 재동기화 · 모드 전환 · 개별 삭제 연쇄가 남아 있으면 버전이 같아도 '올릴 것 있음'이다
    else if (sync.pending_remote_wipe || sync.pending_company_resync || sync.pending_mode_change
      || (Array.isArray(sync.pending_cascade_ids) && sync.pending_cascade_ids.length > 0)
      || sync.last_synced_memory_version === null || Number(base?.memory_version) !== Number(sync.last_synced_memory_version)) syncStatus = 'dirty';
    else syncStatus = 'synced';
    // Fable F5: 삭제 유예 · 연령 보호 격리 · 동결 · 원격 파기 대기 중에는 원격 연결을 잠근다
    const lockMeta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    // A4 · GA9: 파기 진행 · 연령 확인 대기도 원격 연결을 잠근다
    const remoteLocked = !!(lockMeta.pending_wipe || lockMeta.wipe_in_progress || lockMeta.access_quarantined || lockMeta.storage_frozen_under_14 || lockMeta.pending_under_14_confirm || sync.pending_remote_wipe);
    const remoteBlocked = remoteLocked ? 'locked' : e2eEnabled ? 'e2e' : (!sync.enabled || !(Number(sync.revision) > 0)) ? 'sync_required' : null;
    return {
      encryption: {
        status,
        policy: protector.policy,
        local_delegated_hosts: delegated,
        kid,
        e2e_enabled: e2eEnabled,
        e2e_locked: e2eLocked,
      },
      runtime_status: binder.inspectRuntimeStatus({ nodeExecutable, resourcesPath, motifNodeSha256, platform, packaged }),
      sync_state: {
        enabled: sync.enabled === true,
        status: syncStatus,
        revision: Number(sync.revision) || 0,
        mode: sync.mode,
        last_synced_at: sync.last_synced_at || null,
        last_error: sync.last_error || null,
        pending_remote_wipe: !!sync.pending_remote_wipe,
      },
      remote_mcp: {
        available: remoteBlocked === null,
        blocked_reason: remoteBlocked,
        items: Array.isArray(sync.remote_tokens) ? sync.remote_tokens : [],
      },
    };
  }

  async function buildSnapshotFor(core, who, compartmentId) {
    const base = await buildBaseSnapshot(core, who, compartmentId);
    if (!base || base.ok === false) return base;
    return { ...base, ...(await snapshotExtras(who, compartmentId, base)) };
  }

  async function buildBaseSnapshot(core, who, compartmentId) {
    await maybeAutoFinalizeAllCompartments(core, who);
    const dir = cDirOf(who.subjectHash, compartmentId);
    // GA10: meta 읽기 · 보호 가드 · 원장 읽기를 한 칸 잠금 안에서 원자적으로 한다(가드 확인 직후 시작된 파기의 교체 전 원장을 읽지 않는다)
    // B1: 만 14세 미만 확인 대기 중에도 원장 본문을 읽지 않고 보호 스냅샷만 돌려준다
    const guardedOf = m => !!(m.pending_wipe || m.wipe_in_progress || m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm);
    const readGuarded = async (locked = false) => {
      const m = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (guardedOf(m)) return { meta: m, events: null };
      // A10 · GA15: 잠금 안에서 미확정 연쇄 삭제 ID 잔재를 정리한다
      if (locked && compartmentId === 'personal') await reconcileUncommittedCascadeIdsLocked(core, who);
      return { meta: m, events: await readEvents(who.subjectHash, compartmentId) };
    };
    const { meta, events: lockedEvents } = fs.existsSync(dir)
      ? await withFileLock(cLockOf(who.subjectHash, compartmentId), () => readGuarded(true), { rootBoundary: storeDir })
      : await readGuarded();
    const ts = now();
    const tokensDoc = await withFileLock(globalLockPath, () => readJsonSafe(tokensPath, { tokens: [] }, { strict: true }), { rootBoundary: storeDir });
    const hosts = await binder.inspectHostStatuses({
      tokens: tokensDoc?.tokens || [],
      subjectHash: who.subjectHash,
      compartmentId,
      wipeEpoch: Number(meta.wipe_epoch || 0),
      lastDeliveryByHost: meta.last_delivery_by_host || {},
      nowMs: Date.parse(ts) || Date.now(),
      envOpts,
      runnerOpts: { nodeExecutable, packaged, resourcesPath, motifNodeSha256 },
    });

    // GB9: 통째 삭제 유예 중이거나 만 14세 미만 격리 상태에서는 원장 본문(ledger.jsonl)을 아예 읽지 않고 보호 스냅샷만 반환!
    const metaSeqKnown = !meta?.[META_READ_FAILED];
    if (guardedOf(meta)) {
      const emptyPersona = core.createInitialPersonaState({
        subjectId: who.id,
        compartmentId,
        wipeEpoch: Number(meta.wipe_epoch || 0),
        now: ts,
      });
      const effectiveByDomain = {};
      for (const d of core.PERSONA_DOMAINS) {
        effectiveByDomain[d] = core.computeEffectivePersona(emptyPersona, { domainId: d });
      }
      return {
        ok: true,
        compartment_id: compartmentId,
        memory_version: Number(meta.memory_version || 0),
        wipe_epoch: Number(meta.wipe_epoch || 0),
        local_wipe_seq: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
        wipe_finalized_epoch: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
        // Pick r3 구멍 1: 원장을 읽지 않은 보호 스냅샷(domain_overlays가 비어 있어도 실제 슬롯이 빈 것이 아니다)
        guarded: true,
        pending_wipe: meta.pending_wipe || null,
        age_status: meta.age_status || who.initialAgeStatus,
        minor_relocked: Boolean(meta.minor_relocked || meta.age_status === 'minor_14_18'),
        pending_under_14_confirm: Boolean(meta.pending_under_14_confirm),
        storage_frozen_under_14: Boolean(meta.storage_frozen_under_14),
        access_quarantined: Boolean(meta.access_quarantined),
        sensitive_derived_consent: false,
        destination_sensitive_consents: {},
        company_sync_enabled: false,
        active_category_id: emptyPersona.active_chat_category_id,
        category_chosen: false,
        honorific: 'polite',
        confirm_seq: 0,
        card_checkpoint_id: emptyPersona.card_checkpoint_id,
        sycophancy_frozen: false,
        locked: emptyPersona.locked,
        effective_by_domain: effectiveByDomain,
        weekly_drift: { needed: false, drifts: [], summary: null },
        can_cancel_switch: false,
        pre_switch: null,
        universal_core: {},
        domain_overlays: Object.fromEntries(core.GUIDE_DOMAINS.map(gd => [gd, {}])),
        forbidden_count: 0,
        safe_boundaries: [],
        blocked_topics: [],
        quarantine: [],
        recent_receipts: [],
        next_explore: null,
        hosts,
        allowed_intents: [...core.allowedIntentsForCompartment(compartmentId)],
        packet_summary: {},
        // 3단계: 보호 상태에서는 원장을 읽지 않으므로 촉매도 빈 상태로만 돌려준다
        catalyst: core.createEmptyCatalystState(),
      };
    }

    const events = lockedEvents;
    const state = core.foldLedger(events, {
      subjectId: who.id,
      compartmentId,
      initialAgeStatus: meta.age_status || who.initialAgeStatus,
      trialTier: meta.trial_tier || 'T1',
      now: ts,
    });
    if (meta.pending_wipe) state.pending_wipe = meta.pending_wipe;
    if (meta.storage_frozen_under_14) state.storage_frozen_under_14 = true;
    if (meta.access_quarantined) state.access_quarantined = true;
    if (meta.pending_under_14_confirm) state.pending_under_14_confirm = true;
    state.last_delivery_by_host = meta.last_delivery_by_host || {};

    const effectiveByDomain = {};
    for (const d of core.PERSONA_DOMAINS) {
      effectiveByDomain[d] = core.computeEffectivePersona(state.persona, { domainId: d });
    }
    const weeklyDrift = core.checkWeeklyDriftCard(state.persona);
    const nextExplore = core.selectNextExploration({ state, recentTurns: [], now: ts }).selected;

    const compiled = core.compileMicroPackets(state, { now: ts, trialTier: state.trial_tier });
    const preSwitch = state.persona.pre_switch_checkpoint;
    const canCancelSwitch = !!(
      preSwitch &&
      preSwitch.valid === true &&
      (Date.parse(ts) || Date.now()) <= (Date.parse(preSwitch.expires_at) || 0)
    );

    return {
      ok: true,
      compartment_id: compartmentId,
      memory_version: state.memory_version,
      wipe_epoch: state.wipe_epoch,
      local_wipe_seq: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
      wipe_finalized_epoch: metaSeqKnown ? wipeFinalizedEpochOf(meta) : null,
      guarded: !metaSeqKnown,
      pending_wipe: state.pending_wipe,
      age_status: state.age_status,
      // GA14: 병합으로 받은 미성년 재잠금도 스냅샷에 반영한다
      minor_relocked: Boolean(meta.minor_relocked || state.minor_relocked || meta.age_status === 'minor_14_18'),
      pending_under_14_confirm: Boolean(meta.pending_under_14_confirm || state.pending_under_14_confirm),
      storage_frozen_under_14: state.storage_frozen_under_14,
      access_quarantined: state.access_quarantined,
      sensitive_derived_consent: state.sensitive_derived_consent,
      destination_sensitive_consents: state.destination_sensitive_consents,
      company_sync_enabled: state.company_sync_enabled,
      active_category_id: state.persona.active_chat_category_id,
      category_chosen: state.persona.category_chosen,
      honorific: state.persona.honorific,
      confirm_seq: state.persona.confirm_seq,
      card_checkpoint_id: state.persona.card_checkpoint_id,
      sycophancy_frozen: state.persona.sycophancy_frozen,
      locked: state.persona.locked,
      effective_by_domain: effectiveByDomain,
      weekly_drift: weeklyDrift,
      can_cancel_switch: canCancelSwitch,
      pre_switch: canCancelSwitch ? {
        switch_id: preSwitch.switch_id,
        previous_category_id: preSwitch.previous_category_id,
        expires_at: preSwitch.expires_at,
        confirm_seq: preSwitch.confirm_seq,
        wipe_epoch: preSwitch.wipe_epoch,
      } : null,
      universal_core: state.universal_core,
      domain_overlays: state.domain_overlays,
      forbidden_count: state.forbidden_lines.length,
      safe_boundaries: state.safe_boundaries,
      blocked_topics: Object.values(state.blocked_topics),
      quarantine: state.quarantine.filter(q => q.status === 'pending'),
      recent_receipts: state.recent_receipts.slice(-15).reverse(),
      card_copied_at: state.card_copied_at,
      next_explore: nextExplore,
      hosts,
      allowed_intents: [...core.allowedIntentsForCompartment(compartmentId)],
      packet_summary: Object.fromEntries(
        Object.entries(compiled.packets).map(([k, p]) => [k, { total_tokens: p.total_tokens, count: p.items.length }]),
      ),
      // 3단계 Pillar 1: 제안 · 초안 · 4단계 퍼널 · L4 강점(GA18: 금지선 · 차단 주제와 충돌하는 제안 · 초안은 활성 표시에서 제외)
      catalyst: (() => {
        const rawCat = state.catalyst && typeof state.catalyst === 'object' ? state.catalyst : core.createEmptyCatalystState();
        const blockedIds = new Set(
          (rawCat.proposals || []).filter(p => core.isProposalBlockedByForbid(p, state)).map(p => p.proposal_id),
        );
        if (!blockedIds.size) return rawCat;
        return {
          ...rawCat,
          proposals: (rawCat.proposals || []).filter(p => !blockedIds.has(p.proposal_id)),
          active_drafts: (rawCat.active_drafts || []).filter(d => !blockedIds.has(d.proposal_id)),
        };
      })(),
    };
  }

  // 클라우드 동기화가 켜져 있으면 촉매 사건도 '올릴 것 있음'으로 표시한다.
  // CA8: appendEventsLocked의 칸 잠금 안에서만 부른다(잠금을 다시 잡지 않고, 실패를 삼키지 않는다)
  async function markCatalystSyncDirtyLocked(who, compartmentId) {
    const sdoc = await readSync(who.subjectHash, compartmentId);
    if (sdoc?.enabled !== true) return;
    await updateSyncLocked(who.subjectHash, compartmentId, d => {
      if (d.enabled === true) {
        d.last_synced_memory_version = null;
        if (d.status === 'synced' || d.status === 'off') d.status = 'dirty';
      }
      return d;
    });
  }

  // GB7/CB2: 공통 쓰기 게이트 — pending_wipe / pending_under_14_confirm / storage_frozen_under_14 / access_quarantined 원천 차단!
  // GA1 · A3: onBeforeLedgerFail은 원장 교체(writeEvents)가 성공하기 전에 실패했을 때만 같은 칸 잠금 안에서 부른다
  // GA6: requireSameLogin(기본은 보호 상태 예외 경로가 아닌 일반 쓰기)이면 원장을 읽고 사건을 만든 뒤 디스크에 쓰기 직전에 계정을 다시 본다.
  //      그사이 계정이 바뀌었으면 앞 계정의 쓰기를 확정하지 않는다
  async function appendEventsLocked(core, who, compartmentId, buildEventsFn, { allowDuringGuard = false, persistOpts = {}, onBeforeLedgerFail = null, markSyncDirty = false, requireSameLogin = !allowDuringGuard } = {}) {
    return withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      // B2: 확정 파기가 도중에 멈춘 칸(wipe_in_progress)은 어떤 쓰기도 받지 않는다(표식이 지워져 파기가 반쯤 남지 않게)
      if (meta.wipe_in_progress) return { ok: false, code: 'WIPE_PENDING' };
      if (!allowDuringGuard) {
        if (meta.pending_wipe) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.pending_under_14_confirm || meta.storage_frozen_under_14 || meta.access_quarantined) {
          return { ok: false, code: 'UNDER_14_QUARANTINED' };
        }
      }
      let events;
      try {
        events = await readEvents(who.subjectHash, compartmentId);
      } catch (err) {
        if (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED') return { ok: false, code: err.code, pre_commit: true };
        throw err;
      }
      const curState = core.foldLedger(events, {
        subjectId: who.id,
        compartmentId,
        initialAgeStatus: meta.age_status || who.initialAgeStatus,
        trialTier: meta.trial_tier || 'T1',
        now: now(),
      });
      if (meta.pending_wipe) curState.pending_wipe = meta.pending_wipe;
      if (meta.pending_under_14_confirm) curState.pending_under_14_confirm = true;
      if (meta.storage_frozen_under_14) curState.storage_frozen_under_14 = true;
      if (meta.access_quarantined) curState.access_quarantined = true;

      let ledgerCommitted = false;
      const failBeforeCommit = async () => {
        if (ledgerCommitted || typeof onBeforeLedgerFail !== 'function') return;
        await onBeforeLedgerFail().catch(() => {});
      };
      // Pick r3 축 3: 암호화 · fsync · close를 기다리는 동안 계정이 바뀌어도 원장 rename 바로 앞에서 다시 보고 막는다.
      // 이 고유 오류 객체만 AUTH_CHANGED로 바꾸고(객체 동일성), 그 밖의 오류는 그대로 올린다
      const authAbort = requireSameLogin ? Object.assign(new Error('AUTH_CHANGED'), { code: 'AUTH_CHANGED' }) : null;
      try {
        const built = await buildEventsFn({ events, curState, meta });
        if (built?.error) { await failBeforeCommit(); return built.error; }
        // Pick wiring r2 GA3: CAS 검증(WIPE_EPOCH_STALE 등 커밋 전 거절 코드)을 먼저 마친 뒤에도 meta.json 읽기 실패가 남으면 원장 쓰기를 막는다
        if (meta?.[META_READ_FAILED]) { await failBeforeCommit(); return { ok: false, code: 'NOT_AVAILABLE' }; }
        const nextEvents = built.nextEvents || [...events, ...(built.append || [])];
        if (requireSameLogin && !sameLogin(who)) { await failBeforeCommit(); return { ok: false, code: 'AUTH_CHANGED' }; }
        const userCommitted = persistOpts?.onLedgerCommitted;
        const persisted = await persistDerivedState(core, who, compartmentId, nextEvents, meta, {
          ...persistOpts,
          ...(authAbort ? { beforeLedgerRename: () => { if (!sameLogin(who)) throw authAbort; } } : {}),
          onLedgerCommitted: () => {
            ledgerCommitted = true;
            if (typeof userCommitted === 'function') userCommitted();
          },
        });
        // CA8 · GA8: 촉매 변경은 같은 칸 잠금 안에서 동기화 상태를 '올릴 것 있음'으로 바꾸되,
        // 원장 저장이 이미 끝난 뒤 sync.json 일시 오류(EBUSY 등)가 성공 응답을 예외로 뒤집지 않게 한다
        if (markSyncDirty) {
          try { await markCatalystSyncDirtyLocked(who, compartmentId); } catch { /* memory_version 차이로 다음 조회에 자동 dirty 판정 */ }
        }
        return { ok: true, ...persisted, extra: built.extra || {} };
      } catch (err) {
        await failBeforeCommit();
        if (authAbort && err === authAbort) return { ok: false, code: 'AUTH_CHANGED' };
        // 원장 교체 전에 발생한 보호기 부재 · 복호화 실패는 커밋 전 거절로 표시한다(원장 커밋 뒤 실패는 runAuthorized가 pre_commit 없이 반환)
        if (!ledgerCommitted && (err?.code === 'SECURE_STORAGE_UNAVAILABLE' || err?.code === 'DECRYPT_FAILED')) {
          return { ok: false, code: err.code, pre_commit: true };
        }
        throw err;
      }
    }, { rootBoundary: storeDir });
  }

  return {
    resumePendingCompanyCascade, maybeAutoFinalizePendingWipe, maybeAutoFinalizeAllCompartments, finalizeWipeForHeldAccount,
    buildSnapshotFor, appendEventsLocked,
  };
}

module.exports = { createSnapshotStore };
