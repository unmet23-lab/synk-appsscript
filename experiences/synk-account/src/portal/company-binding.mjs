import { SESSION_KEY } from './oauth.mjs';
import { UUID_PATTERN, extractVerifiedSynkId, generateMemoryUuid } from './identity.mjs';
import { adaptWebCompanyBinding, createDefaultWebCompanyBoundaries } from './company-boundaries.mjs';

export function createCompanyBinding({
  state, win, hostCrypto, getAccount, getStartupState, getSessionStorage, companyTransport, customBoundaries,
}) {
  let companyBinding = null;
  let syncedBindingGeneration = null;
  let syncedBoundAuthKey = null;
  let bindingHasSettledOnce = false;
  let lastCancelledGeneration = null;
  let cancellingCompanyEntry = false;

  function readPlatformSessionSnapshot() {
    let storage = null;
    if (typeof getSessionStorage === 'function') {
      try {
        storage = getSessionStorage();
      } catch {
        return { raw: null, error: true };
      }
    } else {
      try {
        storage = win?.sessionStorage ?? globalThis.sessionStorage ?? null;
      } catch {
        return { raw: null, error: true };
      }
    }

    if (storage === null || storage === undefined) {
      return { raw: null, error: false };
    }
    if (typeof storage !== 'object' || typeof storage.getItem !== 'function') {
      return { raw: null, error: true };
    }

    try {
      return { raw: storage.getItem(SESSION_KEY), error: false };
    } catch {
      return { raw: null, error: true };
    }
  }

  function isInvalidationBindingKey(authKey) {
    if (typeof authKey !== 'string' || !authKey) return false;
    return (
      authKey === '__invalid_signed_in__'
      || authKey === '__unbound__'
      || authKey === '__session_mismatch__'
      || authKey === '__switching_account__'
      || authKey.startsWith('__signing_in__:')
      || authKey.startsWith('__non_signed__:error:')
      || authKey.startsWith('__bound_error__:')
    );
  }

  function isSettledOrInvalidatedBindingKey(authKey) {
    if (typeof authKey !== 'string' || !authKey) return false;
    if (
      authKey.startsWith('__non_signed__:restoring:')
      || authKey.startsWith('__non_signed__:loading:')
    ) {
      return false;
    }
    return true;
  }

  function isAccountScopedPendingKey(authKey) {
    return typeof authKey === 'string' && authKey.startsWith('__restoring_account__:');
  }

  function canHoldBoundCompanySession(authKey) {
    if (typeof authKey !== 'string' || !authKey) return false;
    return (
      authKey.startsWith('__signed_out__:')
      || authKey.startsWith('__unconfigured__:')
      || authKey.startsWith('signed-in:')
    );
  }

  function computeNormalizedCompanyBindingSpec() {
    const account = getAccount?.() || null;
    const identity = account?.identity?.() || null;
    const rawStatus = identity?.status || getStartupState?.()?.status || 'restoring';
    const explicitIdentityGen = Number.isInteger(identity?.accountGeneration)
      ? identity.accountGeneration
      : 0;

    if (rawStatus === 'signed-in') {
      if (
        identity?.signedIn !== true
        || typeof identity.accountId !== 'string'
        || !identity.accountId.trim()
      ) {
        return {
          boundAuthKey: '__invalid_signed_in__',
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }

      const verifiedAccountKey = identity.accountId.trim();
      if (
        account?.isAccountBound !== undefined
        && account?.isAccountBound !== null
        && typeof account.isAccountBound !== 'function'
      ) {
        return {
          boundAuthKey: '__unbound__',
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }
      const hasAccountBoundFn = typeof account?.isAccountBound === 'function';
      let boundVerified = true;
      if (hasAccountBoundFn) {
        try {
          boundVerified = account.isAccountBound(verifiedAccountKey) === true;
        } catch {
          boundVerified = false;
        }
      }
      if (hasAccountBoundFn && !boundVerified) {
        return {
          boundAuthKey: '__unbound__',
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }

      const sessionSnapshot = readPlatformSessionSnapshot();
      const extracted = extractVerifiedSynkId({
        identity,
        rawSessionString: sessionSnapshot.raw,
        account,
        storageError: sessionSnapshot.error,
      });
      if (extracted.mismatch) {
        return {
          boundAuthKey: '__session_mismatch__',
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }

      const nextAccountId = extracted.synkId;
      return {
        boundAuthKey: `signed-in:${verifiedAccountKey}:${nextAccountId || 'no-synk-uuid'}:${explicitIdentityGen}`,
        boundVerifiedAccountKey: verifiedAccountKey,
        identityGeneration: explicitIdentityGen,
        accountId: nextAccountId,
        validSignedIn: true,
        mismatch: false,
      };
    }

    if (rawStatus === 'restoring' || rawStatus === 'loading') {
      const refreshingKey = typeof identity?.accountKey === 'string' && identity.accountKey.trim()
        ? identity.accountKey.trim()
        : null;
      if (refreshingKey) {
        if (
          companyBinding
          && companyBinding.validSignedIn === true
          && !companyBinding.mismatch
          && companyBinding.boundVerifiedAccountKey === refreshingKey
          && companyBinding.boundIdentityGeneration === explicitIdentityGen
        ) {
          return {
            boundAuthKey: companyBinding.boundAuthKey,
            boundVerifiedAccountKey: companyBinding.boundVerifiedAccountKey,
            identityGeneration: companyBinding.boundIdentityGeneration,
            accountId: companyBinding.accountId,
            validSignedIn: true,
            mismatch: false,
          };
        }
        return {
          boundAuthKey: `__restoring_account__:${refreshingKey}:${explicitIdentityGen}`,
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }
      if (
        companyBinding
        && companyBinding.validSignedIn === false
        && !companyBinding.mismatch
        && companyBinding.boundVerifiedAccountKey === null
        && companyBinding.accountId === null
        && (
          companyBinding.boundAuthKey === `__signed_out__:${explicitIdentityGen}`
          || companyBinding.boundAuthKey === `__unconfigured__:${explicitIdentityGen}`
        )
      ) {
        return {
          boundAuthKey: companyBinding.boundAuthKey,
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: false,
        };
      }
      return {
        boundAuthKey: `__non_signed__:${rawStatus}:${explicitIdentityGen}`,
        boundVerifiedAccountKey: null,
        accountId: null,
        validSignedIn: false,
        mismatch: false,
      };
    }

    if (rawStatus === 'signing-in') {
      return {
        boundAuthKey: `__signing_in__:${explicitIdentityGen}`,
        boundVerifiedAccountKey: null,
        accountId: null,
        validSignedIn: false,
        mismatch: true,
      };
    }

    if (rawStatus === 'error') {
      const boundErrorKey = typeof identity?.accountKey === 'string' && identity.accountKey.trim()
        ? identity.accountKey.trim()
        : null;
      if (boundErrorKey) {
        return {
          boundAuthKey: `__bound_error__:${boundErrorKey}:${explicitIdentityGen}`,
          boundVerifiedAccountKey: null,
          accountId: null,
          validSignedIn: false,
          mismatch: true,
        };
      }
      return {
        boundAuthKey: `__non_signed__:error:${explicitIdentityGen}`,
        boundVerifiedAccountKey: null,
        accountId: null,
        validSignedIn: false,
        mismatch: false,
      };
    }

    if (rawStatus === 'unconfigured') {
      return {
        boundAuthKey: `__unconfigured__:${explicitIdentityGen}`,
        boundVerifiedAccountKey: null,
        accountId: null,
        validSignedIn: false,
        mismatch: false,
      };
    }

    return {
      boundAuthKey: `__signed_out__:${explicitIdentityGen}`,
      boundVerifiedAccountKey: null,
      accountId: null,
      validSignedIn: false,
      mismatch: false,
    };
  }

  function resolveCurrentCompanyBinding({ forceNewGeneration = false } = {}) {
    if (state.disposed) {
      return {
        accountGeneration: companyBinding?.accountGeneration || generateMemoryUuid(hostCrypto),
        accountId: null,
        validSignedIn: false,
        mismatch: true,
        disposed: true,
      };
    }

    const nextSpec = computeNormalizedCompanyBindingSpec();
    if (
      forceNewGeneration
      || companyBinding === null
      || companyBinding.boundAuthKey !== nextSpec.boundAuthKey
    ) {
      companyBinding = {
        accountGeneration: generateMemoryUuid(hostCrypto),
        boundAuthKey: nextSpec.boundAuthKey,
        boundVerifiedAccountKey: nextSpec.boundVerifiedAccountKey,
        boundIdentityGeneration: nextSpec.identityGeneration ?? null,
        accountId: nextSpec.accountId,
        validSignedIn: nextSpec.validSignedIn,
        mismatch: nextSpec.mismatch,
      };
    }

    return {
      accountGeneration: companyBinding.accountGeneration,
      accountId: companyBinding.accountId,
      validSignedIn: companyBinding.validSignedIn,
      mismatch: companyBinding.mismatch,
    };
  }

  let boundaries = null;

  function requestCancelCompanyEntry({
    reasonGeneration = null,
    preserveVerifiedResolution = false,
  } = {}) {
    if (state.disposed || cancellingCompanyEntry) return false;
    const preserve = preserveVerifiedResolution === true && reasonGeneration === null;
    const hasActiveEntry = state.entrySeq > state.cancelledEntrySeq;

    if (preserve) {
      if (!hasActiveEntry && !state.hasPreservedCompanyResolution) {
        return false;
      }
      state.cancelledEntrySeq = state.entrySeq;
      state.hasPreservedCompanyResolution = true;
      cancellingCompanyEntry = true;
      try {
        boundaries?.cancelCompanyEntry?.({ preserveVerifiedResolution: true });
        return true;
      } finally {
        cancellingCompanyEntry = false;
      }
    }

    state.pendingWorkspaceReturnRefresh = null;
    const hasPendingOrPreserved = hasActiveEntry || state.hasPreservedCompanyResolution;
    if (reasonGeneration !== null) {
      if (lastCancelledGeneration === reasonGeneration && !hasPendingOrPreserved) {
        return false;
      }
      lastCancelledGeneration = reasonGeneration;
    } else if (!hasPendingOrPreserved) {
      return false;
    }
    state.cancelledEntrySeq = state.entrySeq;
    state.hasPreservedCompanyResolution = false;
    cancellingCompanyEntry = true;
    try {
      boundaries?.cancelCompanyEntry?.();
      return true;
    } finally {
      cancellingCompanyEntry = false;
    }
  }

  function syncBindingCancellationIfNeeded({ isInitialMount = false } = {}) {
    resolveCurrentCompanyBinding();
    if (isInitialMount) {
      syncedBindingGeneration = companyBinding.accountGeneration;
      syncedBoundAuthKey = companyBinding.boundAuthKey;
      bindingHasSettledOnce = isSettledOrInvalidatedBindingKey(companyBinding.boundAuthKey);
      return false;
    }
    if (companyBinding.accountGeneration === syncedBindingGeneration) {
      return false;
    }
    const prevGen = syncedBindingGeneration;
    const prevKey = syncedBoundAuthKey;
    const nextKey = companyBinding.boundAuthKey;
    const hasActiveEntry = state.entrySeq > state.cancelledEntrySeq;
    const shouldCancel =
      hasActiveEntry
      || state.hasPreservedCompanyResolution
      || canHoldBoundCompanySession(prevKey)
      || (bindingHasSettledOnce && isInvalidationBindingKey(nextKey))
      || isAccountScopedPendingKey(prevKey);
    syncedBindingGeneration = companyBinding.accountGeneration;
    syncedBoundAuthKey = nextKey;
    bindingHasSettledOnce = bindingHasSettledOnce || isSettledOrInvalidatedBindingKey(nextKey);
    if (shouldCancel) {
      requestCancelCompanyEntry({ reasonGeneration: prevGen });
      return true;
    }
    return false;
  }

  function invalidateCompanyBinding({ cancelActive = true, markPendingSwitch = false } = {}) {
    if (state.disposed) return;
    const prevGen = syncedBindingGeneration ?? companyBinding?.accountGeneration ?? null;
    if (markPendingSwitch) {
      state.observedPendingAccountId = null;
      companyBinding = {
        accountGeneration: generateMemoryUuid(hostCrypto),
        boundAuthKey: '__switching_account__',
        boundVerifiedAccountKey: null,
        boundIdentityGeneration: null,
        accountId: null,
        validSignedIn: false,
        mismatch: true,
      };
    } else {
      resolveCurrentCompanyBinding({ forceNewGeneration: true });
    }
    syncedBindingGeneration = companyBinding.accountGeneration;
    syncedBoundAuthKey = companyBinding.boundAuthKey;
    bindingHasSettledOnce = isSettledOrInvalidatedBindingKey(companyBinding.boundAuthKey);
    if (cancelActive) {
      requestCancelCompanyEntry({ reasonGeneration: prevGen });
    }
  }

  boundaries = {
    ...createDefaultWebCompanyBoundaries({
      windowRef: win,
      cryptoRef: hostCrypto,
      transport: companyTransport,
      getBinding() {
        return adaptWebCompanyBinding(resolveCurrentCompanyBinding());
      },
    }),
    ...(customBoundaries && typeof customBoundaries === 'object' ? customBoundaries : {}),
  };

  return {
    boundaries,
    get boundVerifiedAccountKey() { return companyBinding?.boundVerifiedAccountKey; },
    resolveCurrentCompanyBinding,
    requestCancelCompanyEntry,
    syncBindingCancellationIfNeeded,
    invalidateCompanyBinding,
  };
}
