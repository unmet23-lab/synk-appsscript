const STYLE_ID = 'solio-practice-style';

const CSS_TEXT = `
#solio-practice,
#solio-practice *,
#solio-practice *::before,
#solio-practice *::after {
  box-sizing: border-box;
}

#solio-practice {
  width: 100%;
  max-width: 100%;
  margin: 0;
  padding: 0;
  font-family: inherit;
  line-height: 1.55;
  -webkit-text-size-adjust: 100%;
}

#solio-practice .sp-intro {
  background-color: #0a0a0a;
  color: #ffffff;
  border-top: 1px solid #262626;
  border-bottom: 1px solid #262626;
  padding: 64px 0 56px;
}

#solio-practice .sp-body {
  background-color: #ffffff;
  color: #0a0a0a;
  border-bottom: 1px solid #d4d4d4;
  padding: 64px 0 72px;
}

#solio-practice .sp-wrap {
  width: 100%;
  max-width: 1160px;
  margin: 0 auto;
  padding: 0 24px;
}

#solio-practice .sp-eyebrow {
  margin: 0 0 12px;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #a3a3a3;
}

#solio-practice .sp-eyebrow-lt {
  color: #525252;
}

#solio-practice .sp-title {
  margin: 0 0 18px;
  font-size: clamp(1.5rem, 2.8vw, 2.25rem);
  font-weight: 700;
  line-height: 1.28;
  letter-spacing: -0.02em;
  color: #ffffff;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-lead {
  margin: 0 0 10px;
  max-width: 820px;
  font-size: 1rem;
  line-height: 1.65;
  color: #e5e5e5;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-lead-sub {
  margin: 0;
  max-width: 820px;
  font-size: 0.9375rem;
  line-height: 1.6;
  color: #bdbdbd;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-compare {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 32px;
  border: 1px solid #333333;
  background-color: #0a0a0a;
}

#solio-practice .sp-compare-col {
  min-width: 0;
  padding: 22px 20px;
  border-right: 1px solid #333333;
}

#solio-practice .sp-compare-col:last-child {
  border-right: 0;
}

#solio-practice .sp-compare-col-em {
  background-color: #141414;
}

#solio-practice .sp-tag {
  display: inline-block;
  margin: 0 0 10px;
  padding: 3px 8px;
  border: 1px solid #525252;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.3;
  color: #e5e5e5;
}

#solio-practice .sp-compare-col-em .sp-tag {
  border-color: #ffffff;
  background-color: #ffffff;
  color: #0a0a0a;
}

#solio-practice .sp-compare-h {
  margin: 0 0 8px;
  font-size: 1.0625rem;
  font-weight: 700;
  line-height: 1.35;
  color: #ffffff;
  word-break: keep-all;
}

#solio-practice .sp-compare-p {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.6;
  color: #cfcfcf;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-head-lt {
  margin-bottom: 28px;
}

#solio-practice .sp-sub-h {
  margin: 0 0 12px;
  font-size: clamp(1.375rem, 2.4vw, 1.875rem);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
  color: #0a0a0a;
  word-break: keep-all;
}

#solio-practice .sp-desc {
  margin: 0;
  max-width: 820px;
  font-size: 0.9375rem;
  line-height: 1.65;
  color: #333333;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-presets {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border: 1px solid #0a0a0a;
  background-color: #ffffff;
}

#solio-practice .sp-preset-btn {
  appearance: none;
  min-width: 0;
  min-height: 48px;
  margin: 0;
  padding: 12px 14px;
  border: 0;
  border-right: 1px solid #0a0a0a;
  border-radius: 0;
  background-color: #ffffff;
  color: #0a0a0a;
  font-family: inherit;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
  cursor: pointer;
}

#solio-practice .sp-preset-btn:last-child {
  border-right: 0;
}

#solio-practice .sp-preset-btn:hover {
  background-color: #f2f2f2;
}

#solio-practice .sp-preset-btn[aria-pressed="true"] {
  background-color: #0a0a0a;
  color: #ffffff;
}

#solio-practice .sp-unit-guide {
  margin: 0;
  padding: 14px 18px;
  border-left: 1px solid #0a0a0a;
  border-right: 1px solid #0a0a0a;
  border-bottom: 1px solid #0a0a0a;
  background-color: #f7f7f7;
  color: #171717;
  font-size: 0.875rem;
  line-height: 1.6;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  border-left: 1px solid #0a0a0a;
  border-right: 1px solid #0a0a0a;
  border-bottom: 1px solid #0a0a0a;
  background-color: #ffffff;
}

#solio-practice .sp-pane-form {
  min-width: 0;
  padding: 24px;
  border-right: 1px solid #0a0a0a;
}

#solio-practice .sp-pane-result {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background-color: #ffffff;
}

#solio-practice .sp-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px 16px;
}

#solio-practice .sp-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

#solio-practice .sp-label {
  display: block;
  margin: 0 0 6px;
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.35;
  color: #0a0a0a;
  word-break: keep-all;
}

#solio-practice .sp-input-row {
  display: flex;
  align-items: stretch;
  min-width: 0;
  border: 1px solid #0a0a0a;
  background-color: #ffffff;
}

#solio-practice .sp-input-row-err {
  border-color: #991b1b;
  background-color: #fffafa;
}

#solio-practice .sp-input {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  min-height: 46px;
  margin: 0;
  padding: 10px 12px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #0a0a0a;
  font-family: inherit;
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

#solio-practice .sp-unit-badge {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  padding: 0 12px;
  border-left: 1px solid #d4d4d4;
  background-color: #f7f7f7;
  color: #262626;
  font-size: 0.875rem;
  font-weight: 600;
}

#solio-practice .sp-field-meta {
  margin: 6px 0 0;
  min-height: 1.35em;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  color: #404040;
  overflow-wrap: anywhere;
}

#solio-practice .sp-field-meta-err {
  color: #991b1b;
  font-weight: 600;
}

#solio-practice .sp-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 22px;
}

#solio-practice .sp-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 46px;
  margin: 0;
  padding: 11px 16px;
  border: 1px solid #0a0a0a;
  border-radius: 0;
  font-family: inherit;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

#solio-practice .sp-btn-primary {
  background-color: #0a0a0a;
  color: #ffffff;
}

#solio-practice .sp-btn-primary:hover {
  background-color: #262626;
}

#solio-practice .sp-btn-ghost {
  background-color: #ffffff;
  color: #0a0a0a;
}

#solio-practice .sp-btn-ghost:hover {
  background-color: #f2f2f2;
}

#solio-practice .sp-live {
  min-width: 0;
  padding: 24px;
}

#solio-practice .sp-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border: 1px solid #0a0a0a;
}

#solio-practice .sp-kpi {
  min-width: 0;
  padding: 16px;
  border-right: 1px solid #0a0a0a;
  background-color: #ffffff;
}

#solio-practice .sp-kpi:last-child {
  border-right: 0;
}

#solio-practice .sp-kpi-dark {
  background-color: #0a0a0a;
  color: #ffffff;
}

#solio-practice .sp-kpi-label {
  display: block;
  margin: 0 0 6px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #525252;
}

#solio-practice .sp-kpi-dark .sp-kpi-label {
  color: #cfcfcf;
}

#solio-practice .sp-kpi-val {
  display: block;
  margin: 0;
  font-size: clamp(1.25rem, 2.2vw, 1.75rem);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  color: #0a0a0a;
  overflow-wrap: anywhere;
  word-break: break-word;
}

#solio-practice .sp-kpi-dark .sp-kpi-val {
  color: #ffffff;
}

#solio-practice .sp-msg {
  margin: 16px 0 0;
  padding: 14px 16px;
  border: 1px solid #d4d4d4;
  border-left: 4px solid #0a0a0a;
  background-color: #fafafa;
  color: #0a0a0a;
  font-size: 0.9375rem;
  line-height: 1.6;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

#solio-practice .sp-msg-neg,
#solio-practice .sp-msg-err {
  border-color: #d4d4d4;
  border-left-color: #991b1b;
  background-color: #fff8f8;
  color: #171717;
}

#solio-practice .sp-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 14px;
  border: 1px solid #d4d4d4;
}

#solio-practice .sp-metric {
  min-width: 0;
  padding: 10px 12px;
  border-right: 1px solid #d4d4d4;
}

#solio-practice .sp-metric:last-child {
  border-right: 0;
}

#solio-practice .sp-metric-k {
  display: block;
  margin: 0 0 4px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #525252;
}

#solio-practice .sp-metric-v {
  display: block;
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #0a0a0a;
  overflow-wrap: anywhere;
}

#solio-practice .sp-order-box {
  padding: 20px 24px 24px;
  border-top: 1px solid #0a0a0a;
  background-color: #f7f7f7;
}

#solio-practice .sp-order-h {
  margin: 0 0 6px;
  font-size: 0.875rem;
  font-weight: 700;
  color: #0a0a0a;
}

#solio-practice .sp-order-p {
  margin: 0 0 16px;
  font-size: 0.84375rem;
  line-height: 1.6;
  color: #262626;
  word-break: keep-all;
  overflow-wrap: break-word;
}

#solio-practice .sp-links {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

#solio-practice .sp-preset-btn:focus-visible,
#solio-practice .sp-btn:focus-visible,
#solio-practice .sp-input:focus-visible {
  outline: 3px solid #0a0a0a;
  outline-offset: 2px;
  position: relative;
  z-index: 2;
}

#solio-practice .sp-preset-btn[aria-pressed="true"]:focus-visible,
#solio-practice .sp-btn-primary:focus-visible {
  outline: 3px solid #0a0a0a;
  outline-offset: 3px;
}

@media (max-width: 960px) {
  #solio-practice .sp-compare {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-compare-col {
    border-right: 0;
    border-bottom: 1px solid #333333;
  }

  #solio-practice .sp-compare-col:last-child {
    border-bottom: 0;
  }

  #solio-practice .sp-workbench {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-pane-form {
    border-right: 0;
    border-bottom: 1px solid #0a0a0a;
  }
}

@media (max-width: 600px) {
  #solio-practice .sp-intro {
    padding: 44px 0 40px;
  }

  #solio-practice .sp-body {
    padding: 44px 0 52px;
  }

  #solio-practice .sp-wrap {
    padding: 0 16px;
  }

  #solio-practice .sp-presets {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-preset-btn {
    border-right: 0;
    border-bottom: 1px solid #0a0a0a;
    text-align: left;
    padding: 12px 16px;
  }

  #solio-practice .sp-preset-btn:last-child {
    border-bottom: 0;
  }

  #solio-practice .sp-pane-form,
  #solio-practice .sp-live,
  #solio-practice .sp-order-box {
    padding: 16px;
  }

  #solio-practice .sp-fields,
  #solio-practice .sp-kpis,
  #solio-practice .sp-metrics,
  #solio-practice .sp-actions,
  #solio-practice .sp-links {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-kpi {
    border-right: 0;
    border-bottom: 1px solid #0a0a0a;
  }

  #solio-practice .sp-kpi:last-child {
    border-bottom: 0;
  }

  #solio-practice .sp-metric {
    border-right: 0;
    border-bottom: 1px solid #d4d4d4;
  }

  #solio-practice .sp-metric:last-child {
    border-bottom: 0;
  }
}
`;

const PRESETS = [
  {
    id: 'cake',
    name: '케이크 공방',
    unit: '개',
    guide: '케이크 공방 기준입니다. 개당 판매 가격 원, 월 판매 수량 개, 개당 재료와 포장비 원, 월 고정비 원을 입력해 보세요.',
    labels: {
      price: '개당 판매 가격',
      qty: '월 판매 수량',
      unitCost: '개당 재료와 포장비',
      fixedCost: '월 고정비'
    },
    defaults: {
      price: '38000',
      qty: '120',
      unitCost: '13000',
      fixedCost: '1800000'
    }
  },
  {
    id: 'class',
    name: '소규모 수업',
    unit: '명',
    guide: '소규모 수업 기준입니다. 1인 수강료 원, 월 수강 인원 명, 인당 재료와 진행비 원, 월 고정비 원을 입력해 보세요.',
    labels: {
      price: '1인 수강료',
      qty: '월 수강 인원',
      unitCost: '인당 재료와 진행비',
      fixedCost: '월 고정비'
    },
    defaults: {
      price: '65000',
      qty: '40',
      unitCost: '15000',
      fixedCost: '1200000'
    }
  },
  {
    id: 'video',
    name: '영상 제작 대행',
    unit: '편',
    guide: '영상 제작 대행 기준입니다. 편당 제작비 원, 월 제작 수량 편, 편당 외주와 진행비 원, 월 고정비 원을 입력해 보세요.',
    labels: {
      price: '편당 제작비',
      qty: '월 제작 수량',
      unitCost: '편당 외주와 진행비',
      fixedCost: '월 고정비'
    },
    defaults: {
      price: '900000',
      qty: '6',
      unitCost: '250000',
      fixedCost: '1500000'
    }
  }
];

const FIELD_ORDER = ['price', 'qty', 'unitCost', 'fixedCost'];

const FIELD_RULES = {
  price: {
    min: 1,
    max: 1000000000,
    isMoney: true,
    rangeHint: '1원부터 10억 원까지 입력해 주세요'
  },
  qty: {
    min: 0,
    max: 1000000,
    isMoney: false,
    rangeHint: '0부터 100만까지 입력해 주세요'
  },
  unitCost: {
    min: 0,
    max: 1000000000,
    isMoney: true,
    rangeHint: '0원부터 10억 원까지 입력해 주세요'
  },
  fixedCost: {
    min: 0,
    max: 1000000000,
    isMoney: true,
    rangeHint: '0원부터 10억 원까지 입력해 주세요'
  }
};

const COPY = {
  missing: '비어 있는 항목이 있습니다. 단가, 수량, 건당 원가, 고정비를 모두 입력해 주세요.',
  invalidDigits: '숫자만 입력할 수 있습니다. 0 이상의 올바른 숫자로 다시 적어 주세요.',
  invalidRange: '숫자만 입력할 수 있습니다. 0 이상의 올바른 숫자로 다시 적어 주세요. 단가는 1원부터 10억 원까지, 수량은 0부터 100만까지, 원가와 고정비는 0원부터 10억 원까지 입력해 주세요.',
  noBep: '판매 단가가 건당 원가보다 낮거나 같아 손익분기 수량을 구할 수 없습니다. 단가를 높이거나 건당 원가를 낮춘 뒤 다시 계산해 주세요.',
  orderHeading: '주문과 결제 진행 방식',
  orderNotice: '웹에서는 사업 정보를 받지 않습니다. 판매가 열리면 로그인한 PC 앱에서 동의한 주문에 한해 15분 동안 열리는 전용 결제창으로 진행합니다. 시간이 지나면 앱에서 다시 열어 주세요.'
};

const numFormatter = new Intl.NumberFormat('ko-KR');

function formatNum(value) {
  const normalized = value === 0 ? 0 : value;
  return numFormatter.format(normalized);
}

function formatSignedMoney(value) {
  const normalized = value === 0 ? 0 : value;
  if (normalized < 0) {
    return '-' + formatNum(Math.abs(normalized)) + '원';
  }
  return formatNum(normalized) + '원';
}

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    const keys = Object.keys(attrs);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const v = attrs[k];
      if (v === undefined || v === null) continue;
      if (k === 'className') {
        node.className = v;
      } else if (k === 'text') {
        node.textContent = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  if (Array.isArray(children)) {
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      if (child === undefined || child === null) continue;
      if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

function ensureStyles(doc) {
  if (!doc || !doc.head) return;
  if (doc.getElementById(STYLE_ID)) return;
  const styleEl = doc.createElement('style');
  styleEl.id = STYLE_ID;
  styleEl.textContent = CSS_TEXT;
  doc.head.appendChild(styleEl);
}

export function evaluatePracticeInputs(rawValues, preset) {
  const parsed = {};
  const fieldStates = {};
  let hasEmpty = false;
  let hasNonDigit = false;
  let hasOutOfRange = false;
  let firstInvalidKey = null;

  for (let i = 0; i < FIELD_ORDER.length; i += 1) {
    const key = FIELD_ORDER[i];
    const rule = FIELD_RULES[key];
    const raw = rawValues && rawValues[key] !== undefined && rawValues[key] !== null
      ? String(rawValues[key])
      : '';
    const trimmed = raw.trim();

    if (trimmed === '') {
      hasEmpty = true;
      if (!firstInvalidKey) firstInvalidKey = key;
      fieldStates[key] = { valid: false, reason: 'empty', hint: '입력이 필요합니다' };
      continue;
    }

    if (!/^\d+$/.test(trimmed)) {
      hasNonDigit = true;
      if (!firstInvalidKey) firstInvalidKey = key;
      fieldStates[key] = { valid: false, reason: 'format', hint: '0 이상의 정수만 입력해 주세요' };
      continue;
    }

    const num = Number(trimmed);
    if (!Number.isSafeInteger(num) || num < rule.min || num > rule.max) {
      hasOutOfRange = true;
      if (!firstInvalidKey) firstInvalidKey = key;
      fieldStates[key] = { valid: false, reason: 'range', hint: rule.rangeHint };
      continue;
    }

    parsed[key] = num;
    const unitSuffix = rule.isMoney ? '원' : preset.unit;
    fieldStates[key] = {
      valid: true,
      reason: 'ok',
      hint: formatNum(num) + unitSuffix
    };
  }

  if (hasNonDigit || hasOutOfRange) {
    return {
      ok: false,
      tone: 'error',
      firstInvalidKey,
      fieldStates,
      netText: '확인 필요',
      bepText: '확인 필요',
      marginText: '확인 필요',
      gapText: '입력값 확인',
      shortfallText: '입력값 확인',
      message: hasNonDigit ? COPY.invalidDigits : COPY.invalidRange
    };
  }

  if (hasEmpty) {
    return {
      ok: false,
      tone: 'error',
      firstInvalidKey,
      fieldStates,
      netText: '입력 대기',
      bepText: '입력 대기',
      marginText: '입력 대기',
      gapText: '항목 입력 필요',
      shortfallText: '항목 입력 필요',
      message: COPY.missing
    };
  }

  const price = parsed.price;
  const qty = parsed.qty;
  const unitCost = parsed.unitCost;
  const fixedCost = parsed.fixedCost;

  const rawMargin = price - unitCost;
  const margin = rawMargin === 0 ? 0 : rawMargin;
  const rawNet = margin * qty - fixedCost;
  const net = rawNet === 0 ? 0 : rawNet;

  const netText = formatSignedMoney(net);
  const marginText = formatSignedMoney(margin);

  if (margin > 0) {
    const bep = fixedCost === 0 ? 0 : Math.floor((fixedCost + margin - 1) / margin);
    const bepText = formatNum(bep) + preset.unit;

    if (net >= 0) {
      const surplusQty = qty - bep;
      const gapText = surplusQty > 0
        ? '손익분기보다 ' + formatNum(surplusQty) + preset.unit + ' 여유'
        : '손익분기 수량 일치';

      return {
        ok: true,
        tone: 'positive',
        firstInvalidKey: null,
        fieldStates,
        net,
        bep,
        netText,
        bepText,
        marginText,
        gapText,
        shortfallText: '없음',
        message: '이번 달 예상 남는 돈은 ' + formatNum(net) + '원입니다. 손익분기 수량은 ' + preset.name + ' ' + formatNum(bep) + preset.unit + '입니다.'
      };
    }

    const shortfall = Math.abs(net);
    const neededQty = bep - qty;

    return {
      ok: true,
      tone: 'negative',
      firstInvalidKey: null,
      fieldStates,
      net,
      bep,
      shortfall,
      neededQty,
      netText,
      bepText,
      marginText,
      gapText: formatNum(neededQty) + preset.unit + ' 더 필요',
      shortfallText: formatNum(shortfall) + '원 부족',
      message: '지금 조건에서는 예상 남는 돈이 마이너스 ' + formatNum(shortfall) + '원으로 적자입니다. 손익분기 수량은 ' + preset.name + ' ' + formatNum(bep) + preset.unit + '이며 손익분기까지 ' + formatNum(shortfall) + '원이 부족하고 ' + formatNum(neededQty) + preset.unit + ' 더 필요합니다. 판매 단가나 수량을 조정하거나 비용을 다시 확인해 보세요.'
    };
  }

  if (fixedCost === 0 && margin === 0) {
    return {
      ok: true,
      tone: 'neutral',
      firstInvalidKey: null,
      fieldStates,
      net: 0,
      bep: null,
      netText: '0원',
      bepText: '모든 수량 손익 0원',
      marginText: '0원',
      gapText: '모든 수량에서 손익 0원',
      shortfallText: '없음',
      message: '이번 달 예상 남는 돈은 0원입니다. 판매 단가와 건당 원가가 같고 고정비가 0원이어서 모든 수량에서 손익이 0원입니다. 이익을 남기려면 단가를 높이거나 건당 원가를 낮춘 뒤 다시 계산해 주세요.'
    };
  }

  if (fixedCost === 0 && margin < 0) {
    const unitLoss = Math.abs(margin);
    const zeroOnlyText = '0' + preset.unit + '에서만 손익 0원';
    const isClass = preset.id === 'class';

    if (qty === 0) {
      return {
        ok: true,
        tone: 'neutral',
        firstInvalidKey: null,
        fieldStates,
        net: 0,
        bep: null,
        netText: '0원',
        bepText: zeroOnlyText,
        marginText,
        gapText: isClass ? '수강생을 1명 이상 받으면 적자' : '1' + preset.unit + ' 이상 판매 시 적자',
        shortfallText: '없음',
        message: isClass
          ? '이번 달 예상 남는 돈은 0원입니다. 고정비가 0원이라 0명에서만 손익이 0원이며 수강생을 1명 이상 받으면 인당 ' + formatNum(unitLoss) + '원씩 적자가 납니다.'
          : '이번 달 예상 남는 돈은 0원입니다. 고정비가 0원이라 0' + preset.unit + '에서만 손익이 0원이며 1' + preset.unit + ' 이상 판매하면 건당 ' + formatNum(unitLoss) + '원씩 적자가 납니다.'
      };
    }

    const shortfall = Math.abs(net);
    return {
      ok: true,
      tone: 'negative',
      firstInvalidKey: null,
      fieldStates,
      net,
      bep: null,
      shortfall,
      netText,
      bepText: zeroOnlyText,
      marginText,
      gapText: zeroOnlyText,
      shortfallText: formatNum(shortfall) + '원 부족',
      message: '지금 조건에서는 예상 남는 돈이 마이너스 ' + formatNum(shortfall) + '원으로 적자이며 ' + formatNum(shortfall) + '원이 부족합니다. 고정비가 0원이라 0' + preset.unit + '에서만 손익이 0원이고 ' + (isClass ? '수강 인원이 늘수록 적자가 커집니다.' : '판매할수록 적자가 커집니다.')
    };
  }

  const shortfall = Math.abs(net);
  return {
    ok: true,
    tone: 'negative',
    firstInvalidKey: null,
    fieldStates,
    net,
    bep: null,
    shortfall,
    netText,
    bepText: '산출 불가',
    marginText,
    gapText: '수량 추가만으로 도달 불가',
    shortfallText: formatNum(shortfall) + '원 부족',
    message: '지금 조건에서는 예상 남는 돈이 마이너스 ' + formatNum(shortfall) + '원으로 적자이며 ' + formatNum(shortfall) + '원이 부족합니다. ' + COPY.noBep
  };
}

export function initSolioPractice(sectionEl) {
  const doc = sectionEl ? sectionEl.ownerDocument : document;
  const root = sectionEl || doc.getElementById('solio-practice');
  if (!root || root.dataset.spReady === 'true') return null;

  ensureStyles(doc);
  root.dataset.spReady = 'true';

  const mount = root.querySelector('#sp-calc-mount') || root;

  let currentPresetIndex = 0;

  const presetButtons = [];
  const presetBar = el('div', {
    className: 'sp-presets',
    role: 'group',
    'aria-label': '업종 예시 선택'
  });

  for (let i = 0; i < PRESETS.length; i += 1) {
    const p = PRESETS[i];
    const btn = el('button', {
      type: 'button',
      className: 'sp-preset-btn',
      'data-preset': p.id,
      'aria-pressed': i === 0 ? 'true' : 'false',
      text: p.name
    });
    btn.addEventListener('click', () => {
      selectPreset(i);
    });
    presetButtons.push(btn);
    presetBar.appendChild(btn);
  }

  const unitGuide = el('p', {
    id: 'sp-unit-guide',
    className: 'sp-unit-guide',
    text: PRESETS[0].guide
  });

  const fieldRefs = {};
  const fieldsGrid = el('div', { className: 'sp-fields' });

  for (let i = 0; i < FIELD_ORDER.length; i += 1) {
    const key = FIELD_ORDER[i];
    const inputId = 'sp-input-' + key;
    const metaId = 'sp-meta-' + key;
    const labelEl = el('label', {
      className: 'sp-label',
      for: inputId,
      text: PRESETS[0].labels[key]
    });
    const inputEl = el('input', {
      id: inputId,
      className: 'sp-input',
      type: 'text',
      inputmode: 'numeric',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-invalid': 'false',
      'aria-describedby': metaId + ' sp-unit-guide'
    });
    inputEl.value = PRESETS[0].defaults[key];

    const unitEl = el('span', {
      className: 'sp-unit-badge',
      'aria-hidden': 'true',
      text: FIELD_RULES[key].isMoney ? '원' : PRESETS[0].unit
    });

    const rowEl = el('div', { className: 'sp-input-row' }, [inputEl, unitEl]);
    const metaEl = el('p', {
      id: metaId,
      className: 'sp-field-meta'
    });

    inputEl.addEventListener('input', () => {
      renderCalculation(false);
    });

    const fieldWrap = el('div', { className: 'sp-field' }, [labelEl, rowEl, metaEl]);
    fieldsGrid.appendChild(fieldWrap);
    fieldRefs[key] = { labelEl, inputEl, unitEl, rowEl, metaEl };
  }

  const calcBtn = el('button', {
    type: 'submit',
    className: 'sp-btn sp-btn-primary',
    text: '계산하기'
  });

  const resetBtn = el('button', {
    type: 'button',
    className: 'sp-btn sp-btn-ghost',
    text: '기본값 되돌리기'
  });

  resetBtn.addEventListener('click', () => {
    applyDefaults(PRESETS[currentPresetIndex]);
    renderCalculation(false);
  });

  const actionsRow = el('div', { className: 'sp-actions' }, [calcBtn, resetBtn]);

  const formEl = el('form', {
    className: 'sp-pane-form',
    novalidate: 'novalidate'
  }, [fieldsGrid, actionsRow]);

  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    renderCalculation(true);
  });

  const netValEl = el('strong', { className: 'sp-kpi-val' });
  const bepValEl = el('strong', { className: 'sp-kpi-val' });

  const kpiNet = el('div', { className: 'sp-kpi sp-kpi-dark' }, [
    el('span', { className: 'sp-kpi-label', text: '이번 달 예상 남는 돈' }),
    netValEl
  ]);

  const kpiBep = el('div', { className: 'sp-kpi' }, [
    el('span', { className: 'sp-kpi-label', text: '손익분기 기준' }),
    bepValEl
  ]);

  const kpisGrid = el('div', { className: 'sp-kpis' }, [kpiNet, kpiBep]);

  const msgEl = el('p', {
    id: 'sp-result-message',
    className: 'sp-msg'
  });

  const marginMetricVal = el('strong', { className: 'sp-metric-v' });
  const gapMetricVal = el('strong', { className: 'sp-metric-v' });
  const shortfallMetricVal = el('strong', { className: 'sp-metric-v' });

  const metricsGrid = el('div', { className: 'sp-metrics' }, [
    el('div', { className: 'sp-metric' }, [
      el('span', { className: 'sp-metric-k', text: '건당 남는 금액' }),
      marginMetricVal
    ]),
    el('div', { className: 'sp-metric' }, [
      el('span', { className: 'sp-metric-k', text: '손익분기 대비' }),
      gapMetricVal
    ]),
    el('div', { className: 'sp-metric' }, [
      el('span', { className: 'sp-metric-k', text: '적자 부족 금액' }),
      shortfallMetricVal
    ])
  ]);

  const liveRegion = el('div', {
    id: 'sp-result-live',
    className: 'sp-live',
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'true'
  }, [kpisGrid, msgEl, metricsGrid]);

  const appLink = el('a', {
    className: 'sp-btn sp-btn-primary',
    href: '#platform',
    text: '무료 앱 받기'
  });

  const consultLink = el('a', {
    className: 'sp-btn sp-btn-ghost',
    href: '#solio-consult',
    text: '사람 상담 보기'
  });

  const orderBox = el('div', { className: 'sp-order-box' }, [
    el('h4', { className: 'sp-order-h', text: COPY.orderHeading }),
    el('p', { className: 'sp-order-p', text: COPY.orderNotice }),
    el('div', { className: 'sp-links' }, [appLink, consultLink])
  ]);

  const resultPane = el('div', { className: 'sp-pane-result' }, [liveRegion, orderBox]);
  const workbench = el('div', { className: 'sp-workbench' }, [formEl, resultPane]);

  mount.replaceChildren(presetBar, unitGuide, workbench);

  function applyDefaults(preset) {
    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      const key = FIELD_ORDER[i];
      fieldRefs[key].inputEl.value = preset.defaults[key];
    }
  }

  function selectPreset(nextIndex) {
    currentPresetIndex = nextIndex;
    const preset = PRESETS[currentPresetIndex];

    for (let i = 0; i < presetButtons.length; i += 1) {
      presetButtons[i].setAttribute('aria-pressed', i === currentPresetIndex ? 'true' : 'false');
    }

    unitGuide.textContent = preset.guide;

    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      const key = FIELD_ORDER[i];
      fieldRefs[key].labelEl.textContent = preset.labels[key];
      fieldRefs[key].unitEl.textContent = FIELD_RULES[key].isMoney ? '원' : preset.unit;
    }

    applyDefaults(preset);
    renderCalculation(false);
  }

  function readRawInputs() {
    const values = {};
    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      const key = FIELD_ORDER[i];
      values[key] = fieldRefs[key].inputEl.value;
    }
    return values;
  }

  function renderCalculation(focusInvalid) {
    const preset = PRESETS[currentPresetIndex];
    const outcome = evaluatePracticeInputs(readRawInputs(), preset);

    for (let i = 0; i < FIELD_ORDER.length; i += 1) {
      const key = FIELD_ORDER[i];
      const st = outcome.fieldStates[key];
      const ref = fieldRefs[key];
      ref.metaEl.textContent = st.hint;
      if (st.valid) {
        ref.inputEl.setAttribute('aria-invalid', 'false');
        ref.rowEl.className = 'sp-input-row';
        ref.metaEl.className = 'sp-field-meta';
      } else {
        ref.inputEl.setAttribute('aria-invalid', 'true');
        ref.rowEl.className = 'sp-input-row sp-input-row-err';
        ref.metaEl.className = 'sp-field-meta sp-field-meta-err';
      }
    }

    netValEl.textContent = outcome.netText;
    bepValEl.textContent = outcome.bepText;
    marginMetricVal.textContent = outcome.marginText;
    gapMetricVal.textContent = outcome.gapText;
    shortfallMetricVal.textContent = outcome.shortfallText;
    msgEl.textContent = outcome.message;

    if (outcome.tone === 'error') {
      msgEl.className = 'sp-msg sp-msg-err';
    } else if (outcome.tone === 'negative') {
      msgEl.className = 'sp-msg sp-msg-neg';
    } else {
      msgEl.className = 'sp-msg';
    }

    if (focusInvalid && outcome.firstInvalidKey) {
      fieldRefs[outcome.firstInvalidKey].inputEl.focus();
    }
  }

  renderCalculation(false);
  return { selectPreset, renderCalculation };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initSolioPractice(document.getElementById('solio-practice'));
    }, { once: true });
  } else {
    initSolioPractice(document.getElementById('solio-practice'));
  }
}
