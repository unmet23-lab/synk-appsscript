const FOCUSABLE_IN_PORTAL = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function isVisibleElement(node) {
  if (!node || node.hidden) return false;
  let cursor = node;
  while (cursor && cursor.nodeType === 1) {
    if (cursor.hidden || cursor.getAttribute?.('aria-hidden') === 'true') return false;
    cursor = cursor.parentElement;
  }
  return true;
}

function isEditablePortalField(node, root) {
  if (!node || !root?.contains?.(node)) return false;
  const tag = typeof node.tagName === 'string' ? node.tagName.toUpperCase() : '';
  return Boolean(node.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT');
}

export function attachPortalLifecycle({
  state, root, doc, win, bypass, initialAuth, company, account, oauth, invite,
}) {
  const { portal } = state;
  const {
    boundaries, requestCancelCompanyEntry, syncBindingCancellationIfNeeded, invalidateCompanyBinding,
  } = company;
  const { buildNormalizedAuth } = account;
  const {
    clearNoticeKindAttr, showAuthNotice, readOneTimeLoginNotice, clearPendingWebOAuthState,
    canAutoResumeCentralSession, resumeCentralSession,
  } = oauth;
  const { onRootSubmitCapture, clearPreservedInviteInput } = invite;

  if (!bypass) {
    const initialNotice = readOneTimeLoginNotice();
    if (initialNotice && initialAuth.status !== 'signed-in') {
      const reopenStatus = initialAuth.status === 'unconfigured' ? 'unconfigured' : 'signed-out';
      portal.reopenAuth({
        status: reopenStatus,
        generation: state.hostGeneration,
      });
      showAuthNotice(initialNotice);
    }
  }

  const onRootClickCapture = event => {
    if (state.disposed) return;
    if (event.target && root.contains?.(event.target)) {
      state.portalUserInteracted = true;
    }
    const actionBtn = event.target?.closest?.('[data-portal-action]');
    if (!actionBtn || !root.contains(actionBtn)) return;
    if (actionBtn.dataset.portalAction === 'close-invite') {
      invite.resetSubmittedInvite();
    }
    clearNoticeKindAttr();
  };

  const onWindowKeyDownCapture = event => {
    if (state.disposed || !portal.shouldBlockShortcuts()) return;
    if (event.isComposing || event.keyCode === 229) return;
    if ((event.key === 'Enter' || event.key === ' ') && event.target && root.contains?.(event.target)) {
      state.portalUserInteracted = true;
    }

    const mod = event.ctrlKey || event.metaKey;
    const lowerKey = typeof event.key === 'string' ? event.key.toLowerCase() : '';
    if (mod && !event.altKey && !event.shiftKey && lowerKey === 'k') {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    if (
      event.key === '/'
      && !mod
      && !event.altKey
      && !isEditablePortalField(event.target, root)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const targetInsidePortal = Boolean(event.target && root.contains?.(event.target));
    if (targetInsidePortal) return;

    if (event.key === 'Tab') {
      const items = [...root.querySelectorAll(FOCUSABLE_IN_PORTAL)].filter(isVisibleElement);
      event.preventDefault();
      event.stopImmediatePropagation();
      if (items.length > 0) {
        (event.shiftKey ? items[items.length - 1] : items[0]).focus?.({ preventScroll: true });
      }
      return;
    }

    if (event.key === 'Escape') {
      event.stopImmediatePropagation();
      const snap = portal.getState();
      if (snap.phase === 'invite') {
        const closeInviteBtn = root.querySelector?.('[data-portal-action="close-invite"]');
        if (closeInviteBtn && !closeInviteBtn.disabled) {
          event.preventDefault();
          invite.resetSubmittedInvite();
          closeInviteBtn.click();
        }
      } else if (snap.phase === 'workspace' && snap.workspace?.canContinuePersonal !== false) {
        const continueBtn = root.querySelector?.('[data-portal-action="continue-personal"]');
        if (continueBtn && !continueBtn.hidden && !continueBtn.disabled) {
          event.preventDefault();
          continueBtn.click();
        }
      } else if (snap.phase === 'purpose') {
        event.preventDefault();
        void portal.closePurposePicker();
      } else if (snap.phase === 'auth' && !snap.enteredOnce && snap.authStatus !== 'signing-in') {
        const backBtn = root.querySelector?.('[data-portal-action="back-welcome"]');
        if (backBtn && !backBtn.disabled) {
          event.preventDefault();
          clearNoticeKindAttr();
          backBtn.click();
        }
      }
    }
  };

  const onPageHide = () => {
    clearPreservedInviteInput();
    invalidateCompanyBinding({ cancelActive: true });
  };

  root.addEventListener?.('submit', onRootSubmitCapture, true);
  root.addEventListener?.('click', onRootClickCapture, true);
  win?.addEventListener?.('keydown', onWindowKeyDownCapture, true);
  win?.addEventListener?.('pagehide', onPageHide);

  function syncAccountState() {
    if (state.disposed || bypass) return portal.getState();
    const normalized = buildNormalizedAuth({ cancelOnBindingChange: true });
    return portal.setState(normalized);
  }

  function openAuth(triggerElement = doc?.activeElement) {
    if (state.disposed || bypass) return false;
    state.portalUserInteracted = true;
    const normalized = buildNormalizedAuth({ cancelOnBindingChange: false });
    if (normalized.status === 'signed-in') {
      syncBindingCancellationIfNeeded();
      return false;
    }
    state.authIntentSeq += 1;
    state.hostGeneration += 1;
    syncBindingCancellationIfNeeded();
    requestCancelCompanyEntry();
    state.authTriggerEl = triggerElement && triggerElement !== doc?.body && !root.contains?.(triggerElement)
      ? triggerElement
      : null;
    clearNoticeKindAttr();
    const reopenStatus = normalized.status === 'unconfigured'
      ? 'unconfigured'
      : normalized.status === 'error'
        ? 'error'
        : 'signed-out';
    portal.reopenAuth({
      status: reopenStatus,
      generation: state.hostGeneration,
    });
    return true;
  }

  function handlePageShow(event) {
    if (state.disposed || bypass) return;
    const noticeObj = readOneTimeLoginNotice();
    const isOrdinaryInitialPageShow = event?.persisted === false && !noticeObj;
    if (!isOrdinaryInitialPageShow) {
      state.authIntentSeq += 1;
    }
    if (event?.persisted === true) {
      portal.releaseNavigationHold?.();
    }
    const normalized = buildNormalizedAuth({ cancelOnBindingChange: false });
    const currentSnap = portal.getState();

    if (normalized.status !== 'signed-in') {
      if (isOrdinaryInitialPageShow) {
        syncBindingCancellationIfNeeded();
        if (currentSnap.phase !== 'signing-in') {
          portal.setState(normalized);
        }
        return;
      }
      if (event?.persisted || currentSnap.phase === 'signing-in' || noticeObj) {
        clearPendingWebOAuthState();
      }
      if (noticeObj || currentSnap.phase === 'signing-in') {
        state.hostGeneration += 1;
        invalidateCompanyBinding({ cancelActive: true });
        const reopenStatus = normalized.status === 'unconfigured' ? 'unconfigured' : 'signed-out';
        portal.reopenAuth({
          status: reopenStatus,
          generation: state.hostGeneration,
        });
        if (noticeObj) {
          showAuthNotice(noticeObj);
        }
        return;
      }
    }

    syncBindingCancellationIfNeeded();
    portal.setState(normalized);
  }

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    state.authIntentSeq += 1;
    state.authTriggerEl = null;
    clearPreservedInviteInput();
    boundaries.disposeCompanyEntry?.();
    root.removeEventListener?.('submit', onRootSubmitCapture, true);
    root.removeEventListener?.('click', onRootClickCapture, true);
    win?.removeEventListener?.('keydown', onWindowKeyDownCapture, true);
    win?.removeEventListener?.('pagehide', onPageHide);
    portal.dispose();
  }

  return Object.freeze({
    getState: () => portal.getState(),
    isActive: () => portal.isActive(),
    shouldBlockShortcuts: () => portal.shouldBlockShortcuts(),
    syncAccountState,
    openAuth,
    canAutoResumeCentralSession,
    resumeCentralSession,
    openPurposePicker: trigger => {
      state.portalUserInteracted = true;
      return portal.openPurposePicker(trigger);
    },
    closePurposePicker: () => portal.closePurposePicker(),
    handlePageShow,
    dispose,
  });
}
