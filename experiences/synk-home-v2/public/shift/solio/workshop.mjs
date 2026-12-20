const W = Object.freeze({
  "sentences": {
    "askA": "주문 문의와 답장 정리부터 함께 맞춰볼 수 있을지 궁금해요.",
    "askB": "견적 계산과 수금 확인부터 함께 맞춰볼 수 있을지 궁금해요.",
    "askC": "가격, 재료 원가와 일일 마감부터 함께 맞춰볼 수 있을지 궁금해요.",
    "askD": "우리 공방에 잘 맞을지부터 먼저 여쭤보고 싶어요.",
    "pcYes": "공방에서 Windows PC 1대를 바로 쓸 수 있어요.",
    "pcUnknown": "Windows PC 준비 여부는 아직 확인이 필요해요."
  },
  "draftFrom": "웹에서 가상 주문 체험을 마치고 연락드려요.",
  "orderInvalid": "수량은 1~5개, 받은 금액과 주문 전체 원가는 0~9,999,999원 사이의 정수로 입력해 주세요.",
  "due": "더 받아야 할 남은 금액",
  "refund": "초과 수금으로 돌려줄 금액",
  "settled": "수금 누계와 최종 견적 일치",
  "doneNote": "픽업 완료로 가정하면 이 주문의 최종 견적이 마감 견적 합계에 더해지며, 이 합계는 실제 수금액과 별개입니다.",
  "pendingNote": "픽업 완료 전이라 이 주문은 마감 견적 합계에 들어가지 않습니다.",
  "fitInvalid": "건수는 1~10,000건, 전후 시간은 0~1,440분, 시간 가치는 0~1,000,000원 사이의 정수로 입력해 주세요.",
  "fitEmpty": "네 칸에 공방 상황에 맞는 숫자를 모두 입력하면 월간 시간 차이와 참고 개월 수가 계산됩니다.",
  "savedMinutes": "한 달에 줄어드는 시간",
  "addedMinutes": "한 달에 더 걸리는 시간",
  "savedMoney": "줄어든 시간의 월간 가치",
  "addedMoney": "늘어난 시간의 월간 가치",
  "fitLoss": "설정 후 시간이 오히려 늘어나 회수 기간을 추정할 수 없으니 회원 무료 미리보기판을 먼저 가볍게 써 보시기를 권합니다.",
  "fitZero": "설정 전후 시간이 같아 회수 기간을 추정할 수 없으니 회원 무료 미리보기판을 먼저 써 보시기를 권합니다.",
  "fitNoMoney": "한 시간 가치가 0원으로 입력되어 금액 기준 회수 기간을 계산할 수 없습니다.",
  "fitPositive": "금전 가치는 원 단위로 반올림하고 기간은 반올림 전 금액으로 계산한 뒤 개월 단위로 올림하며, 이 결과는 예상치일 뿐 실제 수입이나 절약을 보장하지 않습니다.",
  "askA": "주문 문의와 답장 정리",
  "askB": "견적 계산과 수금 확인",
  "askC": "가격, 재료 원가와 일일 마감",
  "askD": "저희 공방에 맞는지부터 궁금합니다",
  "pcYes": "Windows PC 1대 사용 가능합니다",
  "pcUnknown": "Windows PC 준비는 확인이 필요합니다",
  "draftIntro": "안녕하세요. 케이크 공방 맞춤 설정 1회 제안가 49만 원에 대해 세금 포함 총액과 작업 범위를 상담하고 싶어요.",
  "askProblem": "가장 먼저 정리하고 싶은 업무는 무엇인가요?",
  "askPC": "공방에서 쓸 Windows PC 1대가 준비되어 있나요?",
  "copyFail": "자동으로 복사되지 않았습니다. 위 초안을 직접 선택해 복사해 주세요.",
  "copied": "초안을 복사했습니다."
});

const RX_INT = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
const MAIL_TO = 'hello@synk.im';
const MAIL_SUBJECT = '케이크 공방 주문 설정 상담 문의';
const BREAK_EVEN_NUMERATOR = 490000 * 60;

const byId = (id) => document.getElementById(id);
const isInput = (el, type) => el instanceof HTMLInputElement && el.type === type;

function readInt(el, min, max) {
  const s = el.value.trim();
  if (s === '') return { empty: true };
  if (!RX_INT.test(s)) return { bad: true };
  const n = Number(s.replace(/,/g, ''));
  if (!Number.isSafeInteger(n) || n < min || n > max) return { bad: true };
  return { n };
}

function markInvalid(el, bad) {
  if (bad) el.setAttribute('aria-invalid', 'true');
  else el.removeAttribute('aria-invalid');
}

const group = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const num = (n) => (n < 0 ? '-' : '') + group(n);
const won = (n) => num(n) + '원';
const signedWon = (n) => (n > 0 ? '+' : '') + won(n);
const ceilDiv = (a, b) => {
  const q = Math.floor(a / b);
  return q * b < a ? q + 1 : q;
};

const isTrustedClick = (e) =>
  Boolean(e && e.isTrusted && !e.defaultPrevented && (e.button ?? 0) === 0);

let problemsCache = null;
const getProblems = () => (problemsCache ||=
  Object.freeze(Object.assign(Object.create(null), {
    askA: W.askA, askB: W.askB, askC: W.askC, askD: W.askD,
  }))
);

let inquiryLink = null;

function initTrial() {
  const section = byId('solio-trial');
  const units = byId('trial-units');
  const paid = byId('trial-paid');
  const cost = byId('trial-cost');
  const topper = byId('trial-topper');
  const done = byId('trial-done');
  const reset = byId('trial-reset');
  const results = byId('trial-results');
  const error = byId('trial-error');
  const replyBtn = byId('trial-reply');
  const thread = byId('trial-thread');
  const finishBtn = byId('trial-finish');
  const finishWrap = finishBtn instanceof HTMLElement ? finishBtn.closest('.cw-finish-actions') : null;
  const complete = byId('trial-complete');
  const topic = byId('trial-topic');
  const useLink = byId('trial-use');
  const hasReply = replyBtn instanceof HTMLButtonElement && Boolean(thread);
  const hasFinish =
    finishBtn instanceof HTMLButtonElement &&
    Boolean(complete) &&
    topic instanceof HTMLSelectElement &&
    useLink instanceof HTMLButtonElement;
  const out = {
    quote: byId('trial-quote'),
    delta: byId('trial-delta'),
    balanceLabel: byId('trial-balance-label'),
    balance: byId('trial-balance'),
    left: byId('trial-left'),
    margin: byId('trial-margin'),
    closing: byId('trial-closing'),
    note: byId('trial-note'),
  };
  if (!section || !results || !error || !reset) return;
  if (![units, paid, cost].every((el) => isInput(el, 'text'))) return;
  if (!isInput(topper, 'checkbox') || !isInput(done, 'checkbox')) return;
  if (Object.values(out).some((el) => !el)) return;

  const fields = [[units, 1, 5], [paid, 0, 9999999], [cost, 0, 9999999]];

  function render() {
    const vals = fields.map(([el, min, max]) => {
      const r = readInt(el, min, max);
      const ok = 'n' in r;
      markInvalid(el, !ok);
      return ok ? r.n : null;
    });

    if (vals.some((v) => v === null)) {
      for (const el of Object.values(out)) el.textContent = '';
      results.hidden = true;
      error.textContent = W.orderInvalid;
      error.hidden = false;
      if (finishBtn instanceof HTMLButtonElement) finishBtn.disabled = true;
      if (finishWrap instanceof HTMLElement) finishWrap.hidden = false;
      if (complete) complete.hidden = true;
      return false;
    }

    const [u, p, c] = vals;
    const quote = u * (42000 + (topper.checked ? 1000 : 0));
    const base = u * 42000;
    const diff = quote - p;
    const left = quote - c;
    const tenths = Math.floor((2 * Math.abs(left) * 1000 + quote) / (2 * quote));
    const marginSign = left < 0 && tenths > 0 ? '-' : '';

    out.quote.textContent = won(quote);
    out.delta.textContent = signedWon(quote - base);
    out.balanceLabel.textContent = diff > 0 ? W.due : diff < 0 ? W.refund : W.settled;
    out.balance.textContent = won(Math.abs(diff));
    out.left.textContent = won(left);
    out.margin.textContent = marginSign + group(Math.floor(tenths / 10)) + '.' + (tenths % 10) + '%';
    out.closing.textContent = won(done.checked ? quote : 0);
    out.note.textContent = done.checked ? W.doneNote : W.pendingNote;

    error.textContent = '';
    error.hidden = true;
    results.hidden = false;
    if (finishBtn instanceof HTMLButtonElement) finishBtn.disabled = false;
    return true;
  }

  function invalidateComplete() {
    if (complete) complete.hidden = true;
    if (finishWrap instanceof HTMLElement) finishWrap.hidden = false;
    if (inquiryLink) inquiryLink.clearTrial();
  }

  const onEdit = () => {
    invalidateComplete();
    render();
  };

  for (const el of [units, paid, cost, topper, done]) {
    el.addEventListener('input', onEdit);
    el.addEventListener('change', onEdit);
  }
  reset.addEventListener('click', () => {
    units.value = '1';
    paid.value = '20,000';
    cost.value = '33,000';
    topper.checked = true;
    done.checked = false;
    if (topic instanceof HTMLSelectElement) topic.value = 'askA';
    invalidateComplete();
    render();
  });
  const clearReplyMeasure = () => {
    if (hasReply && typeof replyBtn.removeAttribute === 'function') {
      replyBtn.removeAttribute('data-measure');
    }
  };
  let canMeasureReply = hasReply && Boolean(thread.hidden);
  let replyObserver = null;
  let onReplyCapture = null;
  const disarmReplyMeasure = () => {
    canMeasureReply = false;
    clearReplyMeasure();
    if (replyObserver) {
      replyObserver.disconnect();
      replyObserver = null;
    }
    if (onReplyCapture && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('click', onReplyCapture, true);
      onReplyCapture = null;
    }
  };
  window.addEventListener('pageshow', () => {
    if (hasReply && !thread.hidden) disarmReplyMeasure();
    if (!render() || !done.checked) invalidateComplete();
    else if (finishWrap instanceof HTMLElement && complete) finishWrap.hidden = !complete.hidden;
  });

  if (hasReply) {
    const isReplyTarget = (e) => {
      const target = e && e.target;
      for (let cur = target; cur; cur = cur.parentElement ?? cur.parentNode ?? null) {
        if (cur === replyBtn) return true;
      }
      if (
        target &&
        typeof replyBtn.contains === 'function' &&
        (typeof Node !== 'function' || target instanceof Node) &&
        replyBtn.contains(target)
      ) {
        return true;
      }
      if (e && typeof e.composedPath === 'function') {
        const path = e.composedPath();
        return Array.isArray(path) && path.includes(replyBtn);
      }
      return false;
    };
    replyBtn.setAttribute('aria-expanded', String(!thread.hidden));
    clearReplyMeasure();
    if (canMeasureReply) {
      onReplyCapture = (e) => {
        if (!canMeasureReply || !thread.hidden) {
          disarmReplyMeasure();
          return;
        }
        clearReplyMeasure();
        if (!isReplyTarget(e)) return;
        if (!isTrustedClick(e) || section.hidden || replyBtn.hidden || replyBtn.disabled) return;
        canMeasureReply = false;
        if (replyObserver) {
          replyObserver.disconnect();
          replyObserver = null;
        }
        replyBtn.setAttribute('data-measure', '체험 열기');
      };
      window.addEventListener('click', onReplyCapture, true);
      if (typeof MutationObserver === 'function' && typeof Node === 'function' && thread instanceof Node) {
        replyObserver = new MutationObserver(() => {
          if (!thread.hidden) disarmReplyMeasure();
        });
        replyObserver.observe(thread, { attributes: true, attributeFilter: ['hidden'] });
      }
    }
    replyBtn.addEventListener('click', (e) => {
      clearReplyMeasure();
      if (!isTrustedClick(e) || section.hidden || replyBtn.hidden || replyBtn.disabled) return;
      const nextOpen = thread.hidden;
      thread.hidden = !nextOpen;
      replyBtn.setAttribute('aria-expanded', String(nextOpen));
      disarmReplyMeasure();
    });
  }

  if (hasFinish) {
    const PROBLEMS = getProblems();
    complete.hidden = true;
    if (finishWrap instanceof HTMLElement) finishWrap.hidden = false;
    finishBtn.addEventListener('click', (e) => {
      if (!isTrustedClick(e) || section.hidden || finishBtn.hidden || finishBtn.disabled || Boolean(finishWrap && finishWrap.hidden)) return;
      if (!render()) {
        invalidateComplete();
        return;
      }
      done.checked = true;
      if (!render()) {
        invalidateComplete();
        return;
      }
      if (hasReply) {
        thread.hidden = false;
        replyBtn.setAttribute('aria-expanded', 'true');
        disarmReplyMeasure();
      }
      if (finishWrap instanceof HTMLElement) finishWrap.hidden = true;
      complete.hidden = false;
      complete.focus();
    });
    const isHiddenNode = (node) => {
      if (!node || node.hidden || (typeof node.closest === 'function' && node.closest('[hidden]'))) return true;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        for (let cur = node; cur && cur.nodeType === 1; cur = cur.parentElement) {
          const st = window.getComputedStyle(cur);
          if (st && (st.display === 'none' || st.visibility === 'hidden')) return true;
        }
      }
      return false;
    };
    useLink.addEventListener('click', (e) => {
      if (!isTrustedClick(e)) return;
      if (section.hidden || complete.hidden || useLink.disabled || useLink.matches(':disabled') || isHiddenNode(useLink) || !done.checked) return;
      if (!render()) {
        invalidateComplete();
        return;
      }
      const key = topic.value;
      if (!(key in PROBLEMS) || !inquiryLink) return;
      inquiryLink.applyTrial(key);
    });
  }

  render();
  section.hidden = false;
  for (const a of document.querySelectorAll('a[data-open-trial]')) a.hidden = false;
}

function initFit() {
  const section = byId('solio-fit');
  const count = byId('fit-count');
  const before = byId('fit-before');
  const after = byId('fit-after');
  const hourly = byId('fit-hourly');
  const reset = byId('fit-reset');
  const results = byId('fit-results');
  const note = byId('fit-note');
  const out = {
    minutesLabel: byId('fit-minutes-label'),
    minutes: byId('fit-minutes'),
    moneyLabel: byId('fit-money-label'),
    money: byId('fit-money'),
    payback: byId('fit-payback'),
  };
  if (!section || !reset || !results || !note) return;
  if (![count, before, after, hourly].every((el) => isInput(el, 'text'))) return;
  if (Object.values(out).some((el) => !el)) return;

  const fields = [[count, 1, 10000], [before, 0, 1440], [after, 0, 1440], [hourly, 0, 1000000]];

  function render() {
    let anyBad = false;
    let anyEmpty = false;
    const vals = fields.map(([el, min, max]) => {
      const r = readInt(el, min, max);
      markInvalid(el, !!r.bad);
      if (r.bad) anyBad = true;
      if (r.empty) anyEmpty = true;
      return 'n' in r ? r.n : null;
    });

    if (anyBad || anyEmpty) {
      out.minutes.textContent = '';
      out.money.textContent = '';
      out.payback.textContent = '';
      results.hidden = true;
      note.textContent = anyBad ? W.fitInvalid : W.fitEmpty;
      return;
    }

    const [c, b, a, h] = vals;
    const delta = (b - a) * c;
    const abs = Math.abs(delta);
    const value = abs * h;
    const rounded = Math.floor((value + 30) / 60);

    out.minutesLabel.textContent = delta >= 0 ? W.savedMinutes : W.addedMinutes;
    out.moneyLabel.textContent = delta >= 0 ? W.savedMoney : W.addedMoney;
    out.minutes.textContent = group(abs) + '분';
    out.money.textContent = value > 0 && rounded === 0 ? '1원 미만' : won(rounded);
    out.payback.textContent =
      delta > 0 && h > 0 ? group(ceilDiv(BREAK_EVEN_NUMERATOR, delta * h)) + '개월' : '—';
    note.textContent =
      delta < 0 ? W.fitLoss : delta === 0 ? W.fitZero : h === 0 ? W.fitNoMoney : W.fitPositive;
    results.hidden = false;
  }

  for (const [el] of fields) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  }
  reset.addEventListener('click', () => {
    for (const [el] of fields) el.value = '';
    render();
  });
  window.addEventListener('pageshow', render);

  render();
  section.hidden = false;
}

function initInquiry() {
  const fieldsBox = byId('ws-fields');
  const preview = byId('ws-preview');
  const copyBtn = byId('ws-copy');
  const unlinkBtn = byId('ws-unlink');
  const problem = byId('ws-problem');
  const pc = byId('ws-pc');
  const draftEl = byId('ws-draft');
  const status = byId('ws-status');
  const mail = byId('ws-mail');
  if (!fieldsBox || !preview || !copyBtn || !draftEl || !status) return;
  if (!(problem instanceof HTMLSelectElement) || !(pc instanceof HTMLSelectElement)) return;
  if (!(mail instanceof HTMLAnchorElement)) return;

  const hasUnlink = unlinkBtn instanceof HTMLButtonElement;
  const PROBLEMS = getProblems();
  const S = W && typeof W.sentences === 'object' && W.sentences !== null ? W.sentences : Object.create(null);
  const sentenceOf = (k) => (typeof S[k] === 'string' && S[k] ? S[k] : W[k]);
  const PROBLEM_LINES = Object.freeze(Object.assign(Object.create(null), {
    askA: sentenceOf('askA'), askB: sentenceOf('askB'), askC: sentenceOf('askC'), askD: sentenceOf('askD'),
  }));
  const PCS = Object.freeze(Object.assign(Object.create(null), {
    pcYes: sentenceOf('pcYes'), pcUnknown: sentenceOf('pcUnknown'),
  }));

  let draft = '';
  let token = 0;
  let ready = false;
  let fromTrial = false;

  const pick = (sel, map, fallback) => {
    if (sel.value in map) return map[sel.value];
    sel.value = fallback;
    return map[fallback];
  };

  function clearStatus() {
    token += 1;
    status.textContent = '';
  }

  function render() {
    const raw = [
      W.draftIntro,
      pick(problem, PROBLEM_LINES, 'askD'),
      pick(pc, PCS, 'pcUnknown'),
    ];
    if (fromTrial && hasUnlink && typeof W.draftFrom === 'string' && W.draftFrom) {
      raw.push(W.draftFrom);
    }
    const lines = [];
    for (const item of raw) {
      if (typeof item === 'string' && item && !lines.includes(item)) lines.push(item);
    }
    const next = lines.join('\n');
    if (next !== draft) {
      clearStatus();
      draft = next;
    }
    draftEl.textContent = draft;
  }

  for (const sel of [problem, pc]) {
    sel.addEventListener('input', render);
    sel.addEventListener('change', render);
  }

  copyBtn.addEventListener('click', () => {
    if (!ready) return;
    clearStatus();
    const t = token;
    const text = draft;
    const fail = () => {
      if (t === token) status.textContent = W.copyFail;
    };
    try {
      const cb = navigator.clipboard;
      if (!cb || typeof cb.writeText !== 'function') {
        fail();
        return;
      }
      cb.writeText(text).then(() => {
        if (t === token && text === draft) status.textContent = W.copied;
      }, fail);
    } catch {
      fail();
    }
  });

  for (const type of ['click', 'auxclick']) mail.addEventListener(type, (e) => {
    if (!ready || !e.isTrusted || e.defaultPrevented) return;
    if (e.button !== (type === 'click' ? 0 : 1)) return;
    e.preventDefault();
    location.assign(
      'mailto:' + MAIL_TO +
      '?subject=' + encodeURIComponent(MAIL_SUBJECT) +
      '&body=' + encodeURIComponent(draft.replace(/\r?\n/g, '\r\n'))
    );
  });

  if (hasUnlink) {
    unlinkBtn.hidden = true;
    unlinkBtn.addEventListener('click', (e) => {
      if (!ready || !isTrustedClick(e) || unlinkBtn.hidden || !fromTrial) return;
      fromTrial = false;
      unlinkBtn.hidden = true;
      render();
      (!copyBtn.hidden ? copyBtn : problem).focus();
    });
    inquiryLink = {
      applyTrial(key) {
        if (!ready || !(key in PROBLEMS)) return false;
        problem.value = key;
        fromTrial = true;
        unlinkBtn.hidden = false;
        render();
        const box = byId('solio-inquiry');
        if (box && typeof box.scrollIntoView === 'function') {
          box.scrollIntoView({ block: 'start' });
        }
        if (!draftEl.hasAttribute('tabindex')) draftEl.setAttribute('tabindex', '-1');
        try {
          draftEl.focus({ preventScroll: true });
        } catch {
          draftEl.focus();
          if (box && typeof box.scrollIntoView === 'function') {
            box.scrollIntoView({ block: 'start' });
          }
        }
        return true;
      },
      clearTrial() {
        if (!fromTrial && unlinkBtn.hidden) return;
        fromTrial = false;
        unlinkBtn.hidden = true;
        if (ready) render();
      },
    };
  }

  window.addEventListener('pageshow', () => {
    if (hasUnlink) unlinkBtn.hidden = !fromTrial;
    clearStatus();
    render();
  });

  render();
  ready = true;
  fieldsBox.hidden = false;
  preview.hidden = false;
  copyBtn.hidden = false;
}

for (const init of [initTrial, initFit, initInquiry]) {
  try {
    init();
  } catch {
    /* 블록 하나가 실패해도 나머지 블록은 계속 동작합니다. */
  }
}
