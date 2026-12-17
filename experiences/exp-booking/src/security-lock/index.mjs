// 출시 전 보안 잠금 · 핵심 백엔드 묶음 입구.
// 기본값은 결제 · 이메일 모두 'prelaunch_stub'(모든 실제 호출 403). 'mock'은 로컬 시험 전용 메모리 어댑터,
// 'live'는 6대 기동 검증을 통과하고 실제 어댑터를 직접 주입할 때만 연다(이 폴더에는 실제 PG · SMTP 통신 코드가 없다).

export * from './envelope-crypto.mjs';
export * from './pii-vault.mjs';
export * from './email-double-optin.mjs';
export { PAYMENT_MODE, ORDER_ID_RE, CONTRACT_RETENTION_YEARS, PRODUCT_TEAM_RANGES, TICKETED_PRODUCTS, HOST_REASONS, PrelaunchStubPaymentAdapter, MockPaymentAdapter,
  signWebhookPayload, calculateRefundWithStatutoryBoundary, verifyWebhookSignature, createPaymentOrchestrator } from './payment-outbox.mjs';
export * from './fail-closed-gate.mjs';
export { createSecurityLockBridge, SIX_CHECK_LABELS, REHEARSAL_STEP_LABELS, BRIDGE_MODES, SECURITY_LOCK_MODULE_COUNT, REHEARSAL_RATE_LIMIT_PER_MINUTE, DEFAULT_VAULT_DATA_FILE } from './server-bridge.mjs';

import { createEnvelopeCrypto, createOperatorSessionAuthority, SecurityLockError } from './envelope-crypto.mjs';
import { openPiiVault } from './pii-vault.mjs';
import { createDoubleOptInService, PrelaunchStubEmailAdapter, MockEmailAdapter } from './email-double-optin.mjs';
import { createPaymentOrchestrator, PrelaunchStubPaymentAdapter, MockPaymentAdapter } from './payment-outbox.mjs';
import { assertLiveLaunchReady, assertLiveAdapterShape, buildRuntimeReadiness, PRELAUNCH_MODE, LIVE_MODE } from './fail-closed-gate.mjs';

function pickAdapter(mode, { stub, mock, live, kind, side }) {
  if (mode === PRELAUNCH_MODE) return stub;
  if (mode === 'mock') return mock;
  if (mode === LIVE_MODE) {
    if (!live) throw new SecurityLockError(500, 'live_adapter_missing', `${kind} 실제 어댑터가 주입되지 않아 열지 않습니다.`);
    // 모의 · 잠금 스텁 어댑터를 실서비스 자리에 끼워 넣는 것을 막는다
    if (live.isMock === true) throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', `${kind} 모의 어댑터는 실서비스 모드에서 쓸 수 없습니다.`);
    if (live.isPrelaunchStub === true) throw new SecurityLockError(500, 'stub_adapter_in_live', `${kind} 잠금 스텁으로는 실서비스 모드를 열 수 없습니다.`);
    return assertLiveAdapterShape(live, side, kind);
  }
  throw new SecurityLockError(500, 'invalid_mode', `${kind} 모드 값이 올바르지 않습니다.`);
}

/**
 * 금고 · 이중 확인 · 결제 오케스트레이터를 한 번에 연결한다.
 * live 모드는 launchConfig(정적 설정)와 런타임 준비 상태를 합쳐 6대 검증을 통과해야만 만들어지고,
 * 검증이 내준 증표(launchGateProof)를 각 서비스에 넘겨 실제 어댑터 사용을 허락한다.
 */
export function createSecurityLock({
  dataFile = null, keys, ticketStore = null, paymentMode = PRELAUNCH_MODE, emailMode = PRELAUNCH_MODE,
  livePaymentAdapter = null, liveEmailAdapter = null, launchConfig = {}, now = () => Date.now(), vaultOptions = {}, verifyBaseUrl = '/experience/verify-email',
} = {}) {
  // 한쪽이라도 live면 다른 쪽에 모의 어댑터를 섞지 않는다(GA3 · CA3)
  const anyLive = paymentMode === LIVE_MODE || emailMode === LIVE_MODE;
  if (anyLive && (paymentMode === 'mock' || emailMode === 'mock')) {
    throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', '실서비스 모드와 모의 어댑터를 함께 쓸 수 없습니다.');
  }
  // 어댑터 종류부터 확인한다(모의 어댑터 · 기능이 빠진 어댑터의 live 주입은 금고를 열기 전에 거부)
  const pgAdapter = pickAdapter(paymentMode, { stub: new PrelaunchStubPaymentAdapter(), mock: new MockPaymentAdapter(), live: livePaymentAdapter, kind: '결제', side: 'payment' });
  const emailAdapter = pickAdapter(emailMode, { stub: new PrelaunchStubEmailAdapter(), mock: new MockEmailAdapter(), live: liveEmailAdapter, kind: '이메일', side: 'email' });
  const crypto = createEnvelopeCrypto(keys);
  // 운영자 세션 서명 키는 HMAC 현재 키에서 용도별로 이끌어 내 금고 · 결제가 같은 증표를 검증한다
  const operatorAuth = createOperatorSessionAuthority({ secret: crypto.deriveSubkey('operator-session'), now });
  const vault = openPiiVault({ dataFile, crypto, now, operatorAuth, ...vaultOptions });
  try {
    let launchGateProof = null;
    if (anyLive) {
      // 관문 전에는 예약(타이머 · PG 조회)을 켜지 않고, 파기 배치를 PG 없이 한 번 시험 실행해 4번 조건을 본다(CA9)
      const purgePreflight = vault.preflightPurgeSchedulers();
      const gate = assertLiveLaunchReady({
        ...keys, ...launchConfig, ...buildRuntimeReadiness({ vault, ticketStore, purgePreflight }),
        paymentMode: paymentMode === LIVE_MODE ? LIVE_MODE : PRELAUNCH_MODE, emailMode: emailMode === LIVE_MODE ? LIVE_MODE : PRELAUNCH_MODE,
      });
      launchGateProof = gate.launchGateProof;
      // 관문을 통과한 뒤에만 실제 예약을 켠다
      vault.startPurgeSchedulers({ pgAdapter: paymentMode === LIVE_MODE ? livePaymentAdapter : null });
      const after = vault.readiness();
      if (after.lightweightPurgeActive !== true || after.dailyPurgeActive !== true) {
        throw new SecurityLockError(500, 'purge_scheduler_inactive', '파기 예약을 켜지 못해 실서비스 모드를 열지 않습니다.');
      }
    }
    const optin = createDoubleOptInService({ vault, crypto, emailAdapter, now, mode: emailMode, launchGateProof, verifyBaseUrl });
    const payments = createPaymentOrchestrator({ vault, crypto, ticketStore, pgAdapter, now, mode: paymentMode, launchGateProof, operatorAuth });
    return { crypto, vault, optin, payments, pgAdapter, emailAdapter, operatorAuth, paymentMode, emailMode, close: () => vault.close() };
  } catch (error) {
    vault.close();
    throw error;
  }
}
