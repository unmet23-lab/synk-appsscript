// 오리진의 공개 분류표 전용. 다른 업무의 Flash-Lite, Snap, 사내 모델 선택은 바꾸지 않는다.
import { randomUUID } from 'node:crypto';
import 연결 from './판단모델연결.js';
import 모델 from './판단모델.js';
import * as 예산 from '../판단예산발급.mjs';

export const 이름 = 'gemini-decision-2';
const 주소 = 'https://generativelanguage.googleapis.com/v1beta/decisions';
const 검증 = (ok, code = 'INVALID_DECISION') => { if (!ok) throw Object.assign(Error(code), { code }); };
const 확률 = x => Number.isFinite(x) && x >= 0 && x <= 1;

export function 응답확인(data, questions) {
  검증(!data?.error && data?.answers && !Array.isArray(data.answers)
    && Object.keys(data.answers).length === Object.keys(questions).length);
  return Object.entries(questions).map(([key, q]) => {
    const a = data.answers[key];
    검증(a?.type === 'choice' && typeof a.choice === 'string' && Object.hasOwn(q.criteria, a.choice) && 확률(a.confidence));
    const p = a.probabilities;
    const names = Object.keys(q.criteria);
    검증(p && !Array.isArray(p) && Object.keys(p).length === names.length
      && names.every(k => Object.hasOwn(p, k) && 확률(p[k]) && p[k] <= p[a.choice])
      && Math.abs(Object.values(p).reduce((x,y) => x+y,0) - 1) <= 0.02);
    return { 선택: a.choice, 신뢰도: a.confidence };
  });
}

// 공용 연결기의 자료 검사와 무료키 라우팅, 동일한 월 장부와 중단 신호를 거친다.
async function 전송({ apiKey, provider, providerMeta, dataClass, state, questions }, fetchFn, ledger) {
  검증(dataClass === 연결.PUBLIC && provider === 'gemini-decision' && providerMeta?.무료프로모션 === true
    && 모델.promotionActive(providerMeta.만료일, Date.now()), 'FREE_ONLY');
  const body = JSON.stringify({ model: 이름, input: state, questions });
  검증(!모델.containsSensitiveOrPii(body) && Buffer.byteLength(body) <= 64000);
  const max = 모델.computeWorstCaseTokens({ state, questions });
  const rate = 0.10 / 1_000_000;
  const reqId = randomUUID();
  const hold = ledger.reserveDecisionBudget({ reqId, provider: 이름, worstCaseUsd: max * rate });
  const txn = { reqId, token: hold.token };
  let cost = hold.reservedWorstCaseUsd, result, settlement;
  try {
    검증(모델.promotionActive(providerMeta.만료일, Date.now()), 'FREE_ONLY');
    ledger.markDecisionBudgetDispatched(txn);
  } catch (e) {
    ledger.cancelDecisionBudget({ ...txn, beforeSend: true });
    throw e;
  }
  try {
    const response = await fetchFn(주소, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body });
    if ([402,429].includes(response.status)) ledger.haltDecisionCircuit({ reqId, provider: 이름,
      reason: response.status === 402 ? 'HTTP_402_PAYMENT_REQUIRED' : 'HTTP_429_RATE_LIMITED' });
    검증(response.ok && response.url === 주소 && !response.redirected, 'DECISION_HTTP_' + response.status);
    const data = await response.json();
    const n = data?.usage?.total_input_tokens ?? data?.usage?.totalInputTokens;
    검증(Number.isSafeInteger(n) && n > 0, 'INVALID_USAGE');
    if (n > max) {
      ledger.haltDecisionCircuit({reqId,provider:이름,reason:'DECISION_TOKEN_LIMIT_EXCEEDED'});
      검증(false, 'TOKEN_LIMIT');
    }
    cost = n * rate;
    result = { ok: true, 답: 응답확인(data, questions), 입력토큰: n };
  } finally {
    settlement = ledger.settleDecisionBudget({ ...txn, actualUsd: cost });
  }
  검증(!settlement.halted, 'DECISION_CIRCUIT_HALTED');
  return result;
}

export async function 결정(문항, 시험) {
  if (시험 && !process.env.NODE_TEST_CONTEXT) throw Error('TEST_ONLY');
  if (!시험 && (process.env.NODE_TEST_CONTEXT || process.env.CI)) return { ok:false, reason:'OFFLINE' };
  const env = { ...(시험?.env ?? process.env) };
  if (env.SYNK_ORIGIN_DECISION === 'off' || (env.SYNK_DECISION_PROVIDER && env.SYNK_DECISION_PROVIDER !== 'gemini-decision'))
    return { ok:false, reason:'SWITCH_OFF' };
  env.SYNK_ENABLE_GEMINI_DECISION ??= '1';
  const questions = Object.fromEntries(문항.map(({ instructions, criteria },i) => ['q'+i,{ type:'choice', instructions, criteria }]));
  검증(문항.length > 0 && 문항.length <= 64);
  return 연결.tryDecideChoice({ env, dataClass: 연결.PUBLIC, allowPaid:false, provider:'gemini-decision',
    state:'각 문항은 서로 독립된 소프트웨어 품질 점검 또는 기획 사례다. 각 문항의 단서 안에서만 하나를 고른다.',
    questions, decisionFn: args => 전송(args, 시험 ? 시험.fetch : globalThis.fetch, 시험 ? 시험.ledger : 예산) });
}
