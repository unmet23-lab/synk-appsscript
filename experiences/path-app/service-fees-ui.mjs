// PATH 3단계 대행 수수료와 환불 안내, 선택형 개인 계산기 화면.
// 확정 요율 전에는 0원을 꾸며내지 않고, 신청자가 자기 계약서 숫자만 넣어 확인하는 임시 계산만 제공한다.
import { isDay } from './study-shape.mjs';
import { FEE_STAGES, FEE_POLICY_BASIS, calculateServiceFees } from './service-fees.mjs';

const defaultQuote = calculateServiceFees();
const MANUAL_POLICY_REF = 'self-reported-personal-contract';
const VISA_DECISIONS = Object.freeze(['pending', 'issued', 'refused']);
const ROUNDING_RULES = Object.freeze(['', 'floor', 'nearest', 'ceil']);
const STAGE_FIELDS = Object.freeze(['feeWon', 'visaRefusalRate', 'paidWon', 'refundedWon', 'reversedWon']);
const TOP_FIELDS = Object.freeze(['checkedAt', 'visaDecision', 'rounding']);
const STATE_KEYS = Object.freeze(['open', 'checkedAt', 'visaDecision', 'rounding', 'stages', 'submitted']);
const ERROR_CODES = new Set([
  'missing-checked-date',
  'invalid-checked-date',
  'missing-fee',
  'invalid-fee',
  'missing-rate',
  'invalid-rate',
  'missing-paid',
  'invalid-paid',
  'missing-refunded',
  'invalid-refunded',
  'invalid-reversed',
  'contradictory-payment',
  'invalid-reversal',
  'total-overflow',
  'calculation-failed'
]);

const DATE_ALLOW_RE = /^\d{4}-\d{2}-\d{2}$/;
// 작성 중인 표기는 그대로 복원한다. 완성된 원화와 비율의 형식은 제출할 때 판정한다.
const MONEY_ALLOW_RE = /^[0-9,. ₩원]{0,32}$/;
const RATE_ALLOW_RE = /^[0-9.,% ]{0,16}$/;
const EXACT_MONEY_RE = /^(?:0|[1-9]\d{0,15}|[1-9]\d{0,2}(?:,\d{3}){1,5})$/;
const EXACT_RATE_RE = /^(\d+)(?:\.(\d{1,2}))?$/;

const STAGE_LABELS = Object.freeze({
  contract: { ko: '계약 단계', en: 'Contract stage' },
  admission: { ko: '합격 단계', en: 'Admission stage' },
  enrollment: { ko: '비자 뒤 입학 준비 단계', en: 'Post-visa enrollment stage' }
});

const VISA_LABELS = Object.freeze({
  pending: {
    ko: '비자 신청 전이거나 심사 중이라 거절 환불이 없어요',
    en: 'Not applied yet or still under review, so no refusal refund'
  },
  issued: {
    ko: '비자가 나와서 거절 환불이 없어요',
    en: 'Visa issued, so no refusal refund'
  },
  refused: {
    ko: '비자가 거절돼서 계약서의 거절 환불률을 적용해요',
    en: 'Visa refused, so the contract refusal rate applies'
  }
});

const ROUNDING_LABELS = Object.freeze({
  '': { ko: '계약서에 적혀 있지 않아 아직 몰라요', en: 'Not stated in the contract yet' },
  floor: { ko: '1원 미만 버림', en: 'Drop amounts under 1 KRW' },
  nearest: { ko: '1원 단위 반올림', en: 'Round to the nearest 1 KRW' },
  ceil: { ko: '1원 미만 올림', en: 'Round amounts under 1 KRW up' }
});

const esc = (value) => String(value ?? '').replace(
  /[&<>"']/g,
  (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])
);

const pickLang = (lang) => {
  const en = lang === 'en';
  return {
    en,
    L: (ko, english) => (en ? english : ko),
    pick: (pair) => (pair ? (en ? pair.en : pair.ko) : '')
  };
};

function formatInt(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatWon(amount, en) {
  const formatted = formatInt(amount);
  return en ? `KRW ${formatted}` : `${formatted}원`;
}

function formatBpsPercent(bps) {
  const whole = Math.trunc(bps / 100);
  const rem = bps % 100;
  if (rem === 0) return `${whole}%`;
  return `${whole}.${String(rem).padStart(2, '0').replace(/0$/, '')}%`;
}

function emptyStageDraft() {
  return { feeWon: '', visaRefusalRate: '', paidWon: '', refundedWon: '', reversedWon: '' };
}

function normalizeStringCandidate(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (typeof raw === 'string') return raw;
  return '';
}

function allowDateValue(raw) {
  const text = normalizeStringCandidate(raw).trim();
  return DATE_ALLOW_RE.test(text) ? text : '';
}

function allowMoneyValue(raw) {
  const text = normalizeStringCandidate(raw);
  return MONEY_ALLOW_RE.test(text) ? text : '';
}

function allowRateValue(raw) {
  const text = normalizeStringCandidate(raw);
  return RATE_ALLOW_RE.test(text) ? text : '';
}

function allowVisaDecision(raw) {
  return VISA_DECISIONS.includes(raw) ? raw : 'pending';
}

function allowRounding(raw) {
  return ROUNDING_RULES.includes(raw) ? raw : '';
}

function sanitizeErrors(rawErrors) {
  if (!Array.isArray(rawErrors)) return [];
  const clean = [];
  for (const item of rawErrors) {
    if (!item || typeof item !== 'object' || !ERROR_CODES.has(item.code)) continue;
    const stage = FEE_STAGES.includes(item.stage) ? item.stage : null;
    const field = TOP_FIELDS.includes(item.field) || STAGE_FIELDS.includes(item.field) ? item.field : null;
    clean.push({ code: item.code, stage, field });
  }
  return clean;
}

function sanitizeState(serviceFees) {
  const src = serviceFees && typeof serviceFees === 'object' ? serviceFees : {};
  const srcStages = src.stages && typeof src.stages === 'object' ? src.stages : {};
  const stages = {};
  for (const stage of FEE_STAGES) {
    const row = srcStages[stage] && typeof srcStages[stage] === 'object' ? srcStages[stage] : {};
    stages[stage] = {
      feeWon: allowMoneyValue(row.feeWon),
      visaRefusalRate: allowRateValue(row.visaRefusalRate),
      paidWon: allowMoneyValue(row.paidWon),
      refundedWon: allowMoneyValue(row.refundedWon),
      reversedWon: allowMoneyValue(row.reversedWon)
    };
  }
  let submitted = null;
  if (src.submitted && typeof src.submitted === 'object') {
    if (src.submitted.kind === 'quote') {
      submitted = { kind: 'quote' };
    } else if (src.submitted.kind === 'error') {
      const errors = sanitizeErrors(src.submitted.errors);
      if (errors.length > 0) submitted = { kind: 'error', errors };
    }
  }
  return {
    open: Boolean(src.open),
    checkedAt: allowDateValue(src.checkedAt),
    visaDecision: allowVisaDecision(src.visaDecision),
    rounding: allowRounding(src.rounding),
    stages,
    submitted
  };
}

function commitState(target, cleanState) {
  if (!target || typeof target !== 'object' || Object.isFrozen(target)) return;
  for (const key of Object.keys(target)) {
    if (!STATE_KEYS.includes(key)) delete target[key];
  }
  target.open = Boolean(cleanState.open);
  target.checkedAt = cleanState.checkedAt;
  target.visaDecision = cleanState.visaDecision;
  target.rounding = cleanState.rounding;
  target.stages = {};
  for (const stage of FEE_STAGES) {
    target.stages[stage] = { ...cleanState.stages[stage] };
  }
  target.submitted = cleanState.submitted
    ? cleanState.submitted.kind === 'error'
      ? { kind: 'error', errors: cleanState.submitted.errors.map((err) => ({ ...err })) }
      : { kind: 'quote' }
    : null;
}

function parseKrwInput(raw) {
  if (typeof raw !== 'string' || !MONEY_ALLOW_RE.test(raw)) return { state: 'invalid', value: null };
  const text = raw.trim();
  if (text === '') return { state: 'blank', value: null };
  const digits = text.replace(/^₩ */, '').replace(/ *원$/, '');
  if (!EXACT_MONEY_RE.test(digits)) return { state: 'invalid', value: null };
  const amount = Number(digits.replace(/,/g, ''));
  if (!Number.isSafeInteger(amount) || amount < 0) return { state: 'invalid', value: null };
  return { state: 'ok', value: amount };
}

function parseRatePercentToBps(raw) {
  if (typeof raw !== 'string' || !RATE_ALLOW_RE.test(raw)) return { state: 'invalid', value: null };
  const text = raw.trim();
  if (text === '') return { state: 'blank', value: null };
  const match = EXACT_RATE_RE.exec(text.replace(/ *%$/, ''));
  if (!match) return { state: 'invalid', value: null };
  const wholeText = match[1];
  if (wholeText.length > 1 && wholeText.startsWith('0')) return { state: 'invalid', value: null };
  const whole = Number(wholeText);
  const frac = Number((match[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(whole) || whole > 100) return { state: 'invalid', value: null };
  const bps = whole * 100 + frac;
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) return { state: 'invalid', value: null };
  return { state: 'ok', value: bps };
}

function evaluateSubmission(rawInput) {
  const errors = [];
  const checkedAt = typeof rawInput.checkedAt === 'string' ? rawInput.checkedAt.trim() : '';
  if (checkedAt === '') {
    errors.push({ code: 'missing-checked-date', stage: null, field: 'checkedAt' });
  } else if (!isDay(checkedAt)) {
    errors.push({ code: 'invalid-checked-date', stage: null, field: 'checkedAt' });
  }

  const visaDecision = allowVisaDecision(rawInput.visaDecision);
  const rounding = allowRounding(rawInput.rounding);
  const policyStages = {};
  const ratesBps = {};

  for (const stage of FEE_STAGES) {
    const row = rawInput.stages?.[stage] || emptyStageDraft();
    const fee = parseKrwInput(row.feeWon);
    if (fee.state === 'blank') {
      errors.push({ code: 'missing-fee', stage, field: 'feeWon' });
    } else if (fee.state === 'invalid') {
      errors.push({ code: 'invalid-fee', stage, field: 'feeWon' });
    }

    const rate = parseRatePercentToBps(row.visaRefusalRate);
    if (rate.state === 'blank') {
      errors.push({ code: 'missing-rate', stage, field: 'visaRefusalRate' });
    } else if (rate.state === 'invalid') {
      errors.push({ code: 'invalid-rate', stage, field: 'visaRefusalRate' });
    }

    if (fee.state === 'ok' && rate.state === 'ok') {
      policyStages[stage] = { feeWon: fee.value, visaRefusalBps: rate.value };
      ratesBps[stage] = rate.value;
    }
  }

  const anyPaymentTouched = FEE_STAGES.some((stage) => {
    const row = rawInput.stages?.[stage] || emptyStageDraft();
    return ['paidWon', 'refundedWon', 'reversedWon'].some(
      (key) => typeof row[key] === 'string' && row[key].trim() !== ''
    );
  });

  let payments = null;
  if (anyPaymentTouched) {
    const paymentStages = {};
    for (const stage of FEE_STAGES) {
      const row = rawInput.stages?.[stage] || emptyStageDraft();
      const paid = parseKrwInput(row.paidWon);
      if (paid.state === 'blank') {
        errors.push({ code: 'missing-paid', stage, field: 'paidWon' });
      } else if (paid.state === 'invalid') {
        errors.push({ code: 'invalid-paid', stage, field: 'paidWon' });
      }

      const refunded = parseKrwInput(row.refundedWon);
      if (refunded.state === 'blank') {
        errors.push({ code: 'missing-refunded', stage, field: 'refundedWon' });
      } else if (refunded.state === 'invalid') {
        errors.push({ code: 'invalid-refunded', stage, field: 'refundedWon' });
      }

      const reversed = parseKrwInput(row.reversedWon);
      if (reversed.state === 'invalid') {
        errors.push({ code: 'invalid-reversed', stage, field: 'reversedWon' });
      }

      if (paid.state === 'ok' && refunded.state === 'ok' && reversed.state !== 'invalid') {
        const entry = { paidWon: paid.value, refundedWon: refunded.value };
        if (reversed.state === 'ok') entry.reversedWon = reversed.value;
        paymentStages[stage] = entry;
      }
    }
    payments = { policyRef: MANUAL_POLICY_REF, stages: paymentStages };
  }

  if (errors.length > 0) {
    return { kind: 'error', errors };
  }

  const policy = {
    status: 'confirmed',
    reference: MANUAL_POLICY_REF,
    checkedAt,
    stages: policyStages
  };
  if (rounding !== '') policy.rounding = rounding;

  try {
    const quote = calculateServiceFees({ policy, payments, visaDecision });
    return { kind: 'quote', quote, visaDecision, rounding, ratesBps };
  } catch (err) {
    const msg = err && typeof err.message === 'string' ? err.message : '';
    if (msg.startsWith('Invalid payment record: ')) {
      const badStage = msg.slice('Invalid payment record: '.length);
      return {
        kind: 'error',
        errors: [{
          code: 'contradictory-payment',
          stage: FEE_STAGES.includes(badStage) ? badStage : 'contract',
          field: 'refundedWon'
        }]
      };
    }
    if (msg === 'Invalid payment reversal') {
      const zeroStage = { paidWon: 0, refundedWon: 0 };
      const reversalErrors = [];
      if (payments) {
        for (const stage of FEE_STAGES) {
          const probePayments = {
            policyRef: MANUAL_POLICY_REF,
            stages: {
              contract: zeroStage,
              admission: zeroStage,
              enrollment: zeroStage,
              [stage]: payments.stages[stage]
            }
          };
          try {
            calculateServiceFees({ policy, payments: probePayments, visaDecision });
          } catch (probeErr) {
            const probeMsg = probeErr && typeof probeErr.message === 'string' ? probeErr.message : '';
            if (probeMsg.startsWith('Invalid payment record: ')) {
              reversalErrors.push({ code: 'contradictory-payment', stage, field: 'refundedWon' });
            } else {
              const hasReversed = Object.hasOwn(payments.stages[stage], 'reversedWon');
              reversalErrors.push({
                code: 'invalid-reversal',
                stage,
                field: hasReversed ? 'reversedWon' : 'refundedWon'
              });
            }
          }
        }
      }
      return {
        kind: 'error',
        errors: reversalErrors.length > 0
          ? reversalErrors
          : [{ code: 'invalid-reversal', stage: null, field: null }]
      };
    }
    if (msg === 'Total exceeds safe KRW range') {
      return { kind: 'error', errors: [{ code: 'total-overflow', stage: null, field: null }] };
    }
    if (msg === 'Invalid confirmed fee policy or source') {
      return { kind: 'error', errors: [{ code: 'invalid-checked-date', stage: null, field: 'checkedAt' }] };
    }
    return { kind: 'error', errors: [{ code: 'calculation-failed', stage: null, field: 'checkedAt' }] };
  }
}

function errorText(err, T) {
  const stageName = err.stage ? T.pick(STAGE_LABELS[err.stage]) : '';
  switch (err.code) {
    case 'missing-checked-date':
      return T.L('계약서를 확인한 날짜를 적어 주세요.', 'Enter the date you checked your contract.');
    case 'invalid-checked-date':
      return T.L('계약서를 확인한 날짜를 올바른 달력 날짜로 적어 주세요.', 'Enter a valid calendar date for when you checked your contract.');
    case 'missing-fee':
      return T.L(`${stageName}의 약정 수수료를 적어 주세요. 없는 단계라면 0을 적어요.`, `${stageName}: Enter the contract fee in KRW, or 0 if none.`);
    case 'invalid-fee':
      return T.L(`${stageName}의 약정 수수료는 0원 이상, 1원 단위 숫자로 적어 주세요.`, `${stageName}: Enter the contract fee as a whole KRW integer of 0 or more.`);
    case 'missing-rate':
      return T.L(`${stageName}의 비자 거절 환불률을 적어 주세요. 환불이 없으면 0을 적어요.`, `${stageName}: Enter the visa-refusal refund rate in %, or 0 if non-refundable.`);
    case 'invalid-rate':
      return T.L(`${stageName}의 비자 거절 환불률은 0부터 100까지 소수 둘째 자리 이내로 적어 주세요.`, `${stageName}: Enter a visa-refusal refund rate from 0 to 100 with at most 2 decimal places.`);
    case 'missing-paid':
      return T.L(`${stageName}에서 지금까지 낸 금액을 적어 주세요. 아직 내지 않은 단계에는 0을 적어요.`, `${stageName}: Enter the cumulative paid amount in KRW, or 0 if unpaid.`);
    case 'invalid-paid':
      return T.L(`${stageName}에서 지금까지 낸 금액은 0원 이상, 1원 단위 숫자로 적어 주세요.`, `${stageName}: Enter the paid amount as a whole KRW integer of 0 or more.`);
    case 'missing-refunded':
      return T.L(`${stageName}에서 이미 돌려받거나 취소한 금액을 적어 주세요. 없으면 0을 적어요.`, `${stageName}: Enter the cumulative refunded or cancelled amount in KRW, or 0 if none.`);
    case 'invalid-refunded':
      return T.L(`${stageName}에서 이미 돌려받거나 취소한 금액은 0원 이상, 1원 단위 숫자로 적어 주세요.`, `${stageName}: Enter the refunded amount as a whole KRW integer of 0 or more.`);
    case 'invalid-reversed':
      return T.L(`${stageName}에서 결제 취소로 돌려받은 금액은 0원 이상, 1원 단위 숫자로 적어 주세요.`, `${stageName}: Enter the payment cancellation amount as a whole KRW integer of 0 or more.`);
    case 'contradictory-payment':
      return T.L(`${stageName}에서 이미 돌려받거나 취소한 금액이 지금까지 낸 금액보다 클 수 없어요.`, `${stageName}: Refunded or cancelled amount cannot exceed the cumulative paid amount.`);
    case 'invalid-reversal':
      return stageName
        ? T.L(`${stageName}에서 지금까지 낸 금액이 약정 수수료보다 많아요. 넘은 만큼은 이미 돌려받거나 취소한 금액에 들어 있어야 해요. 결제 취소로 돌려받은 금액은 넘은 금액보다 적을 수 없고, 이미 돌려받거나 취소한 금액보다 많을 수 없어요.`, `${stageName}: When paid amount exceeds the contract fee, refunded amount must cover at least the excess, and payment cancellation amount must be between that excess and the refunded amount.`)
        : T.L('지금까지 낸 금액이 약정 수수료보다 많은 단계는 넘은 만큼이 이미 돌려받거나 취소한 금액에 들어 있어야 해요. 결제 취소로 돌려받은 금액은 넘은 금액보다 적을 수 없고, 이미 돌려받거나 취소한 금액보다 많을 수 없어요.', 'When paid amount exceeds the contract fee, refunded amount must cover at least the excess, and payment cancellation amount must be between that excess and the refunded amount.');
    case 'total-overflow':
      return T.L('합계 금액이 계산 가능한 원화 범위를 넘었어요. 입력한 숫자를 다시 확인해 주세요.', 'Total amount exceeds the safe KRW range. Check the entered numbers.');
    default:
      return T.L('입력한 값끼리 맞지 않는 항목이 있어요. 계약서 숫자와 납부 내역을 다시 확인해 주세요.', 'Some entered values conflict with each other. Check your contract figures and payment records.');
  }
}

function fieldKeyOf(stage, field) {
  return stage ? `${stage}.${field}` : field;
}

function invalidKeySet(outcome) {
  const keys = new Set();
  if (!outcome || outcome.kind !== 'error') return keys;
  for (const err of outcome.errors) {
    if (err.field) keys.add(fieldKeyOf(err.stage, err.field));
  }
  return keys;
}

function renderStatusBanner(outcome, T) {
  const { quote, visaDecision } = outcome;
  if (quote.status === 'payments-unknown') {
    const decisionNote = visaDecision === 'refused'
      ? T.L('실제 납부액과 이미 받은 환불액을 세 단계 모두 적으면 남은 거절 환불액을 계산해요.', 'Enter paid and refunded amounts for all three stages to calculate any remaining refusal refund.')
      : T.L('비자가 거절된 경우가 아니라서 거절 환불 금액은 생기지 않아요.', 'Visa decision is not refused, so no visa-refusal refund applies.');
    return `<p class="sx-note is-box" data-fee-status-note>${T.L('낸 금액과 돌려받은 금액을 아직 적지 않아서 남은 환불액은 알 수 없어요.', 'Payment and refund records were not entered, so paid and remaining refund amounts are unknown.')} ${decisionNote}</p>`;
  }
  if (quote.status === 'rounding-unconfirmed') {
    return `<p class="sx-store is-warn" data-fee-status-note>${T.L('1원보다 작은 끝수가 생겼어요. 계약서의 1원 미만 처리 기준을 골라야 남은 환불액을 정할 수 있어요.', 'A sub-KRW fraction occurred. Select the contract KRW rounding rule to confirm the exact remaining refund.')}</p>`;
  }
  if (quote.status === 'payment-breakdown-unknown') {
    return `<p class="sx-store is-warn" data-fee-status-note>${T.L('지금까지 낸 금액이 약정 수수료보다 많은 단계가 있어요. 이미 돌려받거나 취소한 금액 가운데 결제 취소로 돌려받은 금액을 적어야 남은 환불액을 정할 수 있어요.', 'Cumulative paid exceeds the stage fee. Enter the payment cancellation portion of the refunded amount to confirm the remaining refund.')}</p>`;
  }
  if (visaDecision === 'pending') {
    return `<p class="sx-note is-box" data-fee-status-note>${T.L('비자 심사가 진행 중이거나 신청 전이라서 비자 거절 환불 대상이 아니에요.', 'Visa decision is pending, so visa-refusal refund does not apply.')}</p>`;
  }
  if (visaDecision === 'issued') {
    return `<p class="sx-note is-box" data-fee-status-note>${T.L('비자가 발급된 경우라서 비자 거절 환불 대상이 아니에요.', 'Visa was issued, so visa-refusal refund does not apply.')}</p>`;
  }
  return `<p class="sx-note is-box" data-fee-status-note><b>${T.L('개인 계산 기준 남은 거절 환불액', 'Remaining refusal refund from your entries')}</b> ${esc(formatWon(quote.refundDueWon, T.en))}</p>`;
}

function renderStageResultRow(row, outcome, T) {
  const { quote, visaDecision, ratesBps } = outcome;
  const stageLabel = T.pick(STAGE_LABELS[row.id]);
  const feePart = `<span><b>${T.L('약정 수수료', 'Contract fee')}</b> ${esc(formatWon(row.feeWon, T.en))} · ${T.L('거절 환불률', 'Refusal rate')} ${esc(formatBpsPercent(ratesBps[row.id]))}</span>`;
  if (quote.status === 'payments-unknown') {
    return `<li data-result-stage="${esc(row.id)}"><b>${esc(stageLabel)}</b> ${feePart} · <span>${T.L('낸 금액과 돌려받은 금액을 적지 않았어요', 'Payments not entered')}</span></li>`;
  }
  const paidPart = `<span><b>${T.L('낸 금액', 'Paid')}</b> ${esc(formatWon(row.paidWon, T.en))}</span>`;
  const refundedPart = `<span><b>${T.L('이미 돌려받거나 취소한 금액', 'Refunded or cancelled')}</b> ${esc(formatWon(row.refundedWon, T.en))}</span>`;
  let remainPart = '';
  if (visaDecision === 'refused') {
    if (row.refundDueWon !== null) {
      remainPart = ` · <span><b>${T.L('남은 환불액', 'Remaining refund')}</b> ${esc(formatWon(row.refundDueWon, T.en))}</span>`;
    } else if (row.refundReason === 'rounding-unconfirmed') {
      remainPart = ` · <span><b>${T.L('남은 환불액', 'Remaining refund')}</b> ${T.L('1원 미만 처리 기준을 골라 주세요', 'Choose the rounding rule')}</span>`;
    } else if (row.refundReason === 'payment-breakdown-unknown') {
      remainPart = ` · <span><b>${T.L('남은 환불액', 'Remaining refund')}</b> ${T.L('결제 취소로 돌려받은 금액을 적어 주세요', 'Payment breakdown needed')}</span>`;
    }
  }
  return `<li data-result-stage="${esc(row.id)}"><b>${esc(stageLabel)}</b> ${feePart} · ${paidPart} · ${refundedPart}${remainPart}</li>`;
}

function renderResultInner(outcome, T) {
  if (!outcome) return '';
  if (outcome.kind === 'error') {
    return `<h3 class="sx-h" id="sx-fee-result-h">${T.L('입력한 숫자를 다시 확인해 주세요', 'Check the numbers you entered')}</h3>`
      + `<ul class="sx-rules sx-fee-errors" data-fee-errors>${outcome.errors.map((err) => `<li>${esc(errorText(err, T))}</li>`).join('')}</ul>`;
  }
  const { quote, visaDecision, rounding } = outcome;
  const showRefundTotal = visaDecision === 'refused' && quote.status === 'calculated' && quote.refundDueWon !== null;
  const totals = [
    `<div class="sx-fee-total-item" data-total="fee"><dt>${T.L('약정 수수료 합계', 'Total contract fee')}</dt><dd>${esc(formatWon(quote.totalFeeWon, T.en))}</dd></div>`
  ];
  if (quote.totalPaidWon !== null && quote.totalRefundedWon !== null) {
    totals.push(
      `<div class="sx-fee-total-item" data-total="paid"><dt>${T.L('낸 금액 합계', 'Total paid')}</dt><dd>${esc(formatWon(quote.totalPaidWon, T.en))}</dd></div>`,
      `<div class="sx-fee-total-item" data-total="refunded"><dt>${T.L('이미 돌려받거나 취소한 금액 합계', 'Total refunded or cancelled')}</dt><dd>${esc(formatWon(quote.totalRefundedWon, T.en))}</dd></div>`
    );
  }
  if (showRefundTotal) {
    totals.push(
      `<div class="sx-fee-total-item" data-total="refundDue"><dt>${T.L('남은 거절 환불액 합계', 'Total remaining refusal refund')}</dt><dd>${esc(formatWon(quote.refundDueWon, T.en))}</dd></div>`
    );
  }

  return `<h3 class="sx-h" id="sx-fee-result-h">${T.L('내 계약서 숫자 기준 개인 확인 결과', 'Personal check from your contract numbers')}</h3>`
    + `<p class="sx-fine" data-fee-disclaimer>${T.L('내가 직접 적은 계약서 숫자로만 계산한 개인 참고치예요. 공식 수수료표나 확정 정산서가 아니에요.', 'Personal estimate calculated solely from the contract numbers you entered. Not an official fee schedule or settlement statement.')}</p>`
    + `<p class="sx-fine" data-fee-evidence><b>${T.L('계약서 확인일', 'Contract checked')}</b> <span data-fee-checked-at>${esc(quote.checkedAt)}</span> · <b>${T.L('비자 상태', 'Visa status')}</b> ${esc(T.pick(VISA_LABELS[visaDecision]))} · <b>${T.L('1원 미만 처리', 'KRW rounding')}</b> ${esc(T.pick(ROUNDING_LABELS[rounding]))}</p>`
    + renderStatusBanner(outcome, T)
    + `<ul class="sx-rules sx-fee-breakdown" data-fee-stages>${quote.stages.map((row) => renderStageResultRow(row, outcome, T)).join('')}</ul>`
    + `<dl class="sx-fee-totals" data-fee-totals>${totals.join('')}</dl>`;
}

function restoreOutcome(state) {
  if (!state.submitted) return null;
  if (state.submitted.kind === 'error') {
    return { kind: 'error', errors: state.submitted.errors };
  }
  return evaluateSubmission(state);
}

export function renderServiceFeesPanel({ lang = 'ko', serviceFees = {} } = {}) {
  const T = pickLang(lang);
  const state = sanitizeState(serviceFees);
  const outcome = restoreOutcome(state);
  const invalidKeys = invalidKeySet(outcome);
  const ariaInvalid = (key) => (invalidKeys.has(key) ? ' aria-invalid="true"' : '');

  const stageFieldsets = FEE_STAGES.map((stage) => {
    const label = T.pick(STAGE_LABELS[stage]);
    const row = state.stages[stage];
    const feeKey = fieldKeyOf(stage, 'feeWon');
    const rateKey = fieldKeyOf(stage, 'visaRefusalRate');
    return `<fieldset class="sx-fee-stage" data-stage="${esc(stage)}">`
      + `<legend class="sx-fee-legend">${esc(label)}</legend>`
      + `<label class="sx-fee-field"><span class="sx-fee-label"><span class="sr-only">${esc(label)} </span>${T.L('약정 수수료(원)', 'Contract fee in KRW')}</span>`
      + `<input type="text" inputmode="numeric" autocomplete="off" id="sx-fee-${esc(stage)}-feeWon" name="${esc(feeKey)}" data-stage="${esc(stage)}" data-fee-field="feeWon" value="${esc(row.feeWon)}"${ariaInvalid(feeKey)} required></label>`
      + `<label class="sx-fee-field"><span class="sx-fee-label"><span class="sr-only">${esc(label)} </span>${T.L('비자 거절 때 환불률(%)', 'Visa-refusal refund rate in %')}</span>`
      + `<input type="text" inputmode="decimal" autocomplete="off" id="sx-fee-${esc(stage)}-visaRefusalRate" name="${esc(rateKey)}" data-stage="${esc(stage)}" data-fee-field="visaRefusalRate" value="${esc(row.visaRefusalRate)}"${ariaInvalid(rateKey)} required></label>`
      + `</fieldset>`;
  }).join('');

  const ledgerRows = FEE_STAGES.map((stage) => {
    const label = T.pick(STAGE_LABELS[stage]);
    const row = state.stages[stage];
    const paidKey = fieldKeyOf(stage, 'paidWon');
    const refundedKey = fieldKeyOf(stage, 'refundedWon');
    const reversedKey = fieldKeyOf(stage, 'reversedWon');
    return `<div class="sx-fee-payment-row" data-payment-stage="${esc(stage)}" role="group" aria-labelledby="sx-fee-pay-${esc(stage)}">`
      + `<p class="sx-fee-row-title" id="sx-fee-pay-${esc(stage)}"><b>${esc(label)}</b></p>`
      + `<label class="sx-fee-field"><span class="sx-fee-label"><span class="sr-only">${esc(label)} </span>${T.L('지금까지 낸 금액(원)', 'Cumulative paid in KRW')}</span>`
      + `<input type="text" inputmode="numeric" autocomplete="off" id="sx-fee-${esc(stage)}-paidWon" name="${esc(paidKey)}" data-stage="${esc(stage)}" data-fee-field="paidWon" value="${esc(row.paidWon)}"${ariaInvalid(paidKey)}></label>`
      + `<label class="sx-fee-field"><span class="sx-fee-label"><span class="sr-only">${esc(label)} </span>${T.L('이미 돌려받거나 취소한 금액(원)', 'Already refunded or cancelled in KRW')}</span>`
      + `<input type="text" inputmode="numeric" autocomplete="off" id="sx-fee-${esc(stage)}-refundedWon" name="${esc(refundedKey)}" data-stage="${esc(stage)}" data-fee-field="refundedWon" value="${esc(row.refundedWon)}"${ariaInvalid(refundedKey)}></label>`
      + `<label class="sx-fee-field"><span class="sx-fee-label"><span class="sr-only">${esc(label)} </span>${T.L('그 가운데 결제 취소로 돌려받은 금액(원, 선택)', 'Payment cancellations included in refunds (KRW, optional)')}</span>`
      + `<input type="text" inputmode="numeric" autocomplete="off" id="sx-fee-${esc(stage)}-reversedWon" name="${esc(reversedKey)}" data-stage="${esc(stage)}" data-fee-field="reversedWon" value="${esc(row.reversedWon)}"${ariaInvalid(reversedKey)}></label>`
      + `</div>`;
  }).join('');

  const visaOptions = VISA_DECISIONS.map((value) => {
    const selected = state.visaDecision === value ? ' selected' : '';
    return `<option value="${esc(value)}"${selected}>${esc(T.pick(VISA_LABELS[value]))}</option>`;
  }).join('');

  const roundingOptions = ROUNDING_RULES.map((value) => {
    const selected = state.rounding === value ? ' selected' : '';
    return `<option value="${esc(value)}"${selected}>${esc(T.pick(ROUNDING_LABELS[value]))}</option>`;
  }).join('');

  const resultStatus = outcome
    ? outcome.kind === 'error'
      ? 'error'
      : outcome.quote.status
    : '';
  const resultAttrs = outcome
    ? ` aria-labelledby="sx-fee-result-h" data-fee-status="${esc(resultStatus)}"`
    : ' hidden';
  const resultHtml = outcome ? renderResultInner(outcome, T) : '';

  return `<section class="sx-domain-panel sx-service-fees" data-fee-panel aria-labelledby="sx-service-fees-h">`
    + `<div class="sx-stage-head"><h2 class="sx-h" id="sx-service-fees-h">${T.L('대행 수수료와 환불 안내', 'Service fees and refund policy')}</h2></div>`
    + `<p class="sx-note is-box" data-policy-status="${esc(defaultQuote.status)}" data-policy-basis="${esc(defaultQuote.source || FEE_POLICY_BASIS)}">${T.L('대행 수수료와 환불 기준은 아직 확정되지 않았어요.', 'Service fee and refund policy are not confirmed yet.')}</p>`
    + `<p class="sx-fine">${T.L('이미 받은 개인 계약서가 있으면 아래 계산기를 열어 계약서에 적힌 실제 숫자만 직접 넣어 볼 수 있어요.', 'If you already have a personal contract, open the optional calculator below and enter the actual numbers from your contract.')}</p>`
    + `<details class="sx-past sx-folded sx-fee-details" data-fee-calculator${state.open ? ' open' : ''}>`
    + `<summary class="sx-fee-summary">${T.L('내 계약서로 계산하기', 'Calculate from my contract')}</summary>`
    + `<p class="sx-fine">${T.L('입력한 숫자는 이 화면을 벗어나면 바로 지워지며 어디에도 저장하거나 전송하지 않아요. 공식 수수료 안내가 아닌 개인 확인용 계산이에요.', 'Entered numbers stay in temporary memory on this screen only and are never saved or sent anywhere. This is a personal estimate, not an official fee quote.')}</p>`
    + `<form class="sx-fee-form" data-fee-form novalidate>`
    + `<div class="sx-fee-meta">`
    + `<label class="sx-fee-field"><span class="sx-fee-label">${T.L('계약서를 확인한 날짜', 'Date contract was checked')}</span>`
    + `<input type="date" id="sx-fee-checkedAt" name="checkedAt" data-fee-field="checkedAt" value="${esc(state.checkedAt)}"${ariaInvalid('checkedAt')} required></label>`
    + `<label class="sx-fee-field"><span class="sx-fee-label">${T.L('비자 심사 상태', 'Visa decision status')}</span>`
    + `<select id="sx-fee-visaDecision" name="visaDecision" data-fee-field="visaDecision">${visaOptions}</select></label>`
    + `<label class="sx-fee-field"><span class="sx-fee-label">${T.L('계약서의 1원 미만 처리 기준(선택)', 'Contract KRW rounding rule (optional)')}</span>`
    + `<select id="sx-fee-rounding" name="rounding" data-fee-field="rounding">${roundingOptions}</select></label>`
    + `</div>`
    + stageFieldsets
    + `<div class="sx-fee-ledger" data-fee-ledger role="group" aria-labelledby="sx-fee-ledger-h">`
    + `<h3 class="sx-h sx-fee-subhead" id="sx-fee-ledger-h">${T.L('실제로 내고 돌려받은 금액(선택)', 'Actual payments and refunds (optional)')}</h3>`
    + `<p class="sx-fine">${T.L('낸 금액까지 함께 계산하려면 세 단계 모두 지금까지 낸 금액과 이미 돌려받거나 취소한 금액을 적어 주세요. 아직 내지 않았거나 돌려받지 않은 단계에는 0을 적어요.', 'To include payments, enter paid and refunded amounts for all three stages. Enter 0 explicitly for stages known to be unpaid or unrefunded.')}</p>`
    + ledgerRows
    + `</div>`
    + `<div class="sx-row2 sx-fee-actions"><button type="submit" class="sx-btn2 sx-fee-submit" data-fee-submit>${T.L('내 계약서 숫자로 계산하기', 'Calculate personal estimate')}</button></div>`
    + `</form>`
    + `<div class="sx-fee-live" aria-live="polite"><div class="sx-fee-result" data-fee-result tabindex="-1" role="region"${resultAttrs}>${resultHtml}</div></div>`
    + `</details>`
    + `</section>`;
}

function isOwnedFieldControl(el) {
  if (!el || typeof el.getAttribute !== 'function') return false;
  const field = el.getAttribute('data-fee-field');
  if (!field) return false;
  if (TOP_FIELDS.includes(field)) return !el.getAttribute('data-stage');
  if (STAGE_FIELDS.includes(field)) return FEE_STAGES.includes(el.getAttribute('data-stage'));
  return false;
}

function readRawFormValues(form) {
  const raw = {
    checkedAt: '',
    visaDecision: 'pending',
    rounding: '',
    stages: {
      contract: emptyStageDraft(),
      admission: emptyStageDraft(),
      enrollment: emptyStageDraft()
    }
  };
  const controls = form.querySelectorAll('[data-fee-field]');
  for (const el of controls) {
    if (!isOwnedFieldControl(el)) continue;
    const field = el.getAttribute('data-fee-field');
    const stage = el.getAttribute('data-stage');
    const val = typeof el.value === 'string' ? el.value : '';
    if (stage) raw.stages[stage][field] = val;
    else raw[field] = val;
  }
  return raw;
}

function hideResultElement(panel) {
  const resultEl = panel.querySelector('[data-fee-result]');
  if (!resultEl) return;
  resultEl.hidden = true;
  resultEl.removeAttribute('aria-labelledby');
  resultEl.removeAttribute('data-fee-status');
  resultEl.innerHTML = '';
}

function syncAriaInvalid(form, invalidKeys) {
  const controls = form.querySelectorAll('[data-fee-field]');
  let firstInvalid = null;
  for (const el of controls) {
    if (!isOwnedFieldControl(el)) continue;
    const key = fieldKeyOf(el.getAttribute('data-stage'), el.getAttribute('data-fee-field'));
    if (invalidKeys.has(key)) {
      el.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = el;
    } else {
      el.removeAttribute('aria-invalid');
    }
  }
  return firstInvalid;
}

export function handleServiceFeesEvent(event, { lang = 'ko', serviceFees = {} } = {}) {
  if (!event || typeof event.type !== 'string') return false;
  const { type, target } = event;
  if (type !== 'input' && type !== 'change' && type !== 'submit' && type !== 'toggle') return false;
  if (!target || typeof target.closest !== 'function') return false;

  const panel = target.closest('.sx-service-fees');
  if (!panel) return false;

  if (type === 'toggle') {
    if (typeof target.tagName !== 'string' || target.tagName.toLowerCase() !== 'details'
      || !target.hasAttribute('data-fee-calculator')) {
      return false;
    }
    const next = sanitizeState(serviceFees);
    next.open = Boolean(target.open);
    commitState(serviceFees, next);
    return true;
  }

  if (type === 'input' || type === 'change') {
    const form = target.closest('form.sx-fee-form');
    if (!form || form.closest('.sx-service-fees') !== panel || !isOwnedFieldControl(target)) return false;
    const raw = readRawFormValues(form);
    const details = panel.querySelector('details[data-fee-calculator]');
    const next = sanitizeState({
      ...raw,
      open: details ? Boolean(details.open) : true,
      submitted: null
    });
    commitState(serviceFees, next);
    syncAriaInvalid(form, new Set());
    hideResultElement(panel);
    return true;
  }

  if (type === 'submit') {
    if (typeof target.tagName !== 'string' || target.tagName.toLowerCase() !== 'form'
      || (!target.classList?.contains('sx-fee-form') && !target.hasAttribute?.('data-fee-form'))) {
      return false;
    }
    if (typeof event.preventDefault === 'function') event.preventDefault();
    const details = panel.querySelector('details[data-fee-calculator]');
    if (details) details.open = true;

    const raw = readRawFormValues(target);
    const outcome = evaluateSubmission(raw);
    const next = sanitizeState({
      ...raw,
      open: true,
      submitted: outcome.kind === 'error'
        ? { kind: 'error', errors: outcome.errors }
        : { kind: 'quote' }
    });
    commitState(serviceFees, next);

    const invalidKeys = invalidKeySet(outcome);
    const firstInvalid = syncAriaInvalid(target, invalidKeys);

    const resultEl = panel.querySelector('[data-fee-result]');
    if (resultEl) {
      const T = pickLang(lang);
      const status = outcome.kind === 'error' ? 'error' : outcome.quote.status;
      resultEl.hidden = false;
      resultEl.setAttribute('aria-labelledby', 'sx-fee-result-h');
      resultEl.setAttribute('data-fee-status', status);
      resultEl.innerHTML = renderResultInner(outcome, T);
    }

    if (outcome.kind === 'error') {
      (firstInvalid || resultEl)?.focus?.();
    }
    return true;
  }

  return false;
}
