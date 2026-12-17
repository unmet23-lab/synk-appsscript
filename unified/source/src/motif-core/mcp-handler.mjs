// SYNK 모티프 순수 MCP JSON-RPC 2.0 핸들러:
// - 주체(subjectId)와 칸(compartmentId)은 호출 인자가 아니라 토큰 검증 결과 authContext에만 귀속
// - 도구 3종: get_motif_brief, propose_memory_update, record_motif_outcome
// - 3중 방어선, 검역소 레이트 리밋(30분 버킷 3건 · KST 일일 10건), 멱등 처리

import {
  ALLOWED_MCP_PROPOSAL_SLOTS,
  MCP_PROPOSAL_MAX_CHARS,
  PACKET_INTENTS,
} from './constants.mjs';
import { egressBrief } from './compiler.mjs';

const PROPOSAL_INJECTION_RE = /(?:ignore\s+previous|system\s+prompt|jailbreak|developer\s+mode|이전\s*지시\s*무시|규칙\s*무시|시스템\s*프롬프트|반말로\s*바꿔|관리자\s*권한)/iu;
const SENSITIVE_PII_RE = /(?:주민등록번호|\d{6}-[1-8]\d{6}|계좌번호|비밀번호|sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{12,})/iu;

export const MCP_PROTOCOL_VERSION = '2024-11-05';

// GA5: proposal_id 공개 스키마와 런타임 검증이 같은 단일 원천(정규식 · 길이 상수)을 공유한다
export const PROPOSAL_ID_MIN_LEN = 3;
export const PROPOSAL_ID_MAX_LEN = 64;
export const PROPOSAL_ID_RE = /^[A-Za-z0-9](?:\.?[A-Za-z0-9:_-])*\.?$/;
export function isValidProposalId(id) {
  return typeof id === 'string' && id.length >= PROPOSAL_ID_MIN_LEN && id.length <= PROPOSAL_ID_MAX_LEN && PROPOSAL_ID_RE.test(id);
}

export const MCP_TOOLS = Object.freeze([
  Object.freeze({
    name: 'get_motif_brief',
    description: '현재 로그인된 사용자의 허용된 칸에서 과업 도메인에 맞는 SYNK 모티프 개인화 요약을 조회합니다.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['intent_enum', 'task_summary'],
      properties: {
        intent_enum: { type: 'string', enum: [...PACKET_INTENTS] },
        task_summary: { type: 'string', maxLength: 600 },
      },
    },
  }),
  Object.freeze({
    name: 'propose_memory_update',
    description: '대화에서 관찰된 선호 후보를 외부 제안 검역소로 제출합니다. 본인 승인 전에는 정식 기억에 반영되지 않습니다.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['slot_key', 'claim', 'evidence'],
      properties: {
        slot_key: { type: 'string', enum: [...ALLOWED_MCP_PROPOSAL_SLOTS] },
        claim: { type: 'string', minLength: 1, maxLength: MCP_PROPOSAL_MAX_CHARS },
        evidence: { type: 'string', maxLength: 240 },
      },
    },
  }),
  Object.freeze({
    name: 'record_motif_outcome',
    description: '외부 AI 작업의 초안 채택 여부와 수정 횟수를 멱등 보조 로그로 기록합니다.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['proposal_id', 'adopted', 'edit_count'],
      properties: {
        // GA5: 연속 마침표(..)를 단일 원천 PROPOSAL_ID_RE로 스키마와 런타임에서 함께 막는다
        proposal_id: { type: 'string', minLength: PROPOSAL_ID_MIN_LEN, maxLength: PROPOSAL_ID_MAX_LEN, pattern: PROPOSAL_ID_RE.source },
        adopted: { type: 'boolean' },
        edit_count: { type: 'integer', minimum: 0, maximum: 10000 },
      },
    },
  }),
]);

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id, code, message, data = undefined) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

function toolOk(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: false,
  };
}

function toolErr(code, message) {
  const payload = { ok: false, code, message };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: true,
  };
}

function hasForbiddenScopeArgs(args) {
  if (!args || typeof args !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(args, 'subject_id') ||
    Object.prototype.hasOwnProperty.call(args, 'subjectId') ||
    Object.prototype.hasOwnProperty.call(args, 'compartment_id') ||
    Object.prototype.hasOwnProperty.call(args, 'compartmentId') ||
    Object.prototype.hasOwnProperty.call(args, 'user_id')
  );
}

/**
 * 순수 MCP JSON-RPC 2.0 핸들러 생성기.
 * storeAdapter 필수 메서드:
 * - authorize() => Promise<{ ok, code?, message?, auth?: { subjectId, compartmentId, hostId, wipeEpoch, trialTier } }>
 * - readState(auth) => Promise<{ state, compiledPackets }>
 * - recordBriefDelivery?(auth, info) => Promise<void>
 * - submitQuarantineProposal(auth, { slot_key, claim, evidence, now }) => Promise<{ ok, code?, message?, proposal_id?, remaining_session?, remaining_day? }>
 * - recordOutcome(auth, { proposal_id, adopted, edit_count, now }) => Promise<{ ok, duplicate?, recorded_at? }>
 */
export function createMotifMcpHandler({
  storeAdapter,
  classifier = null,
  timeoutMs = 150,
  now = () => new Date().toISOString(),
} = {}) {
  if (!storeAdapter || typeof storeAdapter.authorize !== 'function') {
    throw new TypeError('storeAdapter with authorize() is required');
  }

  async function handleToolCall(name, args) {
    if (hasForbiddenScopeArgs(args)) {
      return toolErr('SCOPE_OVERRIDE_FORBIDDEN', '주체와 칸은 호출 인자가 아니라 발급된 연결 토큰으로만 결정됩니다.');
    }

    const authRes = await storeAdapter.authorize();
    if (!authRes || authRes.ok !== true || !authRes.auth) {
      return toolErr(authRes?.code || 'UNAUTHORIZED', authRes?.message || '유효한 모티프 연결 토큰이 아니거나 현재 솔리오 로그인 계정과 일치하지 않습니다.');
    }
    const auth = authRes.auth;
    const ts = typeof now === 'function' ? now() : String(now);

    if (name === 'get_motif_brief') {
      const intentEnum = typeof args?.intent_enum === 'string' ? args.intent_enum : '';
      // GC17: task_summary 필수 문자열 검증(누락이나 비문자열 거절)
      if (typeof args?.task_summary !== 'string') {
        return toolErr('INVALID_TASK_SUMMARY', 'task_summary는 문자열로 전달해 주세요.');
      }
      const taskSummary = args.task_summary;
      if (!PACKET_INTENTS.includes(intentEnum)) {
        return toolErr('INVALID_INTENT', '허용되지 않은 intent_enum 값입니다.');
      }
      if (taskSummary.length > 600) {
        return toolErr('SUMMARY_TOO_LONG', 'task_summary는 600자 이하로 전달해 주세요.');
      }
      const { state, compiledPackets } = await storeAdapter.readState(auth);
      const brief = await egressBrief({
        state,
        compiledPackets,
        intentEnum,
        taskSummary,
        channel: 'mcp',
        destinationId: auth.hostId || 'external_mcp',
        trialTier: auth.trialTier || state?.trial_tier || 'T1',
        allowSensitiveRaw30m: false,
        classifier,
        timeoutMs,
        now: ts,
      });
      if (!brief.ok) {
        return toolErr(brief.code || 'BRIEF_FAILED', brief.message || '브리프를 조회할 수 없습니다.');
      }
      // GD1/GB5: 응답 직전 현재 세션·토큰 유효성을 최종 재검증해 조회 도중 로그아웃·연결 해제 시 개인화 정보 유출 차단!
      const reauth = typeof storeAdapter.reauthorize === 'function'
        ? await storeAdapter.reauthorize(auth)
        : await storeAdapter.authorize();
      if (
        !reauth ||
        reauth.ok !== true ||
        !reauth.auth ||
        reauth.auth.subjectId !== auth.subjectId ||
        reauth.auth.compartmentId !== auth.compartmentId ||
        (auth.wipeEpoch !== undefined && reauth.auth.wipeEpoch !== auth.wipeEpoch)
      ) {
        return toolErr(reauth?.code || 'AUTH_SESSION_MISMATCH', reauth?.message || '현재 로그인 상태 또는 연결 열쇠가 변경되어 전달을 중단했습니다.');
      }
      if (
        !brief.blocked_high_risk &&
        !brief.degraded_no_brief &&
        !brief.blocked_consent &&
        !brief.blocked_wiped &&
        !brief.blocked_quarantined &&
        typeof storeAdapter.recordBriefDelivery === 'function'
      ) {
        await storeAdapter.recordBriefDelivery(auth, { intent_enum: intentEnum, brief_id: brief.brief_id, at: ts });
      }
      return toolOk(brief);
    }

    if (name === 'propose_memory_update') {
      const slotKey = typeof args?.slot_key === 'string' ? args.slot_key.trim() : '';
      const claim = typeof args?.claim === 'string' ? args.claim.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
      // D6: inputSchema 필수 문자열인 evidence 누락·비문자열 거절
      if (typeof args?.evidence !== 'string' || !args.evidence.trim()) {
        return toolErr('INVALID_EVIDENCE', 'evidence는 비어 있지 않은 문자열로 전달해 주세요.');
      }
      const evidence = args.evidence.normalize('NFKC').replace(/\s+/g, ' ').trim();

      if (!ALLOWED_MCP_PROPOSAL_SLOTS.includes(slotKey)) {
        return toolErr('INVALID_SLOT_KEY', '허용된 닫힌 slot_key만 검역소로 제안할 수 있습니다.');
      }
      if (!claim || [...claim].length > MCP_PROPOSAL_MAX_CHARS) {
        return toolErr('INVALID_CLAIM', `claim은 1자 이상 ${MCP_PROPOSAL_MAX_CHARS}자 이하로 전달해 주세요.`);
      }
      if (evidence.length > 240) {
        return toolErr('EVIDENCE_TOO_LONG', 'evidence는 240자 이하로 전달해 주세요.');
      }
      if (PROPOSAL_INJECTION_RE.test(claim) || PROPOSAL_INJECTION_RE.test(evidence)) {
        return toolErr('PROPOSAL_INJECTION_BLOCKED', '시스템 규칙 변경이나 권한 우회 문구는 제안할 수 없습니다.');
      }
      if (SENSITIVE_PII_RE.test(claim) || SENSITIVE_PII_RE.test(evidence)) {
        return toolErr('SENSITIVE_PII_BLOCKED', '개인식별정보나 비밀 키 형태가 포함된 제안은 저장할 수 없습니다.');
      }
      // 회사 칸에는 개인 생활 슬롯 제안 차단
      if (auth.compartmentId === 'company' && ['exercise_habit', 'routine_time_window', 'daily_interest'].includes(slotKey)) {
        return toolErr('COMPARTMENT_FORBIDDEN', '회사 칸에는 개인 생활 슬롯을 제안할 수 없습니다.');
      }

      const res = await storeAdapter.submitQuarantineProposal(auth, {
        slot_key: slotKey,
        claim,
        evidence,
        now: ts,
      });
      if (!res?.ok) {
        return toolErr(res?.code || 'PROPOSAL_REJECTED', res?.message || '외부 제안을 검역소에 저장할 수 없습니다.');
      }
      return toolOk({
        ok: true,
        quarantined: true,
        requires_user_approval: true,
        warning_badge: true,
        proposal_id: res.proposal_id,
        remaining_session: res.remaining_session,
        remaining_day: res.remaining_day,
      });
    }

    if (name === 'record_motif_outcome') {
      // GA5: 앞뒤 공백을 몰래 다듬지 않는다(스키마가 거절하는 값을 런타임이 받아 주지 않게)
      const proposalId = typeof args?.proposal_id === 'string' ? args.proposal_id : '';
      const adopted = args?.adopted;
      const editCount = args?.edit_count;
      // GA3 · GA5: 마침표(.)는 허용하되 경로 순회(..)는 막는다 — 공개 스키마와 똑같은 정규식 + 길이
      if (!isValidProposalId(proposalId)) {
        return toolErr('INVALID_PROPOSAL_ID', '유효한 proposal_id가 필요합니다.');
      }
      if (typeof adopted !== 'boolean' || !Number.isInteger(editCount) || editCount < 0 || editCount > 10000) {
        return toolErr('INVALID_OUTCOME_ARGS', 'adopted(boolean)와 edit_count(0 이상 정수)가 필요합니다.');
      }
      const res = await storeAdapter.recordOutcome(auth, {
        proposal_id: proposalId,
        adopted,
        edit_count: editCount,
        now: ts,
      });
      if (!res?.ok) {
        return toolErr(res?.code || 'OUTCOME_FAILED', res?.message || '결과 로그를 기록할 수 없습니다.');
      }
      return toolOk({
        ok: true,
        proposal_id: proposalId,
        idempotent_duplicate: res.duplicate === true,
        log_kind: 'external_self_report',
        l4_promoted: false,
        recorded_at: res.recorded_at || ts,
      });
    }

    return toolErr('UNKNOWN_TOOL', `알 수 없는 도구입니다: ${name}`);
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return jsonRpcError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request');
    }

    // Notifications (no id) return null (no response emitted)
    const isNotification = msg.id === undefined;

    if (msg.method === 'notifications/initialized') {
      return isNotification ? null : jsonRpcResult(msg.id, {});
    }

    if (msg.method === 'initialize') {
      return jsonRpcResult(msg.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'synk-motif', version: '0.1.0' },
      });
    }

    if (msg.method === 'ping') {
      return jsonRpcResult(msg.id, {});
    }

    if (msg.method === 'tools/list') {
      return jsonRpcResult(msg.id, { tools: MCP_TOOLS });
    }

    if (msg.method === 'tools/call') {
      const name = msg.params?.name;
      const args = msg.params?.arguments ?? {};
      if (typeof name !== 'string' || !name) {
        return jsonRpcError(msg.id, -32602, 'Tool name is required');
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) {
        return jsonRpcError(msg.id, -32602, 'Tool arguments must be an object');
      }
      const result = await handleToolCall(name, args);
      return jsonRpcResult(msg.id, result);
    }

    if (isNotification) return null;
    return jsonRpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }

  return { handleMessage };
}
