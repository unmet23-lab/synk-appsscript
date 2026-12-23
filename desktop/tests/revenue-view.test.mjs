import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  mountRevenue,
  validateRevenueEntry,
  formatDecimalMoney,
  isValidRevenueCode,
  isValidIsoDate,
  ENTRY_TYPES,
  CURRENCIES,
  PAGE_SIZE,
  AUTO_POLL_MS,
} from '../renderer/revenue-view.mjs';
import { createBusiness } from '../renderer/revenue-business.mjs';
import { mountBillingAssistant } from '../renderer/billing-assistant-view.mjs';

class FakeElement extends EventTarget {
  constructor(tag, doc) {
    super();
    this.tag = String(tag).toLowerCase();
    this.tagName = String(tag).toUpperCase();
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.parentElement = null;
    this.attributes = new Map();
    this.children = [];
    this._text = '';
    this.className = '';
    this.id = '';
    this.name = '';
    this.type = '';
    this._value = '';
    this._hasExplicitValue = false;
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    // 마디를 견주다 깨질 때 화면 전체가 글로 풀려 node 하나가 수십 GB를 잡지 않게, 마디끼리 잇는 칸은 열거되지 않게 둔다(docs/현장노트/시험_화면확인.md)
    for (const name of ['ownerDocument', 'parentElement', 'children']) Object.defineProperty(this, name, { value: this[name], writable: true, enumerable: false, configurable: true });
  }

  get value() {
    if (this.tag === 'select' && !this._hasExplicitValue) {
      const firstOpt = this.children.find(c => c.tag === 'option');
      return firstOpt ? firstOpt.value : '';
    }
    return this._value;
  }

  set value(v) {
    this._hasExplicitValue = true;
    this._value = String(v ?? '');
  }

  setAttribute(name, val) {
    const str = String(val);
    this.attributes.set(name, str);
    if (name === 'id') this.id = str;
    if (name === 'class') this.className = str;
    if (name === 'open') this.open = true;
  }

  getAttribute(name) {
    if (name === 'id' && this.id && !this.attributes.has('id')) return this.id;
    if (name === 'class' && this.className && !this.attributes.has('class')) return this.className;
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'open') this.open = false;
  }

  set textContent(val) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this._text = String(val ?? '');
  }

  get textContent() {
    const parts = [];
    if (this._text) parts.push(this._text);
    for (const child of this.children) {
      const t = child.textContent;
      if (t) parts.push(t);
    }
    return parts.join(' ');
  }

  append(...nodes) {
    for (const node of nodes) {
      if (!node) continue;
      if (node.parentElement) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx >= 0) node.parentElement.children.splice(idx, 1);
      }
      node.parentElement = this;
      this.children.push(node);
    }
  }

  appendChild(node) {
    this.append(node);
    return node;
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }

  get firstChild() {
    return this.children[0] ?? null;
  }

  contains(target) {
    let cur = target;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  showModal() {
    this.open = true;
    this.setAttribute('open', '');
  }

  close() {
    this.open = false;
    this.removeAttribute('open');
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  find(pred) {
    if (pred(this)) return this;
    for (const child of this.children) {
      const hit = child.find(pred);
      if (hit) return hit;
    }
    return null;
  }

  findAll(pred, acc = []) {
    if (pred(this)) acc.push(this);
    for (const child of this.children) child.findAll(pred, acc);
    return acc;
  }

  button(label) {
    return this.find(n => n.tag === 'button' && n.textContent.includes(label));
  }

  byAttr(name, value = undefined) {
    return this.find(n => (value === undefined ? n.hasAttribute(name) : n.getAttribute(name) === value));
  }

  inputByName(name) {
    return this.find(n => (n.tag === 'input' || n.tag === 'select') && n.name === name);
  }
}

function createFakeEnv(isoNow = '2026-12-14T09:30:00.000Z') {
  const doc = new EventTarget();
  const win = new EventTarget();
  doc.defaultView = win;
  doc.hidden = false;
  doc.activeElement = null;
  doc.createElement = tag => new FakeElement(tag, doc);

  let nowMs = new Date(isoNow).getTime();
  win.Date = class extends Date {
    constructor(...args) {
      if (args.length === 0) super(nowMs);
      else super(...args);
    }
  };

  let timerSeq = 0;
  const timers = new Map();
  win.setTimeout = (fn, delay) => {
    const id = ++timerSeq;
    timers.set(id, { id, fn, delay });
    return id;
  };
  win.clearTimeout = id => {
    timers.delete(id);
  };

  return {
    doc,
    win,
    timers,
    createHost: () => doc.createElement('section'),
    advance(ms) { nowMs += ms; },
    runNextTimer() {
      const first = timers.values().next().value;
      if (!first) return null;
      timers.delete(first.id);
      first.fn();
      return first;
    },
    setVisible(visible) {
      doc.hidden = !visible;
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

function pending() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function makeSnapshot(overrides = {}) {
  return {
    ok: true,
    month: '2026-12',
    today: '2026-12-14',
    auto: false,
    leadDays: 7,
    lastCheck: '2026-12-14T00:15:00.000Z',
    totals: [
      {
        currency: 'KRW',
        contract: '5000000',
        sales: '3200000',
        received: '2500000',
        refunds: '200000',
        returned: '100000',
        credit: '150000',
        fees: '30000',
        expenses: '400000',
        net: '2170000',
        outstanding: '850000',
        overdue: '350000',
        balance: '2770000',
      },
      {
        currency: 'USD',
        contract: '2000.00',
        sales: '1450.50',
        received: '1000.25',
        refunds: '50.00',
        returned: '25.00',
        credit: '49.50',
        fees: '15.25',
        expenses: '200.00',
        net: '910.00',
        outstanding: '450.25',
        overdue: '0.00',
        balance: '1235.25',
      },
    ],
    departments: [
      {
        dept: '교육사업',
        currency: 'KRW',
        contract: '5000000',
        sales: '3200000',
        received: '2500000',
        refunds: '200000',
        returned: '100000',
        credit: '150000',
        fees: '30000',
        expenses: '400000',
        net: '2170000',
        outstanding: '850000',
        overdue: '350000',
        balance: '2770000',
      },
    ],
    issues: [],
    entries: [
      {
        id: 'TX-101',
        ref: 'INV-2026-01',
        type: '매출',
        date: '2026-12-10',
        dept: '교육사업',
        currency: 'KRW',
        amount: '3550000',
        fee: '',
        due: '2026-12-12',
      },
      {
        id: 'TX-102',
        ref: 'INV-2026-01',
        type: '입금',
        date: '2026-12-11',
        dept: '교육사업',
        currency: 'KRW',
        amount: '2500000',
        fee: '30000',
        due: '',
      },
    ],
    totalEntries: 2,
    offset: 0,
    ...overrides,
  };
}

test('입력 검증과 십진 통화 조판이 명세 규칙과 7종 거래 유형을 정확히 따른다', () => {
  assert.deepEqual(ENTRY_TYPES, ['계약', '매출', '입금', '환불', '반환', '감액', '비용']);
  assert.deepEqual(CURRENCIES, ['KRW', 'USD', 'EUR', 'JPY']);
  assert.equal(PAGE_SIZE, 50);

  assert.equal(formatDecimalMoney('3200000', 'KRW'), '₩3,200,000');
  assert.equal(formatDecimalMoney('1450.50', 'USD'), 'US$1,450.50');
  assert.equal(formatDecimalMoney('-250.75', 'EUR'), '-€250.75');
  assert.equal(formatDecimalMoney('9800', 'JPY'), 'JP¥9,800');

  assert.equal(isValidRevenueCode('가나다_01.A-2'), true);
  assert.equal(isValidRevenueCode('_badStart'), false);
  assert.equal(isValidRevenueCode('-badStart'), false);
  assert.equal(isValidRevenueCode('a'.repeat(64)), true);
  assert.equal(isValidRevenueCode('a'.repeat(65)), false);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-12-14'), true);

  // 매출은 수금 기한 필수, 수수료는 무시
  const missingDue = validateRevenueEntry({
    id: 'TX-1', ref: 'REF-1', type: '매출', date: '2026-12-14', dept: '', currency: 'KRW', amount: '1000', fee: '50', due: '',
  }, '2026-12-14');
  assert.equal(missingDue.ok, false);
  assert.equal(missingDue.field, 'due');

  // 미래 거래일 거절
  const futureDate = validateRevenueEntry({
    id: 'TX-1', ref: 'REF-1', type: '비용', date: '2026-12-15', dept: '일반', currency: 'KRW', amount: '1000', fee: '', due: '',
  }, '2026-12-14');
  assert.equal(futureDate.ok, false);
  assert.equal(futureDate.field, 'date');

  // 0 이하 금액 거절
  const zeroAmount = validateRevenueEntry({
    id: 'TX-1', ref: 'REF-1', type: '입금', date: '2026-12-14', dept: '일반', currency: 'USD', amount: '0.00', fee: '', due: '',
  }, '2026-12-14');
  assert.equal(zeroAmount.ok, false);
  assert.equal(zeroAmount.field, 'amount');

  // 반환과 감액은 부서 기본값 '일반' 적용 및 fee/due 빈 문자열 정규화
  const returnedOk = validateRevenueEntry({
    id: '반환_01', ref: '청구-01', type: '반환', date: '2026-12-14', dept: '   ', currency: 'KRW', amount: '100,000', fee: '999', due: '2026-12-20',
  }, '2026-12-14');
  assert.equal(returnedOk.ok, true);
  assert.deepEqual(returnedOk.entry, {
    id: '반환_01',
    ref: '청구-01',
    type: '반환',
    date: '2026-12-14',
    dept: '일반',
    currency: 'KRW',
    amount: '100000',
    fee: '',
    due: '',
  });
});

test('결제 비서 방에는 결제 비서만 선다. 매출 관리는 따로 뜨는 창이고 열기 전에는 읽지 않으며, 창을 준 곳이 없으면 열리지 않는다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const calls = [];
  const api = {
    snapshot: async () => ({
      ok: true,
      totals: [],
      alerts: [],
      subscriptions: [{ service: 'Notion', status: 'active', currency: 'KRW', amountMinor: 12000, cycle: 'monthly' }],
    }),
    revenue: async (action, owner, input) => {
      calls.push({ action, owner, input });
      return makeSnapshot({ month: input.month, offset: input.offset });
    },
  };
  const billing = mountBillingAssistant(host, api);
  await billing.show('owner-2');
  assert.equal(host.firstChild.textContent, '결제 비서');
  assert.match(host.textContent, /Notion/);
  assert.doesNotMatch(host.textContent, /매출 관리/);
  billing.dispose();

  const home = env.createHost();
  const view = mountRevenue(home, api);
  await view.show('owner-2');
  assert.equal(calls.length, 0, '창을 열기 전에는 불필요한 매출 조회를 하지 않는다');
  await view.open();
  assert.deepEqual(calls.map(c => [c.action, c.owner]), [['snapshot', 'owner-2']]);
  view.dispose();

  const none = mountRevenue(env.createHost(), { snapshot: api.snapshot });
  await none.show('owner-2');
  await none.open();
  assert.deepEqual([none.isOpen(), calls.length], [false, 1]);
  none.dispose();
});

test('월 선택, 50건 페이지 이동, 반환·감액 포함 합계와 PC 저장 안내가 정확히 표시된다', async () => {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost();
  const calls = [];
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      calls.push({ action, owner, input });
      return makeSnapshot({
        month: input.month,
        offset: input.offset,
        totalEntries: 120,
      });
    },
  });

  await view.show('member-a');
  void view.open();
  await tick();

  assert.equal(view.isOpen(), true);
  assert.deepEqual(calls[0], { action: 'snapshot', owner: 'member-a', input: { month: '2026-12', offset: 0 } });

  const text = host.textContent;
  for (const expected of [
    '₩3,200,000',
    '₩2,170,000',
    '₩100,000', // returned(반환)
    '₩150,000', // credit(감액)
    '₩2,770,000', // balance(참고 차액)
    'US$1,450.50',
    'US$25.00',
    'US$49.50',
    '교육사업',
    '매출양식.csv',
    '이 PC의 같은 사용자 계정',
    '이 PC의 내 자료 지우기',
    '매출 전용 폴더에 넣은 CSV 원본, 내보낸 파일도 함께 지워집니다',
    '총 120건 중 1~2건',
  ]) {
    assert.ok(text.includes(expected), `누락된 화면 표시: ${expected}`);
  }

  // 다음 50건 페이지 이동 -> offset: 50
  const nextPageBtn = host.button('다음 50건');
  assert.equal(nextPageBtn.disabled, false);
  nextPageBtn.dispatchEvent(new Event('click'));
  await tick();
  assert.deepEqual(calls.at(-1), { action: 'snapshot', owner: 'member-a', input: { month: '2026-12', offset: 50 } });

  // 월 변경 시 offset이 0으로 초기화됨
  const monthInput = host.byAttr('aria-label', '조회할 연월');
  monthInput.value = '2026-11';
  monthInput.dispatchEvent(new Event('change'));
  await tick();
  assert.deepEqual(calls.at(-1), { action: 'snapshot', owner: 'member-a', input: { month: '2026-11', offset: 0 } });

  view.dispose();
});

test('기한 알림은 그대로 두고 파일 오류는 잠정 표시하며 내보내기가 거절된 뒤에도 최신 자료를 보여준다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const responses = {
    snapshot: makeSnapshot({
      issues: [{ kind: 'overdue', currency:'KRW', ref: 'INV-99', message: '입금기한이 10일 지났습니다.' },
        {kind:'due', currency:'KRW', ref:'INV-101', message:'2일 뒤 입금 예정 200000 KRW'}],
    }),
    scan: makeSnapshot({
      issues: [],
      scan: { added: 2, skipped: 1, errors: ['2026-12_오류.csv 4행: 금액이 올바르지 않습니다.'] },
    }),
    folder: makeSnapshot(),
    export: {
      ok: false,
      code: 'INVALID',
      message: '오류 파일이 남아 있어 CSV를 내보낼 수 없습니다. 오류 파일을 먼저 정리해 주세요.',
    },
  };

  const calls = [];
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      calls.push({ action, owner, input });
      return responses[action];
    },
  });

  await view.show('member-a');
  await view.open();

  const provisionalBanner = host.byAttr('data-rev-provisional');
  assert.equal(provisionalBanner.hidden, true);
  assert.doesNotMatch(host.textContent, /2026-12 잠정 집계/);
  assert.match(host.textContent, /입금기한이 10일 지났습니다/);
  assert.match(host.textContent, /2일 뒤 입금 예정 ₩200,000/);

  // issues가 비어 있어도 scan.errors가 있으면 여전히 잠정 집계임을 알리고 파일 오류를 노출
  host.button('지금 점검').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(provisionalBanner.hidden, false, 'scan.errors가 있으면 잠정 집계 배너가 보여야 한다');
  assert.match(host.textContent, /2026-12_오류\.csv 4행/);

  // 입력 폴더 열기
  host.button('입력 폴더 열기').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(calls.at(-1).action, 'folder');
  assert.match(host.textContent, /매출양식\.csv\(UTF-8\)/);

  responses.snapshot = makeSnapshot({
    scan: {added: 1, skipped: 2, errors: ['새오류.csv 8행 금액 오류']},
  });
  // 내보내는 동안 가져온 다른 정상 파일과 오류 상태는 새로 읽는다.
  host.button('월별 CSV 내보내기').dispatchEvent(new Event('click'));
  await tick();
  const errorBanner = host.byAttr('data-rev-error');
  assert.equal(errorBanner.hidden, false);
  assert.match(errorBanner.textContent, /오류 파일이 남아 있어 CSV를 내보낼 수 없습니다/);
  assert.match(host.textContent, /새오류\.csv 8행/);

  view.dispose();
});

test('거래 추가 시 실패 후 재시도해도 거래번호(id)가 바뀌지 않고, 성공 후에만 새 번호로 바뀐다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const addPayloads = [];
  let addAttempt = 0;

  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      if (action === 'snapshot') return makeSnapshot();
      if (action === 'add') {
        addAttempt += 1;
        addPayloads.push(input.entry);
        if (addAttempt === 1) {
          return { ok: false, code: 'REVENUE_BUSY', message: '일시적으로 저장하지 못했습니다. 다시 눌러 주세요.' };
        }
        return makeSnapshot({
          entries: [input.entry, ...makeSnapshot().entries],
          totalEntries: 3,
        });
      }
      return makeSnapshot();
    },
  });

  await view.show('member-a');
  await view.open();

  const idInput = host.inputByName('id');
  const initialId = idInput.value;
  assert.ok(isValidRevenueCode(initialId), '초기 자동 생성 거래번호가 규칙을 만족해야 한다');

  // 1) 필수 항목(관리번호 ref) 누락으로 프론트 검증 실패 시에도 id 불변
  host.button('거래 저장').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(addPayloads.length, 0);
  assert.equal(idInput.value, initialId);
  assert.equal(host.byAttr('data-rev-form-error').hidden, false);

  // 2) 감액 거래 입력 후 본체 일시 실패 시에도 id 불변
  const typeSelect = host.inputByName('type');
  typeSelect.value = '감액';
  typeSelect.dispatchEvent(new Event('change'));
  host.inputByName('ref').value = '청구-2026-77';
  host.inputByName('date').value = '2026-12-14';
  host.inputByName('dept').value = '솔루션팀';
  host.inputByName('currency').value = 'USD';
  host.inputByName('amount').value = '120.50';

  host.button('거래 저장').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(addPayloads.length, 1);
  assert.equal(addPayloads[0].id, initialId);
  assert.equal(idInput.value, initialId, '저장 실패 후에도 같은 거래번호가 유지되어야 한다');
  assert.match(host.byAttr('data-rev-error').textContent, /일시적으로 저장하지 못했습니다/);

  // 3) 재시도 클릭 시 첫 시도와 정확히 동일한 거래번호(id)로 재전송되고, 성공 직후 새 번호로 갱신됨
  host.button('거래 저장').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(addPayloads.length, 2);
  assert.equal(addPayloads[1].id, initialId, '재시도 시 거래번호가 바뀌면 안 된다');
  assert.equal(addPayloads[1].type, '감액');
  assert.equal(addPayloads[1].due, '');
  assert.equal(addPayloads[1].fee, '');
  assert.notEqual(idInput.value, initialId, '저장 성공 후에는 다음 거래를 위해 새 고유번호가 채워진다');

  view.dispose();
});

test('행 취소(void)는 반드시 사용자 확인을 거친 뒤에만 실행된다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const voidCalls = [], closed = [];

  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      if (action === 'void') {
        voidCalls.push(input);
        return makeSnapshot({
          entries: makeSnapshot().entries.filter(e => e.id !== input.id),
          totalEntries: 1,
        });
      }
      return makeSnapshot();
    },
  }, { onClose: from => closed.push(from) });

  await view.show('member-a');
  const opener = env.createHost();
  opener.focus();
  await view.open();

  // 첫 클릭은 확인 안내만 열고 본체 void를 부르지 않는다
  host.button('행 취소').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(voidCalls.length, 0);
  assert.match(host.textContent, /취소 기록은 보존되며 이 거래번호는 다시 사용할 수 없습니다/);

  // '유지'를 누르면 취소하지 않고 닫힌다
  host.button('유지').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(voidCalls.length, 0);
  assert.equal(host.button('취소 확정'), null);

  // 다시 '행 취소' 후 Escape 키를 누르면 패널은 열린 채로 확인 줄만 먼저 닫히고, 한 번 더 누르면 패널이 닫히며 창을 연 단추로 초점이 돌아간다
  const dialog = host.byAttr('data-revenue-panel');
  host.button('행 취소').dispatchEvent(new Event('click'));
  assert.ok(host.button('취소 확정'));
  dialog.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(host.button('취소 확정'), null);
  assert.equal(view.isOpen(), true);

  // 다시 '행 취소' 후 '취소 확정'을 눌러야 void가 호출된다
  host.button('행 취소').dispatchEvent(new Event('click'));
  await tick();
  host.button('취소 확정').dispatchEvent(new Event('click'));
  await tick();

  assert.equal(voidCalls.length, 1);
  assert.deepEqual(voidCalls[0], { month: '2026-12', offset: 0, id: 'TX-101' });

  dialog.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(view.isOpen(), false);
  assert.ok(env.doc.activeElement === opener);
  assert.ok(closed.length === 1 && closed[0] === opener, '닫힌 것을 연 단추와 함께 한 번 알린다');

  view.dispose();
});

test('폴더 자동 점검(settings) 활성화 시 주기적으로 최신 결과를 확인하되 작성 중인 입력은 그대로 유지한다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const calls = [];
  let pollSeq = 0;

  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      calls.push({ action, owner, input });
      if (action === 'settings') {
        return makeSnapshot({ auto: input.auto, leadDays: input.leadDays });
      }
      pollSeq += 1;
      return makeSnapshot({
        auto: calls.some(c => c.action === 'settings' && c.input.auto),
        leadDays: 14,
        lastCheck: `2026-12-14T01:0${pollSeq}:00.000Z`,
      });
    },
  });

  await view.show('member-a');
  await view.open();
  const readsBefore = calls.length;
  env.runNextTimer();
  await tick();
  assert.equal(calls.length, readsBefore, '자동 점검을 꺼 두면 같은 날에는 장부를 다시 읽지 않는다');
  assert.equal(env.timers.size, 1, '날짜가 바뀌었는지만 확인한다');

  // 잘못된 leadDays(0~30 밖) 거절 확인
  const leadInput = host.find(n => n.tag === 'input' && n.type === 'number');
  leadInput.value = '45';
  host.button('알림 일수 저장').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(calls.filter(c => c.action === 'settings').length, 0);
  assert.match(host.byAttr('data-rev-error').textContent, /0일에서 30일/);

  // 유효한 leadDays = 14와 함께 폴더 자동 점검 켜기
  leadInput.value = '14';
  host.button('폴더 자동 점검 켜기').dispatchEvent(new Event('click'));
  await tick();

  const settingCall = calls.find(c => c.action === 'settings');
  assert.deepEqual(settingCall.input, { month: '2026-12', offset: 0, auto: true, leadDays: 14 });
  assert.equal(env.timers.size, 1);
  assert.equal([...env.timers.values()][0].delay, AUTO_POLL_MS);

  // 사용자가 새 거래 폼을 작성 중인 상태 만들기
  host.inputByName('id').value = '내가적은번호-01';
  host.inputByName('ref').value = '작성중-관리번호';
  host.inputByName('amount').value = '777000';
  host.inputByName('dept').value = '신규사업';

  // 주기적 타이머 발화 -> 최신 snapshot 갱신 후에도 작성 중인 폼 입력값 완벽 유지
  env.runNextTimer();
  await tick();
  assert.equal(calls.at(-1).action, 'snapshot');
  assert.equal(host.inputByName('id').value, '내가적은번호-01');
  assert.equal(host.inputByName('ref').value, '작성중-관리번호');
  assert.equal(host.inputByName('amount').value, '777000');
  assert.equal(host.inputByName('dept').value, '신규사업');

  // 창이 숨겨지면 타이머 정리
  env.setVisible(false);
  assert.equal(env.timers.size, 0);

  view.dispose();
});

test('계정 전환, 로그아웃, AUTH_CHANGED·SIGN_IN_REQUIRED 시 화면·입력·타이머·늦은 이전 계정 응답을 모두 폐기한다', async () => {
  const env = createFakeEnv();
  const host = env.createHost();
  const pendingReads = [], said = [];

  const view = mountRevenue(host, {
    revenue: (action, owner, input) => {
      if (action === 'snapshot' && owner === 'alice') {
        const p = pending();
        pendingReads.push(p);
        return p.promise;
      }
      if (action === 'scan' && owner === 'bob') {
        return Promise.resolve({ ok: false, code: 'AUTH_CHANGED' });
      }
      return Promise.resolve(makeSnapshot({
        auto: true,
        departments: [{ ...makeSnapshot().departments[0], dept: `부서-${owner}` }],
      }));
    },
  }, { onNotice: text => said.push(text) });

  await view.show('alice');
  const openAlice = view.open();
  host.inputByName('ref').value = 'ALICE-SECRET-REF';
  host.inputByName('amount').value = '999999';

  // alice 응답이 오기 전에 bob으로 계정 전환
  await view.show('bob');
  assert.equal(view.isOpen(), false, '계정이 바뀌면 열려 있던 패널을 즉시 닫아야 한다');
  assert.equal(host.inputByName('ref').value, '', '이전 계정의 작성 중 입력값을 비워야 한다');
  assert.equal(host.inputByName('amount').value, '');

  // 뒤늦게 도착한 alice의 응답이 bob 화면에 절대 섞이지 않아야 한다
  pendingReads[0].resolve(makeSnapshot({
    auto: true,
    departments: [{ ...makeSnapshot().departments[0], dept: 'ALICE-ONLY-DEPT' }],
  }));
  await openAlice;
  await tick();
  assert.doesNotMatch(host.textContent, /ALICE-ONLY-DEPT|ALICE-SECRET-REF/);
  assert.equal(env.timers.size, 0);

  // bob이 패널을 열고 auto 타이머가 돌던 중 AUTH_CHANGED가 발생하면 패널·데이터·입력·타이머 모두 즉시 제거
  await view.open();
  assert.match(host.textContent, /부서-bob/);
  assert.equal(env.timers.size, 1);
  host.inputByName('ref').value = 'BOB-DRAFT';

  host.button('지금 점검').dispatchEvent(new Event('click'));
  await tick();

  assert.equal(view.isOpen(), false);
  assert.equal(env.timers.size, 0);
  assert.equal(host.inputByName('ref').value, '');
  assert.doesNotMatch(host.textContent, /부서-bob/);
  assert.deepEqual(said, ['계정 상태가 변경되었습니다. 계정을 다시 확인해 주세요.']);

  await view.show(null);
  assert.equal(host.children.length, 0);
  view.dispose();
});

test('안전한 DOM 사용(innerHTML 미사용) 및 패널 범위 스타일 격리를 지킨다', () => {
  const revViewSrc = fs.readFileSync(new URL('../renderer/revenue-view.mjs', import.meta.url), 'utf8');
  const revCssSrc = fs.readFileSync(new URL('../renderer/revenue.css', import.meta.url), 'utf8');
  const orbCssSrc = fs.readFileSync(new URL('../renderer/orb-face.css', import.meta.url), 'utf8');

  assert.doesNotMatch(revViewSrc, /innerHTML|outerHTML|insertAdjacentHTML/, 'XSS 방지를 위해 innerHTML 계열을 쓰지 않는다');
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(orbCssSrc, /@import.*revenue\.css/, '묶음 빌드는 CSS 내부 @import를 지원하지 않는다');
  assert.ok(html.includes('<link rel="stylesheet" href="./revenue.css">'), '앱 진입점에 revenue.css가 연결되어야 한다');
  assert.match(revCssSrc, /\[data-revenue-panel\]/);
  assert.match(revCssSrc, /tabular-nums/);
});

test('월 조회 실패와 빈 월 입력 뒤에는 화면과 내보낼 월이 어긋나지 않는다', async () => {
  const env=createFakeEnv(), host=env.createHost(), requests=[];
  const view=mountRevenue(host,{revenue:async(action,owner,input)=>{
    requests.push({action,input});
    return input.month==='2026-11'?{ok:false,code:'BUSY'}:makeSnapshot({month:input.month});
  }});
  await view.show('one');
  await view.open();
  const month=host.byAttr('aria-label','조회할 연월');
  for(const value of ['2026-11','']){
    month.value=value;
    month.dispatchEvent(new Event('change'));
    await tick();
    const start=requests.length;
    host.button('월별 CSV 내보내기').dispatchEvent(new Event('click'));
    await tick();
    for(const {action,input} of requests.slice(start)){
      if(action==='export'){
        assert.equal(input.month,'2026-12');
        assert.equal(month.value,input.month);
      }
    }
  }
  view.dispose();
});
test('닫기와 재열기 사이에 입력 초안은 지우고 전액 입금된 매출의 날짜만으로 연체라 하지 않는다',async()=>{
  const env=createFakeEnv(),host=env.createHost();
  const entry={type:'매출',date:'2026-12-01',id:'I01',ref:'book',dept:'책',amount:'12.99',currency:'USD',due:'2026-12-02',fee:''};
  const view=mountRevenue(host,{revenue:async()=>makeSnapshot({issues:[],entries:[entry,{...entry,type:'입금',id:'P01',due:''}]})});
  await view.show('one');
  await view.open();
  assert.doesNotMatch(host.textContent,/기한 지남/);
  host.inputByName('ref').value='new-order';
  host.inputByName('amount').value='100';
  view.close();
  await view.open();
  assert.equal(host.inputByName('ref').value,'');
  assert.equal(host.inputByName('amount').value,'');
  view.dispose();
});
test('자동 폴더 점검을 꺼 두어도 날짜가 바뀌면 기준일과 연체를 다시 읽는다',async()=>{
  const env=createFakeEnv(),host=env.createHost();
  let count=0;
  const view=mountRevenue(host,{revenue:async()=>makeSnapshot({auto:false,today:++count===1?'2026-12-14':'2026-12-15'})});
  await view.show('one');await view.open();
  env.advance(86400000);
  env.win.dispatchEvent(new Event('focus'));await tick();
  assert.ok(count>=2);
  assert.match(host.textContent,/2026-12-15/);
  view.dispose();
});

test('미수 계산을 보류한 통화만 잠정 표시하고 본체의 경고를 한글로 보여 준다', async () => {
  const env=createFakeEnv(), host=env.createHost(), snapshot=makeSnapshot();
  snapshot.totals[0].provisional=true;
  snapshot.totals[0].held=1;
  snapshot.issues=[
    {kind:'refund',currency:'KRW',ref:'KR1',message:'환불 초과'},
    {kind:'reopened',currency:'KRW',ref:'KR2',message:'반환 금액 확인'},
  ];
  const view=mountRevenue(host,{revenue:async()=>snapshot});
  await view.show('one');
  await view.open();
  assert.equal(host.byAttr('data-rev-provisional').hidden,false);
  const boxes=host.findAll(n=>n.tag==='article');
  assert.match(boxes.find(n=>n.textContent.includes('KRW')).textContent,/잠정 집계/);
  assert.doesNotMatch(boxes.find(n=>n.textContent.includes('USD')).textContent,/잠정 집계/);
  assert.doesNotMatch(host.textContent,/refund|reopened/);
  view.dispose();
});

test('지난달의 다른 통화 선금은 경고만 남기고 이번 달의 원화 금액을 잠정으로 바꾸지 않는다', async () => {
  const env=createFakeEnv(), host=env.createHost(), snapshot=makeSnapshot();
  snapshot.totals=snapshot.totals.filter(row=>row.currency==='KRW');
  snapshot.issues=[{kind:'unmatched',currency:'USD',ref:'OLD',message:'연결된 매출이 없는 입금입니다.'}];
  const view=mountRevenue(host,{revenue:async()=>snapshot});
  await view.show('one');
  await view.open();
  assert.match(host.textContent,/연결된 매출이 없는 입금/);
  assert.equal(host.byAttr('data-rev-provisional').hidden,true);
  assert.doesNotMatch(host.textContent,/2026-12 잠정 집계/);
  assert.match(host.textContent,/회원 전체 「모두 지우기」/);
  assert.match(host.textContent,/회사 칸을 개별로 지워도 매출 기록과 전용 폴더 파일은 유지/);
  view.dispose();
});

test('로그인이 바뀌어 창이 스스로 닫히면 그 까닭을 밖에 한 번 말하고, 닫혀 있을 때는 말하지 않는다', async () => {
  const env=createFakeEnv(), host=env.createHost(), said=[];
  const view=mountRevenue(host,{revenue:async()=>({ok:false,code:'SIGN_IN_REQUIRED'})},{onNotice:text=>said.push(text)});
  await view.show('one');
  view.clearForAuthChange('AUTH_CHANGED');
  assert.deepEqual(said,[]);
  await view.open();
  assert.deepEqual([view.isOpen(),said],[false,['로그인이 필요합니다. 로그인한 뒤 다시 시도해 주세요.']]);
  view.dispose();
});

test('월별 남은 금액과 중복 대조, 오류와 회원 전환 때 기존 금액을 비운다', async () => {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost();
  const key = 'a'.repeat(64);
  let choice = '보류';
  const calls = [];
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      calls.push({ action, owner, input });
      if (action === 'resolve') choice = input.choice;
      const held = choice === '보류';
      const checks = [{key, amount:'7250',kind:'결제',date:'2026-12-05',choice,reason:'수수료와 금액이 같습니다.'}];
      const row = {currency:'KRW', sales:'0',net:'0',fees:'0',manual:'7250',
        paid:held ? null : '7250',refunds:held ? null : '0',spend:held ? null : '14500',
        cashLeft:held ? null : '-14500',salesLeft:held ? null : '-14500',
        hasSales:false,provisional:true,checks,conflicts:held ? 1 : 0,example:held ? '7250' : null,count:held ? 0 : 1};
      const flow = input.month === '2026-12' ? {month:input.month,source:'ready',rows:[row]} :
        {month:input.month,source:'error',rows:[]};
      return makeSnapshot({month:input.month,flow,totals:[],entries:[],issues:[],departments:[],totalEntries:0});
    },
  });
  await view.show('member-a');
  void view.open();
  await tick();
  assert.match(host.textContent,/₩7,250/);
  assert.doesNotMatch(host.textContent,/14,500/);
  assert.ok(!host.textContent.includes(key));
  host.button('별개로 반영').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(calls.at(-1).action,'resolve');
  assert.equal(calls.at(-1).input.key,key);
  assert.equal(calls.at(-1).input.choice,'반영');
  assert.match(host.textContent,/-₩14,500/);
  const month = host.byAttr('aria-label', '조회할 연월');
  month.value='2026-11';
  month.dispatchEvent(new Event('change'));
  await tick();
  assert.doesNotMatch(host.textContent,/14,500|7,250/);
  assert.match(host.textContent,/결제 비서/);
  month.value='2026-12';
  month.dispatchEvent(new Event('change'));
  await tick();
  assert.match(host.textContent,/-₩14,500/);
  await view.show(null);
  assert.doesNotMatch(host.textContent,/14,500|7,250/);
  view.dispose();
});

test('결제 비서 미등록과 조회 실패, 매출 없이 입금만 받은 달을 구분한다', async () => {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost();
  let missing = true;
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      const row = {currency:'KRW', sales:'0',net:'488000',fees:'12000',manual:'0',
        paid:'0',refunds:'0',spend:'0',cashLeft:'488000',salesLeft:'-12000',
        hasSales:false,provisional:true,checks:[],conflicts:0,example:null,count:0};
      const flow = missing ? {month:input.month,source:'missing',rows:[row]} :
        {month:input.month,source:'error',reason:'지출 원장이 사용 중입니다.',rows:[]};
      return makeSnapshot({month:input.month,flow,totals:[],entries:[],issues:[],departments:[],totalEntries:0});
    },
  });
  await view.show('member-a');
  void view.open();
  await tick();
  assert.match(host.textContent,/₩488,000/);
  assert.match(host.textContent,/등록된 거래/);
  assert.equal((host.textContent.match(/자료 없음/g)||[]).length,3);
  assert.doesNotMatch(host.textContent,/지출 내역 기준/);
  missing = false;
  host.button('지금 점검').dispatchEvent(new Event('click'));
  await tick();
  assert.doesNotMatch(host.textContent,/488,000|매출 기록이 없/);
  assert.match(host.textContent,/원장이 사용 중/);
  view.dispose();
});

test('다음 달 예상 차액은 오류 때 사라지고 원장 복구 뒤 다시 보이며 회원 전환 때 사라진다', async () => {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost();
  let blocked = false;
  const view = mountRevenue(host, {
    revenue: async (action, owner, {month}) => {
      const forecast = {month:'2027-01',blocked,plans:[],
        reason:blocked?'예정 지출 자료를 확인할 수 없어 전망을 보류합니다.':'',
        rows:blocked?[]:[{currency:'KRW',incoming:'92700',outgoing:'17500',change:'75200',
          planCount:1,receivableCount:1,reason:''}]};
      return makeSnapshot({month,management:{month,today:'2026-12-14',previousMonth:'2026-11',
        comparisons:[],reason:blocked?'지출 자료를 읽을 수 없어 비교를 보류합니다.':'',forecast}});
    },
  });
  await view.show('member-a');
  void view.open();
  await tick();
  assert.match(host.textContent,/75,200/);
  blocked = true;
  host.button('지금 점검').dispatchEvent(new Event('click'));
  await tick();
  assert.doesNotMatch(host.textContent,/75,200|92,700|17,500/);
  assert.match(host.textContent,/예정 지출 자료를 확인할 수 없어/);
  assert.match(host.textContent,/지출 자료를 읽을 수 없어 비교를 보류/);
  blocked = false;
  host.button('지금 점검').dispatchEvent(new Event('click'));
  await tick();
  assert.match(host.textContent,/75,200/);
  assert.doesNotMatch(host.textContent,/예정 지출 자료를 확인할 수 없어/);
  await view.show(null);
  assert.doesNotMatch(host.textContent,/75,200|92,700|17,500/);
  view.dispose();
});

test('예정 지출을 다시 등록할 때 실패 이후 고친 금액을 사용한다', async () => {
  const env=createFakeEnv('2026-12-14T09:00:00.000Z');
  const host=env.createHost(),sent=[];
  const view=mountRevenue(host,{
    revenue:async(action,owner,input)=>{
      if(action==='plan'){
        sent.push(input.amount);
        if(sent.length===1)return {ok:false,code:'BUSY'};
      }
      const management={month:'2026-12',previousMonth:'2026-11',today:'2026-12-14',comparisons:[],
        forecast:{month:'2027-01',rows:[],plans:[]}};
      return makeSnapshot({month:'2026-12',management});
    },
  });
  await view.show('member-a');
  void view.open();
  await tick();
  const form=host.find(n=>n.tag==='form'&&n.className.includes('rev-plan-form'));
  const field=suffix=>form.find(n=>n.id?.endsWith('-plan-'+suffix));
  field('date').value='2027-01-03';
  field('id').value='인터넷';
  field('amt').value='100';
  form.find(n=>n.tag==='select').value='KRW';
  form.dispatchEvent(new Event('submit'));
  await tick();
  assert.deepEqual(sent,['100']);
  field('amt').value='2,000';
  field('amt').dispatchEvent(new Event('input'));
  const retry=host.button('다시 시도');
  assert.ok(retry && !retry.hidden && !retry.disabled);
  retry.dispatchEvent(new Event('click'));
  await tick();
  assert.deepEqual(sent,['100','2000']);
  view.dispose();
});

async function managementViewFixture(t) {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost(), calls = [];
  const fixture = {planToken:'first',rule:'미분류',held:false};
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => {
      calls.push({action,input});
      if (action === 'unplan') return {ok:false,code:'BUSY'};
      if (action === 'classify' && input.scope === 'rule') fixture.rule = input.use;
      const checks = ['a','b'].map(key=>({
        key:key.repeat(64),token:key,tag:'test-vendor',kind:'결제',amount:'12000',date:'2026-12-05',
        choice:fixture.held?'보류':'반영',rule:fixture.rule,use:fixture.rule,
        source:fixture.rule==='미분류'?'none':'rule'
      }));
      const row = {currency:'KRW',checks,conflicts:fixture.held?2:0,personal:'0',sales:'80000',net:'60000',
        manual:'0',fees:'0',paid:'24000',refunds:'0',spend:'24000',cashLeft:'36000',salesLeft:'56000'};
      const comp = {currency:'KRW',provisional:true,current:row,previous:{...row,sales:'70000',spend:'14000'},
        delta:{sales:'10000',spend:'10000'},
        driver:'매출 기준 차액에 가장 큰 영향을 준 항목은 순매출 변화로 10000 KRW 증가, 순지출 변화로 10000 KRW 감소입니다.'};
      const plan = {id:'같은번호',date:'2027-01-03',currency:'KRW',amount:'1234',token:fixture.planToken};
      const management = {month:input.month,today:'2026-12-14',previousMonth:'2026-11',
        comparisons:[comp],forecast:{month:'2027-01',rows:[],plans:[plan]}};
      return makeSnapshot({month:input.month,auto:true,flow:{month:input.month,source:'ready',rows:[row]},management});
    },
  });
  t.after(()=>view.dispose());
  const press = async btn=>{assert.ok(btn && !btn.disabled);btn.dispatchEvent(new Event('click'));await tick();};
  const poll = async ()=>{env.win.dispatchEvent(new Event('focus'));await tick();};
  await view.show('member-a');
  void view.open();
  await tick();
  return {env,host,fixture,calls,press,poll};
}

test('같은 결제처의 다른 영수증을 선택하면 앞서 켠 전체 적용을 해제한다',async t=>{
  const {host,calls,press}=await managementViewFixture(t);
  const receipt = i=>host.findAll(el=>el.className.split(' ').includes('rev-flow-check-item'))[i];
  await press(receipt(0).button('이 결제처 전체 적용'));
  await press(receipt(1).button('이 결제처 전체 적용'));
  await press(receipt(1).button('사업'));
  await press(receipt(0).button('개인'));
  const sent=calls.filter(c=>c.action==='classify').map(({input})=>[input.token,input.scope,input.use]);
  assert.deepEqual(sent,[['b','rule','사업'],['a','entry','개인']]);
});

test('같은 번호의 새 예정 지출은 이전 취소 재시도로 지우지 않는다',async t=>{
  const {env,host,calls,fixture,press,poll}=await managementViewFixture(t);
  await press(host.button('예정 지출 취소'));
  host.button('다시 시도').focus();
  fixture.planToken='replacement';
  await poll();
  const retry=host.button('다시 시도');
  assert.ok(retry && !retry.hidden && !retry.disabled);
  assert.equal(env.doc.activeElement === retry,true);
  await press(retry);
  assert.deepEqual(calls.filter(c=>c.action==='unplan').map(c=>c.input.token),['first']);
});

test('전월 비교와 펼친 목록을 유지하고 새 보류가 생기면 한 번만 펼친다',async t=>{
  const {host,fixture,poll}=await managementViewFixture(t);
  const report=host.find(el=>el.className.split(' ').includes('rev-report-box'));
  assert.match(report.textContent,/70,000/);
  assert.match(report.textContent,/80,000/);
  assert.match(report.textContent,/10,000/);
  const cause=report.find(el=>el.className.split(' ').includes('rev-report-driver'));
  assert.match(cause.textContent,/순매출.*10,000 올렸고.*순지출.*10,000 낮췄습니다/);
  assert.doesNotMatch(report.textContent,/2026년 12월 잠정 집계/);
  const details=()=>host.find(n=>n.tag==='details'&&n.textContent.includes('이 결제처 전체 적용'));
  details().open=true;
  await poll();
  assert.equal(details().open,true);
  details().open=false;
  fixture.held=true;
  await poll();
  assert.equal(details().open,true);
  details().open=false;
  await poll();
  assert.equal(details().open,false);
});

// Use the actual card with a minimal host. The fake server never persists a payment.
function businessFixture(overrides = {},reply) {
  const {doc} = createFakeEnv();
  const calls = [];
  const view = createBusiness({doc, request: async (action,input) => {
    calls.push({action,input});
    return reply ?? {ok:false, code:'BUSY'};
  }});
  const base = {
    today:'2026-12-14',
    business:{renewals:{items:[]},deals:[]},
    management:{forecast:{rows:[]}},
    flow:{source:'ready', rows:[]},
    ...overrides,
  };
  view.update(base);
  const press = async element => {
    assert.ok(element && !element.disabled);
    element.focus();
    element.dispatchEvent(new Event('click'));
    await tick();
  };
  const fill = (panel,values) => {
    const inputs = panel.findAll(n=>n.tag === 'input' && n.type !== 'checkbox');
    assert.equal(inputs.length,values.length);
    inputs.forEach((el,i)=>{el.value=values[i];el.dispatchEvent(new Event('input'));});
    const check = panel.find(n=>n.type==='checkbox');
    check.checked=true;
    check.dispatchEvent(new Event('change'));
  };
  const panel = () => view.root.find(n=>n.className.split(' ').includes('rev-biz-panel') && !n.hidden);
  return {view,base,calls,press,fill,panel};
}

test('외부 견적은 세 자리 쉼표만 허용하고 긴 금액도 원문 숫자를 보존한다',async()=>{
  const {view,calls,press,fill,panel}=businessFixture();
  await press(view.root.button('외부 견적 등록'));
  const form=panel();
  const send=async amount=>{
    fill(form,['Q-1','ORD-1','디자인',amount,'2026-12-10']);
    await press(form.button('승인 기록'));
  };
  for (const value of ['10,00','1,,000','1,23,456',',100','1,000,','0,123','100,000원']) {
    await send(value);
    assert.match(form.textContent,/총액 입력 형식[^.]*저장하지 못했습니다\. 100000이나 100,000[^.]*쉼표/);
  }
  assert.equal(calls.length,0);
  await send(' 9,007,199,254,740,993 ');
  assert.doesNotMatch(form.textContent,/쉼표/);
  assert.equal(calls[0].action,'approveExternal');
  assert.equal(calls[0].input.amount,'9007199254740993');
  await send('100000');
  assert.equal(calls[1].input.amount,'100000');
});

test('입금 원금, 수수료의 쉼표를 확인하고 소수 금액과 같은 날 중복 입금도 구분한다',async()=>{
  const deal={ref:'A1',token:'tx',dept:'영업',currency:'USD',amount:'12000.00',remaining:'11000.00',
    canReceive:true,receipts:[{date:'2026-12-10',amount:'1000.00'}]};
  const {view,calls,press,fill,panel}=businessFixture({business:{renewals:{items:[]},deals:[deal]}});
  await press(view.root.button('입금 기록'));
  const form=panel();
  const send=async (value,fee)=>{
    fill(form,['2026-12-10',value,fee]);
    await press(form.button('저장'));
  };
  await send('12,34','');
  assert.match(form.textContent,/입금 원금 입력 형식[^.]*저장하지 못했습니다\. 100000이나 100,000[^.]*쉼표/);
  await send('2,000.50','10,0');
  assert.match(form.textContent,/수수료 입력 형식[^.]*저장하지 못했습니다\. 100000이나 100,000[^.]*쉼표/);
  await send('1,000.0','0');
  assert.match(form.textContent,/중복/);
  assert.equal(calls.length,0);
  await send('2,000.50','1,000.25');
  assert.doesNotMatch(form.textContent,/쉼표/);
  assert.equal(calls[0].action,'collectQuote');
  assert.equal(calls[0].input.amount,'2000.50');
  assert.equal(calls[0].input.fee,'1000.25');
  await send('2050','');
  assert.equal(calls[1].input.fee,'');
});

test('고정비가 없는 통화의 매출 경고를 사업 고정비 안내에 복제하지 않는다',()=>{
  const reason='매출과 입금의 연결, 중복 또는 조정 내역을 확인할 때까지 전망을 보류합니다.';
  const row={fixedCount:0,fixed:'0',currency:'KRW',outgoing:null,reason};
  const {view,base}=businessFixture({management:{forecast:{rows:[row]}}});
  assert.doesNotMatch(view.root.textContent,/다음 달 사업 고정비 0건|매출과 입금의 연결/);
  view.update({...base,management:{forecast:{rows:[{...row,fixedCount:1,fixed:'7000'}]}}});
  assert.match(view.root.textContent,/다음 달 사업 고정비 1건/);
  assert.doesNotMatch(view.root.textContent,/매출과 입금의 연결/);
  view.update({...base,management:{forecast:{rows:[{...row,fixed:null,reason:'고정비 결제 내역과 갱신 여부를 확인하세요.'}]}}});
  assert.match(view.root.textContent,/합산 보류/);
});

test('같은 금액의 일정이 있는 동안만 고정비 영역에서 대조하고 기존 확인 절차를 유지한다',async()=>{
  const item={id:'PLAN1',token:'cmp',currency:'KRW',amount:'1500',date:'2027-01-05',label:'구독'};
  const {view,base,press,calls}=businessFixture();
  const row={...base,business:{renewals:{items:[],overlaps:[item]},deals:[]}};
  for(let i=0;i<2;i++){
    view.update(row);
    const text=view.root.textContent;
    const index=text.indexOf('별도 지출로 포함');
    assert.ok(index>text.indexOf('월 고정비와 자동 분류') && index<text.indexOf('견적에서 수금까지'));
    assert.equal(view.root.findAll(n=>n.tag==='button' && n.textContent==='별도 지출로 포함').length,1);
    await press(view.root.button('별도 지출로 포함'));
    assert.equal(calls.length,i);
    await press(view.root.button('별개의 지출임을 확인'));
    assert.deepEqual(calls[i],{action:'separatePlan',input:{token:'cmp',confirmed:true}});
    view.update(base);
    assert.equal(view.root.button('별도 지출로 포함'),null);
  }
});

test('저장에 실패하면 키보드 초점을 복원하되 회원 전환과 사용자가 옮긴 초점을 존중한다',async()=>{
  for (const mode of ['fail','success','moved','signedOut','blurred','inactive']) {
    const wait=pending();
    const {view,calls,panel,fill,press}=businessFixture({}, wait.promise);
    const doc=view.root.ownerDocument;
    const outside=doc.createElement('button');
    doc.body=doc.createElement('main');
    doc.body.append(view.root,outside);
    const open=view.root.button('외부 견적 등록');
    await press(open);
    const form=panel();
    fill(form,['Q-1','ORD-1','디자인','10,000','2026-12-10']);
    const submit=form.button('승인 기록');
    let scrolled=false;
    submit.scrollIntoView=()=>{scrolled=true;};
    await press(submit);
    assert.equal(calls.length,1);
    assert.equal(submit.disabled,true);
    // In Chromium disabling a focused submit button drops focus to the body.
    doc.activeElement=doc.body;
    if (mode==='moved') outside.focus();
    if (mode==='signedOut') view.clear();
    if (mode==='blurred') doc.defaultView.dispatchEvent(new Event('blur'));
    if (mode==='inactive') doc.hasFocus=()=>false;
    wait.resolve(mode==='success'?{ok:true}:{ok:false,code:'BUSY'});
    await tick();
    const expected={fail:submit,success:open,moved:outside,signedOut:doc.body,blurred:doc.body,inactive:doc.body};
    assert.ok(doc.activeElement===expected[mode],mode);
    assert.equal(scrolled,mode==='fail',mode);
  }
});

test('금액이 겹친 통화에만 두 가지 해결 방법을 알리고 새로고침하면 해소한 안내를 지운다',async t=>{
  const env=createFakeEnv(), host=env.createHost();
  const overlap={id:'X',currency:'KRW',amount:'1500',token:'ov',label:'X1',date:'2027-01-08'};
  let overlaps=[overlap];
  const view=mountRevenue(host,{revenue:async(action,owner,input={})=>{
    const rows=['KRW','USD'].map(currency=>({currency,fixed:null,fixedCount:1,outgoing:null,
      incoming:'0',change:null,planCount:1,reason:'고정비 결제 내역과 갱신 여부를 확인하세요.'}));
    return makeSnapshot({month:input.month||'2026-12',auto:true,flow:{month:'2026-12',source:'ready',rows:[]},
      business:{renewals:{items:[],overlaps},deals:[]},
      management:{month:'2026-12',today:'2026-12-14',previousMonth:'2026-11',comparisons:[],
        forecast:{month:'2027-01',plans:[],rows}}});
  }});
  t.after(()=>view.dispose());
  await view.show('member-1');
  void view.open();
  await tick();
  const boxes=()=>host.findAll(n=>n.className.split(' ').includes('rev-forecast-box'));
  assert.equal(boxes().length,2);
  const isOverlap=b=>b.textContent.includes('별도 지출로 포함');
  assert.deepEqual(boxes().map(isOverlap),[true,false]);
  assert.match(boxes()[0].textContent,/예정 지출을 취소/);
  overlaps=[];
  env.win.dispatchEvent(new Event('focus'));
  await tick();
  assert.deepEqual(boxes().map(isOverlap),[false,false]);
});

test('맨 위 숫자 띠의 지출과 차액은 아래 통합 집계와 같고, 확인할 영수증이 남으면 금액 대신 확인할 일을 말한다', async () => {
  const env = createFakeEnv('2026-12-14T09:00:00.000Z');
  const host = env.createHost();
  const total = {currency:'KRW',sales:'3860000',outstanding:'0',overdue:'0',expenses:'0',fees:'58300',balance:'3801700',
    contract:'3860000',received:'0',refunds:'0',returned:'0',credit:'0',net:'0'};
  const row = {currency:'KRW',sales:'3860000',net:'0',fees:'58300',manual:'0',paid:'1184000',refunds:'0',spend:'1184000',
    cashLeft:'0',salesLeft:'2617700',hasSales:true,provisional:false,checks:[],conflicts:0,example:null,count:1};
  let flow = {source:'ready',rows:[row]};
  const view = mountRevenue(host, {
    revenue: async (action, owner, input) => makeSnapshot({month:input.month||'2026-12',totals:[total],entries:[],issues:[],departments:[],totalEntries:0,
      flow: flow && {...flow,month:input.month||'2026-12'}}),
  });
  const reload = async () => { host.button('새로고침').dispatchEvent(new Event('click')); await tick(); };
  await view.show('member-a');
  void view.open();
  await tick();
  assert.match(host.textContent, /지출 ₩1,184,000 직접 비용과 영수증/);
  assert.match(host.textContent, /차액 ₩2,617,700 지출과 수수료를 뺀 매출/);
  const band = () => host.textContent.match(/2026년 12월 [^]*?거래 내역/)[0];
  assert.doesNotMatch(band(), /잠정/);
  flow = {source:'ready',rows:[{...row,provisional:true,unknownCount:1}]};
  await reload();
  assert.match(band(), /2026년 12월 잠정/);
  flow = {source:'ready',rows:[]};
  await reload();
  assert.match(band(), /이 달에 적은 비용과 영수증/);
  assert.doesNotMatch(band(), /영수증은 아직 빼지 않은/);
  flow = {source:'ready',rows:[{...row,conflicts:1,paid:null,refunds:null,spend:null,cashLeft:null,salesLeft:null}]};
  await reload();
  assert.match(host.textContent, /지출 확인 후 표시 영수증 중복 확인 필요/);
  assert.match(host.textContent, /차액 확인 후 표시 직접 적은 비용 ₩0/);
  flow = null;
  await reload();
  assert.match(host.textContent, /차액 ₩3,801,700 영수증은 아직 빼지 않은 매출/);
  view.dispose();
});

test('목록에는 사람이 정한 거래번호만 보이고 앱이 붙인 번호는 보이지 않는다. 점검한 적이 없으면 그렇게 말한다', async () => {
  const env = createFakeEnv(), host = env.createHost(), base = makeSnapshot().entries[0];
  const entries = ['S-14', 'R20261216-1a2b3c4d0', 'Tf8d7110a-9914-425f-8a2a-38dc8493f264'].map(id => ({ ...base, id }));
  const view = mountRevenue(host, { revenue: async () => makeSnapshot({ lastCheck: null, entries, totalEntries: 3 }) });
  await view.show('member-a');
  await view.open();
  assert.deepEqual(host.findAll(el => el.className.split(' ').includes('rev-entry-sub')).map(el => el.textContent).filter(t => /거래번호/.test(t)), ['거래번호 S-14']);
  assert.match(host.textContent, /기준일 2026-12-14 \/ 아직 점검하지 않음/);
  view.dispose();
});
