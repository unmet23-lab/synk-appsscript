import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { handleServiceFeesEvent, renderServiceFeesPanel } from './service-fees-ui.mjs';

function* elements(node) {
  for (const child of node.childNodes ?? []) {
    if (child.tagName) yield child;
    yield* elements(child);
  }
}

const attr = (node, name) => node.attrs.find(item => item.name === name)?.value;

test('개인 계약을 입력하기 전에는 한국어와 영어 모두 수수료나 환불액을 미리 채우지 않는다', () => {
  for (const lang of ['ko', 'en']) {
    const draft = {};
    const html = renderServiceFeesPanel({ lang, serviceFees: draft });
    assert.match(html, /<details\b/);
    assert.doesNotMatch(html, /<details\b[^>]*\sopen\b/);
    assert.doesNotMatch(html, /<input\b[^>]*\bvalue=["']\d/);
    assert.match(html, /<form\b/);
    assert.match(html, lang === 'ko' ? /계약/ : /contract/i);
    assert.match(html, lang === 'ko' ? /환불/ : /refund/i);
    assert.doesNotMatch(html, /\btype=["'](?:password|file|email|tel)["']/);
    assert.deepEqual(draft, {});
  }
});

test('입력과 선택 칸에는 접근 가능한 이름이 있고 모든 id가 고유하다', () => {
  const nodes = [...elements(parseFragment(renderServiceFeesPanel()))];
  const english = [...elements(parseFragment(renderServiceFeesPanel({ lang: 'en' })))];
  const ids = nodes.map(node => attr(node, 'id')).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  const labels = nodes.filter(node => node.tagName === 'label');
  for (const field of nodes.filter(node => ['input', 'select'].includes(node.tagName))) {
    assert.ok(attr(field, 'id'), attr(field, 'name'));
    const sameField = english.find(node => attr(node, 'name') === attr(field, 'name'));
    assert.equal(attr(sameField, 'id'), attr(field, 'id'));
    const hasLabel = labels.some(label => (attr(label, 'for') && attr(label, 'for') === attr(field, 'id'))
      || [...elements(label)].includes(field));
    assert.ok(hasLabel || attr(field, 'aria-label') || attr(field, 'aria-labelledby'), attr(field, 'name'));
  }
});

// 실제 그려진 칸만 사용한다. 폼 외부의 브라우저/계정 상태를 시험에 들이지 않는다.
function calculator() {
  const serviceFees = {}, opts = { lang: 'ko', serviceFees };
  const fields = new Map(), result = {
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    focus() { this.focused = true; }
  };
  const details = { tagName: 'DETAILS', open: true, hasAttribute: key => key === 'data-fee-calculator' };
  const form = { tagName: 'FORM', classList: { contains: key => key === 'sx-fee-form' },
    querySelectorAll: () => [...fields.values()] };
  const panel = { contains: target => target === form,
    querySelector: selector => selector === '[data-fee-result]' ? result : details };
  const closest = selector => selector === '.sx-service-fees' ? panel : form;
  form.closest = details.closest = closest;
  for (const node of elements(parseFragment(renderServiceFeesPanel(opts)))) {
    if (!attr(node, 'data-fee-field')) continue;
    const name = attr(node, 'name');
    const attrs = new Map(node.attrs.map(a => [a.name, a.value]));
    fields.set(name, { closest, value: attr(node, 'value') || '',
      getAttribute: key => attrs.get(key) ?? null, setAttribute: (key, value) => attrs.set(key, value),
      removeAttribute: key => attrs.delete(key), focus() { this.focused = true; } });
  }
  const dispatch = (type, target) => {
    let prevented = false;
    assert.equal(handleServiceFeesEvent({ type, target, preventDefault() { prevented = true; } }, opts), true);
    if (type === 'submit') assert.equal(prevented, true);
  };
  const set = (name, value) => {
    const field = fields.get(name);
    assert.ok(field, name);
    field.value = value;
    dispatch('input', field);
  };
  return { set, fields, result, serviceFees, details, dispatch, submit() { dispatch('submit', form); },
    status() { return result['data-fee-status']; }, render(lang) { return renderServiceFeesPanel({ lang, serviceFees }); } };
}

const stages = ['contract', 'admission', 'enrollment'];
function contract() {
  const c = calculator();
  c.set('checkedAt', '2026-11-30');
  c.set('visaDecision', 'refused');
  for (const [index, stage] of stages.entries()) {
    c.set(stage + '.feeWon', ['100', '200', '300'][index]);
    c.set(stage + '.visaRefusalRate', ['0', '75', '100'][index]);
  }
  return c;
}

function ledger(c, paid, refunded) {
  for (const [index, stage] of stages.entries()) {
    c.set(stage + '.paidWon', paid[index]);
    c.set(stage + '.refundedWon', refunded[index]);
  }
}

function total(c, key) {
  const row = [...elements(parseFragment(c.result.innerHTML))].find(node => attr(node, 'data-total') === key);
  return row?.childNodes.find(node => node.tagName === 'dd')?.childNodes[0].value ?? null;
}

test('약정액·납부액·기지급 환불을 구분하고 거절일 때만 추가 환불액을 보여준다', () => {
  const c = contract();
  c.submit();
  assert.equal(c.status(), 'payments-unknown');
  assert.equal(total(c, 'fee'), '600원');
  assert.equal(total(c, 'paid'), null);
  assert.equal(total(c, 'refundDue'), null);
  ledger(c, ['100', '80', '100'], ['0', '13', '0']);
  c.submit();
  assert.equal(c.status(), 'calculated');
  assert.equal(total(c, 'paid'), '280원');
  assert.equal(total(c, 'refunded'), '13원');
  assert.equal(total(c, 'refundDue'), '147원');
  assert.match(c.render('en'), /KRW 147/);
  for (const decision of ['issued', 'pending']) {
    c.set('visaDecision', decision);
    assert.equal(c.result.hidden, true);
    assert.equal(c.result.innerHTML, '');
    c.submit();
    assert.equal(total(c, 'refundDue'), null);
  }
});

test('입력한 비율의 소수 두 자리를 보존하고 계약의 반올림 기준이 없으면 금액을 보류한다', () => {
  const c = contract();
  c.set('contract.visaRefusalRate', '49.99');
  ledger(c, ['1', '0', '0'], ['0', '0', '0']);
  c.submit();
  assert.equal(c.status(), 'rounding-unconfirmed');
  assert.equal(total(c, 'refundDue'), null);
  c.set('rounding', 'nearest');
  c.submit();
  assert.equal(total(c, 'refundDue'), '0원');
  c.set('contract.visaRefusalRate', '50.00');
  c.submit();
  assert.equal(total(c, 'refundDue'), '1원');
  c.set('contract.visaRefusalRate', '50.001');
  c.submit();
  assert.equal(c.status(), 'error');
});

test('취소 뒤 재납부한 돈은 취소액을 확인하고 계산한다', () => {
  const c = contract();
  ledger(c, ['0', '400', '0'], ['0', '250', '0']);
  c.submit();
  assert.equal(c.status(), 'payment-breakdown-unknown');
  assert.equal(total(c, 'refundDue'), null);
  c.set('admission.reversedWon', '200');
  c.submit();
  assert.equal(total(c, 'refundDue'), '100원');
  c.set('admission.reversedWon', '260');
  c.submit();
  assert.equal(c.status(), 'error');
  assert.equal(c.fields.get('contract.reversedWon').getAttribute('aria-invalid'), null);
  assert.equal(c.result.focused || c.fields.get('admission.reversedWon').focused, true);
});

test('확인일은 계약 엔진과 같은 실제 달력 날짜를 받는다', () => {
  const c = contract();
  for (const [date, status] of [['', 'error'], ['2025-02-29', 'error'], ['2024-02-29', 'payments-unknown']]) {
    c.set('checkedAt', date);
    c.submit();
    assert.equal(c.status(), status);
  }
});

test('빈 계약 칸과 불완전한 납부 내역은 오류를 표시하고 초안에서 개인정보를 제외한다', () => {
  const c = contract();
  c.set('admission.paidWon', '0');
  c.submit();
  assert.equal(c.status(), 'error');
  assert.equal(c.fields.get('contract.paidWon').getAttribute('aria-invalid'), 'true');
  assert.equal(total(c, 'refundDue'), null);
  c.set('admission.paidWon', '');
  c.set('contract.feeWon', 'user@example.test');
  c.submit();
  assert.equal(c.status(), 'error');
  assert.equal(c.fields.get('contract.feeWon').getAttribute('aria-invalid'), 'true');
  assert.doesNotMatch(JSON.stringify(c.serviceFees), /user@example/);
  assert.doesNotMatch(c.render('en'), /user@example/);
  c.set('contract.feeWon', '');
  c.submit();
  assert.equal(c.status(), 'error');
  assert.equal(total(c, 'fee'), null);
  c.details.open = false;
  c.dispatch('toggle', c.details);
  assert.doesNotMatch(c.render('ko'), /<details\b[^>]*\sopen\b/);
});

test('작성 중인 쉼표·원화 기호·소수점은 언어를 바꿔도 보존하고 완성된 숫자만 계산한다', () => {
  const c = contract();
  const renderedValue = (name, lang) => {
    const field = [...elements(parseFragment(c.render(lang)))].find(node => attr(node, 'name') === name);
    return attr(field, 'value');
  };
  for (const [name, text, status] of [
    ['contract.feeWon', '1,0', 'error'],
    ['contract.feeWon', '1,000,00', 'error'],
    ['contract.feeWon', '₩ ', 'error'],
    ['contract.feeWon', '100,000원', 'payments-unknown'],
    ['contract.feeWon', ' ₩ 100,000 원 ', 'payments-unknown'],
    ['contract.visaRefusalRate', '.', 'error'],
    ['contract.visaRefusalRate', '12.', 'error'],
    ['contract.visaRefusalRate', ' 12.34 % ', 'payments-unknown'],
    ['contract.visaRefusalRate', '12.345%', 'error'],
    ['contract.visaRefusalRate', '101%', 'error']
  ]) {
    c.set(name, text);
    assert.equal(renderedValue(name, 'en'), text);
    c.submit();
    assert.equal(c.status(), status, name + '=' + text);
    assert.equal(renderedValue(name, 'ko'), text);
    assert.match(c.render('en'), new RegExp('data-fee-status="' + status + '"'));
    if (status === 'payments-unknown') assert.equal(total(c, 'fee'), '100,500원');
  }
  c.set('contract.visaRefusalRate', '12.34%');
  ledger(c, ['₩ 100,000', '0', '0'], ['500 원', '0', '0']);
  c.submit();
  assert.equal(total(c, 'refundDue'), '11,840원');
});

test('허용 글자 밖의 내용이나 지나치게 긴 금액·비율은 일부만 잘라서 저장하거나 계산하지 않는다', () => {
  for (const [name, value] of [
    ['contract.feeWon', '이름 100,000원'], ['admission.paidWon', 'a@b.test'],
    ['enrollment.reversedWon', '12-34'],
    ['contract.visaRefusalRate', '여권 12.34%'],
    ['contract.feeWon', '1' + ' '.repeat(40)], ['contract.visaRefusalRate', '2' + ' '.repeat(20)]
  ]) {
    const c = contract();
    c.set(name, value);
    c.submit();
    assert.equal(c.status(), 'error', name);
    assert.ok(!JSON.stringify(c.serviceFees).includes(value));
    const field = [...elements(parseFragment(c.render('en')))].find(node => attr(node, 'name') === name);
    assert.equal(attr(field, 'value'), '');
  }
});
