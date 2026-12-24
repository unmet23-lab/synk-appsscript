import { normalizePurposeOnboarding } from '../platform-account.mjs';

export const PORTAL_COMPLETION_WAIT_MS = 350;
const TIME_LIMIT_SENTINEL = Symbol('portal-completion-wait-limit');

export function normalizeWebPortalAuth(identity, { startupState = null, generation = 1, reducedMotion } = {}) {
  const motionField = typeof reducedMotion === 'boolean' ? { reducedMotion } : {};
  const source = identity && typeof identity === 'object' ? identity : null;
  const fallback = startupState && typeof startupState === 'object' ? startupState : null;

  const rawStatus = source?.status || fallback?.status || 'restoring';
  const verifiedAccountId = source?.signedIn === true
    && source.status === 'signed-in'
    && typeof source.accountId === 'string'
    && source.accountId.trim()
    ? source.accountId.trim()
    : null;
  const boundAccountKey = typeof source?.accountKey === 'string' && source.accountKey.trim()
    ? source.accountKey.trim()
    : null;

  if (rawStatus === 'unconfigured') {
    return {
      status: 'unconfigured',
      generation,
      accountKey: null,
      onboarding: { purpose: 'none' },
      errorMessage: fallback?.message || '이 화면에는 로그인 설정이 아직 없어요. 앱과 혜택은 로그인 없이 볼 수 있어요.',
      retryable: false,
      ...motionField,
    };
  }

  if (rawStatus === 'signed-in') {
    if (!verifiedAccountId) {
      return {
        status: 'error',
        generation,
        accountKey: null,
        onboarding: { purpose: 'none' },
        errorMessage: '계정 식별 정보를 확인하지 못했어요. 다시 시도해 주세요.',
        retryable: true,
        ...motionField,
      };
    }
    return {
      status: 'signed-in',
      generation,
      accountKey: verifiedAccountId,
      onboarding: {
        purpose: normalizePurposeOnboarding(source?.onboarding),
      },
      ...motionField,
    };
  }

  if (rawStatus === 'restoring' || rawStatus === 'loading') {
    return {
      status: 'restoring',
      generation,
      ...(boundAccountKey ? { accountKey: boundAccountKey } : {}),
      onboarding: { purpose: 'none' },
      ...motionField,
    };
  }

  if (rawStatus === 'signing-in') {
    return {
      status: 'signing-in',
      generation,
      ...(boundAccountKey ? { accountKey: boundAccountKey } : {}),
      onboarding: { purpose: 'none' },
      ...motionField,
    };
  }

  if (rawStatus === 'error') {
    const errorMessage = source?.error?.message
      || fallback?.message
      || '계정 서버에 닿지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    const retryable = source?.error ? source.error.retryable !== false : true;
    return {
      status: 'error',
      generation,
      ...(boundAccountKey ? { accountKey: boundAccountKey } : retryable ? {} : { accountKey: null }),
      onboarding: { purpose: 'none' },
      errorMessage,
      retryable,
      ...motionField,
    };
  }

  return {
    status: 'signed-out',
    generation,
    accountKey: null,
    onboarding: { purpose: 'none' },
    errorMessage: '',
    retryable: false,
    ...motionField,
  };
}

export function createPortalAccount({
  state, company, getAccount, getStartupState, getReducedMotion, completionWaitMs,
}) {
  const { resolveCurrentCompanyBinding, syncBindingCancellationIfNeeded } = company;
  let lastAccountInstance = null;
  let lastAccountGeneration = 0;
  let lastVerifiedKey = null;

  function extractIdentityTrackingKey(identity) {
    if (typeof identity?.accountKey === 'string' && identity.accountKey.trim()) {
      return identity.accountKey.trim();
    }
    if (
      identity?.signedIn === true
      && identity.status === 'signed-in'
      && typeof identity.accountId === 'string'
      && identity.accountId.trim()
    ) {
      return identity.accountId.trim();
    }
    return null;
  }

  function advanceGenerationForAccount(account, identity, { bindingInvalidated = false } = {}) {
    const accountGen = Number.isInteger(identity?.accountGeneration) ? identity.accountGeneration : 0;
    const verifiedKey = extractIdentityTrackingKey(identity);

    if (account !== lastAccountInstance) {
      if (lastAccountInstance !== null) {
        state.observedPendingAccountId = null;
        if (verifiedKey !== lastVerifiedKey || accountGen !== lastAccountGeneration || bindingInvalidated) {
          state.hostGeneration += 1;
        }
      }
      lastAccountInstance = account;
      lastAccountGeneration = accountGen;
      lastVerifiedKey = verifiedKey;
      return state.hostGeneration;
    }

    if (accountGen !== lastAccountGeneration || verifiedKey !== lastVerifiedKey || bindingInvalidated) {
      state.hostGeneration += 1;
      lastAccountGeneration = accountGen;
      lastVerifiedKey = verifiedKey;
    }
    return state.hostGeneration;
  }

  function buildNormalizedAuth({ cancelOnBindingChange = false, isInitialMount = false } = {}) {
    const account = getAccount?.() || null;
    const identity = account?.identity?.() || null;
    resolveCurrentCompanyBinding();
    let bindingInvalidated = false;
    if (isInitialMount) {
      syncBindingCancellationIfNeeded({ isInitialMount: true });
    } else if (cancelOnBindingChange) {
      bindingInvalidated = syncBindingCancellationIfNeeded();
    }
    const generation = advanceGenerationForAccount(account, identity, { bindingInvalidated });
    syncObservedPendingOnboarding(identity);
    return normalizeWebPortalAuth(identity, {
      startupState: getStartupState?.() || null,
      generation,
      ...(typeof getReducedMotion === 'function' ? { reducedMotion: Boolean(getReducedMotion()) } : {}),
    });
  }

  function verifyBoundAccount(expectedAccountId) {
    if (typeof expectedAccountId !== 'string') return null;
    const trimmed = expectedAccountId.trim();
    if (!trimmed) return null;
    const account = getAccount?.();
    if (!account || typeof account !== 'object') return null;
    if (account.isAccountBound !== undefined && account.isAccountBound !== null) {
      if (typeof account.isAccountBound !== 'function') return null;
      try {
        return account.isAccountBound(trimmed) === true ? account : null;
      } catch {
        return null;
      }
    }
    const live = account.identity?.();
    return live?.signedIn === true && live.status === 'signed-in' && live.accountId === trimmed
      ? account
      : null;
  }

  function syncObservedPendingOnboarding(identity) {
    if (!identity || typeof identity !== 'object') return;
    if (
      identity.signedIn === true
      && identity.status === 'signed-in'
      && typeof identity.accountId === 'string'
      && identity.accountId.trim()
    ) {
      const key = identity.accountId.trim();
      if (normalizePurposeOnboarding(identity.onboarding) === 'pending') {
        state.observedPendingAccountId = key;
      } else if (state.observedPendingAccountId === key) {
        state.observedPendingAccountId = null;
      }
      return;
    }
    if (
      identity.status === 'signed-out'
      || identity.status === 'unconfigured'
      || identity.status === 'signing-in'
    ) {
      state.observedPendingAccountId = null;
      return;
    }
    const trackingKey = extractIdentityTrackingKey(identity);
    if (trackingKey && state.observedPendingAccountId && trackingKey !== state.observedPendingAccountId) {
      state.observedPendingAccountId = null;
    }
  }

  function isPurposeOnboardingPending(boundAccount, expectedAccountId) {
    if (typeof expectedAccountId !== 'string' || !expectedAccountId.trim()) return false;
    const trimmed = expectedAccountId.trim();
    const live = boundAccount?.identity?.() || null;
    if (live?.signedIn === true && live.status === 'signed-in' && live.accountId === trimmed) {
      const pending = normalizePurposeOnboarding(live.onboarding) === 'pending';
      if (pending) {
        state.observedPendingAccountId = trimmed;
      } else if (state.observedPendingAccountId === trimmed) {
        state.observedPendingAccountId = null;
      }
      return pending;
    }
    return state.observedPendingAccountId === trimmed;
  }

  function resolveEnteringPurposeMode(boundAccount, expectedAccountId) {
    return isPurposeOnboardingPending(boundAccount, expectedAccountId)
      ? 'onboarding'
      : 'existing';
  }

  async function settlePurposeOnboarding(account, outcome, expectedAccountId, { bounded = false } = {}) {
    const trimmedExpected = typeof expectedAccountId === 'string' ? expectedAccountId.trim() : '';
    if (typeof account?.completePurposeOnboarding !== 'function') {
      if (!verifyBoundAccount(expectedAccountId)) {
        return { ok: false, code: 'ACCOUNT_CHANGED', message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.' };
      }
      if (trimmedExpected && state.observedPendingAccountId === trimmedExpected) {
        state.observedPendingAccountId = null;
      }
      return { ok: true, persisted: false };
    }

    const completionTask = account.completePurposeOnboarding(outcome, {
      accountId: expectedAccountId,
      keepalive: true,
    });

    if (!bounded || !(Number.isFinite(completionWaitMs) && completionWaitMs >= 0)) {
      const directResult = await completionTask;
      if (directResult?.ok !== false && trimmedExpected && state.observedPendingAccountId === trimmedExpected) {
        state.observedPendingAccountId = null;
      }
      return directResult;
    }

    let timerId = null;
    const raced = await Promise.race([
      completionTask,
      new Promise(resolve => {
        timerId = setTimeout(() => resolve(TIME_LIMIT_SENTINEL), completionWaitMs);
      }),
    ]).finally(() => {
      if (timerId !== null) clearTimeout(timerId);
    });

    if (raced === TIME_LIMIT_SENTINEL) {
      if (!verifyBoundAccount(expectedAccountId)) {
        return {
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: '계정 연결이 바뀌었어요. 다시 확인해 주세요.',
        };
      }
      if (trimmedExpected && state.observedPendingAccountId === trimmedExpected) {
        state.observedPendingAccountId = null;
      }
      return { ok: true, deferred: true };
    }

    if (raced?.ok !== false && trimmedExpected && state.observedPendingAccountId === trimmedExpected) {
      state.observedPendingAccountId = null;
    }
    return raced;
  }

  return {
    buildNormalizedAuth,
    verifyBoundAccount,
    syncObservedPendingOnboarding,
    isPurposeOnboardingPending,
    resolveEnteringPurposeMode,
    settlePurposeOnboarding,
  };
}
