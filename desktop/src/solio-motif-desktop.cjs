'use strict';
// 솔리오 「내 모티프」 본체 호스트(desktop/src/main.cjs만 부른다).
// GPT + Claude 교차 검수(GB1 P0, GB3~GB14, CB1~CB2, CB6~CB9, GC13) 전량 반영.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const {
  atomicWriteFile,
  ensureDirSafe,
  readJsonSafe,
  sha256Hex,
  withFileLock,
} = require('./solio-motif-lock.cjs');
const binder = require('./solio-motif-binder.cjs');

let motifModulePromise = null;
function loadMotifCore() {
  if (!motifModulePromise) {
    const candidates = [
      path.resolve(__dirname, '..', '..', 'packages', 'motif', 'src', 'index.mjs'),
      path.resolve(__dirname, 'motif-core', 'index.mjs'),
    ];
    const corePath = candidates.find(p => fs.existsSync(p)) || candidates[0];
    motifModulePromise = import(pathToFileURL(corePath).href);
  }
  return motifModulePromise;
}

const VALID_COMPARTMENTS = new Set(['personal', 'company']);
const DEFAULT_WIPE_GRACE_MS = 30_000;

function subjectHashOf(userId) {
  return sha256Hex(`synk-motif-subject:${userId}`).slice(0, 32);
}

async function readLedgerEvents(ledgerPath) {
  try {
    const raw = await fsp.readFile(ledgerPath, 'utf8');
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* ignore malformed trailing line */ }
    }
    return out;
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeLedgerEvents(ledgerPath, events, rootBoundary) {
  const body = events.map(e => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '');
  await atomicWriteFile(ledgerPath, body, { mode: 0o600, rootBoundary });
}

async function unlinkIfExists(filePath) {
  try { await fsp.unlink(filePath); } catch (err) { if (err?.code !== 'ENOENT') throw err; }
}

function createDesktopSolioMotif({
  userData,
  getAuthState,
  onChanged = () => {},
  homeDir,
  appDataDir,
  platform = process.platform,
  nodeExecutable,
  packaged = false,
  serverScriptPath = path.join(__dirname, 'solio-motif-mcp-server.cjs'),
  wipeGraceMs = DEFAULT_WIPE_GRACE_MS,
  now = () => new Date().toISOString(),
  classifier = null,
} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('Invalid motif host options: getAuthState required');
  if (!userData || typeof userData !== 'string') throw new TypeError('Invalid motif host options: userData required');

  const storeDir = path.join(path.resolve(userData), 'motif');
  const globalLockPath = path.join(storeDir, '.global.lock');
  const tokensPath = path.join(storeDir, 'tokens.json');
  const activeSessionPath = path.join(storeDir, 'active-session.json');
  const envOpts = { ...(homeDir ? { homeDir } : {}), ...(appDataDir ? { appDataDir } : {}), platform };

  let activeCompartment = 'personal';
  let sessionSyncChain = Promise.resolve();
  let sessionSyncDirty = false;
  let retrySessionTimer = null;
  const wipeTimers = new Map();
  const hostBindQueues = new Map(); // GB4: 호스트별 연결/재발급/해제 직렬화 큐

  function enqueueHostOp(hostId, fn) {
    const prev = hostBindQueues.get(hostId) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    hostBindQueues.set(hostId, next);
    next.finally(() => { if (hostBindQueues.get(hostId) === next) hostBindQueues.delete(hostId); });
    return next;
  }

  function login() {
    const auth = getAuthState();
    const account = auth?.signedIn === true ? auth.account : null;
    if (typeof account?.synk_user_id !== 'string' || !account.synk_user_id) return null;
    // GB6/CB11: 연령 검증 메타(is_adult_verified === true)가 명시된 경우에만 Day 1 'adult', 미명시는 'unknown'
    const initialAgeStatus = account.is_minor === true
      ? 'minor_14_18'
      : (account.is_adult_verified === true ? 'adult' : 'unknown');
    return {
      id: account.synk_user_id,
      subjectHash: subjectHashOf(account.synk_user_id),
      generation: auth.sessionGeneration,
      initialAgeStatus,
    };
  }

  function sameLogin(held) {
    const cur = login();
    return !!cur && cur.id === held.id && cur.generation === held.generation;
  }

  function cDirOf(subjectHash, compartmentId) {
    return path.join(storeDir, subjectHash, compartmentId);
  }

  function cLockOf(subjectHash, compartmentId) {
    return path.join(cDirOf(subjectHash, compartmentId), '.motif.lock');
  }

  // GB4/CB9: active-session.json 쓰기 실패를 조용히 삼키지 않고 지수 백오프 3회 재시도 + dirty 재예약!
  async function writeActiveSessionWithRetry(who) {
    const payload = {
      active_subject_hash: who ? who.subjectHash : null,
      session_generation: who ? (who.generation ?? 0) : 0,
      updated_at: now(),
    };
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await withFileLock(globalLockPath, async () => {
          await atomicWriteFile(activeSessionPath, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
        }, { rootBoundary: storeDir });
        sessionSyncDirty = false;
        return true;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await delay(40 * (attempt + 1));
      }
    }
    sessionSyncDirty = true;
    if (!retrySessionTimer) {
      retrySessionTimer = setTimeout(() => {
        retrySessionTimer = null;
        if (sessionSyncDirty) writeActiveSession(login());
      }, 1500);
      if (typeof retrySessionTimer.unref === 'function') retrySessionTimer.unref();
    }
    if (lastErr) return false;
    return false;
  }

  function writeActiveSession(who) {
    sessionSyncChain = sessionSyncChain.then(() => writeActiveSessionWithRetry(who));
    return sessionSyncChain;
  }

  function clearWipeTimers() {
    for (const t of wipeTimers.values()) clearTimeout(t);
    wipeTimers.clear();
  }

  function accountChanged() {
    // CB1/GB7: 이미 예약된 타 계정(heldWho)의 통째 삭제 타이머는 지우지 않고 자기 subjectHash만 안전 파기하도록 유지!
    activeCompartment = 'personal';
    const who = login();
    writeActiveSession(who);
  }

  // B4: 생성 직후 현재 로그인 상태를 active-session.json에 동기화하고, 이전 세션의 만료 유예 삭제도 자동 정리(GB7)
  writeActiveSession(login());
  async function scanExpiredWipesOnBoot() {
    try {
      const entries = await fsp.readdir(storeDir, { withFileTypes: true }).catch(() => []);
      const core = await loadMotifCore();
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
        const subjectHash = ent.name;
        const stubWho = { id: subjectHash, subjectHash, initialAgeStatus: 'unknown', generation: -1 };
        await maybeAutoFinalizeAllCompartments(core, stubWho);
      }
    } catch { /* ignore best-effort boot sweep */ }
  }
  const bootSweepTimer = setTimeout(() => { void scanExpiredWipesOnBoot(); }, 20);
  if (typeof bootSweepTimer.unref === 'function') bootSweepTimer.unref();

  async function flushSession() {
    await sessionSyncChain;
  }

  async function ensureActiveSessionSynced(who) {
    await writeActiveSession(who);
  }

  async function readMeta(subjectHash, compartmentId, initialAgeStatus = 'unknown') {
    const metaPath = path.join(cDirOf(subjectHash, compartmentId), 'meta.json');
    const existing = await readJsonSafe(metaPath, null);
    if (existing && typeof existing === 'object') return existing;
    return {
      wipe_epoch: 0,
      memory_version: 0,
      pending_wipe: null,
      age_status: initialAgeStatus,
      storage_frozen_under_14: false,
      access_quarantined: false,
      pending_under_14_confirm: false,
      sensitive_derived_consent: false,
      destination_sensitive_consents: {},
      trial_tier: 'T1',
      tombstones: [],
      last_delivery_by_host: {},
    };
  }

  async function persistDerivedState(core, who, compartmentId, events, existingMeta) {
    const dir = cDirOf(who.subjectHash, compartmentId);
    await ensureDirSafe(dir, storeDir);
    const ts = now();
    const state = core.foldLedger(events, {
      subjectId: who.id,
      compartmentId,
      initialAgeStatus: existingMeta?.age_status || who.initialAgeStatus,
      trialTier: existingMeta?.trial_tier || 'T1',
      now: ts,
    });
    const compiled = core.compileMicroPackets(state, {
      now: ts,
      trialTier: state.trial_tier,
      allowSensitiveRaw30m: false,
    });

    const nextMeta = {
      ...existingMeta,
      wipe_epoch: state.wipe_epoch,
      memory_version: state.memory_version,
      pending_wipe: state.pending_wipe,
      age_status: state.age_status,
      storage_frozen_under_14: state.storage_frozen_under_14,
      access_quarantined: state.access_quarantined,
      pending_under_14_confirm: state.pending_under_14_confirm,
      sensitive_derived_consent: state.sensitive_derived_consent,
      destination_sensitive_consents: state.destination_sensitive_consents,
      trial_tier: state.trial_tier,
      tombstones: state.tombstones,
      last_delivery_by_host: existingMeta?.last_delivery_by_host || {},
    };

    await writeLedgerEvents(path.join(dir, 'ledger.jsonl'), events, storeDir);
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    await atomicWriteFile(path.join(dir, 'state.json'), JSON.stringify(state, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    await atomicWriteFile(path.join(dir, 'packets.json'), JSON.stringify(compiled, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });

    return { state, compiled, meta: nextMeta };
  }

  // GB13/GB14: strict 읽기로 I/O 오류 덮어쓰기 차단 + 활성(미폐기) 토큰은 200개 상한 정리에서 영구 보호!
  function pruneTokensSafely(tokens) {
    const active = [];
    const revoked = [];
    for (const t of tokens || []) {
      if (!t) continue;
      if (t.revoked_at) revoked.push(t);
      else active.push(t);
    }
    return [...revoked.slice(-200), ...active];
  }

  async function revokeTokens(filterFn) {
    await withFileLock(globalLockPath, async () => {
      const doc = (await readJsonSafe(tokensPath, { tokens: [] }, { strict: true })) || { tokens: [] };
      const ts = now();
      let changed = false;
      for (const t of doc.tokens) {
        if (!t || t.revoked_at) continue;
        if (filterFn(t)) {
          t.revoked_at = ts;
          changed = true;
        }
      }
      if (changed) {
        doc.tokens = pruneTokensSafely(doc.tokens);
        await atomicWriteFile(tokensPath, JSON.stringify(doc, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
      }
    }, { rootBoundary: storeDir });
  }

  // GB12/CB6: 새 토큰을 추가할 때 기존 토큰을 먼저 폐기하지 않는다(바인더 쓰기 성공 뒤에만 이전 토큰 폐기!).
  async function stageHostToken(who, compartmentId, hostId, wipeEpoch) {
    const rawToken = `smtf_${randomBytes(24).toString('hex')}`;
    const tokenId = `tok-${randomUUID().slice(0, 12)}`;
    const tokenHash = sha256Hex(rawToken);
    const ts = now();

    await withFileLock(globalLockPath, async () => {
      const doc = (await readJsonSafe(tokensPath, { tokens: [] }, { strict: true })) || { tokens: [] };
      doc.tokens.push({
        token_id: tokenId,
        token_sha256: tokenHash,
        subject_id: who.id,
        subject_hash: who.subjectHash,
        compartment_id: compartmentId,
        host_id: hostId,
        wipe_epoch: Number(wipeEpoch) || 0,
        created_at: ts,
        revoked_at: null,
      });
      doc.tokens = pruneTokensSafely(doc.tokens);
      await atomicWriteFile(tokensPath, JSON.stringify(doc, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    }, { rootBoundary: storeDir });

    return { rawToken, tokenId };
  }

  // CB1/GB8: requirePending=true일 때는 pending_wipe가 실제 존재할 때만 물리 파기!
  async function finalizeWipeLocked(core, who, compartmentId, { requirePending = true, forceBumpEpoch = false, storageFrozenUnder14 = null } = {}) {
    const dir = cDirOf(who.subjectHash, compartmentId);
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
    if (requirePending && !meta.pending_wipe) {
      return { ok: false, code: 'NO_PENDING_WIPE' };
    }
    const baseEpoch = Number(meta.wipe_epoch || 0);
    const targetEpoch = forceBumpEpoch
      ? baseEpoch + 1
      : Math.max(baseEpoch, Number(meta.pending_wipe?.target_wipe_epoch || baseEpoch));
    const wipedAt = now();
    const frozen = storageFrozenUnder14 !== null ? !!storageFrozenUnder14 : !!meta.storage_frozen_under_14;
    const wipedEvents = core.purgeForWipe({
      subjectId: who.id,
      compartmentId,
      wipeEpoch: targetEpoch,
      wipedAt,
      storageFrozenUnder14: frozen,
    });

    await writeLedgerEvents(path.join(dir, 'ledger.jsonl'), wipedEvents, storeDir);
    await unlinkIfExists(path.join(dir, 'state.json'));
    await unlinkIfExists(path.join(dir, 'packets.json'));
    await unlinkIfExists(path.join(dir, 'rate-limits.json'));

    const nextMeta = {
      ...meta,
      wipe_epoch: targetEpoch,
      memory_version: 0,
      pending_wipe: null,
      storage_frozen_under_14: frozen,
      access_quarantined: frozen ? true : !!meta.access_quarantined,
      pending_under_14_confirm: frozen ? false : !!meta.pending_under_14_confirm,
      tombstones: [],
      last_delivery_by_host: {},
    };
    await atomicWriteFile(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2) + '\n', { mode: 0o600, rootBoundary: storeDir });
    await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId);
    return { ok: true, meta: nextMeta, events: wipedEvents };
  }

  // GB3: 항상 personal -> company 고정 중첩 락 안에서 최신 personal 원장을 직접 읽어 동기화(삭제된 본문 부활 0건!)
  async function syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds = [], wipeAllPersonal = false } = {}) {
    await withFileLock(cLockOf(who.subjectHash, 'personal'), async () => {
      const pDir = cDirOf(who.subjectHash, 'personal');
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      const pEvents = await readLedgerEvents(path.join(pDir, 'ledger.jsonl'));
      const freshPersonal = core.foldLedger(pEvents, {
        subjectId: who.id,
        compartmentId: 'personal',
        initialAgeStatus: pMeta.age_status || who.initialAgeStatus,
        trialTier: pMeta.trial_tier || 'T1',
        now: now(),
      });
      if (pMeta.pending_wipe) freshPersonal.pending_wipe = pMeta.pending_wipe;
      if (pMeta.storage_frozen_under_14) freshPersonal.storage_frozen_under_14 = true;

      await withFileLock(cLockOf(who.subjectHash, 'company'), async () => {
        const cDir = cDirOf(who.subjectHash, 'company');
        const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
        // GB10: 회사 칸이 삭제 유예 중이거나 연령 보호 격리 상태이면 개인 연동 쓰기를 건너뛴다!
        if (cMeta.pending_wipe || cMeta.access_quarantined || cMeta.storage_frozen_under_14 || cMeta.pending_under_14_confirm) {
          return;
        }
        let cEvents = await readLedgerEvents(path.join(cDir, 'ledger.jsonl'));

        if (wipeAllPersonal || deletedPersonalEventIds.length) {
          cEvents = core.cascadePersonalDeletionToCompany(cEvents, { deletedPersonalEventIds, wipeAllPersonal }).events;
        }
        // 기존 개인 미러 사본을 비우고 최신 personal 상태 기준으로 재계산
        cEvents = core.cascadePersonalDeletionToCompany(cEvents, { wipeAllPersonal: true }).events;
        if (!wipeAllPersonal && freshPersonal.company_sync_enabled && !freshPersonal.pending_wipe && !freshPersonal.storage_frozen_under_14) {
          const mirrors = core.extractCompanySyncEvents(freshPersonal, {
            now: now(),
            idGen: slot => `sync-${slot}-${randomUUID().slice(0, 8)}`,
          });
          cEvents.push(...mirrors);
        }
        await persistDerivedState(core, who, 'company', cEvents, cMeta);
      }, { rootBoundary: storeDir });
    }, { rootBoundary: storeDir });
  }

  // GB9: 개인·회사 양 칸 모두 만료된 pending_wipe가 있으면 빠짐없이 자동 물리 파기!
  async function maybeAutoFinalizePendingWipe(core, who, compartmentId) {
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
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
      await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true });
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
      await syncCompanyFromPersonalLocked(core, heldWho, { wipeAllPersonal: true });
    }
    if (res.ok && sameLogin(heldWho)) {
      try { onChanged(); } catch { /* ignore */ }
    }
    return res;
  }

  async function buildSnapshotFor(core, who, compartmentId) {
    await maybeAutoFinalizeAllCompartments(core, who);
    const dir = cDirOf(who.subjectHash, compartmentId);
    const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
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
    });

    // GB9: 통째 삭제 유예 중이거나 만 14세 미만 격리 상태에서는 원장 본문(ledger.jsonl)을 아예 읽지 않고 보호 스냅샷만 반환!
    if (meta.pending_wipe || meta.access_quarantined || meta.storage_frozen_under_14) {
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
        pending_wipe: meta.pending_wipe || null,
        age_status: meta.age_status || who.initialAgeStatus,
        minor_relocked: meta.age_status === 'minor_14_18',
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
      };
    }

    const events = await readLedgerEvents(path.join(dir, 'ledger.jsonl'));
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
      pending_wipe: state.pending_wipe,
      age_status: state.age_status,
      minor_relocked: state.minor_relocked,
      pending_under_14_confirm: state.pending_under_14_confirm,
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
    };
  }

  async function runAuthorized(fn, { compartmentId = null, mutate = false } = {}) {
    const who = login();
    if (!who) {
      // B4: 비로그인 호출 시에도 active-session.json이 이전 계정 해시를 남기지 않도록 null로 동기화!
      await ensureActiveSessionSynced(null);
      return { ok: false, code: 'SIGNED_OUT' };
    }
    await ensureActiveSessionSynced(who);
    const core = await loadMotifCore();
    const targetComp = compartmentId && VALID_COMPARTMENTS.has(compartmentId) ? compartmentId : activeCompartment;
    const result = await fn({ core, who, compartmentId: targetComp });
    if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
    if (mutate && result?.ok !== false) {
      try { onChanged(); } catch { /* ignore */ }
    }
    return result;
  }

  // GB7/CB2: 공통 쓰기 게이트 — pending_wipe / pending_under_14_confirm / storage_frozen_under_14 / access_quarantined 원천 차단!
  async function appendEventsLocked(core, who, compartmentId, buildEventsFn, { allowDuringGuard = false } = {}) {
    return withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      const dir = cDirOf(who.subjectHash, compartmentId);
      const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (!allowDuringGuard) {
        if (meta.pending_wipe) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.pending_under_14_confirm || meta.storage_frozen_under_14 || meta.access_quarantined) {
          return { ok: false, code: 'UNDER_14_QUARANTINED' };
        }
      }
      const events = await readLedgerEvents(path.join(dir, 'ledger.jsonl'));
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

      const built = await buildEventsFn({ events, curState, meta });
      if (built?.error) return built.error;
      const nextEvents = built.nextEvents || [...events, ...(built.append || [])];
      const persisted = await persistDerivedState(core, who, compartmentId, nextEvents, meta);
      return { ok: true, ...persisted, extra: built.extra || {} };
    }, { rootBoundary: storeDir });
  }

  // ── 공개 서비스 API ──────────────────────────────────────────────────────────
  async function snapshot(input = {}) {
    const comp = input?.compartmentId && VALID_COMPARTMENTS.has(input.compartmentId) ? input.compartmentId : activeCompartment;
    return runAuthorized(({ core, who }) => buildSnapshotFor(core, who, comp), { compartmentId: comp });
  }

  async function setCompartment(input = {}) {
    const comp = input?.compartmentId;
    if (!VALID_COMPARTMENTS.has(comp)) return { ok: false, code: 'VALUE' };
    return runAuthorized(({ core, who }) => {
      activeCompartment = comp;
      return buildSnapshotFor(core, who, comp);
    }, { compartmentId: comp, mutate: true });
  }

  async function selectCategory(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const catId = input?.categoryId;
      if (!core.allowedCategoriesForCompartment(compartmentId).includes(catId)) {
        return { ok: false, code: 'CATEGORY_NOT_ALLOWED' };
      }
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: catId }
          : { next_category_id: catId, mode: input?.mode === 'B' ? 'B' : 'A' };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind,
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload,
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function applyDirectText(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const rawText = typeof input?.text === 'string' ? input.text : '';
      const ageSignal = core.detectAgeSignal(rawText);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        // B1: 14~18세 미성년 단서 감지 시 minor_relocked를 기록하되, 허용된 학습·루틴 등 카테고리 매핑은 이어서 정상 적용!
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'direct_text_minor_signal' },
            }));
          }
        }
        const mapped = core.mapDirectCategoryInput({
          rawText,
          compartmentId,
          ageStatus: effectiveAge,
        });
        if (!mapped.ok) {
          if (append.length) {
            return { append, extra: { mapped: null, blockedError: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } } };
          }
          return { error: { ok: false, code: mapped.code || 'BLOCKED', message: mapped.message, safeAlternative: mapped.safeAlternative || null } };
        }
        const kind = curState.persona.category_chosen ? 'category_switched' : 'category_selected';
        const payload = kind === 'category_selected'
          ? { category_id: mapped.base_category_id, seed_override: mapped.seed_override }
          : { next_category_id: mapped.base_category_id, mode: input?.mode === 'B' ? 'B' : 'A', seed_override: mapped.seed_override };
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind,
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload,
        }));
        return { append, extra: { mapped } };
      });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return { ...snap, direct_result: res.extra?.mapped || null, age_confirm_prompt: res.extra?.ageConfirmPrompt || null };
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function cancelCategorySwitch(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.cancelCategorySwitch(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          switchId: input?.switchId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'category_switch_cancelled',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              switch_id: input?.switchId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function declareCore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.CORE_SLOT_META[slotKey] || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        // GB11/B2: 1층 공통 필수 입력도 실제 연령 상태 기반 안전 게이트 + 연령 단서 감지기 전량 통과 필수!
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'core_declared_minor_signal' },
            }));
          }
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk && slotKey !== 'forbid_list') {
          return { error: { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice } };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
        } else {
          // GB10: 건강 원사실 자동 sensitive_raw 격리!
          const sensTag = (slotKey === 'forbid_list' || isHealthRaw)
            ? 'sensitive_raw'
            : (compartmentId === 'company' ? 'work_strength' : 'daily_taste');
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'core_declared',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: sensTag,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              slot_key: slotKey,
              value,
              explicit_user_request: slotKey === 'honorific' && value === 'casual',
            },
          }));
        }
        return { append };
      });
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state.company_sync_enabled && core.COMPANY_SYNC_WHITELIST.includes(slotKey)) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function upsertOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      const value = typeof input?.value === 'string' ? input.value.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey || slotKey.length > 60 || !value || value.length > 240) {
        return { ok: false, code: 'VALUE' };
      }
      if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(gd)) {
        return { ok: false, code: 'COMPARTMENT_FORBIDDEN' };
      }
      // GB10/GB11/B2: 건강 원사실 자동 sensitive_raw 격리 + 1길 안전 게이트 + 연령 단서 감지 전량 통과!
      const isHealthRaw = core.HEALTH_SENSITIVE_RAW_RE.test(value);
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const ageSignal = core.detectAgeSignal(value);
        if (ageSignal.detected && ageSignal.signal === 'under_14_candidate') {
          return {
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_pending',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: {},
            })],
            extra: { ageConfirmPrompt: ageSignal.confirmPrompt },
          };
        }
        const append = [];
        let effectiveAge = curState.age_status;
        if (ageSignal.detected && ageSignal.signal === 'minor_14_18') {
          effectiveAge = 'minor_14_18';
          if (!curState.minor_relocked) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'minor_relocked',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { reason: 'overlay_minor_signal' },
            }));
          }
        }
        if (gd === 'relation_values' && (effectiveAge !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
          if (append.length) return { append, extra: { blockedError: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } } };
          return { error: { ok: false, code: 'CONSENT_REQUIRED', message: '관계와 가치관 항목은 성인 확인과 동의가 필요합니다.' } };
        }
        const gate = core.runDeterministicGate({ text: value, channel: 'in_app', ageStatus: effectiveAge });
        if (gate.blocked_high_risk) {
          return { error: { ok: false, code: 'HIGH_RISK_BLOCKED', message: gate.safety_notice } };
        }
        if (gate.extracted_safe_boundary) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'safe_boundary_added',
            subject_id: who.id,
            compartment_id: compartmentId,
            sensitivity_tag: 'daily_taste',
            wipe_epoch: curState.wipe_epoch,
            payload: gate.extracted_safe_boundary,
          }));
          return { append };
        }
        const bucket = curState.domain_overlays?.[gd] || {};
        if (!Object.prototype.hasOwnProperty.call(bucket, slotKey) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
          return { error: { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' } };
        }
        const sensTag = isHealthRaw
          ? 'sensitive_raw'
          : (gd === 'relation_values' ? 'sensitive_derived' : (compartmentId === 'company' ? 'work_strength' : 'daily_taste'));
        append.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_upserted',
          subject_id: who.id,
          compartment_id: compartmentId,
          sensitivity_tag: sensTag,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey, value },
        }));
        return { append };
      });
      if (!res.ok) return res;
      if (res.extra?.blockedError) return res.extra.blockedError;
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return res.extra?.ageConfirmPrompt ? { ...snap, age_confirm_prompt: res.extra.ageConfirmPrompt } : snap;
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function deleteOverlay(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const gd = input?.guideDomain;
      const slotKey = typeof input?.slotKey === 'string' ? input.slotKey.trim() : '';
      if (!core.GUIDE_DOMAINS.includes(gd) || !slotKey) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'overlay_deleted',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { guide_domain: gd, slot_key: slotKey },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function updatePersonaAxis(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const scope = input?.scope || 'global';
      const axis = input?.axis;
      const locked = input?.locked !== false;
      const hasValue = input?.value !== undefined && input?.value !== null;
      const value = hasValue ? Number(input.value) : null;
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      if (scope !== 'global' && !core.PERSONA_DOMAINS.includes(scope)) return { ok: false, code: 'VALUE' };
      if ((locked || hasValue) && (!Number.isFinite(value) || value < 0 || value > 1)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_locked',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          // GB12: locked:false + value 지정 시 비잠금 슬라이더 조절값도 그대로 전달해 즉시 P_long에 반영!
          payload: { scope, axis, value: hasValue ? value : null, locked },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function feedbackTone(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const axis = input?.axis;
      const direction = input?.direction === 'down' ? 'down' : 'up';
      const scope = input?.scope || 'global';
      if (!core.PERSONA_AXES.includes(axis)) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'persona_feedback',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { axis, direction, scope },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function setHonorific(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const mode = input?.mode === 'casual' ? 'casual' : 'polite';
      const explicitUserRequest = input?.explicitUserRequest === true;
      if (mode === 'casual' && !explicitUserRequest) return { ok: false, code: 'EXPLICIT_REQUEST_REQUIRED' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'honorific_set',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { mode, explicit_user_request: explicitUserRequest },
        })],
      }));
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function confirmWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.confirmWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_confirmed',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function rollbackWeeklyCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const test = core.rollbackWeeklyCard(curState.persona, {
          subjectId: who.id,
          compartmentId,
          wipeEpoch: Number(input?.wipeEpoch),
          confirmSeq: Number(input?.confirmSeq),
          cardCheckpointId: input?.cardCheckpointId,
          now: now(),
        });
        if (!test.ok) return { error: { ok: false, code: test.code, message: test.message } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'weekly_rolled_back',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: Number(input?.wipeEpoch),
              confirm_seq: Number(input?.confirmSeq),
              card_checkpoint_id: input?.cardCheckpointId,
            },
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function answerExplore(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const q = core.QUESTION_BANK.find(item => item.id === input?.questionId);
      if (!q) return { ok: false, code: 'VALUE' };
      const framingKey = core.ALL_CATEGORY_IDS.includes(input?.framingKey) ? input.framingKey : 'neutral_default';
      const framing = q.framing_map[framingKey] || q.framing_map.neutral_default;
      const action = input?.action;

      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const ts = now();
        const append = [];
        if (input?.predictedOption) {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_predicted',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, predicted_option: input.predictedOption },
          }));
        }
        if (action === 'block') {
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_blocked',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, reason: 'user_strong_reject' },
          }));
        } else if (action === 'skip') {
          const until = new Date((Date.parse(ts) || Date.now()) + 14 * 86400 * 1000).toISOString();
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'topic_cooldown',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { topic_path: framing.topic_path, until, reason: 'light_skip' },
          }));
        } else if (action === 'optionA' || action === 'optionB') {
          const picked = action === 'optionA' ? framing.optionA : framing.optionB;
          append.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'explore_answered',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { question_id: q.id, framing_key: framingKey, choice: picked.id },
          }));
          if (q.layer === 'universal_core' && q.core_slot_key) {
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'core_declared',
              subject_id: who.id,
              compartment_id: compartmentId,
              wipe_epoch: curState.wipe_epoch,
              payload: { slot_key: q.core_slot_key, value: picked.value, source: 'explore_choice' },
            }));
          } else if (q.guide_domain && q.overlay_slot_key) {
            // CB8: 회사 칸 개인 도메인 금지 및 relation_values 성인·민감 동의 검사!
            if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(q.guide_domain)) {
              return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
            }
            if (q.guide_domain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
              return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
            }
            append.push(core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts,
              kind: 'overlay_upserted',
              subject_id: who.id,
              compartment_id: compartmentId,
              sensitivity_tag: q.sensitivity_tag,
              wipe_epoch: curState.wipe_epoch,
              payload: { guide_domain: q.guide_domain, slot_key: q.overlay_slot_key, value: picked.value, topic_path: framing.topic_path },
            }));
          }
        } else {
          return { error: { ok: false, code: 'VALUE' } };
        }
        return { append };
      });
      if (!res.ok) return res;
      // B5: 탐색 질문이 개인 칸의 1층 공통 필수 5종을 갱신했으면 회사 칸 연동에도 즉시 반영!
      if (
        compartmentId === 'personal' &&
        res.state.company_sync_enabled &&
        q.layer === 'universal_core' &&
        q.core_slot_key &&
        core.COMPANY_SYNC_WHITELIST.includes(q.core_slot_key)
      ) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function resolveQuarantine(input = {}, approve = true) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const proposalId = typeof input?.proposalId === 'string' ? input.proposalId.trim() : '';
      if (!proposalId) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        const pending = curState.quarantine.find(q => q.id === proposalId && q.status === 'pending');
        if (!pending) return { error: { ok: false, code: 'VALUE' } };
        // GC13/CB8/D2: 회사 칸 개인 도메인 금지 + 성인·민감 동의 확인 + 도메인 6슬롯 상한 검사!
        if (approve && input?.guideDomain && core.GUIDE_DOMAINS.includes(input.guideDomain)) {
          if (compartmentId === 'company' && ['routine_life', 'daily_taste', 'relation_values'].includes(input.guideDomain)) {
            return { error: { ok: false, code: 'COMPARTMENT_FORBIDDEN' } };
          }
          if (input.guideDomain === 'relation_values' && (curState.age_status !== 'adult' || curState.minor_relocked || !curState.sensitive_derived_consent)) {
            return { error: { ok: false, code: 'CONSENT_REQUIRED' } };
          }
          const bucket = curState.domain_overlays?.[input.guideDomain] || {};
          if (!Object.prototype.hasOwnProperty.call(bucket, pending.slot_key) && Object.keys(bucket).length >= core.MAX_OVERLAY_SLOTS_PER_DOMAIN) {
            return { error: { ok: false, code: 'OVERLAY_LIMIT_REACHED', message: '도메인별 맞춤 항목은 최대 6개까지 저장할 수 있습니다.' } };
          }
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: approve ? 'quarantine_approved' : 'quarantine_rejected',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { proposal_id: proposalId, ...(input?.guideDomain ? { guide_domain: input.guideDomain } : {}) },
          })],
        };
      });
      if (!res.ok) return res;
      if (approve && compartmentId === 'personal' && res.state.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function deleteEvent(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const eventId = typeof input?.eventId === 'string' ? input.eventId.trim() : '';
      if (!eventId) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ events, curState }) => {
        const stripped = core.stripDeletedPayloads(events, [eventId]);
        stripped.push(core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'event_deleted',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { target_event_id: eventId },
        }));
        return { nextEvents: stripped };
      });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        await syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds: [eventId] });
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function unblockTopic(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const topicPath = typeof input?.topicPath === 'string' ? input.topicPath.trim() : '';
      if (!topicPath || topicPath.length > 120) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'topic_unblocked',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: { topic_path: topicPath },
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function updateConsent(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const payload = {};
      if (typeof input?.sensitiveDerivedConsent === 'boolean') payload.sensitive_derived_consent = input.sensitiveDerivedConsent;
      if (typeof input?.destinationId === 'string' && typeof input?.destinationConsented === 'boolean') {
        payload.destination_id = input.destinationId;
        payload.destination_consented = input.destinationConsented;
      }
      if (core.AGE_STATUSES.includes(input?.ageStatus)) payload.age_status = input.ageStatus;
      if (!Object.keys(payload).length) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        // CB7: 사후 미성년 재잠금(minor_relocked) 상태에서는 일반 동의 토글로 성인 자가 승격 불가!
        if (payload.age_status === 'adult' && curState.minor_relocked) {
          return { error: { ok: false, code: 'ADULT_VERIFICATION_REQUIRED', message: '미성년 보호 재잠금 상태는 본인 인증 소명 전까지 성인으로 변경할 수 없습니다.' } };
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'consent_updated',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload,
          })],
        };
      });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // GB6/GB8: 실제 pending_under_14_confirm 대기 상태일 때만 실행 + purge===true 시 양 칸 모두 물리 파기!
  async function confirmUnder14(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
      if (!pMeta.pending_under_14_confirm && !cMeta.pending_under_14_confirm) {
        return { ok: false, code: 'NO_PENDING_CONFIRM', message: '진행 중인 연령 보호 확인 요청이 없습니다.' };
      }
      const purge = input?.purge === true;
      for (const comp of ['personal', 'company']) {
        if (purge) {
          await withFileLock(cLockOf(who.subjectHash, comp), async () => {
            await finalizeWipeLocked(core, who, comp, { requirePending: false, forceBumpEpoch: true, storageFrozenUnder14: true });
          }, { rootBoundary: storeDir });
        } else {
          await appendEventsLocked(core, who, comp, ({ curState }) => ({
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_confirmed',
              subject_id: who.id,
              compartment_id: comp,
              wipe_epoch: curState.wipe_epoch,
              payload: { purge: false },
            })],
          }), { allowDuringGuard: true });
          await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === comp);
        }
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function dismissUnder14(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'under_14_dismissed',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: {},
        })],
      }), { allowDuringGuard: true });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // GB1(P0) / CB7(P2): 생성자 wipeGraceMs만 사용(외부 graceMs 무시) + 타이머 등록 전 sameLogin 재확인 + heldWho 고정 콜백!
  async function requestWipe(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const ts = now();
      const grace = Math.max(0, Number(wipeGraceMs) || 0);
      const finalizeAt = new Date((Date.parse(ts) || Date.now()) + grace).toISOString();

      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (curState.pending_wipe) return { error: { ok: false, code: 'WIPE_PENDING' } };
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts,
            kind: 'wipe_requested',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch + 1,
            payload: { target_wipe_epoch: curState.wipe_epoch + 1, finalize_at: finalizeAt },
          })],
        };
      }, { allowDuringGuard: true });
      if (!res.ok) return res;

      await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === compartmentId);
      // B3: 개인 칸 통째 삭제 유예 진입 즉시 회사 칸 연동 사본도 비워 30초 유예 중 회사 칸 발신을 원천 차단!
      if (compartmentId === 'personal') {
        await syncCompanyFromPersonalLocked(core, who);
      }

      // GB1(P0) + CB1/GB7: 타이머는 발급 당시 heldWho에 고정해 등록하며, 로그아웃/전환 뒤에도 heldWho 본인 칸만 안전 파기한다
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) clearTimeout(wipeTimers.get(timerKey));
      if (grace > 0) {
        const heldWho = { ...who };
        const t = setTimeout(() => {
          wipeTimers.delete(timerKey);
          void finalizeWipeForHeldAccount(heldWho, compartmentId).catch(() => {});
        }, grace + 50);
        if (typeof t.unref === 'function') t.unref();
        wipeTimers.set(timerKey, t);
      }

      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function cancelWipe(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) { clearTimeout(wipeTimers.get(timerKey)); wipeTimers.delete(timerKey); }
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => {
        if (!curState.pending_wipe) return { error: { ok: false, code: 'NO_PENDING_WIPE' } };
        const finMs = Date.parse(curState.pending_wipe.finalize_at);
        if (Number.isFinite(finMs) && (Date.parse(now()) || Date.now()) >= finMs) {
          return { error: { ok: false, code: 'GRACE_EXPIRED' } };
        }
        return {
          append: [core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'wipe_cancelled',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: {},
          })],
        };
      }, { allowDuringGuard: true });
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state?.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // CB1: pending_wipe가 실제 있을 때만 물리 파기!
  async function finalizeWipe(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) { clearTimeout(wipeTimers.get(timerKey)); wipeTimers.delete(timerKey); }
      const res = await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        return finalizeWipeLocked(core, who, compartmentId, { requirePending: true });
      }, { rootBoundary: storeDir });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true });
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  async function setCompanySync(input = {}) {
    const enabled = input?.enabled === true;
    return runAuthorized(async ({ core, who }) => {
      const res = await appendEventsLocked(core, who, 'personal', ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'company_sync_toggled',
          subject_id: who.id,
          compartment_id: 'personal',
          wipe_epoch: curState.wipe_epoch,
          payload: { enabled },
        })],
      }));
      if (!res.ok) return res;
      await syncCompanyFromPersonalLocked(core, who);
      return buildSnapshotFor(core, who, activeCompartment);
    }, { compartmentId: 'personal', mutate: true });
  }

  async function previewBrief(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const intentEnum = input?.intentEnum;
      const taskSummary = typeof input?.taskSummary === 'string' ? input.taskSummary.slice(0, 600) : '';
      const destinationId = typeof input?.destinationId === 'string' ? input.destinationId : 'card_copy';
      if (!core.PACKET_INTENTS.includes(intentEnum)) return { ok: false, code: 'INVALID_INTENT' };

      await maybeAutoFinalizeAllCompartments(core, who);
      const dir = cDirOf(who.subjectHash, compartmentId);
      const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      const events = await readLedgerEvents(path.join(dir, 'ledger.jsonl'));
      const ts = now();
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
      const compiledPackets = await readJsonSafe(path.join(dir, 'packets.json'), null);

      const brief = await core.egressBrief({
        state,
        compiledPackets,
        intentEnum,
        taskSummary,
        channel: 'mcp',
        destinationId,
        trialTier: state.trial_tier,
        allowSensitiveRaw30m: false,
        classifier,
        now: ts,
      });
      return { ok: true, brief, card_text: core.formatBriefCard(brief) };
    }, { compartmentId: input?.compartmentId });
  }

  // GB12/CB6/GB4: 호스트별 직렬화 큐로 동시 연결·재발급 경합 차단 + 새 토큰 선스테이징 후 성공 뒤에만 이전 토큰 폐기!
  async function bindMcp(input = {}) {
    const hostId = input?.hostId;
    if (!binder.MCP_HOSTS.some(h => h.id === hostId)) return { ok: false, code: 'UNKNOWN_HOST' };
    return enqueueHostOp(hostId, () => runAuthorized(async ({ core, who, compartmentId }) => {
      const meta = await readMeta(who.subjectHash, compartmentId, who.initialAgeStatus);
      if (meta.pending_wipe) return { ok: false, code: 'WIPE_PENDING' };
      if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) {
        return { ok: false, code: 'UNDER_14_QUARANTINED' };
      }

      const { rawToken, tokenId } = await stageHostToken(who, compartmentId, hostId, meta.wipe_epoch);
      let bound;
      try {
        bound = await binder.bindMcpHost({
          hostId,
          nodeExecutable,
          packaged,
          serverScriptPath,
          storeDir,
          token: rawToken,
          envOpts,
        });
      } catch (err) {
        await revokeTokens(t => t.token_id === tokenId);
        return { ok: false, code: err?.code || 'BIND_FAILED', message: '외부 AI 연결 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
      }
      if (!bound?.ok) {
        await revokeTokens(t => t.token_id === tokenId);
        return bound || { ok: false, code: 'BIND_FAILED' };
      }
      if (!sameLogin(who)) {
        await revokeTokens(t => t.token_id === tokenId);
        return { ok: false, code: 'AUTH_CHANGED' };
      }
      // 성공한 뒤에만 이 사용자의 해당 호스트 이전 토큰(양 칸 포함)을 폐기!
      await revokeTokens(t => t.subject_hash === who.subjectHash && t.host_id === hostId && t.token_id !== tokenId);
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return { ...snap, bound_host: hostId, bound_file: bound.fileLabel };
    }, { compartmentId: input?.compartmentId, mutate: true }));
  }

  // GB11/GB4: 호스트별 직렬화 큐 안에서 해당 호스트의 모든 칸 토큰 일괄 폐기!
  async function unbindMcp(input = {}) {
    const hostId = input?.hostId;
    if (!binder.MCP_HOSTS.some(h => h.id === hostId)) return { ok: false, code: 'UNKNOWN_HOST' };
    return enqueueHostOp(hostId, () => runAuthorized(async ({ core, who, compartmentId }) => {
      await revokeTokens(t => t.subject_hash === who.subjectHash && t.host_id === hostId);
      const unbound = await binder.unbindMcpHost({ hostId, envOpts });
      if (!unbound.ok) return unbound;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }));
  }

  async function recordCopiedCard(input = {}) {
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState }) => ({
        append: [core.createEvent({
          id: `ev-${randomUUID().slice(0, 12)}`,
          ts: now(),
          kind: 'card_copied',
          subject_id: who.id,
          compartment_id: compartmentId,
          wipe_epoch: curState.wipe_epoch,
          payload: {},
        })],
      }));
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  function dispose() {
    clearWipeTimers();
    clearTimeout(bootSweepTimer);
    if (retrySessionTimer) { clearTimeout(retrySessionTimer); retrySessionTimer = null; }
  }

  return {
    storeDir,
    accountChanged,
    flushSession,
    dispose,
    snapshot,
    setCompartment,
    selectCategory,
    applyDirectText,
    cancelCategorySwitch,
    declareCore,
    upsertOverlay,
    deleteOverlay,
    updatePersonaAxis,
    feedbackTone,
    setHonorific,
    confirmWeeklyCard,
    rollbackWeeklyCard,
    answerExplore,
    approveQuarantine: input => resolveQuarantine(input, true),
    rejectQuarantine: input => resolveQuarantine(input, false),
    deleteEvent,
    unblockTopic,
    updateConsent,
    confirmUnder14,
    dismissUnder14,
    requestWipe,
    cancelWipe,
    finalizeWipe,
    setCompanySync,
    previewBrief,
    bindMcp,
    unbindMcp,
    rotateToken: bindMcp,
    recordCopiedCard,
  };
}

module.exports = {
  createDesktopSolioMotif,
  subjectHashOf,
};
