'use strict';

const guard = require('../write-guard.cjs');
const binder = require('../solio-motif-binder.cjs');
const { randomUUID } = require('node:crypto');
const { withFileLock } = require('../solio-motif-lock.cjs');
const { CASCADE_QUEUE_MAX } = require('./wipe.cjs');
const { REMOTE_DEST_RE } = require('./remote.cjs');
const { META_READ_FAILED } = require('./storage.cjs');

function createPrivacyActions({ host, store, tokens, wipe, remote, sync, ledger, session }) {
  const { wipeGraceMs, now, storeDir, wipeTimers, sameLogin } = host;
  const { cLockOf, readSync, updateSyncLocked, syncEverUsed, readMeta } = store;
  const { revokeTokens } = tokens;
  const { finalizeWipeLocked, syncCompanyFromPersonalLocked } = wipe;
  const { enqueueSync, revokeRemoteTokensBestEffort, pushPendingRemoteWipe } = remote;
  const { kickCompanyResyncAfterPersonalWipe, runSync } = sync;
  const { finalizeWipeForHeldAccount, buildSnapshotFor, appendEventsLocked } = ledger;
  const { beginGuardedMutation, runAuthorized } = session;

  async function deleteEvent(input = {}) {
    const release = beginGuardedMutation(input, 'busy', { alsoCompany: true });
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const eventId = typeof input?.eventId === 'string' ? input.eventId.trim() : '';
      if (!eventId) return { ok: false, code: 'VALUE' };
      // GB7 · GA1 · A3: 이번 호출이 대기열에 새로 넣은 경우에만, 원장 교체가 성공하기 전에 실패하면 같은 칸 잠금 안에서 되돌린다.
      // 원장 교체 뒤 meta · state · packets 쓰기가 실패하면 event_deleted가 이미 확정됐으므로 대기열을 되돌리지 않는다
      let queuedByThisCall = [];
      // GA4 · CA6: 원본 기억에서 파생된 촉매 사건(제안 · 수락 · 초안 · 수정 · 사용 · 기각) 전이 폐포를 함께 물리 파기한다
      let deletedIds = [eventId];
      const rollbackQueuedLocked = async () => {
        if (!queuedByThisCall.length) return;
        const undo = new Set(queuedByThisCall);
        queuedByThisCall = [];
        await updateSyncLocked(who.subjectHash, 'personal', doc => {
          if (Array.isArray(doc.pending_cascade_ids)) doc.pending_cascade_ids = doc.pending_cascade_ids.filter(id => !undo.has(id));
          return doc;
        });
      };
      const res = await appendEventsLocked(core, who, compartmentId, async ({ events, curState }) => {
        const cascadeIds = core.collectCascadeCatalystEventIds(events, [eventId]).filter(id => id !== eventId);
        deletedIds = [eventId, ...cascadeIds];
        if (compartmentId === 'personal') {
          // GB6: 서버 회사 칸 연쇄 삭제 ID를 개인 원장 저장보다 먼저 sync.json에 남긴다(중간에 꺼져도 서버 삭제 ID 유실 0건).
          // GA4 · GB3: 개인 칸 또는 회사 칸 어느 쪽이든 동기화한 적이 있으면 예약한다.
          // GB7: 미전송 대기열을 조용히 자르지 않는다. 상한(서버 deletedSourceIdsMax=4000)에 닿으면 새 삭제를 SYNC_REQUIRED로 거절한다.
          const companyDoc = await readSync(who.subjectHash, 'company');
          const pdoc = await readSync(who.subjectHash, 'personal');
          if (syncEverUsed(pdoc) || syncEverUsed(companyDoc)) {
            const queue = Array.isArray(pdoc.pending_cascade_ids) ? pdoc.pending_cascade_ids : [];
            const fresh = deletedIds.filter(id => !queue.includes(id));
            if (fresh.length) {
              if (queue.length + fresh.length > CASCADE_QUEUE_MAX) return { error: { ok: false, code: 'SYNC_REQUIRED' } };
              await updateSyncLocked(who.subjectHash, 'personal', doc => {
                doc.pending_cascade_ids = [...new Set([...(doc.pending_cascade_ids || []), ...fresh])];
                return doc;
              });
              queuedByThisCall = fresh;
            }
          }
        }
        const stripped = core.stripDeletedPayloads(events, deletedIds);
        // 파생 촉매 사건마다 event_deleted 톰스톤을 남겨 동기화 · 압축 뒤에도 초안이 부활하지 않게 한다
        for (const targetId of deletedIds) {
          stripped.push(core.createEvent({
            id: `ev-${randomUUID().slice(0, 12)}`,
            ts: now(),
            kind: 'event_deleted',
            subject_id: who.id,
            compartment_id: compartmentId,
            wipe_epoch: curState.wipe_epoch,
            payload: { target_event_id: targetId },
          }));
        }
        return { nextEvents: stripped };
      }, { onBeforeLedgerFail: rollbackQueuedLocked });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        await syncCompanyFromPersonalLocked(core, who, { deletedPersonalEventIds: deletedIds });
        release();
        // GB8: 동기화가 켜져 있으면 곧바로 최선 노력으로 개인 칸을 올려 서버 회사 칸 사본 · 원격 브리프에서도 즉시 지운다.
        // 오프라인 · 네트워크 실패여도 로컬 삭제와 pending_cascade_ids는 그대로 남아 다음 동기화가 보낸다
        const pdoc = await readSync(who.subjectHash, 'personal').catch(() => null);
        if (pdoc?.enabled === true && sameLogin(who)) {
          await enqueueSync(who, 'personal', () => runSync(core, who, 'personal')).catch(() => null);
        }
      } else {
        release();
      }
      // C1 · GC1: 회사 동기화가 켜져 있으면(개인 동기화가 꺼져 있어도) 곧바로 회사 칸을 올려 서버 회사 사본에서도 지운다
      const cdoc = await readSync(who.subjectHash, 'company').catch(() => null);
      if (cdoc?.enabled === true && sameLogin(who)) {
        await enqueueSync(who, 'company', () => runSync(core, who, 'company')).catch(() => null);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true }).finally(release);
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
    const release = beginGuardedMutation(input, 'busy');
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const payload = {};
      if (typeof input?.sensitiveDerivedConsent === 'boolean') payload.sensitive_derived_consent = input.sensitiveDerivedConsent;
      if (typeof input?.destinationId === 'string' && typeof input?.destinationConsented === 'boolean') {
        // CA4 · GA8: 로컬 호스트 · 카드 복사 · 원격 목적지 키(remote_mcp:<label> 또는 remote_mcp:custom:<tokenId>)만 받는다
        const destOk = binder.MCP_HOSTS.some(h => h.id === input.destinationId) || input.destinationId === 'card_copy' || REMOTE_DEST_RE.test(input.destinationId);
        if (!destOk) return { ok: false, code: 'VALUE' };
        payload.destination_id = input.destinationId;
        payload.destination_consented = input.destinationConsented;
      }
      if (core.AGE_STATUSES.includes(input?.ageStatus)) payload.age_status = input.ageStatus;
      if (!Object.keys(payload).length) return { ok: false, code: 'VALUE' };
      const res = await appendEventsLocked(core, who, compartmentId, ({ curState, meta }) => {
        // CB7 · GB2: 사후 미성년 재잠금 상태에서는 일반 동의 토글로 성인 자가 승격 · 원격 목적지 동의를 켤 수 없다.
        // 파기로 원장이 비어도 영속 meta(minor_relocked · age_status)로 판정한다
        const minorLocked = !!(curState.minor_relocked || meta?.minor_relocked || meta?.age_status === 'minor_14_18');
        const remoteOn = typeof payload.destination_id === 'string' && REMOTE_DEST_RE.test(payload.destination_id) && payload.destination_consented === true;
        if (minorLocked && (payload.age_status === 'adult' || remoteOn)) {
          return { error: { ok: false, code: 'ADULT_VERIFICATION_REQUIRED', message: '미성년 보호 재잠금 상태는 본인 인증 소명 전까지 성인으로 변경하거나 원격 연결에 동의할 수 없습니다.' } };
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
    }, { compartmentId: input?.compartmentId, mutate: true }).finally(release);
  }

  // GB6/GB8: 실제 pending_under_14_confirm 대기 상태일 때만 실행 + purge===true 시 양 칸 모두 물리 파기!
  async function confirmUnder14(input = {}) {
    const releaseP = beginGuardedMutation({ compartmentId: 'personal' }, 'quarantined');
    const releaseC = beginGuardedMutation({ compartmentId: 'company' }, 'quarantined');
    const release = () => { releaseP(); releaseC(); };
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const pMeta = await readMeta(who.subjectHash, 'personal', who.initialAgeStatus);
      const cMeta = await readMeta(who.subjectHash, 'company', who.initialAgeStatus);
      if (pMeta?.[META_READ_FAILED] || cMeta?.[META_READ_FAILED]) {
        return { ok: false, code: 'NOT_AVAILABLE' };
      }
      if (!pMeta.pending_under_14_confirm && !cMeta.pending_under_14_confirm) {
        return { ok: false, code: 'NO_PENDING_CONFIRM', message: '진행 중인 연령 보호 확인 요청이 없습니다.' };
      }
      const purge = input?.purge === true;
      // GB1: 확인 표식이 없는 칸을 먼저, 표식이 있는 칸을 나중에 처리한다(두 칸 사이에 앱이 닫혀도 표식이 남은 칸에서 다시 시도할 수 있다)
      const comps = pMeta.pending_under_14_confirm && !cMeta.pending_under_14_confirm ? ['company', 'personal'] : ['personal', 'company'];
      // GA3: 로컬 처리를 마친 칸은 다음 칸 저장이 실패해도 서버 원격 MCP 열쇠를 반드시 폐기한다
      const locallyHandled = [];
      try {
      for (const comp of comps) {
        if (purge) {
          await withFileLock(cLockOf(who.subjectHash, comp), async () => {
            await finalizeWipeLocked(core, who, comp, { requirePending: false, forceBumpEpoch: true, storageFrozenUnder14: true });
          }, { rootBoundary: storeDir });
        } else {
          // Pick wiring r3 GA1: 칸별 저장 실패를 무시하지 않고 즉시 중단해 남은 칸의 확인 표식을 유지한다
          const step = await appendEventsLocked(core, who, comp, ({ curState }) => ({
            append: [core.createEvent({
              id: `ev-${randomUUID().slice(0, 12)}`,
              ts: now(),
              kind: 'under_14_confirmed',
              subject_id: who.id,
              compartment_id: comp,
              wipe_epoch: curState.wipe_epoch,
              payload: { purge: false },
            })],
          }), { allowDuringGuard: true, persistOpts: { allowClearUnder14Confirm: true } });
          if (!step?.ok) return step;
          await revokeTokens(t => t.subject_hash === who.subjectHash && t.compartment_id === comp);
        }
        locallyHandled.push(comp);
      }
      } finally {
        // CB4 · GB1: 두 칸의 로컬 처리를 마친 뒤에 서버 원격 MCP 열쇠를 최선 노력으로 끈다
        // (첫 칸의 원격 폐기를 기다리다 앱이 닫혀도 두 번째 칸의 로컬 처리가 빠지지 않는다)
        for (const comp of locallyHandled) await revokeRemoteTokensBestEffort(who, comp).catch(() => {});
      }
      if (purge) {
        await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true }).catch(() => {});
        for (const comp of ['personal', 'company']) await pushPendingRemoteWipe(who, comp).catch(() => {});
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: true }).finally(release);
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
      }), { allowDuringGuard: true, persistOpts: { allowClearUnder14Confirm: true } });
      if (!res.ok) return res;
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // GB1(P0) / CB7(P2): 생성자 wipeGraceMs만 사용(외부 graceMs 무시) + 타이머 등록 전 sameLogin 재확인 + heldWho 고정 콜백!
  async function requestWipe(input = {}) {
    const release = beginGuardedMutation(input, 'wipePending', { alsoCompany: true });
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
        // GB3: 회사 칸만 암호화돼 있고 보호기가 잠시 없어도 평문 개인 칸의 삭제 요청은 실패하지 않는다(회사 사본은 다음 진입에서 정리)
        await syncCompanyFromPersonalLocked(core, who).catch(() => {});
      }

      // GB1(P0) + CB1/GB7: 타이머는 발급 당시 heldWho에 고정해 등록하며, 로그아웃/전환 뒤에도 heldWho 본인 칸만 안전 파기한다
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) clearTimeout(wipeTimers.get(timerKey));
      if (grace > 0) {
        const heldWho = { ...who };
        // 유예가 끝나 도는 파기는 요청한 호출과 따로 선다. 그 순간의 삭제 세대를 새로 잡는다
        const t = guard.outside(() => setTimeout(() => {
          wipeTimers.delete(timerKey);
          void guard.tick({ member: heldWho.id, product: 'motif', compartment: compartmentId }, () => finalizeWipeForHeldAccount(heldWho, compartmentId)).catch(() => {});
        }, grace + 50));
        if (typeof t.unref === 'function') t.unref();
        wipeTimers.set(timerKey, t);
      }

      if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
      return buildSnapshotFor(core, who, compartmentId);
      // GB3: 삭제 요청은 대상 칸만 암호화 준비를 한다(다른 칸의 보호기 부재가 이 칸의 삭제를 막지 않게)
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: false }).finally(release);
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
      }, { allowDuringGuard: true, persistOpts: { allowClearPendingWipe: true } });
      if (!res.ok) return res;
      if (compartmentId === 'personal' && res.state?.company_sync_enabled) {
        await syncCompanyFromPersonalLocked(core, who);
      }
      return buildSnapshotFor(core, who, compartmentId);
    }, { compartmentId: input?.compartmentId, mutate: true });
  }

  // CB1: pending_wipe가 실제 있을 때만 물리 파기!
  async function finalizeWipe(input = {}) {
    const release = beginGuardedMutation(input, 'wipePending', { alsoCompany: true });
    return runAuthorized(async ({ core, who, compartmentId }) => {
      const timerKey = `${who.subjectHash}:${compartmentId}`;
      if (wipeTimers.has(timerKey)) { clearTimeout(wipeTimers.get(timerKey)); wipeTimers.delete(timerKey); }
      const res = await withFileLock(cLockOf(who.subjectHash, compartmentId), async () => {
        if (!sameLogin(who)) return { ok: false, code: 'AUTH_CHANGED' };
        return finalizeWipeLocked(core, who, compartmentId, { requirePending: true });
      }, { rootBoundary: storeDir });
      if (!res.ok) return res;
      if (compartmentId === 'personal') {
        // GB2: 회사 칸 정리 오류가 개인 칸 원격 파기 전송을 막지 않는다(표식이 남아 다음 진입에서 다시 정리)
        try { await syncCompanyFromPersonalLocked(core, who, { wipeAllPersonal: true }); } catch { /* 다음 진입에서 다시 */ }
      }
      // CA1 · GA1: 확정 파기는 곧바로 원격 /wipe로 전파한다(실패하면 남겨 두고 다음 동기화에서 먼저 보낸다)
      const remoteWipe = await pushPendingRemoteWipe(who, compartmentId);
      // GB1: 로컬 파기와 회사 사본 정리가 끝났으므로 wipePending 가드를 먼저 내린 뒤 회사 칸 동기화로 서버 회사 사본을 곧바로 지운다
      release();
      if (compartmentId === 'personal') await kickCompanyResyncAfterPersonalWipe(core, who).catch(() => null);
      const snap = await buildSnapshotFor(core, who, compartmentId);
      return snap?.ok === false ? snap : { ...snap, remote_wipe: remoteWipe };
      // GB3: 확정 파기도 대상 칸만 암호화 준비를 한다
    }, { compartmentId: input?.compartmentId, mutate: true, bothCompartments: false }).finally(release);
  }

  return {
    deleteEvent, unblockTopic, updateConsent, confirmUnder14, dismissUnder14, requestWipe, cancelWipe,
    finalizeWipe,
  };
}

module.exports = { createPrivacyActions };
