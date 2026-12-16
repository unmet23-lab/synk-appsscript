const STYLE_ID = 'solio-practice-style';

const CSS_TEXT = `
#solio-practice,
#solio-practice *,
#solio-practice *::before,
#solio-practice *::after {
  box-sizing: border-box;
}

#solio-practice {
  --sp-ink: #0a0a0a;
  --sp-mute: #6b6b6b;
  --sp-line: rgba(10, 10, 10, 0.14);
  --sp-line-d: rgba(255, 255, 255, 0.14);
  --sp-r: 8px;
  width: 100%;
  max-width: 100%;
  margin: 0;
  padding: 0;
  font-family: var(--kr, inherit);
  line-height: 1.55;
  word-break: keep-all;
  overflow-wrap: break-word;
  -webkit-text-size-adjust: 100%;
}

#solio-practice .sp-wrap {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 clamp(20px, 3vw, 40px);
}

/* 머리: 검은 판, 큰 제목과 이용 방식 셋 */
#solio-practice .sp-intro {
  padding: clamp(64px, 8vw, 112px) 0 clamp(48px, 6vw, 80px);
  border: 0;
  background: #0b0b0b;
  color: #fff;
}

#solio-practice .sp-eyebrow {
  margin: 0 0 18px;
  color: #a8a8a8;
  font-family: var(--mix, inherit);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

#solio-practice .sp-title {
  max-width: 14em;
  margin: 0 0 22px;
  color: #fff;
  font-size: clamp(32px, 2.6vw + 16px, 56px);
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.05em;
}

#solio-practice .sp-lead {
  max-width: 40em;
  margin: 0 0 8px;
  color: #e5e5e5;
  font-size: 16px;
  font-weight: 400;
  line-height: 1.7;
  letter-spacing: -0.02em;
}

#solio-practice .sp-lead-sub {
  max-width: 40em;
  margin: 0;
  color: #a8a8a8;
  font-size: 14px;
  line-height: 1.65;
  letter-spacing: -0.02em;
}

#solio-practice .sp-compare {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: clamp(40px, 4.5vw, 64px);
  border-top: 1px solid var(--sp-line-d);
}

#solio-practice .sp-compare-col {
  min-width: 0;
  padding: 24px clamp(20px, 2.4vw, 32px) 4px;
  border-left: 1px solid var(--sp-line-d);
}

#solio-practice .sp-compare-col:first-child {
  padding-left: 0;
  border-left: 0;
}

#solio-practice .sp-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding: 0;
  border: 0;
  background: none;
  color: #a8a8a8;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

#solio-practice .sp-tag::before {
  content: "";
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3fb950;
}

#solio-practice .sp-compare-col-em .sp-tag {
  color: #fff;
}

#solio-practice .sp-compare-col-em .sp-tag::before {
  background: #e3a008;
}

#solio-practice .sp-compare-h {
  margin: 0 0 8px;
  color: #fff;
  font-size: clamp(18px, 0.6vw + 14px, 22px);
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.04em;
}

#solio-practice .sp-compare-p {
  margin: 0;
  color: #a8a8a8;
  font-size: 14px;
  line-height: 1.65;
  letter-spacing: -0.02em;
}

/* 몸: 흰 판 위 계산기 하나 */
#solio-practice .sp-body {
  padding: clamp(56px, 7vw, 96px) 0 clamp(64px, 8vw, 112px);
  border-bottom: 1px solid var(--sp-line);
  background: #fff;
  color: var(--sp-ink);
}

#solio-practice .sp-head-lt {
  margin-bottom: 28px;
}

#solio-practice .sp-eyebrow-lt {
  display: none;
}

#solio-practice .sp-sub-h {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

#solio-practice .sp-desc {
  max-width: 44em;
  margin: 0;
  color: var(--sp-mute);
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: -0.02em;
}

#solio-practice .sp-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--sp-ink);
}

#solio-practice .sp-presets {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--sp-line);
  border-radius: 12px;
  background: #fff;
}

#solio-practice .sp-preset-btn {
  appearance: none;
  min-height: 40px;
  margin: 0;
  padding: 8px 16px;
  border: 0;
  border-radius: var(--sp-r);
  background: transparent;
  color: var(--sp-mute);
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.02em;
  cursor: pointer;
  transition: background-color 0.18s, color 0.18s;
}

#solio-practice .sp-preset-btn:hover {
  color: var(--sp-ink);
}

#solio-practice .sp-preset-btn[aria-pressed="true"] {
  background: var(--sp-ink);
  color: #fff;
}

#solio-practice .sp-unit-guide {
  flex: 1 1 18em;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--sp-mute);
  font-size: 13px;
  line-height: 1.55;
  letter-spacing: -0.02em;
}

#solio-practice .sp-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(40px, 5vw, 80px);
  padding-top: 32px;
}

#solio-practice .sp-pane-form {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

#solio-practice .sp-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 16px;
}

#solio-practice .sp-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

#solio-practice .sp-label {
  display: block;
  margin: 0 0 8px;
  color: var(--sp-ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.02em;
}

#solio-practice .sp-input-row {
  display: flex;
  align-items: center;
  min-width: 0;
  border: 1px solid rgba(10, 10, 10, 0.22);
  border-radius: var(--sp-r);
  background: #fff;
  transition: border-color 0.15s;
}

#solio-practice .sp-input-row:hover {
  border-color: rgba(10, 10, 10, 0.5);
}

#solio-practice .sp-input-row:focus-within {
  border-color: var(--sp-ink);
  box-shadow: 0 0 0 1px var(--sp-ink);
}

#solio-practice .sp-input-row-err,
#solio-practice .sp-input-row-err:hover,
#solio-practice .sp-input-row-err:focus-within {
  border-color: #c62828;
  box-shadow: 0 0 0 1px #c62828;
}

#solio-practice .sp-input-row-err:focus-within {
  outline: 2px solid var(--sp-ink);
  outline-offset: 3px;
}

#solio-practice .sp-input {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  min-height: 48px;
  margin: 0;
  padding: 10px 4px 10px 14px;
  border: 0;
  border-radius: var(--sp-r);
  background: transparent;
  color: var(--sp-ink);
  font-family: var(--mix, inherit);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
  outline: none;
}

#solio-practice .sp-unit-badge {
  flex: 0 0 auto;
  padding: 0 14px 0 6px;
  color: var(--sp-mute);
  font-size: 14px;
  font-weight: 500;
}

#solio-practice .sp-field-meta {
  margin: 6px 0 0;
  min-height: 1.35em;
  color: var(--sp-mute);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

#solio-practice .sp-field-meta-err {
  color: #c62828;
  font-weight: 600;
}

#solio-practice .sp-actions {
  display: flex;
  margin-top: 20px;
}

#solio-practice .sp-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 48px;
  margin: 0;
  padding: 0 20px;
  border: 1px solid var(--sp-ink);
  border-radius: var(--sp-r);
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s, border-color 0.2s;
}

#solio-practice .sp-btn-primary {
  background: var(--sp-ink);
  color: #fff;
}

#solio-practice .sp-btn-ghost {
  background: #fff;
  color: var(--sp-ink);
}

#solio-practice .sp-btn-primary:hover,
#solio-practice .sp-btn-ghost:hover {
  border-color: #fed027;
  background: #fed027;
  color: var(--sp-ink);
}

#solio-practice .sp-btn-quiet {
  min-height: 40px;
  padding: 0 14px;
  border-color: var(--sp-line);
  background: #fff;
  color: var(--sp-mute);
  font-size: 13px;
  font-weight: 600;
}

#solio-practice .sp-btn-quiet:hover {
  border-color: var(--sp-ink);
  color: var(--sp-ink);
}

/* 결과: 큰 숫자 하나와 1px 선 표 */
#solio-practice .sp-pane-result {
  min-width: 0;
}

#solio-practice .sp-live {
  min-width: 0;
  margin: 0;
  padding: 0;
}

#solio-practice .sp-hero-label {
  display: block;
  margin: 0 0 10px;
  color: var(--sp-ink);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

#solio-practice .sp-hero-val {
  display: block;
  color: var(--sp-ink);
  font-family: var(--mix, inherit);
  font-size: clamp(48px, 3.6vw + 16px, 76px);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  letter-spacing: -0.055em;
  overflow-wrap: anywhere;
}

#solio-practice .sp-hero-val[data-tone="negative"] {
  color: #c62828;
}

#solio-practice .sp-hero-val[data-tone="error"] {
  color: var(--sp-mute);
  font-size: clamp(32px, 2vw + 16px, 44px);
}

#solio-practice .sp-msg {
  max-width: 34em;
  margin: 16px 0 0;
  padding: 0;
  border: 0;
  background: none;
  color: #3a3a3a;
  font-size: 14px;
  line-height: 1.65;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

#solio-practice .sp-msg-neg,
#solio-practice .sp-msg-err {
  padding-left: 12px;
  border-left: 2px solid #c62828;
  color: var(--sp-ink);
}

#solio-practice .sp-table {
  margin: 28px 0 0;
  padding: 0;
  border-top: 1px solid var(--sp-ink);
  border-bottom: 1px solid var(--sp-line);
}

#solio-practice .sp-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 16px;
  padding: 13px 0;
  border-top: 1px solid var(--sp-line);
}

#solio-practice .sp-row:first-child {
  border-top: 0;
}

#solio-practice .sp-row dt {
  margin: 0;
  color: #3a3a3a;
  font-size: 14px;
  letter-spacing: -0.02em;
}

#solio-practice .sp-row dd {
  margin: 0 0 0 auto;
  color: var(--sp-ink);
  font-family: var(--mix, inherit);
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  text-align: right;
}

#solio-practice .sp-row-key dt {
  color: var(--sp-ink);
  font-weight: 600;
}

#solio-practice .sp-row-key dd {
  font-size: 18px;
  font-weight: 700;
}

/* 아래: 결제 안내 한 줄과 단추 둘 */
#solio-practice .sp-order {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 32px;
  margin-top: clamp(40px, 5vw, 64px);
  padding-top: 24px;
  border-top: 1px solid var(--sp-line);
}

#solio-practice .sp-order-text {
  flex: 1 1 22em;
  min-width: 0;
}

#solio-practice .sp-order-h {
  margin: 0 0 4px;
  color: var(--sp-ink);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.03em;
}

#solio-practice .sp-order-p {
  max-width: 40em;
  margin: 0;
  color: var(--sp-mute);
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: -0.02em;
}

#solio-practice .sp-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

#solio-practice .sp-preset-btn:focus-visible,
#solio-practice .sp-btn:focus-visible {
  outline: 2px solid var(--sp-ink);
  outline-offset: 3px;
}

#solio-practice .sp-intro .sp-btn:focus-visible {
  outline-color: #fff;
}

@media (max-width: 960px) {
  #solio-practice .sp-compare {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-compare-col,
  #solio-practice .sp-compare-col:first-child {
    padding: 20px 0;
    border-left: 0;
    border-top: 1px solid var(--sp-line-d);
  }

  #solio-practice .sp-compare-col:first-child {
    border-top: 0;
  }

  #solio-practice .sp-workbench {
    grid-template-columns: minmax(0, 1fr);
  }

  #solio-practice .sp-pane-result {
    padding-top: 32px;
    border-top: 1px solid var(--sp-line);
  }
}

@media (max-width: 600px) {
  #solio-practice .sp-wrap {
    padding: 0 16px;
  }

  #solio-practice .sp-presets {
    display: flex;
    width: 100%;
  }

  #solio-practice .sp-preset-btn {
    flex: 1 1 0;
    padding: 8px 6px;
  }

  #solio-practice .sp-fields {
    gap: 14px 12px;
  }

  #solio-practice .sp-input {
    padding-left: 12px;
    font-size: 17px;
  }

  #solio-practice .sp-unit-badge {
    padding-right: 12px;
  }

  #solio-practice .sp-links,
  #solio-practice .sp-links .sp-btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  #solio-practice .sp-preset-btn,
  #solio-practice .sp-btn,
  #solio-practice .sp-input-row {
    transition: none;
  }
}
`;

const PRESETS = [
  {
    id: 'cake',
    name: '케이크 공방',
    unit: '개',
    guide: '케이크 한 개를 기준으로 채운 예시 값입니다. 숫자를 바꾸면 바로 다시 계산합니다.',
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
    guide: '수강생 한 명을 기준으로 채운 예시 값입니다. 숫자를 바꾸면 바로 다시 계산합니다.',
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
    guide: '영상 한 편을 기준으로 채운 예시 값입니다. 숫자를 바꾸면 바로 다시 계산합니다.',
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
  orderHeading: '결제는 PC 앱에서만 합니다',
  orderNotice: '웹에서는 사업 정보를 받지 않습니다. 판매가 열리면 로그인한 PC 앱에서 동의한 주문만 15분 동안 열리는 결제창으로 진행합니다.'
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

  const resetBtn = el('button', {
    type: 'button',
    className: 'sp-btn sp-btn-quiet',
    text: '예시 값으로 되돌리기'
  });

  resetBtn.addEventListener('click', () => {
    applyDefaults(PRESETS[currentPresetIndex]);
    renderCalculation(false);
  });

  const actionsRow = el('div', { className: 'sp-actions' }, [resetBtn]);

  const formEl = el('form', {
    className: 'sp-pane-form',
    novalidate: 'novalidate'
  }, [fieldsGrid, actionsRow]);

  // 결과는 칸을 바꿀 때마다 다시 그린다. 계산하기 단추 대신 Enter를 누르면 틀린 칸으로 옮겨 간다.
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    renderCalculation(true);
  });
  for (let i = 0; i < FIELD_ORDER.length; i += 1) {
    fieldRefs[FIELD_ORDER[i]].inputEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      renderCalculation(true);
    });
  }

  const netValEl = el('strong', { className: 'sp-hero-val' });
  const bepValEl = el('dd');

  const heroBlock = el('div', { className: 'sp-hero' }, [
    el('span', { className: 'sp-hero-label', text: '이번 달 예상 남는 돈' }),
    netValEl
  ]);

  const msgEl = el('p', {
    id: 'sp-result-message',
    className: 'sp-msg'
  });

  const marginMetricVal = el('dd');
  const gapMetricVal = el('dd');
  const shortfallMetricVal = el('dd');

  const metricsTable = el('dl', { className: 'sp-table' }, [
    el('div', { className: 'sp-row sp-row-key' }, [el('dt', { text: '손익분기 기준' }), bepValEl]),
    el('div', { className: 'sp-row' }, [el('dt', { text: '건당 남는 금액' }), marginMetricVal]),
    el('div', { className: 'sp-row' }, [el('dt', { text: '손익분기 대비' }), gapMetricVal]),
    el('div', { className: 'sp-row' }, [el('dt', { text: '적자 부족 금액' }), shortfallMetricVal])
  ]);

  const liveRegion = el('div', {
    id: 'sp-result-live',
    className: 'sp-live',
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'true'
  }, [heroBlock, msgEl, metricsTable]);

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

  const orderBox = el('div', { className: 'sp-order' }, [
    el('div', { className: 'sp-order-text' }, [
      el('h4', { className: 'sp-order-h', text: COPY.orderHeading }),
      el('p', { className: 'sp-order-p', text: COPY.orderNotice })
    ]),
    el('div', { className: 'sp-links' }, [appLink, consultLink])
  ]);

  const resultPane = el('div', { className: 'sp-pane-result' }, [liveRegion]);
  const workbench = el('div', { className: 'sp-workbench' }, [formEl, resultPane]);
  const toolbar = el('div', { className: 'sp-toolbar' }, [presetBar, unitGuide]);

  mount.replaceChildren(toolbar, workbench, orderBox);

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
    netValEl.setAttribute('data-tone', outcome.tone || 'positive');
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
