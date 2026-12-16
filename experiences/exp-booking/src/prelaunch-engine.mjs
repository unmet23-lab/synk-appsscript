// EXPERIENCE 선행 관문 엔진 입구(서버용).
// 브라우저에서도 쓰는 순수 계산(환불 · 40% 상한 · 출시 전 보안 잠금 상태표)은 prelaunch-calc.mjs,
// HMAC 코드와 SQLite를 쓰는 서버 전용 티켓 · 재방문 저장소는 ticket-store.mjs에 나눠 두고 여기서 함께 내보낸다.

export {
  calculateRefund, evaluateLaborCap, getPrelaunchGateStatus, assertPaymentAdapterAllowed,
  PAYMENT_MODE, PRELAUNCH_GATES, LABOR_CAP_PCT, LABOR_STAGES, LABOR_KEYS,
  REFUND_PRODUCTS, REFUND_REASONS, REFUND_KEYS, REFUND_RULE_SUMMARY,
} from './prelaunch-calc.mjs';

export {
  openTicketStore, DEFAULT_TICKET_DATA_FILE, TICKET_SCHEMA_VERSION,
  PII_FORBIDDEN_KEYS, REVISIT_CHOICES, CODE_ALPHABET, CODE_PREFIX, EVENT_ID_RE,
  makeTicketCode, normalizeTicketCode, hashCode,
} from './ticket-store.mjs';
