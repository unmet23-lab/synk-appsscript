'use strict';

const { randomUUID } = require('node:crypto');
const { withFileLock } = require('../solio-motif-lock.cjs');
const { wipeHeadersFirst } = require('./storage.cjs');

const REMOTE_DEST_RE = /^remote_mcp:(?:gemini_web|claude_web|mobile_web|custom:[A-Za-z0-9_-]{4,64})$/;
const REMOTE_LABELS = Object.freeze(['gemini_web', 'claude_web', 'mobile_web', 'custom']);

const MAX_SYNC_ATTEMPTS = 4; // 첫 시도 + CAS 재시도 3회

function createRemoteSync({ host, store, guards, wipe }) {
  const { onSyncEnqueued, storeDir, syncClient, syncingNow, loadMotifCore } = host;
  const {
    cLockOf, readEvents, readSync, writeSync, updateSync, syncEverUsed, readMeta, persistDerivedState,
  } = store;
  const { remoteTokenSeq, bumpRemoteRevokeSeq, bumpRemoteTokenSeq } = guards;
  const { bumpLocalWipeEpochLocked } = wipe;

  const syncChains = new Map();

  // ── 2단계: 서버 정본 동기화(설계서 2-3절) ─────────────────────────────────────
  const SAFE_REMOTE_ID = /^[A-Za-z0-9._:@-]{1,160}$/;

  function enqueueSync(who, compartmentId, fn) {
    const key = `${who.subjectHash}:${compartmentId}`;
    const prev = syncChains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(async () => {
      syncingNow.add(key);
      try { return await fn(); } finally { syncingNow.delete(key); }
    });
    syncChains.set(key, next);
    next.catch(() => {}).finally(() => { if (syncChains.get(key) === next) syncChains.delete(key); });
    if (typeof onSyncEnqueued === 'function') { try { onSyncEnqueued(compartmentId); } catch { /* ignore */ } }
    return next;
  }

  async function failSync(who, compartmentId, code) {
    const safe = typeof code === 'string' && code ? code : 'NETWORK';
    if (!['AUTH_CHANGED', 'ACCOUNT_CHANGED', 'WIPE_PENDING', 'SYNC_DISABLED'].includes(safe)) {
      await updateSync(who.subjectHash, compartmentId, doc => {
        // C2: 꺼진 칸(원격 파기만 보내는 중)은 'off'와 last_error=null을 그대로 둔다
        if (doc.enabled === true) {
          doc.status = safe === 'E2E_PASSPHRASE_REQUIRED' ? 'e2e_passphrase_required' : 'error';
          doc.last_error = safe;
        }
        if (safe === 'E2E_PASSPHRASE_REQUIRED') {
          // Carbon B6: 원격이 종단간 봉인이면 이 기기도 봉인 모드로 표시하고 원격 MCP 목록을 비운다
          doc.mode = 'client_sealed';
          doc.remote_tokens = [];
        }
        return doc;
      }).catch(() => {});
    }
    return { ok: false, code: safe };
  }

  // CB4: 서버 원격 MCP 열쇠 일괄 폐기(최선 노력). 동기화한 적이 없으면 서버에 열쇠가 있을 수 없다.
  async function revokeRemoteTokensBestEffort(who, compartmentId) {
    try {
      const doc = await readSync(who.subjectHash, compartmentId);
      // GC8: 일괄 폐기가 시작되면 진행 중인 발급 결과를 기록하지 않는다
      bumpRemoteRevokeSeq(who.subjectHash, compartmentId);
      if (!syncEverUsed(doc)) return { ok: true, skipped: true };
      bumpRemoteTokenSeq(who.subjectHash, compartmentId);
      const res = await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, all: true });
      bumpRemoteTokenSeq(who.subjectHash, compartmentId);
      bumpRemoteRevokeSeq(who.subjectHash, compartmentId);
      if (res.ok) await updateSync(who.subjectHash, compartmentId, d => { d.remote_tokens = []; return d; });
      return res.ok ? { ok: true } : { ok: false, code: res.code };
    } catch {
      return { ok: false, code: 'NETWORK' };
    }
  }

  // Fable F1: 서버 정본 원격 MCP 목록으로 sync.json의 remote_tokens를 맞춘다(다른 기기의 발급 · 폐기 반영)
  async function refreshRemoteTokensFromServer(who, compartmentId) {
    const doc = await readSync(who.subjectHash, compartmentId);
    if (doc.mode !== 'server_encrypted') return { ok: true, skipped: true };
    const seqKey = `${who.subjectHash}:${compartmentId}`;
    const startSeq = remoteTokenSeq.get(seqKey) || 0;
    const res = await syncClient.manageRemoteMcpToken(who, { action: 'list', compartmentId });
    if (!res.ok) return { ok: false, code: res.code };
    // GC7: 목록을 받는 사이 발급 · 폐기가 있었으면 늦게 온 목록으로 덮어쓰지 않는다
    if ((remoteTokenSeq.get(seqKey) || 0) !== startSeq) return { ok: true, skipped: true, stale: true };
    await updateSync(who.subjectHash, compartmentId, d => {
      if ((remoteTokenSeq.get(seqKey) || 0) !== startSeq) return d;
      if (d.mode === 'server_encrypted') {
        d.remote_tokens = (Array.isArray(res.result?.items) ? res.result.items : []).map(publicRemoteItem).filter(Boolean).slice(0, 5);
      }
      return d;
    });
    return { ok: true };
  }

  // CA1 · GA1: finalizeWipe가 남긴 파기 ID를 /wipe로 보낸다(멱등 · 판 번호 경합은 현재 판으로 다시 시도)
  // CB2 · Carbon B2: 원격이 그사이 더 높은 에포크로 다시 활성화돼 있으면 보류 파기를 버리지 않고 에포크를 올려 다시 보낸다.
  async function pushPendingRemoteWipe(who, compartmentId) {
    const sh = who.subjectHash;
    const doc = await readSync(sh, compartmentId);
    let pending = doc.pending_remote_wipe;
    if (!pending) return { ok: true, skipped: true };
    let expectedRevision = Number(doc.revision) || 0;
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS + 2; attempt++) {
      const res = await syncClient.wipeCompartment(who, {
        compartmentId,
        expectedRevision,
        targetWipeEpoch: Number(pending.targetWipeEpoch) || 1,
        wipeId: pending.wipeId,
        ...(compartmentId === 'personal' ? { cascadeCompanyFromPersonal: pending.cascadeCompanyFromPersonal !== false } : {}),
      });
      if (res.ok && res.result?.superseded === true) {
        // GC1 · GG1: 이 파기 ID는 이미 반영됐고 그 뒤 칸이 다시 쓰였다. 지금 서버 판 · 파기 ID를 그대로 받고 다음 pull이 최신 세대를 받는다
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          d.last_wipe_id = res.result?.lastWipeId ?? d.last_wipe_id;
          d.revision = Number(res.result?.revision) || d.revision;
          if (d.status === 'error') d.status = d.enabled === true ? 'dirty' : 'off';
          d.last_error = null;
          return d;
        });
        return { ok: true, superseded: true };
      }
      if (res.ok) {
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          d.revision = Number(res.result?.revision) || d.revision;
          d.last_wipe_id = pending.wipeId;
          d.personal_cascade_wipe_ids = Array.isArray(res.result?.personalCascadeWipeIds) ? res.result.personalCascadeWipeIds : d.personal_cascade_wipe_ids;
          if (d.status === 'error') d.status = d.enabled === true ? 'dirty' : 'off';
          d.last_error = null;
          return d;
        });
        // 파기 뒤 새 사건이 머리글 뒤에 오도록 로컬 원장 순서를 맞춘다
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          const events = await readEvents(sh, compartmentId);
          const ordered = wipeHeadersFirst(events);
          if (ordered.some((ev, i) => ev !== events[i])) {
            const core = await loadMotifCore();
            await persistDerivedState(core, who, compartmentId, ordered, await readMeta(sh, compartmentId, who.initialAgeStatus));
          }
        }, { rootBoundary: storeDir }).catch(() => {});
        return { ok: true };
      }
      const cur = res.current;
      if (res.code === 'SYNC_CONFLICT' && cur) { expectedRevision = Number(cur.revision) || 0; continue; }
      if (res.code === 'WIPE_EPOCH_STALE' && cur) {
        // GC2: 서버가 알려 준 지금 상태가 온전하지 않으면 보류 파기를 절대 지우지 않고 다음에 다시 보낸다
        const curEpoch = Number.isSafeInteger(cur.wipeEpoch) && cur.wipeEpoch >= 0 ? cur.wipeEpoch : null;
        const curStatusOk = cur.status === 'empty' || cur.status === 'active' || cur.status === 'wiped';
        // GA17: 판 번호와 파기 ID 계약도 온전해야 보류 파기를 정리한다
        const curRevisionOk = Number.isSafeInteger(cur.revision) && cur.revision >= 0;
        const curWipeIdOk = (cur.status === 'empty' || (curEpoch === 0 && cur.status === 'active'))
          ? true
          : (typeof cur.lastWipeId === 'string' && cur.lastWipeId.length > 0);
        if (curEpoch === null || !curStatusOk || !curRevisionOk || !curWipeIdOk) return failSync(who, compartmentId, 'NETWORK');
        // GC1 · CC1: 같은 파기가 이미 서버에 들어갔으면 그 뒤 다른 기기의 새 기억으로 active가 됐어도 다시 파기하지 않는다
        const same = cur.lastWipeId === pending.wipeId && curEpoch >= Number(pending.targetWipeEpoch || 0);
        // GC1 · GG1: 서버가 이미 같거나 더 높은 세대에서 파기를 마쳤다면(다른 기기가 파기 뒤 새 기억을 올린 상태)
        // 세대를 더 올려 그 새 기억을 지우지 않는다. 보류 파기를 정리하고 다음 pull이 최신 세대를 받게 한다
        const supersededByRemote = curEpoch >= Number(pending.targetWipeEpoch || 0);
        // GC2: 서버 파기가 확인되지 않았는데 활성 칸도 아니면 보류 파기를 지우지 않고 돌려보낸다
        if (!same && !supersededByRemote && cur.status !== 'active') return failSync(who, compartmentId, 'NETWORK');
        if (!same && !supersededByRemote) {
          const fromEpoch = Number(pending.targetWipeEpoch) || 0;
          const nextTarget = Math.max(curEpoch + 1, fromEpoch + 1);
          const core = await loadMotifCore();
          let updated = null;
          await withFileLock(cLockOf(sh, compartmentId), async () => {
            const d = await readSync(sh, compartmentId);
            if (d.pending_remote_wipe?.wipeId !== pending.wipeId) return;
            const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
            if (Number(meta.wipe_epoch) === fromEpoch) await bumpLocalWipeEpochLocked(core, who, compartmentId, fromEpoch, nextTarget);
            // 회사 서버 6회차 정합: 더 높은 에포크로 다시 보낼 때는 같은 wipeId를 재사용하지 않고 새로 발급한다
            const nextWipeId = randomUUID();
            d.pending_remote_wipe = { ...d.pending_remote_wipe, wipeId: nextWipeId, targetWipeEpoch: nextTarget };
            d.last_wipe_id = nextWipeId;
            await writeSync(sh, compartmentId, d);
            updated = d.pending_remote_wipe;
          }, { rootBoundary: storeDir });
          if (!updated) return { ok: true, superseded: true };
          pending = updated;
          expectedRevision = Number(cur.revision) || 0;
          continue;
        }
        // 같은 파기가 이미 들어갔거나 더 새 원격 파기가 있다. 다음 pull이 원격 파기를 이 기기에 적용한다
        await updateSync(sh, compartmentId, d => {
          if (d.pending_remote_wipe?.wipeId === pending.wipeId) d.pending_remote_wipe = null;
          if (same) { d.revision = Number(cur.revision) || d.revision; d.last_wipe_id = pending.wipeId; }
          return d;
        });
        return { ok: true, superseded: !same };
      }
      return failSync(who, compartmentId, res.code);
    }
    return failSync(who, compartmentId, 'SYNC_CONFLICT');
  }

  function publicRemoteItem(item) {
    if (!item || typeof item !== 'object' || typeof item.tokenId !== 'string') return null;
    return {
      tokenId: item.tokenId,
      clientId: typeof item.clientId === 'string' ? item.clientId : null,
      label: REMOTE_LABELS.includes(item.label) ? item.label : 'custom',
      destinationKey: typeof item.destinationKey === 'string' && REMOTE_DEST_RE.test(item.destinationKey) ? item.destinationKey : null,
      createdAt: item.createdAt || null,
      lastUsedAt: item.lastUsedAt || null,
    };
  }

  return {
    SAFE_REMOTE_ID, enqueueSync, failSync, revokeRemoteTokensBestEffort, refreshRemoteTokensFromServer,
    pushPendingRemoteWipe, publicRemoteItem,
  };
}

function createRemoteMcpActions({ host, store, guards, remote, ledger, session }) {
  const { storeDir, syncClient, sameLogin } = host;
  const { cLockOf, readSync, updateSyncLocked, readMeta } = store;
  const { remoteTokenSeq, remoteRevokeSeq, syncGuardOf, bumpRemoteRevokeSeq, bumpRemoteTokenSeq } = guards;
  const { SAFE_REMOTE_ID, revokeRemoteTokensBestEffort, publicRemoteItem } = remote;
  const { buildSnapshotFor } = ledger;
  const { runAuthorized } = session;

  // CA6 · GA16: 웹 원격 MCP의 OAuth 클라이언트 정보 발급 · 목록 · 끄기(시크릿은 발급 응답에서 한 번만 돌려주고 저장하지 않는다)
  async function manageRemoteMcp(input = {}) {
    const action = input?.action;
    if (!['list', 'issue', 'revoke'].includes(action)) return { ok: false, code: 'VALUE' };
    if (action === 'issue' && !REMOTE_LABELS.includes(input?.label)) return { ok: false, code: 'VALUE' };
    if (action === 'revoke' && input?.all !== true && !(typeof input?.tokenId === 'string' && SAFE_REMOTE_ID.test(input.tokenId))) return { ok: false, code: 'VALUE' };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const sh = who.subjectHash;
      const seqKey = `${sh}:${compartmentId}`;
      const sdoc = await readSync(sh, compartmentId);
      let checkIssueStillAllowedLocked = null;
      let issueSyncGuard = null;
      if (action === 'issue') {
        // A8 · GA13: 봉인 전환(enable_e2e) 예약 중에도 발급하지 않는다
        if (sdoc.mode === 'client_sealed' || sdoc.pending_mode_change === 'enable_e2e') return { ok: false, code: 'E2E_SEALED_LOCAL_ONLY' };
        if (!sdoc.enabled || !(Number(sdoc.revision) > 0)) return { ok: false, code: 'SYNC_REQUIRED' };
        const meta = await readMeta(sh, compartmentId, who.initialAgeStatus);
        // GB7: 로컬 유예뿐 아니라 아직 서버에 못 보낸 확정 파기가 남아 있어도 발급하지 않는다
        if (meta.pending_wipe || sdoc.pending_remote_wipe) return { ok: false, code: 'WIPE_PENDING' };
        if (meta.access_quarantined || meta.storage_frozen_under_14 || meta.pending_under_14_confirm) return { ok: false, code: 'UNDER_14_QUARANTINED' };
        // GC7 · GC8 · C4: 발급을 시작한 시점의 파기 세대 · 파기 ID · 폐기 순번 · 끄기 순번을 기억해 두고,
        // 전송 직전과 결과 기록 직전에 그사이 끄기 · 파기 · 격리 · 일괄 폐기 · 봉인 전환이 있었는지 다시 본다
        const startWipeEpoch = Number(meta.wipe_epoch || 0);
        const startLastWipeId = sdoc.last_wipe_id ?? null;
        const revokeSeqAtStart = remoteRevokeSeq.get(seqKey) || 0;
        const disableSeqAtStart = syncGuardOf(sh, compartmentId).syncDisableSeq;
        checkIssueStillAllowedLocked = async () => {
          if (!sameLogin(who)) return 'AUTH_CHANGED';
          const m = await readMeta(sh, compartmentId, who.initialAgeStatus);
          const d = await readSync(sh, compartmentId);
          if (m.pending_wipe || m.wipe_in_progress || d.pending_remote_wipe ||
            Number(m.wipe_epoch || 0) !== startWipeEpoch || (d.last_wipe_id ?? null) !== startLastWipeId) return 'WIPE_PENDING';
          if (m.access_quarantined || m.storage_frozen_under_14 || m.pending_under_14_confirm) return 'UNDER_14_QUARANTINED';
          if (d.mode === 'client_sealed' || d.pending_mode_change === 'enable_e2e') return 'E2E_SEALED_LOCAL_ONLY';
          if (!d.enabled || syncGuardOf(sh, compartmentId).syncDisableSeq !== disableSeqAtStart) return 'SYNC_REQUIRED';
          if ((remoteRevokeSeq.get(seqKey) || 0) !== revokeSeqAtStart) return 'TOKEN_REVOKED';
          return null;
        };
        issueSyncGuard = () => {
          const g = syncGuardOf(sh, compartmentId);
          if (g.wipePending > 0) return { ok: false, code: 'WIPE_PENDING' };
          if (g.syncDisabled > 0 || g.syncDisableSeq !== disableSeqAtStart) return { ok: false, code: 'SYNC_REQUIRED' };
          if (g.quarantined > 0) return { ok: false, code: 'UNDER_14_QUARANTINED' };
          if ((remoteRevokeSeq.get(seqKey) || 0) !== revokeSeqAtStart) return { ok: false, code: 'TOKEN_REVOKED' };
          return { ok: true };
        };
      }
      const body = action === 'list'
        ? { action, compartmentId }
        : action === 'issue'
          ? { action, compartmentId, label: input.label }
          : { action, compartmentId, ...(input.all === true ? { all: true } : { tokenId: input.tokenId }) };
      if (action !== 'list') bumpRemoteTokenSeq(sh, compartmentId);
      // GA4: 진행 중인 발급을 깨뜨리는 폐기 순번은 일괄 폐기일 때만 올린다(열쇠 하나 폐기는 새 발급과 공존한다)
      if (action === 'revoke' && input.all === true) bumpRemoteRevokeSeq(sh, compartmentId);
      const listSeq = remoteTokenSeq.get(seqKey) || 0;
      const sendOpts = action === 'issue'
        ? {
          // 액세스 토큰을 기다리는 동안 상태가 바뀌었으면 HTTP 전송 자체를 막는다
          beforeSend: () => withFileLock(cLockOf(sh, compartmentId), async () => {
            const code = await checkIssueStillAllowedLocked();
            return code ? { ok: false, code } : { ok: true };
          }, { rootBoundary: storeDir }),
          syncGuard: issueSyncGuard,
        }
        : {};
      const res = await syncClient.manageRemoteMcpToken(who, body, sendOpts);
      if (action !== 'list') bumpRemoteTokenSeq(sh, compartmentId);
      if (action === 'revoke' && input.all === true) bumpRemoteRevokeSeq(sh, compartmentId);
      if (!res.ok) return { ok: false, code: res.code };
      let issued = null;
      let issueBlockedCode = null;
      const recordLocked = async () => {
        // GC7 · GC8 · C4: 결과를 기록하는 같은 칸 잠금 안에서 발급이 아직 유효한지 다시 확인한다
        if (action === 'issue') {
          issueBlockedCode = await checkIssueStillAllowedLocked();
          if (issueBlockedCode) return;
        }
        await updateSyncLocked(sh, compartmentId, d => {
          const items = Array.isArray(d.remote_tokens) ? d.remote_tokens : [];
          if (action === 'list') {
            // GC7 · A8 · GA13: 목록이 발급 · 폐기와 겹쳤는지와 봉인 여부를 기록하는 칸 잠금 안에서 판정한다
            const staleNow = (remoteTokenSeq.get(seqKey) || 0) !== listSeq;
            if (!staleNow && d.mode === 'server_encrypted') d.remote_tokens = (Array.isArray(res.result?.items) ? res.result.items : []).map(publicRemoteItem).filter(Boolean).slice(0, 5);
          } else if (action === 'issue') {
            const tok = res.result?.token;
            const pub = publicRemoteItem(tok);
            if (pub) {
              d.remote_tokens = [...items.filter(i => i.tokenId !== pub.tokenId), pub].slice(-5);
              issued = {
                ...pub,
                clientSecret: typeof tok.clientSecret === 'string' ? tok.clientSecret : null,
                mcpUrl: typeof tok.mcpUrl === 'string' ? tok.mcpUrl : null,
                tokenEndpoint: typeof tok.tokenEndpoint === 'string' ? tok.tokenEndpoint : null,
                resourceMetadataUrl: typeof tok.resourceMetadataUrl === 'string' ? tok.resourceMetadataUrl : null,
              };
            }
          } else {
            const gone = new Set(Array.isArray(res.result?.revoked) ? res.result.revoked : []);
            d.remote_tokens = input.all === true ? [] : items.filter(i => !gone.has(i.tokenId));
          }
          return d;
        });
      };
      await withFileLock(cLockOf(sh, compartmentId), recordLocked, { rootBoundary: storeDir });
      if (issueBlockedCode) {
        // 방금 받은 열쇠는 기록하지 않고 시크릿도 돌려주지 않으며, 서버에서 곧바로 끈다
        const issuedId = res.result?.token?.tokenId;
        if (typeof issuedId === 'string' && SAFE_REMOTE_ID.test(issuedId)) {
          bumpRemoteTokenSeq(sh, compartmentId);
          await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, tokenId: issuedId }).catch(() => null);
          bumpRemoteTokenSeq(sh, compartmentId);
        } else {
          await revokeRemoteTokensBestEffort(who, compartmentId);
        }
        return { ok: false, code: issueBlockedCode };
      }
      const snap = await buildSnapshotFor(core, who, compartmentId);
      // GA20 · GA21: 스냅샷을 만드는 사이 끄기 · 일괄 폐기 · 파기 · 격리 · 봉인 전환이 있었으면 시크릿을 돌려주지 않고 서버에서 끈다
      if (issued) {
        let lateBlockedCode = null;
        await withFileLock(cLockOf(sh, compartmentId), async () => {
          lateBlockedCode = await checkIssueStillAllowedLocked();
          if (!lateBlockedCode) return;
          await updateSyncLocked(sh, compartmentId, d => {
            if (Array.isArray(d.remote_tokens)) d.remote_tokens = d.remote_tokens.filter(i => i?.tokenId !== issued.tokenId);
            return d;
          });
        }, { rootBoundary: storeDir });
        if (lateBlockedCode) {
          bumpRemoteTokenSeq(sh, compartmentId);
          await syncClient.manageRemoteMcpToken(who, { action: 'revoke', compartmentId, tokenId: issued.tokenId }).catch(() => null);
          bumpRemoteTokenSeq(sh, compartmentId);
          return { ok: false, code: lateBlockedCode };
        }
      }
      if (!snap || snap.ok === false) return snap;
      return issued ? { ...snap, remote_issued: issued } : snap;
    }, { compartmentId: input?.compartmentId, mutate: action !== 'list' });
  }

  return { manageRemoteMcp };
}

module.exports = { createRemoteSync, createRemoteMcpActions, MAX_SYNC_ATTEMPTS, REMOTE_DEST_RE };
