import {
  PLATFORM_LOGIN_INTENT,
  PLATFORM_LOGIN_METHODS,
  PLATFORM_LOGIN_NOTICE,
  PLATFORM_RESUME_METHOD,
  hasPlatformAutoLoginAttempt,
  markPlatformAutoLoginAttempt,
  isPlatformAutoLoginPaused,
} from '../platform-login-return.mjs';
import { normalizePortalReturnHash } from './navigation.mjs';

export const SESSION_KEY = 'synk.oauth.session.platform';
const PENDING_OAUTH_KEY = 'synk.oauth.pending.platform';

function staleAuthIntentError() {
  return Object.assign(new Error('로그인 요청이 취소되었거나 새 요청으로 바뀌었어요.'), {
    code: 'STALE_AUTH_INTENT',
  });
}

export function createPortalOAuth({
  state, root, bypass, navigation, company, resolveSessionStorage, resolveLocalStorage,
  getConfig, ensureConfigReady, beginOAuthFn, rememberLoginFn, clearLoginIntentFn, takeLoginNoticeFn, nowFn,
}) {
  const { navigateExternal, replaceExternal, readCurrentHash } = navigation;
  const { invalidateCompanyBinding } = company;

  function clearNoticeKindAttr() {
    const feedbackEl = root.querySelector?.('[data-portal-auth-feedback]');
    if (feedbackEl?.dataset) {
      delete feedbackEl.dataset.noticeKind;
    }
  }

  function showAuthNotice(noticeObj) {
    if (state.disposed || !noticeObj || typeof noticeObj.message !== 'string' || !noticeObj.message.trim()) {
      return false;
    }
    const feedbackEl = root.querySelector?.('[data-portal-auth-feedback]');
    if (!feedbackEl) return false;
    feedbackEl.textContent = noticeObj.message.trim();
    if (feedbackEl.dataset && typeof noticeObj.kind === 'string') {
      feedbackEl.dataset.noticeKind = noticeObj.kind;
    }
    feedbackEl.hidden = false;
    return true;
  }

  function readOneTimeLoginNotice() {
    const storage = resolveSessionStorage();
    if (!storage) return null;
    try {
      return takeLoginNoticeFn(storage, { now: nowFn() });
    } catch {
      return null;
    }
  }

  function clearPendingWebOAuthState() {
    const storage = resolveSessionStorage();
    if (!storage) return;
    try {
      storage.removeItem?.(PENDING_OAUTH_KEY);
    } catch {
      // 저장소 접근 실패는 무시한다.
    }
    try {
      clearLoginIntentFn(storage);
    } catch {
      // 저장소 접근 실패는 무시한다.
    }
  }

  function createGuardedStorage(rawStorage, expectedSeq) {
    const assertCurrent = () => {
      if (state.disposed || expectedSeq !== state.authIntentSeq) {
        throw staleAuthIntentError();
      }
    };
    return {
      getItem(key) {
        return rawStorage.getItem(key);
      },
      setItem(key, value) {
        assertCurrent();
        return rawStorage.setItem(key, value);
      },
      removeItem(key) {
        assertCurrent();
        return rawStorage.removeItem(key);
      },
    };
  }

  async function startWebOAuth(method) {
    if (!PLATFORM_LOGIN_METHODS.includes(method)) {
      return { ok: false, code: 'UNSUPPORTED_AUTH_METHOD', message: '지원하지 않는 로그인 방식이에요.' };
    }
    state.portalUserInteracted = true;
    const mySeq = ++state.authIntentSeq;
    clearNoticeKindAttr();

    let currentConfig = getConfig?.();
    if (!currentConfig?.configured && typeof ensureConfigReady === 'function') {
      try {
        await ensureConfigReady();
      } catch {
        // 설정 재확인이 실패하면 아래 설정 검증에서 안내한다.
      }
      if (state.disposed || mySeq !== state.authIntentSeq) {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      currentConfig = getConfig?.();
    }

    const platformClient = currentConfig?.clients?.platform;
    if (!currentConfig?.configured || !platformClient?.clientId || !platformClient.redirectUri) {
      return {
        ok: false,
        code: 'AUTH_UNCONFIGURED',
        message: '이 화면의 로그인 설정이 아직 없어요.',
      };
    }

    const rawStorage = resolveSessionStorage();
    if (
      !rawStorage
      || typeof rawStorage.getItem !== 'function'
      || typeof rawStorage.setItem !== 'function'
      || typeof rawStorage.removeItem !== 'function'
    ) {
      return {
        ok: false,
        code: 'AUTH_STORAGE_UNAVAILABLE',
        message: '브라우저 저장 공간을 사용할 수 없어요. 사이트 데이터 저장을 허용한 뒤 다시 시도해 주세요.',
      };
    }

    const guardedStorage = createGuardedStorage(rawStorage, mySeq);
    const startedAt = nowFn();
    const returnHash = normalizePortalReturnHash(readCurrentHash());

    try {
      const authorizeUrl = await beginOAuthFn({
        config: currentConfig,
        product: 'platform',
        storage: guardedStorage,
        now: startedAt,
      });
      if (state.disposed || mySeq !== state.authIntentSeq) {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      rememberLoginFn(guardedStorage, {
        config: currentConfig,
        method,
        returnHash,
        now: startedAt,
      });
      if (state.disposed || mySeq !== state.authIntentSeq) {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      invalidateCompanyBinding({ cancelActive: true });
      navigateExternal(authorizeUrl);
      return { ok: true, method, returnHash, authorizeUrl };
    } catch (error) {
      if (state.disposed || mySeq !== state.authIntentSeq || error?.code === 'STALE_AUTH_INTENT') {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      return {
        ok: false,
        code: 'AUTH_START_FAILED',
        message: typeof error?.message === 'string' && error.message.trim()
          ? error.message.trim()
          : '로그인을 시작하지 못했어요. 다시 시도해 주세요.',
      };
    }
  }

  function canAutoResumeCentralSession() {
    if (state.disposed || bypass || state.portalUserInteracted || state.authIntentSeq !== 0 || state.hasCompletedPortalEntry) {
      return false;
    }
    const snap = state.portal.getState();
    if (
      !snap
      || snap.phase !== 'welcome'
      || snap.enteredOnce
      || snap.authStatus === 'signed-in'
      || snap.authStatus === 'signing-in'
    ) {
      return false;
    }
    const rawStorage = resolveSessionStorage();
    if (
      !rawStorage
      || typeof rawStorage.getItem !== 'function'
      || typeof rawStorage.setItem !== 'function'
      || typeof rawStorage.removeItem !== 'function'
    ) {
      return false;
    }
    try {
      if (
        rawStorage.getItem(SESSION_KEY) !== null
        || rawStorage.getItem(PENDING_OAUTH_KEY) !== null
        || rawStorage.getItem(PLATFORM_LOGIN_INTENT) !== null
        || rawStorage.getItem(PLATFORM_LOGIN_NOTICE) !== null
        || hasPlatformAutoLoginAttempt(rawStorage)
      ) {
        return false;
      }
    } catch {
      return false;
    }
    const rawLocalStorage = resolveLocalStorage();
    if (rawLocalStorage && isPlatformAutoLoginPaused(rawLocalStorage)) {
      return false;
    }
    return true;
  }

  async function resumeCentralSession({ subject } = {}) {
    const normalizedSubject = typeof subject === 'string' ? subject.trim() : '';
    if (!normalizedSubject || !canAutoResumeCentralSession()) {
      return { ok: false, code: 'AUTO_RESUME_SKIPPED' };
    }

    const currentConfig = getConfig?.();
    const platformClient = currentConfig?.clients?.platform;
    if (!currentConfig?.configured || !platformClient?.clientId || !platformClient.redirectUri) {
      return { ok: false, code: 'AUTH_UNCONFIGURED' };
    }

    const rawStorage = resolveSessionStorage();
    if (
      !rawStorage
      || typeof rawStorage.getItem !== 'function'
      || typeof rawStorage.setItem !== 'function'
      || typeof rawStorage.removeItem !== 'function'
    ) {
      return { ok: false, code: 'AUTH_STORAGE_UNAVAILABLE' };
    }

    const startedAt = nowFn();
    if (!markPlatformAutoLoginAttempt(rawStorage, { now: startedAt })) {
      return { ok: false, code: 'AUTH_STORAGE_UNAVAILABLE' };
    }

    const mySeq = ++state.authIntentSeq;
    const guardedStorage = createGuardedStorage(rawStorage, mySeq);
    const returnHash = normalizePortalReturnHash(readCurrentHash());

    try {
      const authorizeUrl = await beginOAuthFn({
        config: currentConfig,
        product: 'platform',
        storage: guardedStorage,
        now: startedAt,
      });
      if (mySeq !== state.authIntentSeq) {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      if (
        state.disposed
        || state.portalUserInteracted
        || state.portal.getState().phase !== 'welcome'
      ) {
        clearPendingWebOAuthState();
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      rememberLoginFn(guardedStorage, {
        config: currentConfig,
        method: PLATFORM_RESUME_METHOD,
        subject: normalizedSubject,
        returnHash,
        now: startedAt,
      });
      if (mySeq !== state.authIntentSeq) {
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      if (
        state.disposed
        || state.portalUserInteracted
        || state.portal.getState().phase !== 'welcome'
      ) {
        clearPendingWebOAuthState();
        return { ok: false, code: 'AUTH_CANCELLED' };
      }
      invalidateCompanyBinding({ cancelActive: true });
      replaceExternal(authorizeUrl);
      return { ok: true, method: PLATFORM_RESUME_METHOD, returnHash, authorizeUrl };
    } catch (error) {
      if (mySeq === state.authIntentSeq && error?.code !== 'STALE_AUTH_INTENT') {
        clearPendingWebOAuthState();
      }
      return { ok: false, code: mySeq !== state.authIntentSeq || error?.code === 'STALE_AUTH_INTENT' ? 'AUTH_CANCELLED' : 'AUTO_RESUME_FAILED' };
    }
  }

  return {
    clearNoticeKindAttr,
    showAuthNotice,
    readOneTimeLoginNotice,
    clearPendingWebOAuthState,
    startWebOAuth,
    canAutoResumeCentralSession,
    resumeCentralSession,
  };
}
