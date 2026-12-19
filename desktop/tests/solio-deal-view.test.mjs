// 솔리오 유료 판의 거래 화면(2026-12-19): 날짜 이름 하나, 변경 견적에서 나올 때의 알림, 가격표와 초안이 맞는지.
// 화면 코드를 작은 DOM에 붙이고 본체는 실제 solio-starter.cjs와 solio-canon.cjs를 임시 폴더에서 돌린다. 회사 서버만 대역이고 자료는 모두 꾸민 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createPaidDesk } from '../renderer/solio-practice-view.mjs';

const require = createRequire(import.meta.url);
const { createSolioStarter } = require('../src/solio-starter.cjs');
const { createSolioCanon } = require('../src/solio-canon.cjs');
const tick = () => new Promise((resolve) => setImmediate(resolve));
const TODAY = '2026-12-16';
const PROFILE = { brand: '보람', industry: '광고 영상', product: '홍보 영상', price: 350000, target: '소상공인' };
const RATES = [
  { product: '홍보 영상', price: 350000, unit: '편' },
  { product: '별도 상담', price: 46000, unit: '회' },
];
const ORDER = 'f'.repeat(64);

async function desk(t) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-deal-view-'));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 }));
  const auth = { signedIn: true, sessionGeneration: 1, account: { synk_user_id: randomUUID() } }, getAuthState = () => auth;
  const canon = createSolioCanon({ userData, getAuthState });
  const server = { ok: true, phase: 'paid', test: true, price: 490000, orderRef: ORDER, days: [0, 7, 30].map((day) => ({ day, date: TODAY, due: true, done: false })) };
  const starter = createSolioStarter({ userData, getAuthState, canon, now: () => Date.parse(`${TODAY}T02:00Z`), getAccessToken: async () => 'test', fetcher: async () => new Response(JSON.stringify(server)) });
  const stamp = (await canon.snapshot()).sessionStamp;
  assert.ok((await starter.run({ action: 'setup', stamp, version: 0, profile: PROFILE })).ok);
  // 다른 창에서 저장하는 일을 대신한다
  const send = async (cmd) => {
    const r = await starter.run({ action: 'desk', version: 1, stamp, payload: JSON.stringify({ ...cmd, orderRef: ORDER }) });
    assert.ok(r.ok, r.code);
    return r.desk;
  };
  const saveRates = async (rates) => send({ op: 'catalogCase', rev: (await send({ op: 'list' })).rev, rates, consent: true });
  const saveDeal = async (patch = {}) => {
    const s = await send({ op: 'list' });
    const plan = { op: 'planCase', mode: 'new', alias: 'Kim1', code: 'D001', rev: s.rev, fee: 0, discount: 0, paid: 0, due: '2026-12-20',
      quote: { op: 'quote', brand: '보람', industry: '광고 영상', product: '홍보 영상', price: 350000, qty: 2, unit: '편', tone: 'plain', terms: '', inquiry: '홍보 영상 2편 부탁드립니다' }, ...patch };
    const p = await send(plan);
    assert.ok(p.canSave);
    return send({ ...plan, op: 'saveCase', ticket: p.ticket, consent: true });
  };

  const { window, document: doc } = createMiniWindow();
  const ui = { doc, send, saveRates, saveDeal, sent: [], fail: null, hold: null, late: null };
  let pending = 0;
  const api = {
    run: async (req) => {
      pending += 1;
      try {
        const cmd = JSON.parse(req.payload);
        ui.sent.push(cmd);
        const code = ui.fail && ui.fail(cmd);
        if (ui.hold && cmd.op !== 'list') { pending -= 1; await ui.hold; pending += 1; }
        const res = code ? { ok: false, code } : await starter.run(req);
        // 장부에는 적혔는데 답만 늦게 온다
        if (ui.late && cmd.op !== 'list') { pending -= 1; await ui.late; pending += 1; }
        return res;
      } finally { pending -= 1; }
    },
  };
  const state = { stamp, version: 1, active: true, versionMatch: true, syncing: false, canUseJob: true, phase: 'paid', needsSetup: false, refundReceipt: '', refundStatus: '', orderRef: ORDER, firstJob: PROFILE, days: [] };
  const paid = createPaidDesk({ doc, api, get: () => state });
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  t.after(() => paid.dispose());
  Object.assign(ui, { paid, state, canon });
  ui.settle = async () => { for (let quiet = 0; quiet < 6;) { await tick(); quiet = pending ? 0 : quiet + 1; } };
  ui.mount = async () => { paid.mount(host); await ui.settle(); };
  ui.q = (sel) => host.querySelector(sel);
  ui.j = (name) => ui.q(`[data-journey="${name}"]`);
  ui.d = (name) => ui.q(`[data-desk="${name}"]`);
  ui.type = (node, value) => { assert.ok(node && !node.disabled, '적을 칸이 열려 있다'); node.value = value; node.dispatchEvent(new window.Event('input', { bubbles: true })); };
  ui.press = async (node) => { assert.ok(node && !node.disabled && !node.hidden, '누를 단추가 열려 있다'); node.click(); await ui.settle(); };
  ui.note = () => ui.j('journey-status').textContent;
  ui.hint = () => (ui.d('paid-quote-hint').hidden ? '' : ui.d('paid-quote-hint').textContent);
  ui.draft = () => (ui.d('paid-quote-result').hidden ? '' : ui.d('paid-quote-result').textContent);
  ui.quote = async (inquiry = '홍보 영상 2편 부탁드립니다') => { ui.type(ui.d('paid-inquiry'), inquiry); ui.type(ui.d('paid-unit'), '편'); await ui.press(ui.d('paid-quote-run')); };
  ui.reload = () => ui.press(ui.j('reload-state'));
  ui.errors = window.__errors;
  return ui;
}
const failList = (cmd) => (cmd.op === 'list' ? 'CORRUPT' : '');

test('첫 조회가 실패한 채 만든 초안은 가격표가 없으면 그대로 두고, 있으면 불러왔다고 말하고 숨긴다', async (t) => {
  const none = await desk(t);
  none.fail = failList;
  await none.mount();
  await none.quote();
  assert.match(none.draft(), /700,000원/);
  const before = none.draft();
  none.fail = null;
  await none.reload();
  assert.equal(none.draft(), before);
  assert.doesNotMatch(none.hint(), /가격표가 바뀌어|숨겼습니다/);

  const some = await desk(t);
  await some.saveRates(RATES);
  some.fail = failList;
  await some.mount();
  await some.quote();
  assert.match(some.draft(), /700,000원/);
  assert.equal(some.sent.at(-1).op, 'quote');
  some.fail = null;
  await some.reload();
  assert.equal(some.draft(), '');
  assert.match(some.hint(), /^저장한 가격표를 불러와 이전 초안을 숨겼습니다\. 초안 만들기를 눌러/);
  assert.doesNotMatch(some.hint(), /가격표가 바뀌어/);
  // 이제 만드는 초안은 가격표와 대조하고, 같은 가격표를 다시 읽어도 남는다
  await some.quote();
  assert.equal(some.sent.at(-1).op, 'rateQuoteCase');
  assert.match(some.draft(), /700,000원/);
  await some.reload();
  assert.match(some.draft(), /700,000원/);
  assert.deepEqual([none.errors, some.errors], [[], []]);
});

test('나중에 조회가 끊긴 사이 가격표 없이 만든 초안도 가격표를 다시 읽으면 숨긴다', async (t) => {
  const ui = await desk(t);
  await ui.saveRates(RATES);
  await ui.mount();
  ui.fail = failList;
  await ui.reload();
  await ui.quote();
  assert.equal(ui.sent.at(-1).op, 'quote');
  assert.match(ui.draft(), /700,000원/);
  ui.fail = null;
  await ui.reload();
  assert.equal(ui.draft(), '');
  assert.match(ui.hint(), /저장한 가격표를 불러와 이전 초안을 숨겼습니다/);
});

test('가격표가 정말 바뀐 때만 바뀌었다고 말하고, 할 일이나 거래 저장에는 초안을 둔다', async (t) => {
  const ui = await desk(t);
  await ui.saveRates(RATES);
  await ui.mount();
  await ui.quote();
  const draft = ui.draft();
  assert.match(draft, /700,000원/);
  await ui.saveDeal({ due: TODAY, paid: null });
  await ui.reload();
  assert.equal(ui.draft(), draft);
  await ui.saveRates([{ ...RATES[0], price: 360000 }, RATES[1]]);
  await ui.reload();
  assert.equal(ui.draft(), '');
  assert.match(ui.hint(), /^가격표가 바뀌어 이전 초안을 숨겼습니다\./);
});

test('이미 없어진 초안을 가격표 때문에 숨겼다고 하지 않는다', async (t) => {
  const ui = await desk(t);
  await ui.saveRates(RATES);
  await ui.mount();
  // 만드는 중에 취소했다
  let go;
  ui.hold = new Promise((resolve) => { go = resolve; });
  await ui.quote();
  await ui.press(ui.d('paid-quote-cancel'));
  assert.equal(ui.hint(), '초안 생성을 취소했습니다.');
  ui.hold = null;
  go();
  await ui.settle();
  await ui.saveRates([RATES[0]]);
  await ui.reload();
  assert.equal(ui.hint(), '초안 생성을 취소했습니다.');
  // 사람이 칸을 고쳐 숨겨졌다
  await ui.quote();
  assert.match(ui.draft(), /700,000원/);
  ui.type(ui.q('[data-job-qty]'), '4');
  await ui.saveRates(RATES);
  await ui.reload();
  assert.match(ui.hint(), /^입력값이 수정되어 이전 초안을 숨겼습니다\./);
  // 같은 표를 다시 저장하면 초안을 숨길 까닭이 없다
  await ui.quote();
  const draft = ui.draft();
  assert.match(draft, /원/);
  await ui.press(ui.j('rates-toggle'));
  ui.type(ui.j('rates-text'), '품목\t단가\t단위\n홍보 영상\t350000\t편\n별도 상담\t46000\t회');
  await ui.press(ui.j('rates-read'));
  const consent = ui.j('rates-confirm');
  consent.checked = true;
  consent.dispatchEvent(new ui.doc.defaultView.Event('change', { bubbles: true }));
  await ui.press(ui.j('rates-save'));
  assert.equal(ui.sent.filter((c) => c.op === 'catalogCase').length, 1);
  assert.equal(ui.draft(), draft);
  assert.deepEqual(ui.errors, []);
});

test('화면에서 가격표를 비우고 되돌리면 초안과 안내가 지금 가격표를 따른다', async (t) => {
  const ui = await desk(t);
  await ui.saveRates(RATES);
  await ui.mount();
  await ui.quote();
  assert.match(ui.draft(), /700,000원/);
  await ui.press(ui.j('rates-toggle'));
  await ui.press(ui.j('rates-clear-open'));
  await ui.press(ui.j('rates-clear-confirm'));
  assert.deepEqual((await ui.send({ op: 'list' })).rates, []);
  assert.equal(ui.draft(), '');
  assert.match(ui.hint(), /^가격표가 바뀌어 이전 초안을 숨겼습니다\./);
  assert.doesNotMatch(ui.hint(), /가격표가 여러 행/);
  assert.match(ui.note(), /^가격표를 비웠습니다\./);
  // 비운 뒤에는 대조할 가격표가 없으니 위쪽 견적칸의 단가로 계산한다
  await ui.quote();
  assert.equal(ui.sent.at(-1).op, 'quote');
  assert.match(ui.draft(), /700,000원/);
  await ui.press(ui.j('rates-clear-undo'));
  assert.deepEqual((await ui.send({ op: 'list' })).rates, RATES);
  assert.equal(ui.draft(), '');
  assert.match(ui.note(), /^비우기 전 가격표 2건을 되돌렸습니다\./);
  assert.deepEqual(ui.errors, []);
});

/* 내 가게의 다른 방에 다녀온다. 화면을 접는 동안에는 계정과 주문이 빈 값으로 온다(solio-starter-view.mjs의 reset) */
async function visitElsewhere(ui, back = {}) {
  const { stamp, orderRef, phase } = ui.state;
  Object.assign(ui.state, { stamp: '', orderRef: '', phase: '', active: false });
  ui.paid.reset();
  // 돌아온 직후에는 계정만 알고 주문은 아직 읽는 중이다
  Object.assign(ui.state, { stamp, active: true });
  ui.paid.sync();
  Object.assign(ui.state, { orderRef, phase }, back);
  await ui.mount();
}
const ratesNow = async (ui) => (await ui.send({ op: 'list' })).rates;
async function wipeRates(ui) {
  if (ui.j('rates-clear-open').closest('[hidden]')) await ui.press(ui.j('rates-toggle'));
  await ui.press(ui.j('rates-clear-open'));
  await ui.press(ui.j('rates-clear-confirm'));
  assert.deepEqual(await ratesNow(ui), []);
}
const canUndo = (ui) => !ui.j('rates-clear-undo').parentNode.parentNode.hidden && !ui.j('rates-clear-undo').parentNode.hidden;

test('가격표를 비우고 다른 화면에 다녀오거나 사업 정보를 고쳐도 되돌릴 수 있다', async (t) => {
  const ui = await desk(t);
  await ui.saveRates(RATES);
  await ui.mount();
  await ui.press(ui.j('rates-toggle'));
  await wipeRates(ui);
  const first = ui.j('rates-clear-undo');
  await visitElsewhere(ui);
  assert.notEqual(ui.j('rates-clear-undo'), first); // 화면은 새로 지어졌다
  await ui.press(ui.j('rates-toggle'));
  assert.equal(canUndo(ui), true);
  await ui.press(ui.j('rates-clear-undo'));
  assert.deepEqual(await ratesNow(ui), RATES);
  assert.match(ui.note(), /^비우기 전 가격표 2건을 되돌렸습니다\./);

  // 비우라고 보낸 뒤 답이 오기 전에 떠나도, 돌아오면 장부대로 보이고 되돌릴 수 있다
  let go;
  ui.late = new Promise((resolve) => { go = resolve; });
  await ui.press(ui.j('rates-clear-open'));
  await ui.press(ui.j('rates-clear-confirm'));
  assert.deepEqual(await ratesNow(ui), []);
  await visitElsewhere(ui);
  ui.late = null;
  go();
  await ui.settle();
  await ui.press(ui.j('rates-toggle'));
  assert.equal(canUndo(ui), true);

  // 사업 정보를 고쳐 저장하면 판 번호가 바뀌어 화면이 새로 지어진다
  const before = ui.j('rates-clear-undo'), snap = await ui.canon.snapshot();
  const saved = await ui.canon.save({ canon: { ...snap.canon, identity: { ...snap.canon.identity, brandName: '보람상사' } }, expectedVersion: snap.expectedVersion, sessionStamp: snap.sessionStamp });
  assert.ok(saved.ok, saved.code);
  ui.state.version = (await ui.canon.snapshot()).expectedVersion;
  ui.paid.sync();
  await ui.settle();
  assert.notEqual(ui.j('rates-clear-undo'), before);
  await ui.press(ui.j('rates-toggle'));
  assert.equal(canUndo(ui), true);
  await ui.press(ui.j('rates-clear-undo'));
  assert.match(ui.note(), /^비우기 전 가격표 2건을 되돌렸습니다\./);
  assert.deepEqual(ui.errors, []);
});

test('비운 가격표는 다른 주문이나 다른 계정, 기록 초기화 뒤에는 남지 않는다', async (t) => {
  for (const [name, leave] of [
    ['다른 주문', async (ui) => { const { orderRef } = ui.state; await visitElsewhere(ui, { orderRef: 'e'.repeat(64) }); await visitElsewhere(ui, { orderRef }); }],
    ['다른 계정', async (ui) => { const { stamp } = ui.state; ui.state.stamp = 'other'; ui.paid.sync(); ui.state.stamp = stamp; await ui.mount(); }],
    ['기록 초기화', async (ui) => { ui.paid.reset(); ui.paid.onErased(); await ui.mount(); }],
  ]) {
    const ui = await desk(t);
    await ui.saveRates(RATES);
    await ui.mount();
    await ui.press(ui.j('rates-toggle'));
    await wipeRates(ui);
    assert.equal(canUndo(ui), true, name);
    await leave(ui);
    await ui.press(ui.j('rates-toggle'));
    assert.equal(canUndo(ui), false, name);
  }
});

test('견적 요약은 합계와 내부 확인일을 한 번씩만 적고, 금액을 내지 못하면 지금 아는 만큼 적는다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal();
  await ui.mount();
  await openEdit(ui);
  ui.type(ui.d('paid-inquiry'), '수량을 3편으로 변경 부탁드립니다');
  ui.type(ui.q('[data-job-qty]'), '3');
  await ui.press(ui.j('plan-case'));
  const said = ui.j('preview-quote').value;
  for (const word of ['내부 확인일', '예상 합계', '남은 금액']) assert.equal(said.split(word).length - 1, 1, said);
  assert.match(said, /1,050,000원/);
  assert.doesNotMatch(said, /총액:/);
  await ui.press(ui.j('mode-read'));
  ui.type(ui.d('paid-inquiry'), '지난번 선금 넣었어요');
  await ui.press(ui.j('plan-case'));
  assert.match(ui.j('preview-quote').value, /^총액: .+, 잔금: .+, 내부 확인일: 2026-12-20$/);
});

/* 저장한 거래를 조건 변경 견적으로 연다 */
async function openEdit(ui) {
  if (ui.j('lookup-panel').hidden) await ui.press(ui.j('open-lookup'));
  await ui.press(ui.j('select-case'));
  await ui.press(ui.j('mode-edit'));
}

test('조건 변경 견적에서 나올 때 문의 본문이 실제로 되돌아간 때만 그 말을 한다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal();
  await ui.mount();
  const inquiry = ui.d('paid-inquiry');
  ui.type(inquiry, '새 손님 문의입니다');
  ui.type(ui.q('[data-job-qty]'), '5');

  await openEdit(ui);
  assert.match(ui.note(), /문의 본문은 그대로 유지됩니다\. 조건 변경 견적에서 나가면 위쪽 견적칸과 문의 본문은 열기 전 내용으로 돌아갑니다\./);
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.press(ui.j('back-to-new'));
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.equal(ui.q('[data-job-qty]').value, '5');
  assert.equal(ui.note(), '새 거래 등록으로 돌아갔습니다. 위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.');

  await openEdit(ui);
  await ui.press(ui.j('back-to-new'));
  assert.equal(ui.note(), '새 거래 등록으로 돌아갔습니다. 위쪽 견적칸은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.');

  // 「이전 거래 답장」 탭으로 옮길 때도 같다. 답장은 문의 본문을 읽어 만들므로 더욱 말해야 한다
  await openEdit(ui);
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.press(ui.j('mode-read'));
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.equal(ui.note(), '위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.');
  await ui.press(ui.j('mode-edit'));
  await ui.press(ui.j('mode-read'));
  assert.equal(ui.note(), '위쪽 견적칸은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.');
  assert.deepEqual(ui.errors, []);
});

test('직접 불러온 이전 조건이 남는 때에도 문의 본문을 되돌린 것은 말한다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal();
  await ui.mount();
  const inquiry = ui.d('paid-inquiry');
  ui.type(inquiry, '새 손님 문의입니다');
  if (ui.j('lookup-panel').hidden) await ui.press(ui.j('open-lookup'));
  await ui.press(ui.j('select-case'));
  await ui.press(ui.j('load-to-form'));
  await ui.press(ui.j('mode-edit'));
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.press(ui.j('back-to-new'));
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.equal(ui.note(), '새 거래 등록으로 돌아갔습니다. 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다. 위쪽 견적칸에는 직접 불러온 이전 거래 조건이 그대로 있으니 새 손님에 맞게 확인해 주세요.');
  // 되돌린 것이 없으면 앞 글 그대로다
  await ui.press(ui.j('select-case'));
  await ui.press(ui.j('back-to-new'));
  assert.equal(ui.note(), '새 거래 등록으로 돌아갔습니다. 위쪽 견적칸에는 직접 불러온 이전 거래 조건이 그대로 있으니 새 손님에 맞게 확인해 주세요.');
});

test('다른 거래를 고르거나 변경 견적을 저장해 나올 때도 되돌린 것을 함께 말한다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal();
  await ui.mount();
  const inquiry = ui.d('paid-inquiry');
  ui.type(inquiry, '새 손님 문의입니다');
  await openEdit(ui);
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.press(ui.j('select-case'));
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.match(ui.note(), /거래 코드 D001 건을 선택했습니다\. 위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다\.$/);

  await openEdit(ui);
  ui.type(ui.q('[data-job-qty]'), '3');
  ui.type(inquiry, '수량을 3편으로 변경 부탁드립니다');
  await ui.press(ui.j('plan-case'));
  const consent = ui.j('save-consent');
  consent.checked = true;
  consent.dispatchEvent(new ui.doc.defaultView.Event('change', { bubbles: true }));
  await ui.press(ui.j('save-case'));
  assert.equal((await ui.send({ op: 'list' })).book[0].qty, 3);
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.match(ui.note(), /^거래 기준과 내부 확인일을 저장했습니다\./);
  assert.match(ui.note(), /위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다\.$/);
  assert.deepEqual(ui.errors, []);
});

const RETURNED = '위쪽 견적칸과 문의 본문은 조건 변경 견적을 열기 전 내용으로 되돌렸습니다.';

test('오늘 확인할 거래나 지원 필요 거래를 열어 나올 때도 되돌린 것을 말한다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal({ due: TODAY });
  await ui.send({ op: 'markCase', rev: (await ui.send({ op: 'list' })).rev, alias: 'Kim1', code: 'D001', mark: 'help' });
  await ui.mount();
  const inquiry = ui.d('paid-inquiry');
  ui.type(inquiry, '새 손님 문의입니다');
  for (const [name, expected] of [['attention-open', RETURNED], ['reopen-case', `예외로 표시된 Kim1 / D001 거래를 다시 열었습니다. ${RETURNED}`]]) {
    await openEdit(ui);
    ui.type(inquiry, '3편으로 늘려 주세요');
    await ui.press(ui.j(name));
    assert.equal(inquiry.value, '새 손님 문의입니다', name);
    assert.equal(ui.note(), expected, name);
  }
});

test('고른 거래를 지우거나 다른 창이 지워 새 거래로 돌아갈 때도 까닭과 되돌린 것을 말한다', async (t) => {
  const ui = await desk(t);
  const key = { alias: 'Kim1', code: 'D001' };
  // 할 일이 끝난 거래라야 지울 수 있다
  const finish = async () => {
    const s = await ui.send({ op: 'list' });
    return ui.send({ op: 'finish', rev: s.rev, id: s.tasks[0].id, before: null, after: null });
  };
  await ui.saveDeal();
  await ui.mount();
  const inquiry = ui.d('paid-inquiry');
  ui.type(inquiry, '새 손님 문의입니다');
  await openEdit(ui);
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.send({ op: 'deleteCase', rev: (await finish()).rev, ...key, confirm: true });
  await ui.reload();
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.equal(ui.note(), `선택한 거래(Kim1 / D001)가 저장 목록에 없어 새 거래 등록으로 돌아갔습니다. ${RETURNED}`);

  await ui.saveDeal();
  await finish();
  await ui.reload();
  await openEdit(ui);
  ui.type(inquiry, '3편으로 늘려 주세요');
  await ui.press(ui.j('delete-open'));
  await ui.press(ui.j('delete-confirm'));
  assert.deepEqual((await ui.send({ op: 'list' })).book, []);
  assert.equal(inquiry.value, '새 손님 문의입니다');
  assert.equal(ui.note(), `완료된 거래 기록 1건을 삭제하고 목록을 갱신했습니다. ${RETURNED}`);
  assert.deepEqual(ui.errors, []);
});

test('내가 다시 볼 날짜는 거래 화면 어디서나 「내부 확인일」이라고만 부른다', async (t) => {
  const ui = await desk(t);
  await ui.saveDeal({ due: TODAY });
  const s = await ui.send({ op: 'list' });
  await ui.send({ op: 'markCase', rev: s.rev, alias: 'Kim1', code: 'D001', mark: 'help' });
  await ui.mount();
  // 입력칸 이름이 「내부 확인일」로 시작하고, 손님과 한 약속이 아니라고 말한다
  const labelOf = (node) => node.parentNode.textContent;
  for (const name of ['input-due', 'restore-due']) assert.match(labelOf(ui.j(name)), /^내부 확인일 \(/, name);
  assert.match(labelOf(ui.j('input-due')), /손님과 한 약속 아님/);
  const today = ui.j('attention-open').parentNode.parentNode.textContent;
  assert.equal(today.split('내부 확인일').length - 1, 2, today); // 까닭 한 줄과 미루기 단추
  assert.match(today, /내부 확인일\(2026-12-16\)이 되었습니다\./);
  await ui.press(ui.j('open-lookup'));
  assert.match(ui.j('case-item').textContent, /내부 확인일 2026-12-16/);
  assert.match(ui.j('priority-exceptions').textContent, /내부 확인일 2026-12-16/);
  await openEdit(ui);
  ui.type(ui.d('paid-inquiry'), '수량을 3편으로 변경 부탁드립니다');
  ui.type(ui.q('[data-job-qty]'), '3');
  await ui.press(ui.j('plan-case'));
  assert.match(ui.j('preview-panel').textContent, /내부 확인일 2026-12-16/);
  // 화면에 실린 모든 글(숨은 자리와 적힌 값까지)에 다른 이름이 남지 않는다
  const words = [];
  const walk = (n) => { if (n.nodeType === 3) words.push(n.data); else { if (n.inputValue) words.push(n.inputValue); for (const a of ['aria-label', 'placeholder', 'title']) if (n.getAttribute?.(a)) words.push(n.getAttribute(a)); n.childNodes.forEach(walk); } };
  walk(ui.q('[data-desk="paid-journey-host"]'));
  const all = words.join('\n');
  assert.doesNotMatch(all, /후속/);
  assert.doesNotMatch(all, /(?<!사용 )(?:금액과|지난|, )\s?기한/);
  // 단추를 눌러야 나오는 알림까지 원천에서 한 번 더 본다
  for (const file of ['solio-journey-view.mjs', 'solio-offer-tools.mjs', 'solio-offer-view.mjs']) {
    const src = fs.readFileSync(new URL(`../renderer/${file}`, import.meta.url), 'utf8').split('\n').filter((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line)).join('\n');
    assert.doesNotMatch(src, /후속/, file);
    assert.doesNotMatch(src, /기한/, file);
  }
});
