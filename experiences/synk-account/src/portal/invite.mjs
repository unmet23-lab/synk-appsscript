import { validatePortalInviteInput } from '../../../../desktop/renderer/portal-entry.mjs';
import { mapCompanyInviteErrorMessage, sanitizeHostInviteMessage } from './company-boundaries.mjs';

export function createPortalInvite({ state, root, company, customBoundaries, oauth }) {
  const {
    boundaries, resolveCurrentCompanyBinding, requestCancelCompanyEntry, syncBindingCancellationIfNeeded,
  } = company;
  const { showAuthNotice } = oauth;
  let lastSubmittedInviteRaw = '';
  let inviteCallbackInFlight = false;

  function resetSubmittedInvite() {
    lastSubmittedInviteRaw = '';
  }

  function restoreInviteInputValue(fallbackValue = '') {
    if (state.disposed) return;
    const inviteInput = root.querySelector?.('#portal-invite-input');
    if (!inviteInput) return;
    const preserved = lastSubmittedInviteRaw.trim() ? lastSubmittedInviteRaw : fallbackValue;
    if (preserved && root.dataset?.portalState === 'invite') {
      inviteInput.value = preserved;
    }
  }

  function clearPreservedInviteInput() {
    lastSubmittedInviteRaw = '';
    const inviteInput = root.querySelector?.('#portal-invite-input');
    if (inviteInput && inviteInput.value !== '') {
      inviteInput.value = '';
    }
  }

  const onRootSubmitCapture = event => {
    if (state.disposed) return;
    state.portalUserInteracted = true;
    const form = event.target?.closest?.('[data-portal-pane="invite"]');
    if (!form || !root.contains(form)) return;
    const inviteInput = root.querySelector?.('#portal-invite-input');
    lastSubmittedInviteRaw = inviteInput ? inviteInput.value : '';
    queueMicrotask(() => {
      if (state.disposed || inviteCallbackInFlight) return;
      if (state.portal.getState().phase !== 'invite') {
        lastSubmittedInviteRaw = '';
        return;
      }
      const inviteError = root.querySelector?.('#portal-invite-error');
      if (lastSubmittedInviteRaw.trim() && inviteError?.textContent?.trim()) {
        restoreInviteInputValue();
      }
      lastSubmittedInviteRaw = '';
    });
  };

  return {
    resetSubmittedInvite,
    clearPreservedInviteInput,
    onRootSubmitCapture,

    onInvite(validatedValue, meta) {
      state.portalUserInteracted = true;
      inviteCallbackInFlight = true;
      const submittedSnapshot = lastSubmittedInviteRaw;
      const checked = validatePortalInviteInput(validatedValue);
      if (!checked.ok) {
        inviteCallbackInFlight = false;
        restoreInviteInputValue(validatedValue);
        lastSubmittedInviteRaw = '';
        return Promise.resolve({
          ok: false,
          code: checked.code,
          message: checked.message,
        });
      }

      if (!state.disposed) {
        syncBindingCancellationIfNeeded();
      }
      if (state.hasPreservedCompanyResolution || state.pendingWorkspaceReturnRefresh) {
        requestCancelCompanyEntry();
      }
      const liveBinding = resolveCurrentCompanyBinding();
      if (liveBinding.mismatch) {
        inviteCallbackInFlight = false;
        restoreInviteInputValue(validatedValue);
        lastSubmittedInviteRaw = '';
        return Promise.resolve({
          ok: false,
          code: 'ACCOUNT_CHANGED',
          message: mapCompanyInviteErrorMessage('ACCOUNT_CHANGED'),
        });
      }

      const expectedGen = liveBinding.accountGeneration;
      const expectedSynkId = liveBinding.accountId;

      const surfaceUnconfirmedInviteNotice = safeMessage => {
        if (state.disposed) return;
        const currentPhase = state.portal?.getState?.()?.phase;
        if (currentPhase === 'auth') {
          showAuthNotice({
            kind: 'invite-unconfirmed',
            message: safeMessage,
          });
          return;
        }
        queueMicrotask(() => {
          if (state.disposed) return;
          const phaseAfterSettle = state.portal?.getState?.()?.phase;
          if (phaseAfterSettle === 'auth') {
            showAuthNotice({
              kind: 'invite-unconfirmed',
              message: safeMessage,
            });
            return;
          }
          if (phaseAfterSettle === 'invite') {
            const inviteErrorEl = root.querySelector?.('#portal-invite-error');
            if (inviteErrorEl && !inviteErrorEl.textContent?.trim()) {
              inviteErrorEl.textContent = safeMessage;
            }
          }
        });
      };

      if (checked.kind === 'link' || meta?.kind === 'link') {
        const hasCustomLinkHandoff = typeof customBoundaries?.handoffInviteLink === 'function';
        if (!hasCustomLinkHandoff && liveBinding.validSignedIn && !expectedSynkId) {
          inviteCallbackInFlight = false;
          restoreInviteInputValue(validatedValue);
          lastSubmittedInviteRaw = '';
          return Promise.resolve({
            ok: false,
            code: 'ACCOUNT_MISMATCH',
            message: '계정의 작업 공간 식별 정보를 확인하지 못했어요. 계정을 다시 확인해 주세요.',
          });
        }
        // 사용자 submit 안에서 await 전에 popup이 동기적으로 열리게 한다.
        const myEntrySeq = ++state.entrySeq;
        const pendingHandoff = boundaries.handoffInviteLink({
          href: checked.value,
          pathname: checked.pathname,
          accountGeneration: expectedGen,
          expectedAccountId: expectedSynkId,
        });

        return (async () => {
          try {
            const handoff = await pendingHandoff;
            const accepted = handoff?.ok === true && (
              handoff.state === 'received'
              || (hasCustomLinkHandoff && handoff.state === undefined)
            );
            if (!accepted) {
              const failCode = handoff?.code || 'INVITE_HANDOFF_FAILED';
              const safeMessage = failCode === 'HANDOFF_UNCONFIRMED'
                ? mapCompanyInviteErrorMessage('HANDOFF_UNCONFIRMED')
                : sanitizeHostInviteMessage(
                  handoff?.message,
                  submittedSnapshot,
                  checked.value,
                  failCode,
                );
              restoreInviteInputValue(lastSubmittedInviteRaw || validatedValue);
              if (failCode === 'HANDOFF_UNCONFIRMED') {
                surfaceUnconfirmedInviteNotice(safeMessage);
              }
              return {
                ok: false,
                code: failCode,
                retryable: failCode === 'HANDOFF_UNCONFIRMED' ? false : Boolean(handoff?.retryable),
                message: safeMessage,
              };
            }
            clearPreservedInviteInput();
            return {
              ok: true,
              state: 'received',
              kind: handoff.kind || 'link',
              pathname: checked.pathname,
              destination: handoff.destination === '/' || handoff.destination === '/pulse-app/'
                ? handoff.destination
                : checked.pathname,
              keepOpen: handoff.keepOpen !== false,
              statusMessage: handoff.statusMessage || '열린 작업 공간 창에서 초대 입장을 이어서 진행해 주세요.',
            };
          } finally {
            inviteCallbackInFlight = false;
            lastSubmittedInviteRaw = '';
            if (state.entrySeq === myEntrySeq) {
              state.cancelledEntrySeq = myEntrySeq;
            }
          }
        })();
      }

      const hasCustomBareResolver = typeof customBoundaries?.resolveBareInviteCode === 'function';
      if (!hasCustomBareResolver && liveBinding.validSignedIn && !expectedSynkId) {
        inviteCallbackInFlight = false;
        restoreInviteInputValue(validatedValue);
        lastSubmittedInviteRaw = '';
        return Promise.resolve({
          ok: false,
          code: 'ACCOUNT_MISMATCH',
          message: '계정의 작업 공간 식별 정보를 확인하지 못했어요. 계정을 다시 확인해 주세요.',
        });
      }
      const myEntrySeq = ++state.entrySeq;
      const pendingBare = boundaries.resolveBareInviteCode({
        code: checked.value,
        accountGeneration: expectedGen,
        expectedAccountId: expectedSynkId,
      });

      return (async () => {
        try {
          const inspected = await pendingBare;
          const validDest = inspected?.destination === '/' || inspected?.destination === '/pulse-app/';
          const accepted = inspected?.ok === true && (
            (inspected.state === 'received' && validDest)
            || (hasCustomBareResolver && validDest && inspected.state === undefined)
          );
          if (accepted) {
            clearPreservedInviteInput();
            return {
              ok: true,
              state: 'received',
              kind: inspected.kind || 'code',
              destination: inspected.destination,
              keepOpen: inspected.keepOpen !== false,
              statusMessage: inspected.statusMessage || '열린 작업 공간 창에서 초대 입장을 이어서 진행해 주세요.',
            };
          }

          const failCode = inspected?.code || 'HANDOFF_UNAVAILABLE';
          const safeMessage = failCode === 'HANDOFF_UNCONFIRMED'
            ? mapCompanyInviteErrorMessage('HANDOFF_UNCONFIRMED')
            : sanitizeHostInviteMessage(
              inspected?.message,
              submittedSnapshot,
              checked.value,
              failCode,
            );
          restoreInviteInputValue(lastSubmittedInviteRaw || validatedValue);
          if (failCode === 'HANDOFF_UNCONFIRMED') {
            surfaceUnconfirmedInviteNotice(safeMessage);
          }
          return {
            ok: false,
            code: failCode,
            retryable: failCode === 'HANDOFF_UNCONFIRMED' ? false : Boolean(inspected?.retryable),
            message: safeMessage,
          };
        } finally {
          inviteCallbackInFlight = false;
          lastSubmittedInviteRaw = '';
          if (state.entrySeq === myEntrySeq) {
            state.cancelledEntrySeq = myEntrySeq;
          }
        }
      })();
    },
  };
}
