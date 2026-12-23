const STYLE_ID = 'solio-practice-style';

const CSS_TEXT = `
/* 업종을 고르고 네 칸을 고치면 오른쪽 값이 바로 바뀐다. 큰 글 한 줄이 곧 적는 칸이고 지금 적는 줄만 흑백이 뒤집힌다 */
#solio-practice {
  --h: rgba(10, 10, 10, .24);
  background: #fff;
  color: #0a0a0a;
  font-family: var(--kr, inherit);
  font-size: 17px;
  letter-spacing: -.02em;
  line-height: 1.5;
}
#solio-practice .sp-eyebrow { display: none; }
#solio-practice .sp-title,
#solio-practice .sp-sub-h {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
#solio-practice .sp-toolbar {
  display: flex;
  align-items: center;
  gap: 30px;
  min-height: 88px;
  padding: 0 var(--pad, 20px);
}
#solio-practice .sp-presets { flex: none; display: flex; flex-wrap: wrap; gap: 0 34px; }
#solio-practice .sp-preset-btn {
  display: grid;
  padding: 8px 0;
  font-size: 34px;
  font-weight: 300;
  letter-spacing: -.05em;
  line-height: 1.2;
  white-space: nowrap;
}
#solio-practice .sp-preset-btn::after {
  content: attr(data-w);
  height: 0;
  overflow: hidden;
  visibility: hidden;
  font-weight: 800;
}
#solio-practice .sp-preset-btn[aria-pressed="true"] { font-weight: 800; }
#solio-practice .sp-unit-guide {
  max-width: 34em;
  margin-left: auto;
  font-size: 15px;
  text-align: right;
  text-wrap: balance;
}
#solio-practice .sp-workbench {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid var(--h);
}
#solio-practice .sp-pane-form {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-right: 1px solid var(--h);
}
#solio-practice .sp-fields { flex: 1; display: flex; flex-direction: column; }
#solio-practice .sp-field {
  flex: 1 1 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto min-content;
  align-content: center;
  align-items: center;
  gap: 0 5px;
  min-height: 92px;
  padding: 0 var(--pad, 20px);
  border-bottom: 1px solid var(--h);
}
#solio-practice .sp-field:focus-within { background: #0a0a0a; color: #fff; }
#solio-practice .sp-input-row { display: contents; }
#solio-practice .sp-input {
  grid-area: 1 / 1 / 3 / 2;
  width: 100%;
  min-width: 0;
  margin-left: -.045em;
  padding: 0;
  border: 0;
  border-radius: 0;
  outline: 0;
  background: none;
  color: inherit;
  font-family: inherit;
  font-size: max(22px, min(3.2vw, 5.6vh));
  font-weight: 800;
  letter-spacing: -.06em;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}
#solio-practice .sp-input::selection { background: #fff; color: #0a0a0a; }
#solio-practice .sp-label { grid-area: 1 / 2; align-self: end; font-weight: 500; text-align: right; cursor: pointer; }
#solio-practice .sp-unit-badge { grid-area: 1 / 3; align-self: end; font-weight: 500; white-space: nowrap; }
#solio-practice .sp-unit-badge::before { content: "("; }
#solio-practice .sp-unit-badge::after { content: ")"; }
#solio-practice .sp-field-meta {
  grid-area: 2 / 2 / 3 / 4;
  align-self: start;
  min-height: 1.5em;
  font-size: 14px;
  letter-spacing: -.015em;
  text-align: right;
  overflow-wrap: anywhere;
}
#solio-practice .sp-field-meta-err { font-weight: 800; }
#solio-practice .sp-actions { padding: 14px var(--pad, 20px); }
#solio-practice .sp-btn-quiet { min-height: 44px; font-weight: 600; }
#solio-practice .sp-pane-result { min-width: 0; }
#solio-practice .sp-live { display: flex; flex-direction: column; height: 100%; }
#solio-practice .sp-hero { padding: 24px var(--pad, 20px) 0; }
#solio-practice .sp-hero-label { font-weight: 500; }
#solio-practice .sp-hero-val {
  display: block;
  margin: 2px 0 0 -.05em;
  /* 금액이 길면 칸에 들어오는 크기로 줄인다(--n은 글자 수) */
  font-size: min(6.6vw, 12vh, (50vw - 2 * var(--pad, 20px)) / var(--n, 1) / .54);
  font-weight: 800;
  letter-spacing: -.06em;
  line-height: 1.16;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
#solio-practice .sp-hero-val[data-tone="error"] { font-size: min(4.4vw, 8.2vh); }
#solio-practice .sp-msg { padding: 8px var(--pad, 20px) 24px; font-size: 15px; line-height: 1.7; text-wrap: pretty; }
#solio-practice .sp-table { margin-top: auto; }
#solio-practice .sp-row {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  justify-content: space-between;
  gap: 22px;
  min-height: 60px;
  padding: 0 var(--pad, 20px);
  border-top: 1px solid var(--h);
}
#solio-practice .sp-row dt { flex: none; font-weight: 500; text-align: right; }
#solio-practice .sp-row dd {
  min-width: 0;
  margin-left: -.03em;
  overflow-wrap: anywhere;
  font-size: max(16px, min(2vw, 3.8vh));
  font-weight: 300;
  letter-spacing: -.05em;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}
#solio-practice .sp-row-key dd { font-weight: 800; }
#solio-practice .sp-order {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid #0a0a0a;
}
#solio-practice .sp-order-text { padding: 20px var(--pad, 20px) 22px; border-right: 1px solid var(--h); font-size: 14px; letter-spacing: -.015em; line-height: 1.7; }
#solio-practice .sp-order-h { font-weight: 800; }
#solio-practice .sp-links { display: grid; grid-template-columns: 1fr 1fr; }
#solio-practice .sp-links .sp-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 88px;
  padding: 0 var(--pad, 20px);
  font-size: max(16px, min(1.7vw, 3.2vh));
  font-weight: 800;
  letter-spacing: -.045em;
  line-height: 1.25;
}
#solio-practice .sp-links .sp-btn + .sp-btn { border-left: 1px solid var(--h); }
#solio-practice .sp-links .sp-btn::after {
  content: "";
  flex: none;
  width: 10px;
  height: 10px;
  margin: -6px 3px 0 auto;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}
#solio-practice .sp-links .sp-btn:focus-visible { outline: 0; background: #0a0a0a; color: #fff; }
/* 작은 안내 */
#solio-practice .sp-intro,
#solio-practice .sp-desc { font-size: 14px; letter-spacing: -.015em; line-height: 1.7; text-wrap: pretty; }
#solio-practice .sp-desc { padding: 14px var(--pad, 20px) 0; }
#solio-practice .sp-intro { border-top: 1px solid var(--h); }
#solio-practice .sp-intro .sp-wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 48px; padding: 20px var(--pad, 20px) 26px; }
#solio-practice .sp-compare { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 48px; }
#solio-practice .sp-tag { display: none; }
#solio-practice .sp-compare-h { font-weight: 800; }
@media (hover: hover) {
  #solio-practice .sp-field:hover { background: #0a0a0a; color: #fff; }
  #solio-practice .sp-links .sp-btn:hover { background: #0a0a0a; color: #fff; }
  #solio-practice .sp-btn-quiet:hover { font-weight: 800; }
}
@media (max-width: 1180px) and (orientation: landscape) {
  #solio-practice { font-size: 15px; }
  #solio-practice .sp-preset-btn { font-size: 27px; }
}
@media (max-width: 900px) and (orientation: landscape) {
  #solio-practice .sp-presets { gap: 0 22px; }
  #solio-practice .sp-preset-btn { font-size: 21px; }
}
/* 눕힌 작은 휴대폰: 두 칸은 그대로 두고, 칸 안에서 이름, 숫자, 안내를 위아래로 놓는다 */
@media (max-width: 760px) and (orientation: landscape) {
  #solio-practice .sp-toolbar { display: block; min-height: 0; padding: 10px var(--pad, 20px) 12px; }
  #solio-practice .sp-unit-guide { max-width: none; margin: 2px 0 0; font-size: 14px; text-align: left; }
  #solio-practice .sp-field { grid-template-columns: auto 1fr; padding: 10px var(--pad, 20px); }
  #solio-practice .sp-label { grid-area: 1 / 1; text-align: left; }
  #solio-practice .sp-unit-badge { grid-area: 1 / 2; }
  #solio-practice .sp-input { grid-area: 2 / 1 / 3 / 3; }
  #solio-practice .sp-field-meta { grid-area: 3 / 1 / 4 / 3; text-align: left; }
  #solio-practice .sp-links .sp-btn { gap: 8px; }
}
@media (max-width: 560px), (max-width: 1100px) and (orientation: portrait) {
  #solio-practice { font-size: 15px; }
  #solio-practice .sp-toolbar { display: block; min-height: 0; padding: 12px var(--pad, 20px) 14px; }
  #solio-practice .sp-presets { justify-content: space-between; gap: 0; }
  #solio-practice .sp-preset-btn { font-size: min(5vw, 34px); }
  #solio-practice .sp-unit-guide { max-width: none; margin: 4px 0 0; font-size: 14px; text-align: left; }
  #solio-practice .sp-workbench,
  #solio-practice .sp-order,
  #solio-practice .sp-links,
  #solio-practice .sp-intro .sp-wrap,
  #solio-practice .sp-compare { grid-template-columns: 1fr; }
  #solio-practice .sp-pane-form,
  #solio-practice .sp-order-text { border-right: 0; }
  #solio-practice .sp-field { flex: none; grid-template-columns: auto 1fr; min-height: 0; padding: 12px var(--pad, 20px) 10px; }
  #solio-practice .sp-label { grid-area: 1 / 1; text-align: left; }
  #solio-practice .sp-unit-badge { grid-area: 1 / 2; }
  #solio-practice .sp-input { grid-area: 2 / 1 / 3 / 3; font-size: min(9.4vw, 60px); }
  #solio-practice .sp-field-meta { grid-area: 3 / 1 / 4 / 3; text-align: left; }
  #solio-practice .sp-pane-result { border-top: 1px solid #0a0a0a; }
  #solio-practice .sp-hero-val { font-size: min(14vw, 100px, (100vw - 2 * var(--pad, 20px)) / var(--n, 1) / .54); }
  #solio-practice .sp-hero-val[data-tone="error"] { font-size: min(9.4vw, 60px); }
  #solio-practice .sp-row dd { font-size: min(5.2vw, 36px); }
  #solio-practice .sp-links { border-top: 1px solid var(--h); }
  #solio-practice .sp-links .sp-btn { min-height: 68px; font-size: min(5.2vw, 36px); }
  #solio-practice .sp-links .sp-btn + .sp-btn { border-left: 0; border-top: 1px solid var(--h); }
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
      'data-w': p.name,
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
    netValEl.style.setProperty('--n', String(outcome.netText.length));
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
