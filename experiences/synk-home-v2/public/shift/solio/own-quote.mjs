const W = Object.freeze({
  "hero": "내 상품 견적 체험하기",
  "title": "내 상품 한 건 무료 견적 계산기",
  "intro": "설치나 로그인 없이 브라우저에서 상품명, 단가, 수량, 개당 옵션을 바꿔 즉시 계산하고 문구를 복사해 보는 무료 가상 실습입니다.",
  "privacy": "실제 주문이나 결제는 없으며 입력한 내용은 저장하거나 전송하지 않습니다. 직접 복사할 때만 기기에 옮겨지므로 고객 이름과 개인정보, 실제 주문 내용은 입력하지 마시기 바랍니다.",
  "pick": "업종별 예시 선택",
  "switch": "다른 업종을 선택하면 해당 업종의 예시로 바뀝니다. 수정한 내용이 필요하다면 먼저 복사해 두시기 바랍니다.",
  "product": "상품명",
  "quantity": "수량 1~999",
  "unit": "개당 기본가, 원",
  "option": "개당 옵션 이름",
  "extra": "개당 옵션 추가금, 원",
  "reset": "선택한 예시로 되돌리기",
  "result": "가상 견적 계산 결과",
  "baseTotal": "기본 금액 합계",
  "optionTotal": "옵션 추가금 합계",
  "total": "가상 견적 합계",
  "copy": "견적 문구 복사하기",
  "copied": "견적 문구를 복사했습니다.",
  "fail": "자동 복사가 제한되어 있습니다. 화면의 문구를 직접 선택해 복사하시기 바랍니다.",
  "limit": "개당 기본가에 옵션 추가금을 더한 뒤 수량을 곱해 계산합니다. 세금, 배송비, 문구 초과금 등 사업자의 별도 비용은 자동으로 포함하지 않습니다.",
  "summary": "가상 견적 초안",
  "terms": "확정 견적이 아닌 초안이므로 적힌 항목 외 조건은 따로 확인하시기 바랍니다.",
  "invalid": "상품명을 입력하고 가격은 0~9,999,999원 정수, 수량은 1~999 정수로 적어 주시기 바랍니다. 옵션 추가금을 입력할 때는 옵션 이름도 반드시 적어야 합니다.",
  "askTitle": "내 업종에 맞춘 상담 문의",
  "askHelp": "실제 주문이나 개인정보, 계산기 입력값과 무관한 업종별 고정 초안만 담기며 자동으로 제출되지 않습니다. 복사만으로는 접수되지 않으므로 문의하시는 분이 직접 hello@synk.im으로 메일을 보내 주셔야 합니다.",
  "askCopy": "문의 초안 복사하기",
  "askCopied": "문의 초안을 복사했습니다.",
  "askMail": "메일 앱으로 열기",
  "mailSubject": "견적 계산기 맞춤 설정 상담 문의",
  "cases": [
    {
      "id": "cake",
      "name": "케이크 공방",
      "item": "딸기 케이크 1호",
      "option": "토퍼",
      "tip": "개당 8자 이내 문구 기준입니다. 토퍼 추가금을 0원으로 바꿔 토퍼를 뺀 합계를 확인해 보시기 바랍니다.",
      "draft": "케이크 공방 예시를 봤습니다. 문구 글자 수 기준이나 토퍼 같은 선택 옵션을 제 업무에 맞게 구성할 수 있는지, 맞춤 설정 범위와 비용을 안내받고 싶습니다.",
      "price": 42000,
      "count": 3,
      "extra": 1000
    },
    {
      "id": "flower",
      "name": "꽃집",
      "item": "장미 다발 중형",
      "option": "포장",
      "tip": "배송을 제외한 기준입니다. 수량을 2로 바꿔 두 다발의 기본 금액과 포장 합계를 확인해 보시기 바랍니다.",
      "draft": "꽃집 예시를 봤습니다. 수량별 포장 추가나 배송 제외 조건처럼 제 업무에 맞춰 견적 기준을 정할 수 있는지, 맞춤 설정 범위와 비용을 여쭤보고 싶습니다.",
      "price": 35000,
      "count": 3,
      "extra": 3000
    },
    {
      "id": "nail",
      "name": "네일샵",
      "item": "단색 젤",
      "option": "아트",
      "tip": "젤 제거를 제외한 기준입니다. 아트 추가금을 0원으로 바꿔 아트를 뺀 합계를 확인해 보시기 바랍니다.",
      "draft": "네일샵 예시를 봤습니다. 기본 시술과 아트 추가, 별도 제거 항목처럼 제 업무에 맞게 옵션을 나눌 수 있는지 맞춤 설정 범위와 비용을 알고 싶습니다.",
      "price": 45000,
      "count": 1,
      "extra": 6000
    },
    {
      "id": "photo",
      "name": "사진관",
      "item": "증명사진 1세트 기본 4장",
      "option": "인화 1장 추가",
      "tip": "옵션 이름을 인화 2장, 추가금을 8,000원으로 바꿔 추가 인화 합계를 확인해 보시기 바랍니다.",
      "draft": "사진관 예시를 봤습니다. 추가 인화 장수별 계산 외에 촬영 예약과 인화물 수령을 나누는 구성도 제 업무에 맞게 설정할 수 있는지, 맞춤 설정 범위와 비용을 묻고 싶습니다.",
      "price": 60000,
      "count": 1,
      "extra": 4000
    },
    {
      "id": "cup",
      "name": "주문 제작",
      "item": "각인 컵",
      "option": "선물 포장",
      "tip": "개당 같은 5자 이내 기준입니다. 수량을 5로 바꿔 개당 포장비까지 계산되는지 확인해 보시기 바랍니다.",
      "draft": "주문 제작 예시를 봤습니다. 개당 같은 5자 이내 각인 기준과 수량별 선물 포장처럼 제 업무에 맞게 구성할 수 있는지, 맞춤 설정 범위와 비용을 안내받고 싶습니다.",
      "price": 12000,
      "count": 2,
      "extra": 1500
    }
  ],
  "handoff": {
    "continue": "PC 앱에서 이어하기",
    "help": "버튼을 누르면 업종, 상품, 단가, 수량, 옵션을 담은 견적 한 건 코드만 복사되며 자동 전송은 없습니다.",
    "version": "‘웹 견적 이어하기’가 있는 PC 버전에서만 쓸 수 있습니다. 이 메뉴가 보이지 않으면 위 ‘견적 문구 복사하기’를 써 주세요.",
    "label": "견적 이어하기 코드",
    "success": "견적 코드를 복사했습니다. 솔리오 PC 앱 견적 비서의 ‘웹 견적 이어하기’에 직접 붙여 넣어 주세요.",
    "manual": "자동 복사가 제한되어 아래 코드 한 줄을 직접 복사해 솔리오 PC 앱 견적 비서의 ‘웹 견적 이어하기’에 붙여 넣어 주세요.",
    "note": "고객 이름과 연락처는 입력하지 마시고, 공용 컴퓨터에서는 붙여 넣은 뒤 클립보드 기록을 비워 주세요."
  }
});

const CASE_IDS = ['cake', 'flower', 'nail', 'photo', 'cup'];
const MAIL_ADDRESS = 'hello@synk.im';
const MAX_NAME = 60;
const MAX_MONEY = 9999999;
const MAX_COUNT = 999;
const NUM_RE = /^(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)$/;
const CTRL_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const BIDI_RE = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/;

const isText = (v) => typeof v === 'string' && v.length > 0;
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const won = (n) => `${fmt(n)}원`;

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function fillIfEmpty(node, text) {
  if (node && isText(text) && !node.textContent.trim()) node.textContent = text;
}

function readInt(raw, min, max) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 16 || !NUM_RE.test(s)) return null;
  const v = Number(s.replace(/,/g, ''));
  return Number.isSafeInteger(v) && v >= min && v <= max ? v : null;
}

function checkName(raw, required) {
  if (typeof raw !== 'string' || raw.length > MAX_NAME) return null;
  if (CTRL_RE.test(raw) || BIDI_RE.test(raw)) return null;
  const t = raw.trim();
  if (required && !t) return null;
  return t;
}

function readCases() {
  if (typeof W !== 'object' || W === null) return null;
  for (const k of ['copied', 'fail', 'summary', 'terms', 'invalid', 'askCopied', 'mailSubject', 'total', 'limit']) {
    if (!isText(W[k])) return null;
  }
  if (typeof W.handoff !== 'object' || W.handoff === null) return null;
  if (!isText(W.handoff.success) || !isText(W.handoff.manual)) return null;
  if (!Array.isArray(W.cases) || W.cases.length !== CASE_IDS.length) return null;
  const map = new Map();
  for (const c of W.cases) {
    if (!c || typeof c !== 'object') return null;
    if (!CASE_IDS.includes(c.id) || map.has(c.id)) return null;
    if (!isText(c.name) || !isText(c.tip) || !isText(c.draft)) return null;
    if (checkName(c.item, true) === null) return null;
    const opt = checkName(c.option, false);
    if (opt === null) return null;
    if (!isInt(c.price, 0, MAX_MONEY) || !isInt(c.count, 1, MAX_COUNT) || !isInt(c.extra, 0, MAX_MONEY)) return null;
    if (c.extra > 0 && !opt) return null;
    map.set(c.id, c);
  }
  return map.size === CASE_IDS.length ? map : null;
}

function caseFromHash() {
  const h = location.hash;
  for (const id of CASE_IDS) if (h === `#quote-${id}`) return id;
  return null;
}

function called() {
  return location.hash === '#own-quote' || location.hash === '#solio-quote' || caseFromHash() !== null;
}

function writeClip(text) {
  try {
    const cb = navigator.clipboard;
    if (!cb || typeof cb.writeText !== 'function') return Promise.resolve(false);
    return cb.writeText(text).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

const EDITOR_IDS = {
  tip: 'sq-tip', item: 'sq-item', price: 'sq-price', count: 'sq-count',
  option: 'sq-option', extra: 'sq-extra', reset: 'sq-reset', error: 'sq-error',
  result: 'sq-result', baseTotal: 'sq-base-total', optionTotal: 'sq-option-total',
  total: 'sq-total', copy: 'sq-copy', output: 'sq-output', status: 'sq-status',
  continue: 'sq-continue', transferStatus: 'sq-transfer-status', code: 'sq-code',
  draft: 'sq-draft', copyAsk: 'sq-copy-ask', mail: 'sq-mail', askStatus: 'sq-ask-status',
};
const INPUT_KEYS = ['item', 'price', 'count', 'option', 'extra'];
const BUTTON_KEYS = ['reset', 'copy', 'continue', 'copyAsk'];

function mount() {
  const cases = readCases();
  if (!cases) return;

  const section = document.getElementById('own-quote');
  if (!section || section.tagName !== 'SECTION') return;
  const host = section.querySelector('#sq-host');
  const tpl = section.querySelector('#sq-template');
  if (!host || host.tagName !== 'DIV' || !tpl || tpl.tagName !== 'TEMPLATE') return;

  const links = new Map();
  for (const a of section.querySelectorAll('a[data-sq-case]')) {
    const id = a.getAttribute('data-sq-case');
    if (cases.has(id) && a.id === `quote-${id}` && !links.has(id)) links.set(id, a);
  }
  if (links.size !== CASE_IDS.length) return;

  // 옛 자리표 #solio-quote를 물려받은 링크. 이 칸을 펼치는 단추이기도 하다
  const hero = document.getElementById('solio-quote');
  const heroOk = !!hero && hero.tagName === 'A' && hero.getAttribute('href') === '#own-quote';

  const frag = tpl.content.cloneNode(true);
  const editor = frag.querySelector('.sq-editor');
  if (!editor) return;
  const el = {};
  for (const [key, id] of Object.entries(EDITOR_IDS)) {
    const node = editor.querySelector(`#${id}`);
    if (!node) return;
    el[key] = node;
  }
  for (const k of INPUT_KEYS) if (el[k].tagName !== 'INPUT') return;
  for (const k of BUTTON_KEYS) if (el[k].tagName !== 'BUTTON') return;
  if (el.output.tagName !== 'PRE' || el.draft.tagName !== 'PRE' || el.code.tagName !== 'TEXTAREA') return;
  if (el.mail.tagName !== 'A' || el.mail.getAttribute('href') !== `mailto:${MAIL_ADDRESS}`) return;

  const sheet = document.getElementById('sq-style');
  let sheetClone = null;
  if (sheet && sheet.tagName === 'LINK' && sheet.getAttribute('rel') === 'stylesheet') {
    sheetClone = sheet.cloneNode(true);
    sheetClone.removeAttribute('id');
  }

  let shadow;
  try {
    shadow = host.attachShadow({ mode: 'closed' });
  } catch {
    return;
  }

  const ctl = new AbortController();
  const { signal } = ctl;
  const opts = { signal };

  function shutdown() {
    if (!signal.aborted) ctl.abort();
    try { shadow.replaceChildren(); } catch { /* 무시 */ }
    section.hidden = true;
    if (heroOk) hero.hidden = true;
  }
  const alive = () => !signal.aborted && section.isConnected && host.isConnected;
  const guard = (fn) => (e) => {
    if (!alive()) { shutdown(); return; }
    try { fn(e); } catch { shutdown(); }
  };

  try {
    if (sheetClone) shadow.append(sheetClone);
    shadow.append(frag);

    const inputs = INPUT_KEYS.map((k) => el[k]);
    let current = caseFromHash() || CASE_IDS[0];
    let copyToken = 0;
    let transferToken = 0;
    let askToken = 0;
    let composing = false;
    let lastOutput = '';
    let activePayload = '';
    let activeRaw = null;

    // 문구 채우기: 비어 있는 자리만 W로 채운다.
    if (heroOk) fillIfEmpty(hero, W.hero);
    const title = section.querySelector('#sq-title');
    fillIfEmpty(title, W.title);
    for (const [id, a] of links) fillIfEmpty(a, cases.get(id).name);
    const nav = links.get(CASE_IDS[0]).closest('nav');
    if (nav && section.contains(nav) && isText(W.pick)
      && !nav.hasAttribute('aria-label') && !nav.hasAttribute('aria-labelledby')) {
      nav.setAttribute('aria-label', W.pick);
    }
    const labelText = { item: W.product, price: W.unit, count: W.quantity, option: W.option, extra: W.extra };
    for (const k of INPUT_KEYS) fillIfEmpty(shadow.querySelector(`label[for="${EDITOR_IDS[k]}"]`), labelText[k]);
    for (const [k, text] of [['baseTotal', W.baseTotal], ['optionTotal', W.optionTotal], ['total', W.total]]) {
      const dt = el[k].previousElementSibling;
      if (dt && dt.tagName === 'DT') fillIfEmpty(dt, text);
    }
    fillIfEmpty(el.result.querySelector('h2, h3, h4, h5, h6'), W.result);
    fillIfEmpty(el.reset, W.reset);
    fillIfEmpty(el.copy, W.copy);
    fillIfEmpty(el.continue, W.handoff.continue);
    for (const k of ['help', 'version', 'note']) {
      fillIfEmpty(shadow.querySelector(`[data-sq-handoff="${k}"]`), W.handoff[k]);
    }
    if (!(el.code.getAttribute('aria-label') || '').trim() && isText(W.handoff.label)) {
      el.code.setAttribute('aria-label', W.handoff.label);
    }
    if (!el.transferStatus.hasAttribute('role')) el.transferStatus.setAttribute('role', 'status');
    el.code.readOnly = true;
    el.code.removeAttribute('name');
    el.code.setAttribute('autocomplete', 'off');
    el.code.setAttribute('spellcheck', 'false');
    el.code.setAttribute('autocapitalize', 'off');
    fillIfEmpty(el.copyAsk, W.askCopy);
    fillIfEmpty(el.mail, W.askMail);

    const defaults = (c) => ({
      item: c.item, price: fmt(c.price), count: String(c.count), option: c.option, extra: fmt(c.extra),
    });
    const applyValues = (v) => { for (const k of INPUT_KEYS) el[k].value = v[k]; };
    const clearInvalid = () => { for (const inp of inputs) inp.removeAttribute('aria-invalid'); };
    const sameRaw = () => Array.isArray(activeRaw)
      && activeRaw.length === inputs.length
      && inputs.every((inp, idx) => inp.value === activeRaw[idx]);
    const buildPayload = (r) => `SOLIO-QUOTE-1 ${JSON.stringify({
      industry: current,
      product: r.name,
      price: r.p,
      quantity: r.n,
      option: r.opt,
      extra: r.e,
    })}`;

    function clearCopyStatus() {
      copyToken += 1;
      setText(el.status, '');
    }
    function clearTransfer() {
      transferToken += 1;
      activePayload = '';
      activeRaw = null;
      setText(el.transferStatus, '');
      el.code.value = '';
      if (!el.code.hidden) el.code.hidden = true;
    }
    function clearAskStatus() {
      askToken += 1;
      setText(el.askStatus, '');
    }

    function validate() {
      const bad = new Set();
      const name = checkName(el.item.value, true);
      if (name === null) bad.add(el.item);
      const p = readInt(el.price.value, 0, MAX_MONEY);
      if (p === null) bad.add(el.price);
      const n = readInt(el.count.value, 1, MAX_COUNT);
      if (n === null) bad.add(el.count);
      const opt = checkName(el.option.value, false);
      if (opt === null) bad.add(el.option);
      const e = readInt(el.extra.value, 0, MAX_MONEY);
      if (e === null) bad.add(el.extra);
      if (opt === '' && e !== null && e > 0) bad.add(el.option);
      return { bad, name, p, n, opt, e };
    }

    function recompute(editing) {
      const r = validate();
      for (const inp of inputs) {
        if (!r.bad.has(inp)) inp.removeAttribute('aria-invalid');
        else if (inp !== editing) inp.setAttribute('aria-invalid', 'true');
      }

      if (r.bad.size) {
        setText(el.baseTotal, '');
        setText(el.optionTotal, '');
        setText(el.total, '');
        setText(el.output, '');
        lastOutput = '';
        clearCopyStatus();
        clearTransfer();
        el.result.hidden = true;
        if (el.error.hidden) el.error.hidden = false;
        setText(el.error, W.invalid);
        return;
      }

      if (!el.error.hidden) el.error.hidden = true;
      setText(el.error, '');

      const base = r.p * r.n;
      const add = r.e * r.n;
      const sum = base + add;
      setText(el.baseTotal, `${won(r.p)} × ${r.n} = ${won(base)}`);
      setText(el.optionTotal, `${won(r.e)} × ${r.n} = ${won(add)}`);
      setText(el.total, won(sum));

      const lines = [W.summary, `${r.name} ${won(r.p)} × ${r.n}`];
      if (r.e > 0) lines.push(`${r.opt} ${won(r.e)} × ${r.n}`);
      lines.push(`${W.total} ${won(sum)}`, W.limit);
      const c = cases.get(current);
      if (current !== 'photo' && r.name === c.item) {
        const m = /^[^.]*\./.exec(c.tip);
        if (m) lines.push(m[0]);
      }
      lines.push(W.terms);
      const text = lines.join('\n');
      if (text !== lastOutput) {
        lastOutput = text;
        setText(el.output, text);
        clearCopyStatus();
      }
      if (activePayload && (!sameRaw() || buildPayload(r) !== activePayload)) {
        clearTransfer();
      }
      el.result.hidden = false;
    }

    function showCase() {
      const c = cases.get(current);
      setText(el.tip, c.tip);
      setText(el.draft, c.draft);
      for (const [id, a] of links) {
        if (id === current) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }

    function select(id) {
      if (!cases.has(id) || id === current) return; // 같은 업종이면 편집 내용 유지
      current = id;
      composing = false;
      applyValues(defaults(cases.get(id)));
      clearInvalid();
      clearCopyStatus();
      clearTransfer();
      clearAskStatus();
      showCase();
      recompute(null);
    }

    function resetAll() {
      composing = false;
      applyValues(defaults(cases.get(current)));
      clearInvalid();
      clearCopyStatus();
      clearTransfer();
      clearAskStatus();
      recompute(null);
    }

    // 초기 상태
    clearTransfer();
    applyValues(defaults(cases.get(current)));
    showCase();
    recompute(null);

    // 입력
    for (const inp of inputs) {
      inp.addEventListener('compositionstart', guard(() => {
        composing = true;
        clearTransfer();
      }), opts);
      inp.addEventListener('compositionend', guard(() => {
        composing = false;
        inp.removeAttribute('aria-invalid');
        clearTransfer();
        recompute(inp);
      }), opts);
      inp.addEventListener('input', guard((e) => {
        inp.removeAttribute('aria-invalid');
        clearTransfer();
        if (e.isComposing || composing) return;
        recompute(inp);
      }), opts);
      inp.addEventListener('blur', guard(() => {
        if (!sameRaw()) clearTransfer();
        if (!composing) recompute(null);
      }), opts);
      inp.addEventListener('change', guard(() => {
        if (!sameRaw()) clearTransfer();
        if (!composing) recompute(null);
      }), opts);
    }

    el.reset.addEventListener('click', guard((e) => {
      if (e.defaultPrevented) return;
      resetAll();
    }), opts);

    el.copy.addEventListener('click', guard((e) => {
      if (!e.isTrusted || e.defaultPrevented) return;
      clearTransfer();
      recompute(null);
      if (el.result.hidden || !lastOutput) return;
      const text = lastOutput;
      copyToken += 1;
      const token = copyToken;
      setText(el.status, '');
      writeClip(text).then((ok) => {
        if (token !== copyToken || !alive() || text !== lastOutput) return;
        try { setText(el.status, ok ? W.copied : W.fail); } catch { /* 무시 */ }
      });
    }), opts);

    el.continue.addEventListener('click', guard((e) => {
      if (!e.isTrusted || e.defaultPrevented) return;
      if (composing) { clearTransfer(); return; }
      clearTransfer();
      recompute(null);
      const r = validate();
      if (r.bad.size || el.result.hidden || !cases.has(current)) return;
      const payload = buildPayload(r);
      const raw = inputs.map((inp) => inp.value);
      clearCopyStatus();
      clearAskStatus();
      transferToken += 1;
      const token = transferToken;
      const id = current;
      activePayload = payload;
      activeRaw = raw;
      writeClip(payload).then((ok) => {
        if (token !== transferToken || !alive() || composing || id !== current || el.result.hidden) return;
        if (payload !== activePayload || !sameRaw()) return;
        const now = validate();
        if (now.bad.size || buildPayload(now) !== payload) return;
        try {
          if (ok) {
            el.code.value = '';
            el.code.hidden = true;
            setText(el.transferStatus, W.handoff.success);
          } else {
            el.code.value = payload;
            el.code.hidden = false;
            setText(el.transferStatus, W.handoff.manual);
          }
        } catch { /* 무시 */ }
      });
    }), opts);

    el.code.addEventListener('focus', guard(() => {
      if (el.code.hidden || !el.code.value) return;
      try {
        el.code.select();
      } catch {
        try { el.code.setSelectionRange(0, el.code.value.length); } catch { /* 무시 */ }
      }
    }), opts);

    el.copyAsk.addEventListener('click', guard((e) => {
      if (!e.isTrusted || e.defaultPrevented) return;
      clearTransfer();
      const id = current;
      const text = cases.get(id).draft;
      askToken += 1;
      const token = askToken;
      setText(el.askStatus, '');
      writeClip(text).then((ok) => {
        if (token !== askToken || id !== current || !alive()) return;
        try { setText(el.askStatus, ok ? W.askCopied : W.fail); } catch { /* 무시 */ }
      });
    }), opts);

    const openMail = guard((e) => {
      if (!e.isTrusted || e.defaultPrevented) return;
      if (e.type === 'click' ? e.button !== 0 : e.button !== 1) return;
      const c = cases.get(current);
      e.preventDefault();
      try {
        location.assign(`mailto:${MAIL_ADDRESS}?subject=${encodeURIComponent(W.mailSubject)}&body=${encodeURIComponent(c.draft)}`);
      } catch { /* 메일앱을 열 수 없으면 조용히 둔다 */ }
    });
    el.mail.addEventListener('click', openMail, opts);
    el.mail.addEventListener('auxclick', openMail, opts);

    // 해시: 업종 해시만 반영하고, 다른 해시는 편집 상태를 건드리지 않는다.
    window.addEventListener('hashchange', guard(() => {
      const id = caseFromHash();
      if (id) select(id);
      if (section.hidden && called()) {
        section.hidden = false;
        section.scrollIntoView({ block: 'start' });
      }
    }), opts);
    if (heroOk) hero.addEventListener('click', guard(() => { section.hidden = false; }), opts);

    // 떠날 때 편집 내용을 비우고 기본값으로 되돌린다(bfcache 복원 대비).
    window.addEventListener('pagehide', guard(() => { resetAll(); }), opts);
    window.addEventListener('pageshow', guard((e) => {
      if (!e.persisted) return;
      const id = caseFromHash();
      if (id && id !== current) {
        current = id;
        showCase();
      }
      resetAll();
    }), opts);

    // 준비 완료: 링크를 드러낸다. 칸은 손님이 부를 때 펼치고, 주소가 이 칸을 가리키면 바로 펼친다.
    if (called()) section.hidden = false;
    if (heroOk) hero.hidden = false;
  } catch {
    shutdown();
    return;
  }

  // 초기 해시가 이 영역을 가리킬 때만 숨김 해제 뒤 위치를 맞춘다.
  try {
    const h = location.hash;
    if (!called()) return;
    let type = 'navigate';
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && typeof nav.type === 'string') type = nav.type;
    if (type === 'back_forward' || type === 'reload') return;
    const target = document.getElementById(h.slice(1));
    (target && section.contains(target) ? target : section).scrollIntoView({ block: 'start' });
  } catch { /* 스크롤 실패는 무시 */ }
}

function run() {
  try { mount(); } catch { /* 기존 체험에 영향 없이 숨긴 채로 둔다 */ }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', run, { once: true });
} else {
  run();
}
