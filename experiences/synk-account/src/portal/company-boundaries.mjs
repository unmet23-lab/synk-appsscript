import { createCompanyEntryTransport } from '../company-entry-web.mjs';
import { validatePortalInviteInput } from '../../../../desktop/renderer/portal-entry.mjs';
import { UUID_PATTERN, generateMemoryUuid, isPlainBindingRecord } from './identity.mjs';

export function mapCompanyInviteErrorMessage(code) {
  switch (code) {
    case 'HANDOFF_UNCONFIRMED':
      return '초대 전달 완료 여부를 아직 확인하지 못했어요. 이미 열린 작업 공간 창에 초대가 반영되었는지 먼저 확인해 주세요.';
    case 'INVALID_INPUT':
      return '초대코드 형식이 올바르지 않아요. 전달받은 코드나 링크를 다시 확인해 주세요.';
    case 'INVITE_REJECTED':
      return '유효하지 않거나 만료된 초대코드예요. 전달받은 코드와 링크를 다시 확인해 주세요.';
    case 'HANDOFF_UNAVAILABLE':
      return '새 창 열기가 차단되어 초대 확인 창을 열지 못했어요. 브라우저에서 새 창을 허용한 뒤 다시 눌러 주세요.';
    case 'HANDOFF_TIMEOUT':
      return '작업 공간 응답 시간이 지났어요. 네트워크 연결을 확인한 뒤 다시 입력해 주세요.';
    case 'TEMPORARY_UNAVAILABLE':
      return '지금은 작업 공간 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    case 'RATE_LIMITED':
      return '초대 확인 요청이 잠시 몰렸어요. 조금 기다린 뒤 다시 입력해 주세요.';
    case 'ACCOUNT_CHANGED':
      return '진행 중 로그인 계정이 바뀌어 초대를 중단했어요. 계정을 확인한 뒤 다시 입력해 주세요.';
    case 'ACCOUNT_MISMATCH':
      return '열린 작업 공간의 계정과 지금 로그인한 계정이 달라요. 계정을 맞춘 뒤 다시 시도해 주세요.';
    case 'LOGIN_REQUIRED':
      return '작업 공간에서 로그인 확인이 필요해요. 열린 창에서 로그인을 마친 뒤 다시 시도해 주세요.';
    case 'CLIENT_FORBIDDEN':
      return '지금은 작업 공간 초대를 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    case 'BUSY':
      return '이미 확인 중인 요청이 있어요. 잠시 뒤 다시 눌러 주세요.';
    case 'CANCELLED':
      return '열려 있던 초대 확인 창이 닫혀 진행을 멈췄어요. 코드를 확인한 뒤 다시 눌러 주세요.';
    default:
      return '초대코드를 확인하지 못했어요. 잠시 뒤 다시 입력해 주세요.';
  }
}

export function sanitizeHostInviteMessage(candidateMessage, rawInput, normalizedInput, fallbackCode) {
  const fallback = mapCompanyInviteErrorMessage(fallbackCode);
  if (typeof candidateMessage !== 'string') {
    return fallback;
  }
  const trimmed = candidateMessage.trim();
  if (!trimmed) {
    return fallback;
  }
  const rawTrimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (rawTrimmed && trimmed.includes(rawTrimmed)) {
    return fallback;
  }
  if (typeof normalizedInput === 'string' && normalizedInput && trimmed.includes(normalizedInput)) {
    return fallback;
  }
  const marker = '#invite=';
  const markerIndex = typeof normalizedInput === 'string' ? normalizedInput.indexOf(marker) : -1;
  if (markerIndex >= 0) {
    const tokenPart = normalizedInput.slice(markerIndex + marker.length);
    if (tokenPart && trimmed.includes(tokenPart)) {
      return fallback;
    }
  }
  return trimmed;
}

export function mapCompanyResolveErrorToWorkspace(
  code,
  { interactiveRecovery = false, previousStatus = null } = {},
) {
  if (code === 'LOGIN_REQUIRED') {
    return {
      status: 'login_required',
      destinations: [],
      unavailable: [],
      message: interactiveRecovery
        ? ''
        : '회사 작업 공간을 확인하려면 로그인이 필요해요. 아래 작업 공간 다시 확인을 눌러 로그인 창을 열어 주세요.',
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  if (code === 'ACCOUNT_MISMATCH') {
    return {
      status: 'account_mismatch',
      destinations: [],
      unavailable: [],
      message: interactiveRecovery
        ? ''
        : '작업 공간에 연결된 계정이 지금 로그인한 계정과 달라요. 아래 작업 공간 다시 확인을 눌러 계정을 맞춰 주세요.',
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  if (code === 'HANDOFF_UNAVAILABLE' && interactiveRecovery) {
    return {
      status: 'popup_blocked',
      destinations: [],
      unavailable: [],
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  if (code === 'CANCELLED') {
    if (
      interactiveRecovery
      && (previousStatus === 'login_required' || previousStatus === 'account_mismatch')
    ) {
      return {
        status: previousStatus,
        destinations: [],
        unavailable: [],
        message: '열려 있던 회사 공간 창이 닫혔어요. 아래 작업 공간 다시 확인을 눌러 창을 새로 열어 주세요.',
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }
    return {
      status: 'unavailable',
      destinations: [],
      unavailable: [],
      message: interactiveRecovery
        ? '확인 중이던 작업 공간 창이 닫혔어요. 아래 단추를 눌러 다시 확인해 주세요.'
        : '작업 공간 확인이 중단됐어요. 아래 단추를 눌러 다시 확인해 주세요.',
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  if (code === 'HANDOFF_TIMEOUT') {
    if (
      interactiveRecovery
      && (previousStatus === 'login_required' || previousStatus === 'account_mismatch')
    ) {
      return {
        status: previousStatus,
        destinations: [],
        unavailable: [],
        message: '로그인 대기 시간이 지났어요. 아래 작업 공간 다시 확인을 눌러 다시 시도해 주세요.',
        canSwitchAccount: true,
        canContinuePersonal: true,
      };
    }
    return {
      status: 'unavailable',
      destinations: [],
      unavailable: [],
      message: '작업 공간 응답 시간이 지났어요. 아래 단추를 눌러 다시 확인해 주세요.',
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  if (code === 'RATE_LIMITED') {
    return {
      status: 'unavailable',
      destinations: [],
      unavailable: [],
      message: '확인 요청이 잠시 몰렸어요. 조금 기다린 뒤 다시 확인해 주세요.',
      canSwitchAccount: true,
      canContinuePersonal: true,
    };
  }
  return {
    status: 'unavailable',
    destinations: [],
    unavailable: [],
    message: '지금은 작업 공간 연결을 확인하지 못했어요. 잠시 뒤 다시 확인해 주세요.',
    canSwitchAccount: true,
    canContinuePersonal: true,
  };
}

function extractInviteLinkPayload(href) {
  const checked = validatePortalInviteInput(href);
  if (!checked.ok || checked.kind !== 'link') {
    return { ok: false, checked };
  }
  const marker = '#invite=';
  const markerIndex = checked.value.indexOf(marker);
  const token = markerIndex >= 0 ? checked.value.slice(markerIndex + marker.length) : '';
  const expectedKind = checked.pathname === '/'
    ? 'employee'
    : checked.pathname === '/pulse-app/'
      ? 'customer'
      : null;
  if (!token || !expectedKind) {
    return { ok: false, checked };
  }
  return {
    ok: true,
    checked,
    token,
    expectedKind,
  };
}

export function adaptWebCompanyBinding(rawBinding) {
  if (!isPlainBindingRecord(rawBinding)) {
    return null;
  }
  if (rawBinding.mismatch === true || rawBinding.disposed === true) {
    return null;
  }

  const hasExpected =
    Object.prototype.hasOwnProperty.call(rawBinding, 'expectedAccountId')
    && rawBinding.expectedAccountId !== undefined;
  const hasAccount =
    Object.prototype.hasOwnProperty.call(rawBinding, 'accountId')
    && rawBinding.accountId !== undefined;

  if (!hasExpected && !hasAccount) {
    return null;
  }
  if (hasExpected && hasAccount && rawBinding.expectedAccountId !== rawBinding.accountId) {
    return null;
  }

  const expectedAccountId = hasExpected ? rawBinding.expectedAccountId : rawBinding.accountId;
  if (rawBinding.validSignedIn === true && expectedAccountId === null) {
    return null;
  }

  const { accountGeneration } = rawBinding;
  if (typeof accountGeneration !== 'string' || !UUID_PATTERN.test(accountGeneration)) {
    return null;
  }
  if (
    expectedAccountId !== null
    && (typeof expectedAccountId !== 'string' || !UUID_PATTERN.test(expectedAccountId))
  ) {
    return null;
  }

  return {
    accountGeneration,
    expectedAccountId,
  };
}

export function createDefaultWebCompanyBoundaries({
  windowRef,
  cryptoRef,
  timers,
  pollIntervalMs,
  fetch: customFetch,
  location: customLocation,
  fetchTimeoutMs,
  getBinding,
  transport: injectedTransport = null,
} = {}) {
  let standaloneGeneration = null;
  const rawGetBinding = typeof getBinding === 'function'
    ? getBinding
    : () => {
      if (!standaloneGeneration) {
        standaloneGeneration = generateMemoryUuid(cryptoRef);
      }
      return {
        accountGeneration: standaloneGeneration,
        expectedAccountId: null,
      };
    };

  const readTransportBinding = () => {
    try {
      return adaptWebCompanyBinding(rawGetBinding());
    } catch {
      return null;
    }
  };

  function resolveCallBindingArgs({ accountGeneration, expectedAccountId, accountId } = {}) {
    const liveBinding = readTransportBinding();
    const targetGeneration = accountGeneration !== undefined
      ? accountGeneration
      : (liveBinding ? liveBinding.accountGeneration : null);

    let targetAccountId;
    if (expectedAccountId !== undefined && accountId !== undefined && expectedAccountId !== accountId) {
      targetAccountId = undefined;
    } else if (expectedAccountId !== undefined) {
      targetAccountId = expectedAccountId;
    } else if (accountId !== undefined) {
      targetAccountId = accountId;
    } else if (liveBinding) {
      targetAccountId = liveBinding.expectedAccountId;
    } else {
      targetAccountId = null;
    }

    return {
      accountGeneration: targetGeneration,
      expectedAccountId: targetAccountId,
    };
  }

  const transport = injectedTransport || createCompanyEntryTransport({
    windowRef,
    cryptoRef,
    timers,
    pollIntervalMs,
    ...(customFetch !== undefined ? { fetch: customFetch } : {}),
    ...(customLocation !== undefined ? { location: customLocation } : {}),
    ...(fetchTimeoutMs !== undefined ? { fetchTimeoutMs } : {}),
    getBinding: readTransportBinding,
  });

  return {
    handoffInviteLink({ href, accountGeneration, expectedAccountId, accountId, signal } = {}) {
      const parsed = extractInviteLinkPayload(href);
      if (!parsed.ok) {
        const invalidCode = parsed.checked?.ok ? 'INVALID_INPUT' : parsed.checked?.code || 'INVALID_INPUT';
        return Promise.resolve({
          ok: false,
          code: invalidCode,
          retryable: false,
          message: parsed.checked?.ok
            ? '허용된 SYNK 초대 링크만 사용할 수 있어요.'
            : parsed.checked?.message || mapCompanyInviteErrorMessage('INVALID_INPUT'),
        });
      }

      const resolvedArgs = resolveCallBindingArgs({
        accountGeneration,
        expectedAccountId,
        accountId,
      });

      const pending = transport.startInvite({
        token: parsed.token,
        expectedKind: parsed.expectedKind,
        accountGeneration: resolvedArgs.accountGeneration,
        expectedAccountId: resolvedArgs.expectedAccountId,
        signal,
      });

      return Promise.resolve(pending).then(res => {
        if (
          res?.ok === true
          && res.state === 'received'
          && (res.destination === '/' || res.destination === '/pulse-app/')
        ) {
          return {
            ok: true,
            requestId: res.requestId,
            accountGeneration: res.accountGeneration,
            state: 'received',
            kind: res.kind,
            pathname: parsed.checked.pathname,
            destination: res.destination,
            keepOpen: true,
            statusMessage: '열린 작업 공간 창에서 초대 입장을 이어서 진행해 주세요.',
          };
        }
        const failCode = res?.code || 'HANDOFF_UNAVAILABLE';
        return {
          ok: false,
          code: failCode,
          retryable: failCode === 'HANDOFF_UNCONFIRMED' ? false : Boolean(res?.retryable),
          message: mapCompanyInviteErrorMessage(failCode),
        };
      });
    },

    resolveBareInviteCode({ code, accountGeneration, expectedAccountId, accountId, signal } = {}) {
      const checked = validatePortalInviteInput(code);
      if (!checked.ok || checked.kind !== 'code') {
        return Promise.resolve({
          ok: false,
          code: checked.ok ? 'INVALID_INPUT' : checked.code,
          retryable: false,
          message: checked.ok
            ? mapCompanyInviteErrorMessage('INVALID_INPUT')
            : checked.message,
        });
      }

      const resolvedArgs = resolveCallBindingArgs({
        accountGeneration,
        expectedAccountId,
        accountId,
      });

      const pending = transport.startInvite({
        token: checked.value,
        expectedKind: null,
        accountGeneration: resolvedArgs.accountGeneration,
        expectedAccountId: resolvedArgs.expectedAccountId,
        signal,
      });

      return Promise.resolve(pending).then(res => {
        if (
          res?.ok === true
          && res.state === 'received'
          && (res.destination === '/' || res.destination === '/pulse-app/')
        ) {
          return {
            ok: true,
            requestId: res.requestId,
            accountGeneration: res.accountGeneration,
            state: 'received',
            kind: res.kind,
            destination: res.destination,
            keepOpen: true,
            statusMessage: '열린 작업 공간 창에서 초대 입장을 이어서 진행해 주세요.',
          };
        }
        const failCode = res?.code || 'HANDOFF_UNAVAILABLE';
        return {
          ok: false,
          code: failCode,
          retryable: failCode === 'HANDOFF_UNCONFIRMED' ? false : Boolean(res?.retryable),
          message: mapCompanyInviteErrorMessage(failCode),
        };
      });
    },

    resolveAssignedDestination({
      accountGeneration,
      expectedAccountId,
      accountId,
      interactiveRecovery = false,
      signal,
      onAssignmentUpdate,
    } = {}) {
      const resolvedArgs = resolveCallBindingArgs({
        accountGeneration,
        expectedAccountId,
        accountId,
      });

      const pending = transport.resolveAssignments({
        accountGeneration: resolvedArgs.accountGeneration,
        expectedAccountId: resolvedArgs.expectedAccountId,
        interactiveRecovery: interactiveRecovery === true,
        signal,
        onAssignmentUpdate,
      });
      return Promise.resolve(pending);
    },

    openAssignedDestination(destination) {
      return transport.openDestination(destination);
    },

    cancelCompanyEntry(options) {
      if (options && typeof options === 'object' && options.preserveVerifiedResolution === true) {
        transport.cancel({ preserveVerifiedResolution: true });
        return;
      }
      transport.cancel();
    },

    disposeCompanyEntry() {
      transport.dispose();
    },
  };
}
