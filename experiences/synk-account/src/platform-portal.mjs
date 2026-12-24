import { beginOAuth } from './core.mjs';
import {
  rememberPlatformLogin,
  clearPlatformLoginIntent,
  takePlatformLoginNotice,
} from './platform-login-return.mjs';
import { mountPortalEntry } from '../../../desktop/renderer/portal-entry.mjs';
import { createPortalNavigation } from './portal/navigation.mjs';
import { createCompanyBinding } from './portal/company-binding.mjs';
import { createPortalAccount, PORTAL_COMPLETION_WAIT_MS } from './portal/account.mjs';
import { createPortalOAuth } from './portal/oauth.mjs';
import { createWorkspaceAssignments } from './portal/assignments.mjs';
import { createPortalInvite } from './portal/invite.mjs';
import { createPortalActions } from './portal/actions.mjs';
import { attachPortalLifecycle } from './portal/lifecycle.mjs';

export {
  isPortalActive,
  PORTAL_SHIFT_URL,
  PORTAL_WORKSPACE_ITEMS,
  PORTAL_WORKSPACE_STATUSES,
  normalizePortalWorkspaceDestination,
  normalizePortalWorkspaceState,
  validatePortalInviteInput,
} from '../../../desktop/renderer/portal-entry.mjs';
export { PORTAL_COMPLETION_WAIT_MS };
export { normalizeWebPortalAuth } from './portal/account.mjs';
export { extractVerifiedSynkId } from './portal/identity.mjs';
export { adaptWebCompanyBinding, createDefaultWebCompanyBoundaries } from './portal/company-boundaries.mjs';
export {
  isExplicitPlatformRouteHash,
  normalizePortalReturnHash,
  resolveWebPurposeTarget,
} from './portal/navigation.mjs';

export function mountWebPortalHost({
  root,
  hostElements,
  bypass = false,
  getConfig = () => null,
  ensureConfigReady = null,
  getAccount = () => null,
  getStartupState = () => null,
  getSessionStorage,
  getLocalStorage,
  getReducedMotion,
  cryptoRef: customCryptoRef = null,
  beginOAuthFn = beginOAuth,
  rememberLoginFn = rememberPlatformLogin,
  clearLoginIntentFn = clearPlatformLoginIntent,
  takeLoginNoticeFn = takePlatformLoginNotice,
  nowFn = () => Date.now(),
  completionWaitMs = PORTAL_COMPLETION_WAIT_MS,
  onRetryAuth,
  onSwitchAccount,
  onNavigateExternal,
  onReplaceExternal,
  onNavigateHash,
  onOpenNewTab,
  onTrackAppLaunch,
  onEnsureEnteredRoute,
  onActiveChange,
  onAssignedSpaces,
  companyTransport = null,
  companyBoundaries: customBoundaries = null,
} = {}) {
  if (!root) {
    return {
      getState: () => ({ phase: 'entered', active: false, blockShortcuts: false }),
      isActive: () => false,
      shouldBlockShortcuts: () => false,
      syncAccountState() {},
      openAuth: () => false,
      canAutoResumeCentralSession: () => false,
      resumeCentralSession: () => Promise.resolve({ ok: false, code: 'BYPASS' }),
      openPurposePicker: () => false,
      closePurposePicker: () => Promise.resolve(false),
      handlePageShow() {},
      dispose() {},
    };
  }

  const doc = root.ownerDocument || globalThis.document;
  const win = doc?.defaultView || globalThis.window || globalThis;
  const hostCrypto = customCryptoRef || win?.crypto || globalThis.crypto;

  function resolveSessionStorage() {
    if (typeof getSessionStorage === 'function') {
      try {
        return getSessionStorage();
      } catch {
        return null;
      }
    }
    try {
      return win?.sessionStorage || globalThis.sessionStorage || null;
    } catch {
      return null;
    }
  }

  function resolveLocalStorage() {
    if (typeof getLocalStorage === 'function') {
      try {
        return getLocalStorage();
      } catch {
        return null;
      }
    }
    try {
      return win?.localStorage || globalThis.localStorage || null;
    } catch {
      return null;
    }
  }

  const navigation = createPortalNavigation({
    win, onNavigateExternal, onReplaceExternal, onNavigateHash, onOpenNewTab, onEnsureEnteredRoute,
  });

  // 비동기 콜백은 마운트마다 같은 객체에서 최신 계정과 요청 순서를 읽는다.
  const state = {
    portal: null,
    disposed: false,
    hostGeneration: 1,
    observedPendingAccountId: null,
    authIntentSeq: 0,
    portalUserInteracted: false,
    hasCompletedPortalEntry: bypass === true,
    authTriggerEl: null,
    entrySeq: 0,
    cancelledEntrySeq: 0,
    hasPreservedCompanyResolution: false,
    pendingWorkspaceReturnRefresh: null,
  };
  const company = createCompanyBinding({
    state, win, hostCrypto, getAccount, getStartupState, getSessionStorage, companyTransport, customBoundaries,
  });
  const account = createPortalAccount({
    state, company, getAccount, getStartupState, getReducedMotion, completionWaitMs,
  });
  const initialAuth = account.buildNormalizedAuth({ isInitialMount: true });
  const oauth = createPortalOAuth({
    state, root, bypass, navigation, company, resolveSessionStorage, resolveLocalStorage,
    getConfig, ensureConfigReady, beginOAuthFn, rememberLoginFn, clearLoginIntentFn, takeLoginNoticeFn, nowFn,
  });
  const assignments = createWorkspaceAssignments({
    state, company, account, customBoundaries, onEnsureEnteredRoute, onAssignedSpaces,
  });
  const invite = createPortalInvite({ state, root, company, customBoundaries, oauth });
  const actions = createPortalActions({
    state, company, account, navigation, oauth, assignments, invite, customBoundaries,
    resolveSessionStorage, resolveLocalStorage, getAccount, onRetryAuth, onSwitchAccount,
    onTrackAppLaunch, onEnsureEnteredRoute, onActiveChange,
  });

  state.portal = mountPortalEntry(root, {
    ...(Array.isArray(hostElements) && hostElements.length > 0 ? { hostElements } : {}),
    managePageShow: true,
    initialState: {
      status: initialAuth.status,
      generation: initialAuth.generation,
      ...(Object.hasOwn(initialAuth, 'accountKey') ? { accountKey: initialAuth.accountKey } : {}),
      errorMessage: initialAuth.errorMessage,
      retryable: initialAuth.retryable,
      bypass: bypass === true,
    },
    ...(typeof getReducedMotion === 'function' ? { getReducedMotion: () => Boolean(getReducedMotion()) } : {}),
    signingInMessage: '열린 SYNK ID 화면에서 로그인을 마쳐 주세요.',
    ...actions,
    onInvite: invite.onInvite,
  });

  return attachPortalLifecycle({
    state, root, doc, win, bypass, initialAuth, company, account, oauth, invite,
  });
}
