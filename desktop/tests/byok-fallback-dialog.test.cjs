'use strict';

// [P2-2] [P2-5] [P2-6] The question dialog keeps a paid answer and explains every refusal.
const test = require('node:test');
const assert = require('node:assert/strict');

// Just enough DOM for renderer/solio-byok.mjs: elements, text, events and a modal dialog.
class Element {
  constructor(tag) {
    Object.assign(this, {tagName: tag.toUpperCase(), children: [], parent: null, listeners: {}, attributes: {},
      style: {cssText: ''}, open: false, own: '', disabled: false, hidden: false, value: '', title: ''});
  }
  append(...kids) {
    for (const kid of kids) {
      const node = typeof kid === 'string' ? Object.assign(new Element('#text'), {own: kid}) : kid;
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...kids) { for (const child of [...this.children]) child.remove(); this.append(...kids); }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(child => child !== this);
    this.parent = null;
  }
  get isConnected() { for (let node = this; node; node = node.parent) if (node === globalThis.document.body) return true; return false; }
  get textContent() { return this.own + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { for (const child of [...this.children]) child.remove(); this.own = String(value); }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === 'open') this.open = true; }
  addEventListener(type, listener, options) { (this.listeners[type] ??= []).push({listener, once: options?.once}); }
  dispatch(event) {
    for (const entry of [...(this.listeners[event.type] ?? [])]) {
      if (entry.once) this.listeners[event.type] = this.listeners[event.type].filter(other => other !== entry);
      entry.listener(event);
    }
    return event;
  }
  querySelectorAll(selector) {
    const found = [];
    const walk = node => { for (const child of node.children) { if (child.tagName === selector.toUpperCase()) found.push(child); walk(child); } };
    walk(this);
    return found;
  }
  showModal() { this.open = true; }
  close() { if (!this.open) return; this.open = false; this.dispatch({type: 'close'}); }
}

globalThis.document = {body: new Element('body'), createElement: tag => new Element(tag)};
const cancelEvent = () => ({type: 'cancel', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }});
const find = (root, match) => root.querySelectorAll(match.tag).find(node => !match.text || node.textContent === match.text);

const state = {ok: true, stamp: 'stamp-1', pending: [], circuit: null, budget: {daily: {}, monthly: {}},
  policy: {enabledProviders: ['openai'], registeredProviders: ['openai'], limits: {dailyMicros: 10_000, monthlyMicros: 100_000}}};

async function openDialog(t, current = () => true) {
  const byok = await import('../renderer/solio-byok.mjs');
  let answer;
  const asked = [];
  const subs = {byok: async (action, input) => {
    if (action === 'state') return state;
    asked.push(input);
    return new Promise(resolve => { answer = resolve; });
  }};
  await byok.openByok({subs, row: {service: 'gpt', id: 'account-1'}, isCurrent: current});
  t.after(() => byok.closeByok({force: true}));
  const dialog = globalThis.document.body.children.at(-1);
  const textarea = find(dialog, {tag: 'textarea'});
  const notices = dialog.querySelectorAll('p').filter(node => node.className === 'sf-notice');
  const form = dialog.querySelectorAll('form').find(node => node.querySelectorAll('textarea').includes(textarea));
  return {byok, dialog, form, textarea, asked, answer: value => answer(value),
    closeButton: find(dialog, {tag: 'button', text: '닫기'}), notice: notices[0], warning: notices[1],
    output: form.children.at(-1)};
}

function ask(d, text = '오늘 회의 요약해 줘') {
  d.textarea.value = text;
  return d.form.onsubmit({preventDefault() {}});
}

test('[P2-2] 질문을 처리하는 동안에는 닫기 단추, Esc, 방 닫기로 창을 닫아 돈 낸 답을 잃지 않는다', async t => {
  const d = await openDialog(t);
  assert.equal(d.closeButton.disabled, false);
  const pending = ask(d);
  assert.equal(d.asked.length, 1);
  assert.equal(d.closeButton.disabled, true);
  assert.match(d.closeButton.title, /답을 받을 때까지/);
  assert.equal(d.byok.closeByok(), false);
  d.closeButton.onclick();
  assert.equal(d.dialog.dispatch(cancelEvent()).defaultPrevented, true);
  assert.equal(d.dialog.isConnected, true);
  d.answer({ok: true, route: 'byok', value: '돈 낸 답', settlementPending: true, reason: 'settlement_pending_after_send'});
  await pending;
  // [P2-5] A paid answer whose cost is not yet written is shown and marked, never as "$0.00".
  assert.equal(d.output.textContent, '[내 API 키, 비용 기록 대기] 돈 낸 답');
  assert.match(d.notice.textContent, /다시 보내면 요금이 두 번/);
  assert.equal(d.closeButton.disabled, false);
  assert.equal(d.dialog.dispatch(cancelEvent()).defaultPrevented, false);
  assert.equal(d.byok.closeByok(), true);
  assert.equal(d.dialog.isConnected, false);
});

test('[P2-2] 회원이 바뀌면 질문 중이어도 창을 닫고 예전 회원의 답을 보이지 않는다', async t => {
  let current = true;
  const d = await openDialog(t, () => current);
  const pending = ask(d);
  assert.equal(d.byok.closeByok({force: true}), true);
  current = false;
  d.answer({ok: true, route: 'byok', value: '예전 회원의 답', chargedMicros: 5});
  await pending;
  assert.equal(d.dialog.isConnected, false);
  assert.equal(d.output.textContent, '');
});

test('[P2-5] 유료 답은 실제 정산액과 상한 초과를, 전달만 되고 답이 없는 요청은 재전송 금지를 알린다', async t => {
  const d = await openDialog(t);
  let pending = ask(d);
  d.answer({ok: true, route: 'byok', value: '답', chargedMicros: 5100, meterOverrun: true, reason: 'meter_overrun_recorded'});
  await pending;
  assert.equal(d.output.textContent, '[내 API 키, 추정 $0.0051, 약속한 사용량 초과] 답');
  assert.match(d.warning.textContent, /사용을 멈췄습니다/);
  pending = ask(d);
  d.answer({ok: false, code: 'settlement_pending_after_send', settlementPending: true});
  await pending;
  assert.match(d.notice.textContent, /같은 질문을 다시 보내지 마시고/);
});

test('[P2-6] 보류 사유마다 「다시 시도」 대신 상황에 맞는 한국어 안내가 있다', async () => {
  const {byokErrorText} = await import('../renderer/solio-byok.mjs');
  const fallback = byokErrorText('no-such-code');
  const codes = ['awaiting_reset', 'settlement_pending', 'settlement_pending_after_send', 'release_pending',
    'budget_exceeded', 'daily_budget', 'monthly_budget', 'duplicate_request', 'provider_failure', 'provider_outcome_unknown',
    'meter_overrun', 'circuit_open', 'confirming_recovery', 'stale_observation', 'conflicting_observation',
    'subscription_transient', 'subscription_unknown', 'subscription_auth', 'clock_unavailable', 'interrupted_dispatch',
    'reservation_unavailable', 'reservation_period_changed', 'policy_changed', 'dispatch_in_progress',
    'consent_or_budget_missing', 'key_unavailable', 'invalid_request', 'byok_unavailable', 'SUBSCRIPTION_FAILED',
    'SUBSCRIPTION_TIMEOUT', 'SUBSCRIPTION_BILLING_UNVERIFIED', 'AUTH_CHANGED', 'LIMIT', 'NO_CLI'];
  const messages = new Map(codes.map(code => [code, byokErrorText(code)]));
  for (const [code, message] of messages) {
    assert.notEqual(message, fallback, code);
    assert.doesNotMatch(message, /[·—]/u, code);
  }
  assert.match(messages.get('settlement_pending'), /두 번/);
  assert.match(messages.get('awaiting_reset'), /한도/);
  assert.match(messages.get('budget_exceeded'), /한도에 도달/);
});
