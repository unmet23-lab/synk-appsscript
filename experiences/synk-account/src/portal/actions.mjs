import { pausePlatformAutoLogin } from '../platform-login-return.mjs';
import { normalizePortalWorkspaceDestination } from '../../../../desktop/renderer/portal-entry.mjs';
import { mapCompanyResolveErrorToWorkspace } from './company-boundaries.mjs';
import { isExplicitPlatformRouteHash, resolveWebPurposeTarget } from './navigation.mjs';
import { SESSION_KEY } from './oauth.mjs';
import { isVisibleElement } from './lifecycle.mjs';

export function createPortalActions({
  state, company, account, navigation, oauth, assignments, invite, customBoundaries,
  resolveSessionStorage, resolveLocalStorage, getAccount, onRetryAuth, onSwitchAccount,
  onTrackAppLaunch, onEnsureEnteredRoute, onActiveChange,
}) {
  const {
    boundaries, resolveCurrentCompanyBinding, requestCancelCompanyEntry,
    syncBindingCancellationIfNeeded, invalidateCompanyBinding,
  } = company;
  const {
    buildNormalizedAuth,
    verifyBoundAccount, syncObservedPendingOnboarding, isPurposeOnboardingPending,
    resolveEnteringPurposeMode, settlePurposeOnboarding,
  } = account;
  const { navigateExternal, navigateHash, openNewTab, readCurrentHash } = navigation;
  const { clearNoticeKindAttr, clearPendingWebOAuthState, startWebOAuth } = oauth;
  const {
    executeAssignmentResolution, lookupAssignedSpaces,
    performWorkspaceReturnRefreshIfNeeded, scheduleWorkspaceReturnRefresh,
  } = assignments;
  let pendingNavigationHold = false;

  return {
    onActiveChange(active, detail) {
      if (!active || detail?.phase !== 'invite') {
        invite.resetSubmittedInvite();
      }
      if (!active || detail?.phase === 'entered') {
        state.hasCompletedPortalEntry = true;
        if (state.hasPreservedCompanyResolution || state.pendingWorkspaceReturnRefresh) {
          requestCancelCompanyEntry();
        }
      } else if (detail?.phase === 'workspace' && state.pendingWorkspaceReturnRefresh) {
        performWorkspaceReturnRefreshIfNeeded();
      } else if (
        (detail?.phase === 'welcome' || detail?.phase === 'auth' || detail?.phase === 'signing-in')
        && (state.hasPreservedCompanyResolution || state.pendingWorkspaceReturnRefresh)
      ) {
        requestCancelCompanyEntry();
      }
      if (active && detail?.phase === 'entered') {
        pendingNavigationHold = true;
      } else if (!active) {
        const shouldEnsureEnteredRoute = pendingNavigationHold && detail?.phase === 'entered';
        pendingNavigationHold = false;
        if (shouldEnsureEnteredRoute) {
          onEnsureEnteredRoute?.();
        }
      } else {
        pendingNavigationHold = false;
      }
      onActiveChange?.(active, detail);
      if (!active && state.authTriggerEl) {
        const restoreTarget = state.authTriggerEl;
        state.authTriggerEl = null;
        if (restoreTarget.isConnected && isVisibleElement(restoreTarget)) {
          restoreTarget.focus?.({ preventScroll: true });
        }
      }
    },

    onGoogleSignIn: () => startWebOAuth('google'),
    onEmailSignIn: () => startWebOAuth('email'),
    onSignUp: () => startWebOAuth('signup'),

    async onCancelSignIn() {
      state.authIntentSeq += 1;
      invalidateCompanyBinding({ cancelActive: true });
      clearPendingWebOAuthState();
      return { ok: true };
    },

    async onRetry() {
      state.authIntentSeq += 1;
      if (typeof onRetryAuth === 'function') {
        await onRetryAuth();
      } else {
        await getAccount?.()?.refresh?.();
      }
      const next = buildNormalizedAuth({ cancelOnBindingChange: true });
      if (next.status === 'error') {
        return { ok: false, message: next.errorMessage };
      }
      return { ok: true };
    },

    async onSwitchAccount() {
      state.portalUserInteracted = true;
      state.authIntentSeq += 1;
      pausePlatformAutoLogin(resolveLocalStorage());
      invalidateCompanyBinding({ cancelActive: true, markPendingSwitch: true });
      clearPendingWebOAuthState();
      try {
        if (typeof onSwitchAccount === 'function') {
          await onSwitchAccount();
          return;
        }
        const storage = resolveSessionStorage();
        try {
          storage?.removeItem?.(SESSION_KEY);
        } catch {
          // 저장소 삭제 실패 시 아래 refresh가 상태를 다시 읽는다.
        }
        await getAccount?.()?.refresh?.();
      } finally {
        if (!state.disposed) {
          syncBindingCancellationIfNeeded();
        }
      }
    },

    async onBrowse() {
      state.portalUserInteracted = true;
      clearNoticeKindAttr();
      requestCancelCompanyEntry();
      if (state.hasCompletedPortalEntry || isExplicitPlatformRouteHash(readCurrentHash())) {
        onEnsureEnteredRoute?.();
        return { ok: true };
      }
      return { ok: true, action: 'purpose' };
    },

    // 로그인 뒤에는 작업 공간 고르기도 제품 고르기도 없이 플랫폼으로 들어간다. 회사 공간은 열지 않는다.
    // 들어간 뒤 배정을 조용히 한 번 조회해(lookupAssignedSpaces) 배정된 계정에만 홈 「회사 공간」 칸을 세운다. 처음 오는 사람은 초대코드로만 들어온다(유호님 11-21, PC 앱과 같게).
    // 가려던 주소(#solio/… 같은 딥링크)가 있으면 그대로 두고, 없으면 홈이다. 온보딩이 남은 계정은 묻지 않았다는 값을 남긴다
    // 실패 글은 여기서 채운다. 얼굴의 기본 글은 「배정된 작업 공간을 …」이라 이제 틀린 까닭이 된다(카본 web-no-chooser-20261121 A1)
    async onEnter({ accountKey }) {
      const enterFailed = { ok: false, code: 'ENTER_FAILED', message: 'SYNK에 들어가지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
      const accountChanged = { ok: false, code: 'ACCOUNT_CHANGED', message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.' };
      try {
        requestCancelCompanyEntry();
        const boundAccount = verifyBoundAccount(accountKey);
        if (!boundAccount) return accountChanged;
        syncObservedPendingOnboarding(boundAccount.identity?.());
        if (isPurposeOnboardingPending(boundAccount, accountKey)) {
          const marked = await settlePurposeOnboarding(boundAccount, 'not-asked', accountKey, { bounded: true });
          if (marked?.ok === false) {
            const message = typeof marked.message === 'string' && marked.message.trim() ? marked.message.trim() : enterFailed.message;
            return { ...marked, message };
          }
          if (!verifyBoundAccount(accountKey)) return accountChanged;
        }
        onEnsureEnteredRoute?.();
        lookupAssignedSpaces(accountKey);
        return { ok: true };
      } catch {
        return enterFailed;
      }
    },

    onRetryWorkspace(context) {
      const currentStatus =
        context?.workspace?.status
        || state.portal?.getState?.()?.workspace?.status
        || null;
      const interactiveRecovery =
        currentStatus === 'login_required'
        || currentStatus === 'account_mismatch'
        || currentStatus === 'popup_blocked';
      requestCancelCompanyEntry();
      return executeAssignmentResolution({
        accountKey: context?.accountKey,
        generation: context?.generation,
        interactiveRecovery,
        previousWorkspaceStatus: currentStatus,
      });
    },

    onSelectWorkspace(destination, context) {
      const accountKey = context?.accountKey;
      const boundAccount = verifyBoundAccount(accountKey);
      if (!boundAccount) {
        return Promise.resolve({
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        });
      }

      const liveBinding = resolveCurrentCompanyBinding();
      if (liveBinding.mismatch) {
        return Promise.resolve({
          ok: false,
          code: 'ACCOUNT_MISMATCH',
          message: '로그인 계정 정보가 바뀌었어요. 계정을 다시 확인해 주세요.',
          workspace: {
            status: 'account_mismatch',
            destinations: [],
            unavailable: [],
            canSwitchAccount: true,
            canContinuePersonal: true,
          },
        });
      }
      const expectedGen = liveBinding.accountGeneration;

      const normalizedDest = normalizePortalWorkspaceDestination(destination);
      if (!normalizedDest) {
        return Promise.resolve({
          ok: false,
          code: 'INVALID_INPUT',
          message: '선택한 작업 공간을 찾지 못했어요. 다시 선택해 주세요.',
        });
      }

      // 직전 확정 결과에 포함된 고정 목적지로 같은 탭 이동을 요청한다.
      const pendingOpen = boundaries.openAssignedDestination?.(normalizedDest);

      return (async () => {
        const opened = await Promise.resolve(pendingOpen);
        if (!opened || opened.ok === false) {
          if (opened?.code === 'ACCOUNT_CHANGED') {
            return {
              ok: false,
              code: 'ACCOUNT_CHANGED',
              message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
            };
          }
          return {
            ok: false,
            code: opened?.code || 'HANDOFF_UNAVAILABLE',
            message: '선택한 작업 공간으로 이동하지 못했어요. 아래 작업 공간 다시 확인을 눌러 다시 시도해 주세요.',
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

        if (isPurposeOnboardingPending(verifiedAfter, accountKey)) {
          const marked = await settlePurposeOnboarding(verifiedAfter, 'not-asked', accountKey, { bounded: true });
          if (marked?.ok === false) return marked;
        }

        const navigationRequested = opened.navigationRequested === true;
        if (!navigationRequested) {
          onEnsureEnteredRoute?.();
        }
        return {
          ok: true,
          destination: normalizedDest,
          navigationRequested,
        };
      })();
    },

    async onContinuePersonal(context) {
      if (!state.disposed) {
        syncBindingCancellationIfNeeded();
      }
      const accountKey = context?.accountKey;
      const boundAccount = verifyBoundAccount(accountKey);
      if (!boundAccount) {
        requestCancelCompanyEntry();
        return {
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        };
      }

      const trimmedAccountKey = typeof accountKey === 'string' ? accountKey.trim() : '';
      const liveBinding = resolveCurrentCompanyBinding();
      const hasCustomResolver = typeof customBoundaries?.resolveAssignedDestination === 'function';
      const snap = state.portal?.getState?.() || null;
      const currentWorkspace = snap?.phase === 'workspace' && snap?.accountKey === accountKey
        ? snap.workspace
        : context?.workspace || null;
      const canPreserveVerified =
        !liveBinding.mismatch
        && liveBinding.validSignedIn === true
        && (Boolean(liveBinding.accountId) || hasCustomResolver)
        && company.boundVerifiedAccountKey === trimmedAccountKey
        && (currentWorkspace?.status === 'resolved' || currentWorkspace?.status === 'partial')
        && Array.isArray(currentWorkspace.destinations)
        && currentWorkspace.destinations.length > 0;

      if (canPreserveVerified) {
        state.pendingWorkspaceReturnRefresh = null;
        requestCancelCompanyEntry({ preserveVerifiedResolution: true });
      } else {
        requestCancelCompanyEntry();
      }

      syncObservedPendingOnboarding(boundAccount.identity?.());
      const purposeMode = resolveEnteringPurposeMode(boundAccount, accountKey);

      if (!canPreserveVerified && purposeMode === 'existing') {
        const unverifiedStatus = currentWorkspace?.status || null;
        if (unverifiedStatus === 'login_required' || unverifiedStatus === 'account_mismatch') {
          const fallbackCode = unverifiedStatus === 'login_required'
            ? 'LOGIN_REQUIRED'
            : 'ACCOUNT_MISMATCH';
          if (snap?.phase === 'workspace' && snap?.accountKey === accountKey) {
            state.portal.setWorkspaceState(
              mapCompanyResolveErrorToWorkspace(fallbackCode, { interactiveRecovery: false }),
              { accountKey },
            );
          }
          if (!liveBinding.mismatch && (Boolean(liveBinding.accountId) || hasCustomResolver)) {
            state.pendingWorkspaceReturnRefresh = {
              accountKey,
              expectedGen: liveBinding.accountGeneration,
              fallbackCode,
            };
          }
        }
      }

      return {
        ok: true,
        action: 'purpose',
        purposeMode,
      };
    },

    onCancelInvite() {
      requestCancelCompanyEntry();
    },

    async onSelectPurpose(purposeId, context) {
      const isEntering = context?.origin === 'entering';
      const isExistingEntering = isEntering && context?.purposeMode === 'existing';
      const boundAccount = isEntering ? verifyBoundAccount(context.accountKey) : null;
      if (isEntering && !boundAccount) {
        requestCancelCompanyEntry();
        return {
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        };
      }
      if (isExistingEntering && purposeId === 'home') {
        return {
          ok: false,
          code: 'UNKNOWN_PURPOSE',
          message: '선택한 화면을 찾지 못했어요. 다시 선택해 주세요.',
        };
      }

      const currentIdentity = isEntering
        ? boundAccount.identity?.()
        : getAccount?.()?.identity?.();
      const target = resolveWebPurposeTarget(purposeId, { identity: currentIdentity });
      if (!target) {
        return {
          ok: false,
          code: 'UNKNOWN_PURPOSE',
          message: '선택한 화면을 찾지 못했어요. 다시 선택해 주세요.',
        };
      }

      if (target.kind === 'new-tab') {
        const opened = openNewTab(target.href);
        if (!opened || opened.ok === false) {
          return {
            ok: false,
            code: opened?.code || 'POPUP_BLOCKED',
            message: opened?.message || '새 창이 차단됐어요. 브라우저에서 새 창을 허용한 뒤 다시 눌러 주세요.',
          };
        }
        if (target.trackAppId) {
          onTrackAppLaunch?.(target.trackAppId);
        }
        if (isEntering) {
          if (!isExistingEntering && isPurposeOnboardingPending(boundAccount, context.accountKey)) {
            const completed = await settlePurposeOnboarding(boundAccount, 'chosen', context.accountKey, { bounded: false });
            if (completed?.ok === false) return completed;
          } else if (!verifyBoundAccount(context.accountKey)) {
            requestCancelCompanyEntry();
            return {
              ok: false,
              code: 'ACCOUNT_CHANGED',
              message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
            };
          }
        }
        requestCancelCompanyEntry();
        onEnsureEnteredRoute?.();
        return { ok: true, destination: target.href };
      }

      if (isEntering) {
        if (!isExistingEntering && isPurposeOnboardingPending(boundAccount, context.accountKey)) {
          const completed = await settlePurposeOnboarding(boundAccount, 'chosen', context.accountKey, { bounded: true });
          if (completed?.ok === false) return completed;
        }
        if (!verifyBoundAccount(context.accountKey)) {
          requestCancelCompanyEntry();
          return {
            ok: false,
            code: 'ACCOUNT_CHANGED',
            message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
          };
        }
      }

      requestCancelCompanyEntry();
      if (target.trackAppId) {
        onTrackAppLaunch?.(target.trackAppId);
      }

      if (target.kind === 'same-tab') {
        navigateExternal(target.href);
        return { ok: true, destination: target.href };
      }

      state.authTriggerEl = null;
      navigateHash(target.hash);
      return { ok: true, destination: target.hash };
    },

    async onDismissPurpose(context) {
      if (context?.origin !== 'entering') {
        return { ok: true };
      }
      const boundAccount = verifyBoundAccount(context.accountKey);
      if (!boundAccount) {
        requestCancelCompanyEntry();
        return {
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        };
      }
      if (context?.purposeMode === 'existing') {
        if (
          state.pendingWorkspaceReturnRefresh
          && state.pendingWorkspaceReturnRefresh.accountKey === context.accountKey
        ) {
          scheduleWorkspaceReturnRefresh();
        } else {
          state.pendingWorkspaceReturnRefresh = null;
        }
        return { ok: true, action: 'return' };
      }
      requestCancelCompanyEntry();
      if (isPurposeOnboardingPending(boundAccount, context.accountKey)) {
        const completed = await settlePurposeOnboarding(boundAccount, 'skipped', context.accountKey, { bounded: true });
        if (completed?.ok === false) return completed;
        if (!verifyBoundAccount(context.accountKey)) {
          return {
            ok: false,
            code: 'ACCOUNT_CHANGED',
            message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
          };
        }
      }
      onEnsureEnteredRoute?.();
      return { ok: true };
    },
  };
}
