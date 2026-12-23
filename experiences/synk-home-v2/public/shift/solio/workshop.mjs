const W = Object.freeze({
  "orderInvalid": "수량은 1~5개, 받은 금액과 주문 전체 원가는 0~9,999,999원 사이의 정수로 입력해 주세요.",
  "due": "더 받아야 할 남은 금액",
  "refund": "초과 수금으로 돌려줄 금액",
  "settled": "수금 누계와 최종 견적 일치",
  "doneNote": "픽업 완료로 가정하면 이 주문의 최종 견적이 마감 견적 합계에 더해지며, 이 합계는 실제 수금액과 별개입니다.",
  "pendingNote": "픽업 완료 전이라 이 주문은 마감 견적 합계에 들어가지 않습니다."
});

const RX_INT = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;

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

const isTrustedClick = (e) =>
  Boolean(e && e.isTrusted && !e.defaultPrevented && (e.button ?? 0) === 0);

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
    useLink instanceof HTMLAnchorElement;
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
    // 고른 업무를 상담 칸에 적어 두고, 링크가 그 칸으로 데려간다. 손님이 직접 적은 글은 건드리지 않는다
    useLink.addEventListener('click', () => {
      const memo = byId('ask-memo');
      if (!memo) return;
      const names = [...topic.options].map((o) => o.text.trim());
      if (memo.value.trim() && !names.includes(memo.value.trim())) return;
      memo.value = names[topic.selectedIndex] || '';
      memo.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  render();
  section.hidden = false;
  for (const a of document.querySelectorAll('a[data-open-trial]')) a.hidden = false;
}

initTrial();
