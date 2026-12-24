import { normalizePortalWorkspaceDestination } from '../../../../desktop/renderer/portal-entry.mjs';
import { mapCompanyResolveErrorToWorkspace } from './company-boundaries.mjs';

export function createWorkspaceAssignments({
  state, company, account, customBoundaries, onEnsureEnteredRoute, onAssignedSpaces,
}) {
  const {
    boundaries, resolveCurrentCompanyBinding, requestCancelCompanyEntry, syncBindingCancellationIfNeeded,
  } = company;
  const {
    verifyBoundAccount, syncObservedPendingOnboarding, isPurposeOnboardingPending,
    resolveEnteringPurposeMode, settlePurposeOnboarding,
  } = account;

  function mapAssignmentResultToWorkspace(res, { interactiveRecovery = false } = {}) {
    const destinations = Array.isArray(res?.destinations) ? [...res.destinations] : [];
    const unavailable = Array.isArray(res?.unavailable) ? [...res.unavailable] : [];

    if (
      res?.status === 'resolved'
      && Array.isArray(res.destinations)
      && Array.isArray(res.unavailable)
      && unavailable.length === 0
    ) {
      return {
        status: 'resolved',
        destinations,
        unavailable: [],
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }

    if (res?.status === 'partial' || (res?.status === 'resolved' && unavailable.length > 0)) {
      return {
        status: 'partial',
        destinations,
        unavailable,
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }

    if (res?.status === 'login_required') {
      return {
        status: 'login_required',
        destinations: [],
        unavailable,
        message: interactiveRecovery
          ? ''
          : '회사 작업 공간을 확인하려면 로그인이 필요해요. 아래 작업 공간 다시 확인을 눌러 로그인 창을 열어 주세요.',
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }

    if (res?.status === 'account_mismatch') {
      return {
        status: 'account_mismatch',
        destinations: [],
        unavailable,
        message: interactiveRecovery
          ? ''
          : '작업 공간에 연결된 계정이 지금 로그인한 계정과 달라요. 아래 작업 공간 다시 확인을 눌러 계정을 맞춰 주세요.',
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }

    return {
      status: 'unavailable',
      destinations: [],
      unavailable,
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }

  function handleAsyncAssignmentUpdate({ accountKey, expectedGen, entryToken = null, outcome }) {
    if (state.disposed || !state.portal) return;
    if (Number.isInteger(entryToken) && entryToken <= state.cancelledEntrySeq) return;
    const liveBinding = resolveCurrentCompanyBinding();
    if (liveBinding.mismatch || liveBinding.accountGeneration !== expectedGen) return;
    const boundAccount = verifyBoundAccount(accountKey);
    if (!boundAccount) return;
    const portalSnap = state.portal.getState();
    if (portalSnap.phase !== 'workspace' || portalSnap.accountKey !== accountKey) return;

    if (!outcome || outcome.ok === false) {
      if (outcome?.code === 'ACCOUNT_CHANGED') return;
      if (outcome?.code === 'ACCOUNT_MISMATCH') {
        state.portal.setWorkspaceState(
          {
            status: 'account_mismatch',
            destinations: [],
            unavailable: [],
            canSwitchAccount: true,
            canContinuePersonal: true,
          },
          { accountKey },
        );
        return;
      }
      const timeoutOrClosedMessage = outcome?.code === 'HANDOFF_TIMEOUT'
        ? '로그인 대기 시간이 지났어요. 회사 공간 로그인을 마쳤다면 아래 작업 공간 다시 확인을 눌러 주세요.'
        : outcome?.code === 'CANCELLED'
          ? '열려 있던 회사 공간 창이 닫혔어요. 아래 작업 공간 다시 확인을 눌러 창을 새로 열어 주세요.'
          : '회사 공간 확인이 중단됐어요. 아래 작업 공간 다시 확인을 눌러 다시 시도해 주세요.';
      state.portal.setWorkspaceState(
        {
          status: 'login_required',
          destinations: [],
          unavailable: [],
          message: timeoutOrClosedMessage,
          canSwitchAccount: true,
          canContinuePersonal: true,
        },
        { accountKey },
      );
      return;
    }

    const res = outcome.result;
    if (
      res?.status === 'resolved'
      && Array.isArray(res.destinations)
      && Array.isArray(res.unavailable)
      && res.unavailable.length === 0
    ) {
      if (res.destinations.length === 0) {
        requestCancelCompanyEntry();
        syncObservedPendingOnboarding(boundAccount.identity?.());
        const purposeMode = resolveEnteringPurposeMode(boundAccount, accountKey);
        const completed = state.portal.completeWorkspaceEntry({
          action: 'purpose',
          purposeMode,
          accountKey,
        });
        if (purposeMode !== 'existing' && completed?.ok && completed.state?.phase === 'entered') {
          onEnsureEnteredRoute?.();
        }
        return;
      }

      if (res.destinations.length === 1) {
        const targetDest = res.destinations[0];
        const finalizeOpened = resolvedOpen => {
          if (state.disposed || !state.portal) return;
          const latestBinding = resolveCurrentCompanyBinding();
          if (latestBinding.mismatch || latestBinding.accountGeneration !== expectedGen) return;
          const latestAccount = verifyBoundAccount(accountKey);
          if (!latestAccount) return;
          if (resolvedOpen && resolvedOpen.ok !== false) {
            if (isPurposeOnboardingPending(latestAccount, accountKey)) {
              void settlePurposeOnboarding(latestAccount, 'not-asked', accountKey, { bounded: true });
            }
            const navigationRequested = resolvedOpen.navigationRequested === true;
            if (!navigationRequested) {
              onEnsureEnteredRoute?.();
            }
            state.portal.completeWorkspaceEntry({
              action: 'entered',
              accountKey,
              navigationRequested,
            });
            return;
          }
          state.portal.setWorkspaceState(
            {
              status: 'unavailable',
              destinations: [],
              unavailable: [],
              message: '배정된 작업 공간으로 이동하지 못했어요. 아래 단추를 눌러 다시 확인해 주세요.',
              canSwitchAccount: true,
              canContinuePersonal: true,
            },
            { accountKey },
          );
        };
        const opened = boundaries.openAssignedDestination?.(targetDest);
        if (opened && typeof opened.then === 'function') {
          void opened.then(finalizeOpened, () => finalizeOpened({ ok: false }));
        } else {
          finalizeOpened(opened);
        }
        return;
      }
    }

    state.portal.setWorkspaceState(mapAssignmentResultToWorkspace(res, { interactiveRecovery: true }), { accountKey });
  }

  function executeAssignmentResolution({
    accountKey,
    generation,
    interactiveRecovery = false,
    previousWorkspaceStatus = null,
  }) {
    const useInteractiveRecovery = interactiveRecovery === true;
    const boundAccount = verifyBoundAccount(accountKey);
    const liveIdentity = boundAccount?.identity?.();
    if (
      !boundAccount
      || liveIdentity?.signedIn !== true
      || liveIdentity.status !== 'signed-in'
      || liveIdentity.accountId !== accountKey
    ) {
      return Promise.resolve({
        ok: false,
        code: 'ACCOUNT_CHANGED',
        message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
      });
    }
    syncObservedPendingOnboarding(liveIdentity);

    if (!state.disposed) {
      syncBindingCancellationIfNeeded();
    }
    const liveBinding = resolveCurrentCompanyBinding();
    if (liveBinding.mismatch) {
      return Promise.resolve({
        ok: true,
        action: 'workspace',
        workspace: {
          status: 'account_mismatch',
          destinations: [],
          unavailable: [],
          canSwitchAccount: true,
          canContinuePersonal: true,
        },
      });
    }

    const hasCustomResolver = typeof customBoundaries?.resolveAssignedDestination === 'function';
    if (!hasCustomResolver && !liveBinding.accountId) {
      return Promise.resolve({
        ok: true,
        action: 'workspace',
        workspace: {
          status: 'unavailable',
          destinations: [],
          unavailable: [],
          message: '계정의 작업 공간 식별 정보를 확인하지 못했어요. 다시 확인하거나 다른 계정으로 로그인해 주세요.',
          canSwitchAccount: true,
          canContinuePersonal: true,
        },
      });
    }

    const expectedGen = liveBinding.accountGeneration;
    const expectedSynkId = liveBinding.accountId;

    // 수동 로그인 복구(interactiveRecovery)에서는 첫 await 전에 동기적으로 창을 열고,
    // 저장 세션 자동 진입과 일반 오류 재확인은 팝업 없이 fetch로 조회한다.
    const myEntrySeq = ++state.entrySeq;
    const pendingAssigned = boundaries.resolveAssignedDestination({
      identity: liveIdentity,
      accountKey,
      generation,
      accountGeneration: expectedGen,
      expectedAccountId: expectedSynkId,
      interactiveRecovery: useInteractiveRecovery,
      onAssignmentUpdate: outcome => handleAsyncAssignmentUpdate({
        accountKey,
        expectedGen,
        entryToken: myEntrySeq,
        outcome,
      }),
    });

    return (async () => {
      const assigned = await pendingAssigned;
      if (state.disposed || myEntrySeq <= state.cancelledEntrySeq) {
        return {
          ok: false,
          code: 'CANCELLED',
          message: '작업 공간 확인이 중단됐어요.',
        };
      }
      const verifiedAfter = verifyBoundAccount(accountKey);
      const afterBinding = resolveCurrentCompanyBinding();
      if (!verifiedAfter || afterBinding.mismatch || afterBinding.accountGeneration !== expectedGen) {
        return {
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        };
      }

      const afterIdentity = verifiedAfter.identity?.() || liveIdentity;
      syncObservedPendingOnboarding(afterIdentity);

      // 주입된 테스트 경계의 기존 반환 형식도 함께 지원한다.
      if (assigned && assigned.kind === 'none') {
        return {
          ok: true,
          action: 'purpose',
          purposeMode: resolveEnteringPurposeMode(verifiedAfter, accountKey),
        };
      }

      if (assigned && assigned.kind === 'destination' && typeof assigned.open === 'function') {
        const opened = await assigned.open();
        if (state.disposed || myEntrySeq <= state.cancelledEntrySeq) {
          return {
            ok: false,
            code: 'CANCELLED',
            message: '작업 공간 확인이 중단됐어요.',
          };
        }
        const latestAccount = verifyBoundAccount(accountKey);
        const latestBinding = resolveCurrentCompanyBinding();
        if (!latestAccount || latestBinding.mismatch || latestBinding.accountGeneration !== expectedGen) {
          return {
            ok: false,
            code: 'ACCOUNT_CHANGED',
            message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
          };
        }
        if (opened?.ok === false) {
          return {
            ok: false,
            code: opened.code || 'ASSIGNED_OPEN_FAILED',
            message: opened.message || '배정된 작업 공간을 불러오지 못했어요. 다시 시도해 주세요.',
          };
        }
        if (isPurposeOnboardingPending(latestAccount, accountKey)) {
          const marked = await settlePurposeOnboarding(latestAccount, 'not-asked', accountKey, { bounded: true });
          if (marked?.ok === false) return marked;
        }
        const navigationRequested = opened?.navigationRequested === true;
        if (!navigationRequested) {
          onEnsureEnteredRoute?.();
        }
        return navigationRequested ? { ok: true, navigationRequested: true } : { ok: true };
      }

      if (!assigned || assigned.ok === false) {
        if (assigned?.code === 'ACCOUNT_CHANGED') {
          return {
            ok: false,
            code: 'ACCOUNT_CHANGED',
            message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
          };
        }
        return {
          ok: true,
          action: 'workspace',
          workspace: mapCompanyResolveErrorToWorkspace(assigned?.code, {
            interactiveRecovery: useInteractiveRecovery,
            previousStatus: previousWorkspaceStatus,
          }),
        };
      }

      const res = assigned.result;
      if (!res || typeof res !== 'object') {
        return {
          ok: true,
          action: 'workspace',
          workspace: mapCompanyResolveErrorToWorkspace('TEMPORARY_UNAVAILABLE', {
            interactiveRecovery: useInteractiveRecovery,
            previousStatus: previousWorkspaceStatus,
          }),
        };
      }

      if (
        res.status === 'resolved'
        && Array.isArray(res.destinations)
        && Array.isArray(res.unavailable)
        && res.unavailable.length === 0
      ) {
        if (res.destinations.length === 0) {
          requestCancelCompanyEntry();
          return {
            ok: true,
            action: 'purpose',
            purposeMode: resolveEnteringPurposeMode(verifiedAfter, accountKey),
          };
        }

        if (res.destinations.length === 1) {
          const targetDest = res.destinations[0];
          const opened = await Promise.resolve(boundaries.openAssignedDestination?.(targetDest));
          if (state.disposed || myEntrySeq <= state.cancelledEntrySeq) {
            return {
              ok: false,
              code: 'CANCELLED',
              message: '작업 공간 확인이 중단됐어요.',
            };
          }
          const latestAccount = verifyBoundAccount(accountKey);
          const latestBinding = resolveCurrentCompanyBinding();
          if (!latestAccount || latestBinding.mismatch || latestBinding.accountGeneration !== expectedGen) {
            return {
              ok: false,
              code: 'ACCOUNT_CHANGED',
              message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
            };
          }
          if (!opened || opened.ok === false) {
            if (opened?.code === 'ACCOUNT_CHANGED') {
              return {
                ok: false,
                code: 'ACCOUNT_CHANGED',
                message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
              };
            }
            return {
              ok: true,
              action: 'workspace',
              workspace: {
                status: 'unavailable',
                destinations: [],
                unavailable: [],
                message: '배정된 작업 공간으로 이동하지 못했어요. 아래 단추를 눌러 다시 확인해 주세요.',
                canSwitchAccount: true,
                canContinuePersonal: true,
              },
            };
          }

          if (isPurposeOnboardingPending(latestAccount, accountKey)) {
            const marked = await settlePurposeOnboarding(latestAccount, 'not-asked', accountKey, { bounded: true });
            if (marked?.ok === false) return marked;
          }
          const navigationRequested = opened.navigationRequested === true;
          if (!navigationRequested) {
            onEnsureEnteredRoute?.();
          }
          return {
            ok: true,
            destination: targetDest,
            navigationRequested,
          };
        }
      }

      return {
        ok: true,
        action: 'workspace',
        workspace: mapAssignmentResultToWorkspace(res, { interactiveRecovery: useInteractiveRecovery }),
      };
    })();
  }

  // 고르기 화면 없이 들어간 뒤 배정을 조용히 확인한다. 회사 공간은 열지 않고, 확인된 공간만 플랫폼에 알려 배정된 계정에만 바로가기를 세운다.
  // 확인하지 못하면 바로가기를 두지 않는다. 그동안 계정이 바뀌었으면 결과를 버린다(유호님 11-21 「배정된 계정에만 링크」, PC는 구 곁 펼침)
  // 계정 관리자가 companySpaces를 주면 회사 쿠키 대신 SYNK 플랫폼 로그인으로 묻는다 — 회사 공간 로그인이 끊긴 배정 회원도 칸을 본다(11-21 「웅」)
  let assignedLookupSeq = 0;
  function lookupAssignedSpaces(accountKey) {
    if (typeof onAssignedSpaces !== 'function' || state.disposed) return;
    const seq = ++assignedLookupSeq;
    const boundAccount = verifyBoundAccount(accountKey);
    const liveIdentity = boundAccount?.identity?.();
    const binding = resolveCurrentCompanyBinding();
    const hasCustomResolver = typeof customBoundaries?.resolveAssignedDestination === 'function';
    if (!boundAccount || liveIdentity?.signedIn !== true || binding.mismatch || (!binding.accountId && !hasCustomResolver)) return;
    const report = destinations => {
      if (state.disposed || seq !== assignedLookupSeq || !verifyBoundAccount(accountKey)) return;
      const after = resolveCurrentCompanyBinding();
      if (after.mismatch || after.accountGeneration !== binding.accountGeneration) return;
      try { onAssignedSpaces({ accountKey, destinations }); } catch { /* 플랫폼 그리기 실패가 입장을 흔들지 않게 한다 */ }
    };
    if (!hasCustomResolver && typeof boundAccount.companySpaces === 'function') {
      let pendingSpaces;
      try {
        pendingSpaces = boundAccount.companySpaces(binding.accountId);
      } catch {
        report([]);
        return;
      }
      Promise.resolve(pendingSpaces).then(
        destinations => report(Array.isArray(destinations) ? [...new Set(destinations.map(normalizePortalWorkspaceDestination).filter(Boolean))] : []),
        () => report([]),
      );
      return;
    }
    let pending;
    try {
      pending = boundaries.resolveAssignedDestination({
        identity: liveIdentity,
        accountKey,
        accountGeneration: binding.accountGeneration,
        expectedAccountId: binding.accountId,
        interactiveRecovery: false,
      });
    } catch {
      report([]);
      return;
    }
    Promise.resolve(pending).then(assigned => {
      const res = assigned?.ok === true ? assigned.result : null;
      const confirmed = res && (res.status === 'resolved' || res.status === 'partial') && Array.isArray(res.destinations);
      const destinations = confirmed
        ? [...new Set(res.destinations.map(normalizePortalWorkspaceDestination).filter(Boolean))]
        : [];
      report(destinations);
    }, () => report([]));
  }

  async function refreshWorkspaceAfterReturn({
    accountKey,
    generation,
    expectedGen,
    expectedSynkId,
  }) {
    const boundAccount = verifyBoundAccount(accountKey);
    const liveIdentity = boundAccount?.identity?.();
    if (
      !boundAccount
      || liveIdentity?.signedIn !== true
      || liveIdentity.status !== 'signed-in'
      || liveIdentity.accountId !== accountKey
    ) {
      return;
    }

    const myEntrySeq = ++state.entrySeq;
    const pendingAssigned = boundaries.resolveAssignedDestination({
      identity: liveIdentity,
      accountKey,
      generation,
      accountGeneration: expectedGen,
      expectedAccountId: expectedSynkId,
      interactiveRecovery: false,
      onAssignmentUpdate: outcome => handleAsyncAssignmentUpdate({
        accountKey,
        expectedGen,
        entryToken: myEntrySeq,
        outcome,
      }),
    });

    const assigned = await pendingAssigned;
    if (state.disposed || !state.portal || myEntrySeq <= state.cancelledEntrySeq) return;
    const verifiedAfter = verifyBoundAccount(accountKey);
    const afterBinding = resolveCurrentCompanyBinding();
    if (!verifiedAfter || afterBinding.mismatch || afterBinding.accountGeneration !== expectedGen) {
      return;
    }
    const portalSnap = state.portal.getState();
    if (portalSnap.phase !== 'workspace' || portalSnap.accountKey !== accountKey) {
      return;
    }

    syncObservedPendingOnboarding(verifiedAfter.identity?.() || liveIdentity);

    if (assigned && assigned.kind === 'none') {
      requestCancelCompanyEntry();
      const purposeMode = resolveEnteringPurposeMode(verifiedAfter, accountKey);
      const completed = state.portal.completeWorkspaceEntry({
        action: 'purpose',
        purposeMode,
        accountKey,
      });
      if (purposeMode !== 'existing' && completed?.ok && completed.state?.phase === 'entered') {
        onEnsureEnteredRoute?.();
      }
      return;
    }

    if (assigned && assigned.kind === 'destination' && typeof assigned.open === 'function') {
      const opened = await assigned.open();
      if (state.disposed || !state.portal || myEntrySeq <= state.cancelledEntrySeq) return;
      const latestAccount = verifyBoundAccount(accountKey);
      const latestBinding = resolveCurrentCompanyBinding();
      if (!latestAccount || latestBinding.mismatch || latestBinding.accountGeneration !== expectedGen) return;
      if (opened?.ok === false) {
        state.portal.setWorkspaceState(
          {
            status: 'unavailable',
            destinations: [],
            unavailable: [],
            message: opened.message || '배정된 작업 공간을 불러오지 못했어요. 다시 시도해 주세요.',
            canSwitchAccount: true,
            canContinuePersonal: true,
          },
          { accountKey },
        );
        return;
      }
      if (isPurposeOnboardingPending(latestAccount, accountKey)) {
        const marked = await settlePurposeOnboarding(latestAccount, 'not-asked', accountKey, { bounded: true });
        if (marked?.ok === false) return;
      }
      const navigationRequested = opened?.navigationRequested === true;
      if (!navigationRequested) {
        onEnsureEnteredRoute?.();
      }
      state.portal.completeWorkspaceEntry({
        action: 'entered',
        accountKey,
        navigationRequested,
      });
      return;
    }

    if (!assigned || assigned.ok === false) {
      if (assigned?.code === 'ACCOUNT_CHANGED' || assigned?.code === 'CANCELLED') {
        return;
      }
      state.portal.setWorkspaceState(
        mapCompanyResolveErrorToWorkspace(assigned?.code, { interactiveRecovery: false }),
        { accountKey },
      );
      return;
    }

    const res = assigned.result;
    if (!res || typeof res !== 'object') {
      state.portal.setWorkspaceState(
        mapCompanyResolveErrorToWorkspace('TEMPORARY_UNAVAILABLE', { interactiveRecovery: false }),
        { accountKey },
      );
      return;
    }

    if (
      res.status === 'resolved'
      && Array.isArray(res.destinations)
      && Array.isArray(res.unavailable)
      && res.unavailable.length === 0
    ) {
      if (res.destinations.length === 0) {
        requestCancelCompanyEntry();
        const purposeMode = resolveEnteringPurposeMode(verifiedAfter, accountKey);
        const completed = state.portal.completeWorkspaceEntry({
          action: 'purpose',
          purposeMode,
          accountKey,
        });
        if (purposeMode !== 'existing' && completed?.ok && completed.state?.phase === 'entered') {
          onEnsureEnteredRoute?.();
        }
        return;
      }

      if (res.destinations.length === 1) {
        const targetDest = res.destinations[0];
        const opened = await Promise.resolve(boundaries.openAssignedDestination?.(targetDest));
        if (state.disposed || !state.portal || myEntrySeq <= state.cancelledEntrySeq) return;
        const latestAccount = verifyBoundAccount(accountKey);
        const latestBinding = resolveCurrentCompanyBinding();
        if (!latestAccount || latestBinding.mismatch || latestBinding.accountGeneration !== expectedGen) return;
        if (opened && opened.ok !== false) {
          if (isPurposeOnboardingPending(latestAccount, accountKey)) {
            const marked = await settlePurposeOnboarding(latestAccount, 'not-asked', accountKey, { bounded: true });
            if (marked?.ok === false) return;
          }
          const navigationRequested = opened.navigationRequested === true;
          if (!navigationRequested) {
            onEnsureEnteredRoute?.();
          }
          state.portal.completeWorkspaceEntry({
            action: 'entered',
            accountKey,
            navigationRequested,
          });
          return;
        }
        if (opened?.code === 'ACCOUNT_CHANGED') return;
        state.portal.setWorkspaceState(
          {
            status: 'unavailable',
            destinations: [],
            unavailable: [],
            message: '배정된 작업 공간으로 이동하지 못했어요. 아래 단추를 눌러 다시 확인해 주세요.',
            canSwitchAccount: true,
            canContinuePersonal: true,
          },
          { accountKey },
        );
        return;
      }
    }

    state.portal.setWorkspaceState(
      mapAssignmentResultToWorkspace(res, { interactiveRecovery: false }),
      { accountKey },
    );
  }

  function performWorkspaceReturnRefreshIfNeeded() {
    const pending = state.pendingWorkspaceReturnRefresh;
    if (!pending || state.disposed || !state.portal) return false;
    const snap = state.portal.getState();
    if (snap.phase !== 'workspace') return false;
    state.pendingWorkspaceReturnRefresh = null;

    const { accountKey, expectedGen, fallbackCode } = pending;
    if (snap.accountKey !== accountKey) return true;
    const boundAccount = verifyBoundAccount(accountKey);
    if (!boundAccount) return true;
    const hasCustomResolver = typeof customBoundaries?.resolveAssignedDestination === 'function';
    const liveBinding = resolveCurrentCompanyBinding();
    if (liveBinding.accountGeneration !== expectedGen) return true;

    if (fallbackCode === 'LOGIN_REQUIRED' || fallbackCode === 'ACCOUNT_MISMATCH') {
      state.portal.setWorkspaceState(
        mapCompanyResolveErrorToWorkspace(fallbackCode, { interactiveRecovery: false }),
        { accountKey },
      );
    }

    if (liveBinding.mismatch || (!hasCustomResolver && !liveBinding.accountId)) {
      return true;
    }

    void refreshWorkspaceAfterReturn({
      accountKey,
      generation: snap.generation,
      expectedGen: liveBinding.accountGeneration,
      expectedSynkId: liveBinding.accountId,
    });
    return true;
  }

  function scheduleWorkspaceReturnRefresh() {
    let hops = 0;
    const check = () => {
      if (state.disposed || !state.pendingWorkspaceReturnRefresh || !state.portal) return;
      const phase = state.portal.getState()?.phase;
      if (phase === 'workspace') {
        performWorkspaceReturnRefreshIfNeeded();
        return;
      }
      if (phase === 'purpose' && hops < 6) {
        hops += 1;
        queueMicrotask(check);
        return;
      }
      state.pendingWorkspaceReturnRefresh = null;
    };
    queueMicrotask(check);
  }

  return {
    executeAssignmentResolution,
    lookupAssignedSpaces,
    performWorkspaceReturnRefreshIfNeeded,
    scheduleWorkspaceReturnRefresh,
  };
}
