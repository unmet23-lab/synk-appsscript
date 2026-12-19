// 솔리오 거래 화면의 가격표 비우기와 되돌리기(2026-12-19). 화면 코드를 작은 DOM에 그대로 붙여 단추를 누른다.
// 본체 쪽 규칙(동의, 판 번호, 빈 칸)은 solio-offer.test.cjs와 solio-practice.test.cjs가 본다. 여기 자료는 모두 꾸민 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { mountOfferTools } from '../renderer/solio-offer-tools.mjs';

const RATES = [
  { product: '홍보 영상', price: 350000, unit: '편' },
  { product: '별도 상담', price: 46000, unit: '회' },
];
const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async (n = 6) => { for (let i = 0; i < n; i += 1) await tick(); };

/* 본체 대역: 판 번호가 다르면 STALE, 비울 것이 없으면 MISSING. 쓰면 판이 바뀐다 */
function makeDesk(rates) {
  const desk = {
    n: 1, rates: rates.map((r) => ({ ...r })), sent: [], hold: null, loadFails: false, fail: '', lost: false,
    rev: () => `r${desk.n}`,
    view: () => ({ rev: desk.rev(), today: '2026-12-19', rates: desk.rates.map((r) => ({ ...r })), book: [], tasks: [], attention: [] }),
    write(next) { desk.rates = next; desk.n += 1; },
    async ask(cmd) {
      desk.sent.push(JSON.parse(JSON.stringify(cmd)));
      if (desk.hold) await desk.hold;
      if (desk.fail) return { ok: false, code: desk.fail };
      if (cmd.rev !== desk.rev()) return { ok: false, code: 'STALE' };
      if (cmd.op !== 'catalogCase' || cmd.consent !== true) return { ok: false, code: 'VALUE' };
      if (cmd.rates === null && !desk.rates.length) return { ok: false, code: 'MISSING' };
      desk.write(cmd.rates === null ? [] : cmd.rates.map((r) => ({ ...r })));
      // 적은 뒤 주문 확인에서 끊기면 본체는 실패로 답한다(deskStore의 마지막 verify)
      if (desk.lost) return { ok: false, code: 'UNAVAILABLE', transient: true };
      return { ok: true, desk: desk.view() };
    },
  };
  return desk;
}

function mount(rates = RATES) {
  const { document: doc } = createMiniWindow();
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const desk = makeDesk(rates), said = [];
  const ui = { doc, host, desk, said, live: true, wiped: { value: null } };
  ui.tools = mountOfferTools({
    doc, host,
    ctx: {
      ask: (cmd) => desk.ask(cmd),
      // 실제 화면처럼 새로 읽은 장부를 도구에 넘긴다. 읽지 못하면 null을 넘기고 false로 답한다
      reload: async () => { ui.tools.refresh(desk.loadFails ? null : desk.view(), null, 'new'); return !desk.loadFails; },
      sources: [],
      wiped: ui.wiped,
    },
    notify: (msg) => said.push(msg),
    open() {}, live: () => ui.live, invalidate() {}, adopt: () => true, busy: () => false, copy: async () => true,
  });
  ui.load = () => ui.tools.refresh(desk.view(), null, 'new');
  ui.at = (name) => host.querySelector(`[data-journey="${name}"]`);
  ui.shown = (name) => { for (let n = ui.at(name); n && n !== host.parentNode; n = n.parentNode) if (n.hidden) return false; return Boolean(ui.at(name)); };
  ui.press = async (name) => { const b = ui.at(name); assert.ok(ui.shown(name) && !b.disabled, `${name} 단추를 누를 수 있다`); b.click(); await settle(); };
  ui.text = () => { const out = []; const walk = (n) => { if (n.hidden) return; if (n.nodeType === 3) out.push(n.data); else n.childNodes.forEach(walk); }; walk(host); return out.join('\n'); };
  ui.load();
  return ui;
}
async function openList(ui) { await ui.press('rates-toggle'); }

test('저장한 가격표는 한 번 더 묻고 비우며, 취소하면 그대로 둔다', async () => {
  const ui = mount();
  await openList(ui);
  assert.equal(ui.shown('rates-clear-confirm'), false);
  assert.equal(ui.shown('rates-clear-undo'), false);
  ui.at('rates-clear-open').focus();
  await ui.press('rates-clear-open');
  assert.match(ui.text(), /저장한 품목 2건을 모두 비웁니다\. 저장한 거래의 금액은 그대로/);
  assert.equal(ui.desk.sent.length, 0);
  await ui.press('rates-clear-cancel');
  assert.equal(ui.shown('rates-clear-confirm'), false);
  assert.equal(ui.doc.activeElement, ui.at('rates-clear-open'));
  assert.equal(ui.desk.sent.length, 0);
  assert.match(ui.text(), /가격표 \(2건\)/);
});

test('확정하면 통째로 비우고, 같은 자리에서 같은 표로 되돌린다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.at('rates-clear-confirm').focus();
  await ui.press('rates-clear-confirm');
  assert.deepEqual(ui.desk.sent, [{ op: 'catalogCase', rev: 'r1', rates: null, consent: true }]);
  assert.match(ui.text(), /가격표 \(0건\)/);
  assert.match(ui.text(), /방금 비운 가격표 2건은 여기서 되돌릴 수 있습니다/);
  assert.match(ui.said.at(-1), /^가격표를 비웠습니다\. 저장한 거래의 금액은 그대로입니다\./);
  assert.equal(ui.shown('rates-clear-open'), false);
  // 누른 단추가 사라졌으니 초점은 되돌리기로 옮긴다
  assert.equal(ui.doc.activeElement, ui.at('rates-clear-undo'));
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.sent[1], { op: 'catalogCase', rev: 'r2', rates: RATES, consent: true });
  assert.deepEqual(ui.desk.rates, RATES);
  assert.equal(ui.said.at(-1), '비우기 전 가격표 2건을 되돌렸습니다.');
  assert.equal(ui.shown('rates-clear-undo'), false);
  assert.equal(ui.doc.activeElement, ui.at('rates-clear-open'));
});

test('저장하는 동안에는 단추가 잠기고 여러 번 눌러도 한 번만 보낸다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  let done;
  ui.desk.hold = new Promise((resolve) => { done = resolve; });
  const confirm = ui.at('rates-clear-confirm');
  confirm.click();
  confirm.click();
  confirm.dispatchEvent(new ui.doc.defaultView.MouseEvent('click', { bubbles: true }));
  await settle();
  for (const name of ['rates-clear-open', 'rates-clear-confirm', 'rates-clear-cancel']) assert.equal(ui.at(name).disabled, true, name);
  done();
  ui.desk.hold = null;
  await settle();
  assert.equal(ui.desk.sent.length, 1);
  assert.equal(ui.at('rates-clear-undo').disabled, false);
});

test('기다리는 사이 다른 곳으로 옮긴 초점은 빼앗지 않는다', async () => {
  const ui = mount();
  await openList(ui);
  const elsewhere = ui.doc.createElement('input');
  ui.doc.body.appendChild(elsewhere);
  await ui.press('rates-clear-open');
  let done;
  ui.desk.hold = new Promise((resolve) => { done = resolve; });
  ui.at('rates-clear-confirm').focus();
  ui.at('rates-clear-confirm').click();
  await settle();
  elsewhere.focus();
  done();
  await settle();
  assert.equal(ui.doc.activeElement, elsewhere);
});

test('다른 창이 먼저 고쳤으면 비우지 않고 확인을 처음부터 다시 받는다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.desk.write([...RATES, { product: '사진 보정', price: 3000, unit: '장' }]);
  await ui.press('rates-clear-confirm');
  assert.equal(ui.desk.rates.length, 3);
  assert.match(ui.said.at(-1), /최신 목록을 다시 불러왔습니다/);
  assert.equal(ui.shown('rates-clear-confirm'), false);
  assert.equal(ui.shown('rates-clear-undo'), false);
  assert.match(ui.text(), /가격표 \(3건\)/);
  // 다시 물으면 지금 품목 수로 묻는다
  await ui.press('rates-clear-open');
  assert.match(ui.text(), /저장한 품목 3건을 모두 비웁니다/);
});

test('비운 뒤 새 가격표가 생기면 되돌리기를 거두고 새 표를 덮지 않는다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  await ui.press('rates-clear-confirm');
  // 가격표와 상관없는 저장은 되돌리기를 거두지 않는다
  ui.desk.n += 1;
  ui.load();
  assert.equal(ui.shown('rates-clear-undo'), true);
  // 다른 창이 새 표를 저장했는데 이 창은 아직 모른다
  const other = [{ product: '새 품목', price: 1000, unit: '개' }];
  ui.desk.write(other);
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, other);
  assert.equal(ui.shown('rates-clear-undo'), false);
  assert.match(ui.text(), /가격표 \(1건\)/);
  // 그 표를 다시 비우면 그 표를 되돌린다(더 앞의 표가 나오지 않는다)
  await ui.press('rates-clear-open');
  await ui.press('rates-clear-confirm');
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, other);
});

test('실패하면 확인 자리를 남겨 다시 누를 수 있고, 되돌리기 자료를 만들지 않는다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.desk.fail = 'UNAVAILABLE';
  await ui.press('rates-clear-confirm');
  assert.equal(ui.said.at(-1), '가격표를 비우지 못했습니다. 가격표는 그대로 있으니 잠시 뒤 다시 눌러 주세요.');
  assert.equal(ui.shown('rates-clear-undo'), false);
  ui.desk.fail = '';
  await ui.press('rates-clear-confirm');
  assert.deepEqual(ui.desk.rates, []);
  // 되돌리기가 실패해도 비운 표를 잃지 않는다
  ui.desk.fail = 'UNAVAILABLE';
  await ui.press('rates-clear-undo');
  assert.equal(ui.said.at(-1), '비운 가격표를 되돌리지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  ui.desk.fail = '';
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, RATES);
});

test('답은 끊겼는데 장부에는 적힌 때, 다시 읽은 목록대로 말하고 되돌릴 수 있다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.desk.lost = true;
  await ui.press('rates-clear-confirm');
  assert.deepEqual(ui.desk.rates, []);
  assert.match(ui.said.at(-1), /^가격표를 비웠습니다\./);
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, RATES);
  assert.equal(ui.said.at(-1), '비우기 전 가격표 2건을 되돌렸습니다.');
  assert.equal(ui.shown('rates-clear-undo'), false);
  // 다시 읽지도 못하면 비웠다고도, 그대로라고도 하지 않는다. 다음에 읽으면 사실대로 보인다
  ui.desk.lost = true;
  ui.desk.loadFails = true;
  await ui.press('rates-clear-open');
  await ui.press('rates-clear-confirm');
  assert.match(ui.said.at(-1), /^가격표를 비웠는지 확인하지 못했습니다\./);
  ui.desk.lost = false;
  ui.desk.loadFails = false;
  ui.load();
  await openList(ui);
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, RATES);
});

test('비우지 못한 뒤 다른 창이 비운 표를 내가 비운 것처럼 되돌리라고 하지 않는다', async () => {
  for (const code of ['UNAVAILABLE', 'STALE']) {
    const ui = mount();
    await openList(ui);
    await ui.press('rates-clear-open');
    if (code === 'STALE') ui.desk.write([]);
    else ui.desk.fail = code;
    await ui.press('rates-clear-confirm');
    ui.desk.fail = '';
    ui.desk.write([]);
    ui.load();
    assert.equal(ui.shown('rates-clear-undo'), false, code);
  }
});

test('비운 뒤 목록을 다시 읽지 못해도 비운 사실을 말하고 되돌리기를 잃지 않는다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.desk.loadFails = true;
  await ui.press('rates-clear-confirm');
  assert.deepEqual(ui.desk.rates, []);
  assert.match(ui.said.at(-1), /^가격표는 비웠지만 목록을 다시 읽지 못했습니다\./);
  ui.desk.loadFails = false;
  ui.load();
  await openList(ui);
  await ui.press('rates-clear-undo');
  assert.deepEqual(ui.desk.rates, RATES);
});

test('화면만 비우면 비운 가격표가 남고, 들고 있던 쪽이 버리면 되돌리기도 사라진다', async () => {
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  await ui.press('rates-clear-confirm');
  ui.tools.reset();
  ui.load();
  await openList(ui);
  assert.equal(ui.shown('rates-clear-undo'), true);
  ui.tools.reset();
  ui.wiped.value = null;
  ui.load();
  await openList(ui);
  assert.equal(ui.shown('rates-clear-undo'), false);
  // 비우는 사이 계정이나 기록이 바뀌면 앞 가격표가 남지 않고, 앞 일의 알림도 하지 않는다
  ui.desk.write(RATES.map((r) => ({ ...r })));
  ui.load();
  await ui.press('rates-clear-open');
  let done;
  ui.desk.hold = new Promise((resolve) => { done = resolve; });
  ui.at('rates-clear-confirm').click();
  await settle();
  const heard = ui.said.length;
  ui.wiped.value = null;
  ui.tools.reset();
  done();
  await settle();
  ui.load();
  await openList(ui);
  assert.equal(ui.shown('rates-clear-undo'), false);
  assert.equal(ui.said.length, heard);
});

test('저장한 가격표가 없으면 비우기와 되돌리기가 보이지 않고, 새 미리보기를 시작하면 비우기 확인을 닫는다', async () => {
  const none = mount([]);
  await openList(none);
  assert.equal(none.shown('rates-clear-open'), false);
  assert.equal(none.shown('rates-clear-undo'), false);
  const ui = mount();
  await openList(ui);
  await ui.press('rates-clear-open');
  ui.at('rates-text').value = '품목\t단가\t단위\n새 품목\t1000\t개';
  ui.desk.fail = 'VALUE';
  await ui.press('rates-read');
  assert.equal(ui.shown('rates-clear-confirm'), false);
  assert.equal(ui.at('rates-text').value.startsWith('품목'), true);
});

test('미루기 자리도 내부 확인일이라고만 부르고, 확인할 거래가 없을 때 다른 이름을 쓰지 않는다', () => {
  const ui = mount();
  assert.match(ui.text(), /오늘 확인할 거래가 없습니다/);
  const day = { ...ui.desk.view(), rev: 'x', book: [{ alias: 'Kim1', code: 'D001', due: '2026-12-19', taskId: 't1' }], tasks: [{ id: 't1' }],
    attention: [{ alias: 'Kim1', code: 'D001', due: '2026-12-19', reasons: ['내부 확인일(2026-12-19)이 되었습니다.'] }] };
  ui.tools.refresh(day, null, 'new');
  assert.equal(ui.at('attention-delay').textContent, '내부 확인일 미루기');
  assert.doesNotMatch(ui.text(), /후속/);
  // 같은 날짜를 두 줄로 되풀이하지 않고, 까닭이 다른 데 있으면 날짜를 한 줄로 알린다
  assert.equal(ui.text().split('2026-12-19').length - 1, 1);
  day.attention[0] = { ...day.attention[0], due: '2026-12-25', reasons: ['지원이 필요하다고 표시한 거래입니다.'] };
  ui.tools.refresh({ ...day, rev: 'y' }, null, 'new');
  assert.match(ui.text(), /지원이 필요하다고 표시한 거래입니다\.\n내부 확인일은 2026-12-25입니다\./);
});
