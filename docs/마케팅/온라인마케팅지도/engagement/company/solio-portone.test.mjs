import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortone } from './solio-portone.mjs';

// 번호와 열쇠는 실제와 같은 꼴로 쓴다(결제 so-<32자>-<달>-<차례>, 환불 sr-<32자>-<시도>). 포트원 멱등 열쇠는 16~256자다.
const config = { mode: 'TEST', storeId: 'fictional-store-for-tests', channelKey: 'fictional-channel-for-tests', secret: 'fictional-secret-for-tests' };
const order = { id: 'so-' + 'a'.repeat(32) + '-1-1', key: 'fixture_key', won: 19900, name: '솔리오 기본', customer: 'customer' };
const refund = { id: order.id, won: 400, remain: 700, reason: '솔리오 환불 sr-' + 'b'.repeat(32) + '-1', key: 'sr-' + 'b'.repeat(32) + '-1' };
const receipt = { status: 'PAID', storeId: config.storeId, channel: { type: 'TEST', key: config.channelKey },
  id: order.id, currency: 'KRW', amount: { total: 19900, paid: 19900, discount: 0, cancelled: 0 }, billingKey: order.key, paidAt: '2027-02-28T04:00:00Z' };
// 거절이나 기다림 결제의 답(명세의 FailedPayment, ReadyPayment, PayPendingPayment): 결제 시각이 없고 실제 결제액이 0원이다
const { paidAt: _paidAt, ...unpaid } = { ...receipt, amount: { ...receipt.amount, paid: 0 } };
const client = (data, status = 200) => createPortone({ ...config, fetcher: async () => Response.json(data, { status }) });

test('등록 카드 결제와 부분 취소는 번호를 따옴표로 감싸 보내고 취소 가능액을 지정한다', async () => {
  const calls = [];
  const pg = createPortone({ ...config, fetcher: async (url, init) => {
    const data = JSON.parse(init.body);
    calls.push({ url, ...init, data });
    return Response.json({ cancellation: { status: 'REQUESTED', id: 'cancel-1', totalAmount: data.amount, reason: data.reason } });
  } });
  assert.equal((await pg.charge(order)).kind, 'sent');
  assert.equal((await pg.cancel(refund)).kind, 'asked');
  for (const [i, call] of calls.entries()) {
    const key = i ? refund.key : order.id;
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.Authorization, 'PortOne ' + config.secret);
    assert.equal(call.headers['Idempotency-Key'], JSON.stringify(key));
    assert.ok(key.length >= 16 && key.length <= 256, key);
    assert.equal(call.url, 'https://api.portone.io/payments/' + order.id + (i ? '/cancel' : '/billing-key'));
  }
  assert.deepEqual(calls[0].data, { storeId: config.storeId, billingKey: order.key, channelKey: config.channelKey,
    orderName: order.name, customer: { id: order.customer }, amount: { total: 19900 }, currency: 'KRW' });
  assert.deepEqual(calls[1].data, { storeId: config.storeId, amount: 400, reason: refund.reason, requester: 'CUSTOMER', currentCancellableAmount: 700 });
});

test('명확한 거절과 우리 설정 탓은 명세의 상태 그대로 넷씩 가르고, 그 밖의 답은 조회로 정해질 때까지 모름이다', async () => {
  // 포트원 명세의 상태: 결제사 거절 502, 빌링키 없음 404, 이미 지운 빌링키 409, 거래 횟수 초과 400
  for (const [type, status] of [['PG_PROVIDER', 502], ['BILLING_KEY_NOT_FOUND', 404], ['BILLING_KEY_ALREADY_DELETED', 409], ['MAX_TRANSACTION_COUNT_REACHED', 400]]) {
    assert.deepEqual(await client({ type }, status).charge(order), { kind: 'refused', code: type });
  }
  for (const [type, status] of [['INVALID_REQUEST', 400], ['UNAUTHORIZED', 401], ['FORBIDDEN', 403], ['CHANNEL_NOT_FOUND', 404]]) {
    assert.deepEqual(await client({ type }, status).charge(order), { kind: 'ours', code: type });
  }
  // 이미 결제됨과 같은 열쇠의 요청이 처리 중인 409, 우리가 모르는 종류는 조회로 정한다
  for (const [type, status] of [['ALREADY_PAID', 409], ['IDEMPOTENCY_OUTSTANDING_REQUEST', 409], ['PAYMENT_SCHEDULE_ALREADY_EXISTS', 409], ['SOMETHING_NEW', 400]]) {
    assert.deepEqual(await client({ type }, status).charge(order), { kind: 'unknown' });
  }
  assert.equal((await client({ type: 'PAYMENT_NOT_FOUND' }, 404).payment(order.id)).kind, 'none');
  assert.equal((await client({ type: 'NOT_FOUND' }, 404).payment(order.id)).kind, 'unknown');
  // 아는 종류가 명세의 상태와 다르게 오면(인증 실패 401에 「빌링키 없음」 따위) 거절이나 지움, 없음으로 확정하지 않는다
  for (const [type, status] of [['BILLING_KEY_NOT_FOUND', 401], ['BILLING_KEY_NOT_FOUND', 400], ['PG_PROVIDER', 400], ['UNAUTHORIZED', 404],
    ['BILLING_KEY_ALREADY_DELETED', 404], ['INVALID_REQUEST', 409], ['MAX_TRANSACTION_COUNT_REACHED', 409]]) {
    assert.deepEqual(await client({ type }, status).charge(order), { kind: 'unknown' }, type + status);
    assert.deepEqual(await client({ type }, status).drop(order.key), { kind: 'unknown' }, type + status);
  }
  assert.deepEqual(await client({ type: 'BILLING_KEY_NOT_FOUND' }, 401).card(order.key), { kind: 'unknown' });
  assert.deepEqual(await client({ type: 'PAYMENT_NOT_FOUND' }, 400).payment(order.id), { kind: 'unknown' });
  assert.deepEqual(await client({ type: 'PAYMENT_ALREADY_CANCELLED' }, 400).cancel(refund), { kind: 'unknown' });
});

test('통신 단절과 시간 초과, 읽지 못하는 답, 처리 중과 서버 오류는 한 번만 보내고 판단을 보류한다', async () => {
  for (const respond of [() => { throw Error(); }, () => new Promise(() => {}), () => new Response('!'),
    () => Response.json({ type: 'IDEMPOTENCY_OUTSTANDING_REQUEST' }, { status: 409 }),
    ...[500, 503].map(status => () => Response.json({ type: 'PG_PROVIDER' }, { status })),
    // 요청 시간 초과와 속도 제한은 거절이 아니다
    ...[408, 429].map(status => () => Response.json({ type: 'TOO_MANY_REQUESTS' }, { status })),
    () => Response.json({ type: 'BAD_GATEWAY' }, { status: 502 })]) {
    let calls = 0;
    const pg = createPortone({ ...config, timeoutMs: 5, fetcher: () => { calls++; return respond(); } });
    // 함수마다 실제로 넘기는 값(주문, 환불, 빌링키, 결제 번호)을 주고, 부를 때마다 꼭 한 번만 보내는지 본다
    for (const [fn, arg] of [['charge', order], ['cancel', refund], ['drop', order.key], ['payment', order.id], ['card', order.key]]) {
      const before = calls;
      assert.equal((await pg[fn](arg)).kind, 'unknown', fn);
      assert.equal(calls - before, 1, fn);
    }
  }
});

test('시간이 지나 모름으로 끝낸 요청은 끊어서 연결을 붙잡아 두지 않는다', async () => {
  for (const [fn, arg] of [['charge', order], ['cancel', refund], ['drop', order.key], ['payment', order.id], ['card', order.key]]) {
    let signal;
    const pg = createPortone({ ...config, timeoutMs: 5, fetcher: (url, init) => { signal = init.signal; return new Promise(() => {}); } });
    assert.equal((await pg[fn](arg)).kind, 'unknown', fn);
    assert.equal(signal.aborted, true, fn);
  }
});

test('결제의 상점과 채널, 종류, 통화, 번호를 모두 대조한다', async () => {
  for (const delta of [{ storeId: 'wrong' }, { channel: { ...receipt.channel, type: 'LIVE' } },
    { channel: { ...receipt.channel, key: 'other' } }, { id: 'other' }, { currency: 'USD' }]) {
    assert.equal((await client({ ...receipt, ...delta }).payment(order.id)).kind, 'mismatch');
  }
  for (const [status, kind] of Object.entries({ READY: 'waiting', PAY_PENDING: 'waiting', FAILED: 'failed', UNKNOWN: 'unknown' })) {
    assert.equal((await client({ ...unpaid, status }).payment(order.id)).kind, kind);
  }
  // 실패와 대기 결제는 채널 칸이 없을 수 있다. 없으면 그대로 보고, 있는데 다르면 어긋난 것이다.
  const { channel: _, ...bare } = unpaid;
  assert.deepEqual(await client({ ...bare, status: 'FAILED', failure: { pgCode: 'LIMIT' } }).payment(order.id), { kind: 'failed', code: 'LIMIT', won: 19900, key: order.key });
  // 카드사의 거절 번호는 숫자로 시작해도 그대로 읽고, 꼴이 틀린 값만 버린다
  assert.equal((await client({ ...bare, status: 'FAILED', failure: { pgCode: '3021' } }).payment(order.id)).code, '3021');
  assert.equal((await client({ ...bare, status: 'FAILED', failure: { pgCode: 'bad code!' } }).payment(order.id)).code, 'FAILED');
  // 실패와 대기 결제도 금액과 빌링키를 돌려줘 부르는 쪽이 장부와 대조한다. 금액을 읽을 수 없으면 모름이다
  const { billingKey: __, ...keyless } = bare;
  assert.deepEqual(await client({ ...keyless, status: 'FAILED', amount: { ...bare.amount, total: 99000 } }).payment(order.id), { kind: 'failed', code: 'FAILED', won: 99000, key: null });
  assert.equal((await client({ ...bare, status: 'FAILED', amount: {} }).payment(order.id)).kind, 'unknown');
  // 기다림 결제도 READY와 PAY_PENDING 모두 총액과 빌링키를 돌려준다. 빌링키 칸이 없으면 null이다
  for (const status of ['READY', 'PAY_PENDING']) {
    assert.deepEqual(await client({ ...unpaid, status }).payment(order.id), { kind: 'waiting', won: 19900, key: order.key }, status);
    assert.deepEqual(await client({ ...keyless, status, amount: { ...bare.amount, total: 99000 } }).payment(order.id), { kind: 'waiting', won: 99000, key: null }, status);
  }
  // 돈이 나간 흔적이 없는 실패와 기다림 답도 채널 칸이 있는데 열쇠나 종류가 다르면 어긋난 것이다
  for (const status of ['FAILED', 'READY', 'PAY_PENDING']) {
    for (const channel of [{ ...unpaid.channel, key: 'other' }, { ...unpaid.channel, type: 'LIVE' }]) {
      assert.equal((await client({ ...unpaid, status, channel }).payment(order.id)).kind, 'mismatch', status + JSON.stringify(channel));
    }
  }
  assert.equal((await client({ ...bare, status: 'PAID' }).payment(order.id)).kind, 'mismatch');
  // 실패나 대기인데 돈이 나간 흔적(취소된 돈, 실제 결제액, 할인, 결제 시각)이 보이는 답은 거절이나 기다림으로 읽지 않는다
  const back = { status: 'SUCCEEDED', id: 'one', reason: 'one', totalAmount: 100 };
  for (const odd of [{ amount: { ...bare.amount, cancelled: 100 } }, { cancellations: [back] }, { amount: { ...bare.amount, paid: 19900 } },
    { amount: { ...bare.amount, paid: 100 } }, { amount: { ...bare.amount, discount: 100 } }, { paidAt: receipt.paidAt }]) {
    for (const status of ['FAILED', 'READY', 'PAY_PENDING']) {
      assert.equal((await client({ ...bare, status, ...odd }).payment(order.id)).kind, 'mismatch', status + JSON.stringify(odd));
    }
  }
  // 금액 칸이 빠졌거나 꼴이 틀리면, 취소 내역이 목록이 아니면 모름이다
  for (const odd of [{ amount: { ...bare.amount, paid: undefined } }, { amount: { ...bare.amount, discount: '0' } },
    { amount: { ...bare.amount, cancelled: undefined } }, { cancellations: 'x' }]) {
    for (const status of ['FAILED', 'READY']) assert.equal((await client({ ...bare, status, ...odd }).payment(order.id)).kind, 'unknown', status + JSON.stringify(odd));
  }
});

test('취소가 있는 결제에서도 완료와 대기를 구별하고, 상태와 취소 금액이 서로 맞지 않는 답은 어긋남으로 본다', async () => {
  const done = (id, won) => ({ status: 'SUCCEEDED', id, reason: id, totalAmount: won, taxFreeAmount: 0 });
  const asked = { status: 'REQUESTED', id: 'two', reason: 'second', totalAmount: 200 };
  const failed = { status: 'FAILED', id: 'four', reason: 'fourth', totalAmount: 300 };
  // 돌려받는 취소 항목은 항목마다 번호, 상태, 금액, 사유를 그대로 옮긴다. 누계에는 성공한 취소만 든다.
  // 실패한 취소도 빼지 않고 돌려준다(다음 날 새로 시도할지 정하는 자료다)
  for (const [status, list, want] of [
    ['PARTIAL_CANCELLED', [done('one', 100), asked], [['one', 'SUCCEEDED', 100, 'one'], ['two', 'REQUESTED', 200, 'second']]],
    ['CANCELLED', [done('one', 19800), done('three', 100)], [['one', 'SUCCEEDED', 19800, 'one'], ['three', 'SUCCEEDED', 100, 'three']]],
    ['PARTIAL_CANCELLED', [failed, done('one', 100)], [['four', 'FAILED', 300, 'fourth'], ['one', 'SUCCEEDED', 100, 'one']]],
  ]) {
    const total = list.filter(c => c.status === 'SUCCEEDED').reduce((n, c) => n + c.totalAmount, 0);
    const p = await client({ ...receipt, status, cancellations: list, amount: { ...receipt.amount, cancelled: total } }).payment(order.id);
    assert.equal(p.kind, 'paid');
    assert.equal(p.cancelledWon, total);
    assert.deepEqual(p.cancelled.map(c => [c.id, c.status, c.won, c.reason]), want);
    assert.equal(p.paidAt, Date.parse(receipt.paidAt));
    assert.equal(p.key, order.key);
  }
  // [1218d K4] 취소 시각은 끝난 시각(cancelledAt)을 먼저 읽고, 없으면 요청 시각(requestedAt)을 읽는다.
  // 결제 시각과 같이 없는 날(2월 30일)은 3월로 넘기지 않고 읽지 못한 것(null)으로 둔다
  const timed = await client({ ...receipt, status: 'PARTIAL_CANCELLED', amount: { ...receipt.amount, cancelled: 200 }, cancellations: [
    { ...done('one', 100), cancelledAt: '2027-02-28T05:00:00Z', requestedAt: '2027-02-28T04:30:00Z' },
    { ...asked, requestedAt: '2027-02-28T04:40:00+09:00' },
    { ...done('three', 100), cancelledAt: '2027-02-30T00:00:00Z' },
  ] }).payment(order.id);
  assert.equal(timed.kind, 'paid');
  assert.deepEqual(timed.cancelled.map(c => [c.id, c.at]),
    [['one', Date.parse('2027-02-28T05:00:00Z')], ['two', Date.parse('2027-02-27T19:40:00Z')], ['three', null]]);
  assert.equal((await client({ ...receipt, cancellations: [asked] }).payment(order.id)).kind, 'paid');
  for (const odd of [
    { status: 'CANCELLED', cancellations: [done('one', 100)] },
    { status: 'PARTIAL_CANCELLED', cancellations: [] },
    { status: 'PAID', cancellations: [done('one', 100)] },
    { status: 'PARTIAL_CANCELLED', cancellations: [done('one', 3000)], amount: { ...receipt.amount, cancelled: 10000 } },
    { status: 'CANCELLED', cancellations: [done('one', 3000)], amount: { ...receipt.amount, cancelled: 19900 } },
    // 결제액보다 많이 취소된 답
    { status: 'PARTIAL_CANCELLED', cancellations: [done('one', 20000)], amount: { ...receipt.amount, cancelled: 20000 } },
    // 같은 취소 내역이 두 번 오거나 번호가 없는 답
    { status: 'CANCELLED', cancellations: [done('one', 9950), done('one', 9950)], amount: { ...receipt.amount, cancelled: 19900 } },
    { status: 'PARTIAL_CANCELLED', cancellations: [{ ...done('one', 100), id: undefined }], amount: { ...receipt.amount, cancelled: 100 } },
    // 실제 결제액이 총액과 다르거나 할인이 있는 답
    { amount: { ...receipt.amount, paid: 0 } },
    { amount: { ...receipt.amount, paid: 19800, discount: 100 } },
  ]) assert.equal((await client({ ...receipt, ...odd }).payment(order.id)).kind, 'mismatch', JSON.stringify(odd));
  // 취소된 면세액은 취소 누계에 든다. 누계보다 많으면 어긋난 답이고, 읽을 수 없으면 모름이다. 칸이 없으면 0으로 본다.
  // 성공한 항목의 면세액 합은 취소된 면세액과 같고, 항목마다 면세액은 그 항목의 취소액을 넘지 않는다
  const taxed = (cancelledTaxFree, taxFreeAmount = cancelledTaxFree) => client({ ...receipt, status: 'PARTIAL_CANCELLED',
    cancellations: [{ ...done('one', 3000), taxFreeAmount }], amount: { ...receipt.amount, cancelled: 3000, cancelledTaxFree } }).payment(order.id);
  assert.deepEqual([(await taxed(3000)).kind, (await taxed(3000)).cancelledWon, (await taxed(0)).kind], ['paid', 3000, 'paid']);
  assert.equal((await taxed(3001)).kind, 'mismatch');
  for (const odd of [-1, 1.5, '0', null]) assert.equal((await taxed(odd)).kind, odd === null ? 'paid' : 'unknown', String(odd));
  for (const [whole, item] of [[0, 3001], [0, 100], [100, 0], [3000, 2999]]) assert.equal((await taxed(whole, item)).kind, 'mismatch', whole + '/' + item);
  for (const item of [-1, 'x', 1.5]) assert.equal((await taxed(0, item)).kind, 'unknown', String(item));
  // 아직 요청 중인 항목의 면세액은 합에 들지 않지만, 그 항목의 취소액을 넘으면 어긋난 답이다
  const pending = taxFreeAmount => client({ ...receipt, cancellations: [{ status: 'REQUESTED', id: 'r', reason: 'r', totalAmount: 400, taxFreeAmount }] }).payment(order.id);
  assert.deepEqual([(await pending(400)).kind, (await pending(401)).kind], ['paid', 'mismatch']);
  // 사유는 우리 환불과 바깥 취소를 가르는 칸이다. 글이 아니거나 빠지면 바깥 취소로 넘기지 않고 사람이 본다
  for (const reason of [undefined, null, 7, { refund: 'sr' }]) {
    const one = { ...done('one', 400), reason };
    assert.equal((await client({ ...receipt, status: 'PARTIAL_CANCELLED', cancellations: [one], amount: { ...receipt.amount, cancelled: 400 } })
      .payment(order.id)).kind, 'mismatch', JSON.stringify(reason));
  }
  // 실패나 대기 결제에 취소된 면세액이 보이면 돈이 나간 흔적이다
  for (const status of ['FAILED', 'READY', 'PAY_PENDING']) {
    assert.equal((await client({ ...unpaid, status, amount: { ...unpaid.amount, cancelledTaxFree: 100 } }).payment(order.id)).kind, 'mismatch', status);
    assert.equal((await client({ ...unpaid, status, amount: { ...unpaid.amount, cancelledTaxFree: 0 } }).payment(order.id)).kind, status === 'FAILED' ? 'failed' : 'waiting', status);
    assert.equal((await client({ ...unpaid, status, amount: { ...unpaid.amount, cancelledTaxFree: 'x' } }).payment(order.id)).kind, 'unknown', status);
  }
  // 명세의 필수 칸인 취소 누계가 빠진 답은 0으로 치지 않는다
  assert.equal((await client({ ...receipt, amount: { total: 19900, paid: 19900, discount: 0 } }).payment(order.id)).kind, 'unknown');
  // 실제 결제액과 할인액도 필수 칸이다
  for (const field of ['paid', 'discount']) {
    const { [field]: _gone, ...amount } = receipt.amount;
    assert.equal((await client({ ...receipt, amount }).payment(order.id)).kind, 'unknown', field);
  }
});

test('결제됨은 결제 시각이 꼭 있고 취소 항목의 상태는 명세의 셋뿐이다. 읽지 못하면 다른 날로 세지 않고 모름이다', async () => {
  const { paidAt: _gone, ...timeless } = receipt;
  assert.equal((await client(timeless).payment(order.id)).kind, 'unknown', '결제됨인데 결제 시각이 없다');
  for (const paidAt of ['later', '1', '2027-02-28', '1969-12-31T00:00:00Z', 0, -1, 1_800_000_000_000, null,
    // 없는 날짜나 범위 밖의 시각은 다음 날이나 다음 달로 넘기지 않는다
    '2027-02-30T00:00:00Z', '2027-02-29T04:00:00Z', '2027-13-01T00:00:00Z', '2027-02-28T24:00:00Z', '2027-02-28T23:60:00Z',
    '2027-02-28T23:59:60Z', '2027-02-28T13:00:00+24:00', '2027-02-28T13:00:00+09:60']) {
    assert.equal((await client({ ...receipt, paidAt }).payment(order.id)).kind, 'unknown', String(paidAt));
  }
  assert.equal((await client({ ...receipt, paidAt: '2028-02-29T04:00:00.250Z' }).payment(order.id)).paidAt, Date.parse('2028-02-29T04:00:00.250Z'), '윤날은 그대로 읽는다');
  assert.equal((await client({ ...receipt, paidAt: '2027-02-28T13:00:00+09:00' }).payment(order.id)).paidAt, Date.parse(receipt.paidAt));
  // 취소된 결제에는 결제 시각이 없을 수 있다. 그때는 비워 돌려주고 장부가 보낸 때로 센다
  const all = { status: 'SUCCEEDED', id: 'one', reason: 'one', totalAmount: 19900 };
  const gone = await client({ ...timeless, status: 'CANCELLED', cancellations: [all], amount: { ...receipt.amount, cancelled: 19900 } }).payment(order.id);
  assert.deepEqual([gone.kind, gone.paidAt], ['paid', null]);
  assert.equal((await client({ ...timeless, status: 'CANCELLED', cancellations: [all], amount: { ...receipt.amount, cancelled: 19900 }, paidAt: 'later' })
    .payment(order.id)).kind, 'unknown', '있는데 읽지 못하면 모름이다');
  // 모르는 취소 상태는 0원으로 치지 않는다
  for (const status of [undefined, 'CANCELLED', 'succeeded']) {
    const one = { id: 'c1', reason: 'c1', totalAmount: 400, status };
    assert.equal((await client({ ...receipt, cancellations: [one] }).payment(order.id)).kind, 'unknown', String(status));
  }
  // 빌링키 칸이 없거나 null이면 없는 것으로 돌려주고(장부는 빌링키가 맞지 않는 결제됨을 어긋남으로 본다), 있는데 글이 아니거나 비었으면 어긋난 답이다
  const { billingKey: _key, ...keyless } = receipt;
  assert.equal((await client(keyless).payment(order.id)).key, null);
  assert.equal((await client({ ...receipt, billingKey: null }).payment(order.id)).key, null);
  for (const billingKey of [7, '', {}, true]) {
    assert.equal((await client({ ...receipt, billingKey }).payment(order.id)).kind, 'mismatch', JSON.stringify(billingKey));
    for (const status of ['FAILED', 'READY']) {
      assert.equal((await client({ ...unpaid, status, billingKey }).payment(order.id)).kind, 'mismatch', status + JSON.stringify(billingKey));
    }
  }
});

test('취소 답은 이번에 보낸 금액과 사유가 그대로 돌아올 때만 결과로 읽는다', async () => {
  const answer = cancellation => client({ cancellation }).cancel(refund);
  const mine = { id: 'cancel-1', totalAmount: refund.won, reason: refund.reason };
  assert.equal((await answer({ status: 'SUCCEEDED', ...mine })).kind, 'done');
  assert.equal((await answer({ status: 'REQUESTED', ...mine })).kind, 'asked');
  assert.deepEqual(await answer({ status: 'FAILED', ...mine }), { kind: 'refused', code: 'FAILED' });
  // 금액이나 사유가 다르거나 빠진 답은 완료, 요청, 실패 어느 상태로 와도 결과로 읽지 않고 조회로 정한다
  for (const status of ['SUCCEEDED', 'REQUESTED', 'FAILED']) {
    for (const odd of [{ ...mine, totalAmount: 100 }, { ...mine, reason: '솔리오 환불 sr-' + 'c'.repeat(32) + '-1' },
      { id: mine.id, reason: mine.reason }, { id: mine.id, totalAmount: mine.totalAmount }, {},
      // 취소 내역 번호가 없거나 꼴이 틀린 답은 조회도 어긋남으로 보니 여기서도 결과로 읽지 않는다
      { ...mine, id: undefined }, { ...mine, id: '' }, { ...mine, id: 7 },
      // [1218e GA5] 항목의 면세액도 조회와 같이 읽는다. 읽을 수 없거나 그 항목의 취소액을 넘으면 결과로 읽지 않는다
      { ...mine, taxFreeAmount: mine.totalAmount + 1 }, { ...mine, taxFreeAmount: -1 }, { ...mine, taxFreeAmount: '0' }, { ...mine, taxFreeAmount: 1.5 }]) {
      assert.equal((await answer({ status, ...odd })).kind, 'unknown', status + JSON.stringify(odd));
    }
  }
  // 면세액이 없거나 0이거나 취소액 안이면 그대로 결과로 읽는다
  for (const taxFreeAmount of [undefined, null, 0, mine.totalAmount]) {
    assert.equal((await answer({ status: 'SUCCEEDED', ...mine, taxFreeAmount })).kind, 'done', String(taxFreeAmount));
  }
  // 취소의 거절은 명세의 상태 그대로 읽고, 같은 열쇠가 처리 중이면 모름이다
  for (const [type, status] of [['PG_PROVIDER', 502], ['MAX_CANCEL_COUNT_REACHED', 409], ['CANCELLABLE_AMOUNT_CONSISTENCY_BROKEN', 409]]) {
    assert.deepEqual(await client({ type }, status).cancel(refund), { kind: 'refused', code: type });
  }
  assert.equal((await client({ type: 'IDEMPOTENCY_OUTSTANDING_REQUEST' }, 409).cancel(refund)).kind, 'unknown');
  // 명세에 없는 종류나 꼴이 틀린 종류는 거절로 확정하지 않고 같은 열쇠로 조회해 정한다
  for (const [type, status] of [['SOMETHING_NEW', 409], ['lower-case', 400], ['BILLING_KEY_NOT_FOUND', 404]]) {
    assert.equal((await client({ type }, status).cancel(refund)).kind, 'unknown', type);
  }
});

test('카드의 끝 네 자리만 취하고 발급 상태와 상점, 채널을 확인한다', async () => {
  const data = { storeId: config.storeId, status: 'ISSUED', billingKey: order.key, channels: [receipt.channel], customer: { id: 'customer' },
    methods: [{ type: 'BillingKeyPaymentMethodCard', card: { name: '가상카드', number: '****-****-****-1234' } }] };
  assert.deepEqual(await client(data).card(order.key), { kind: 'ok', name: '가상카드', last4: '1234',
    customerId: 'customer', channelKey: config.channelKey, channelType: 'TEST' });
  // 앞자리 일부가 보이는 번호에서도 끝 네 자리만 남긴다
  const partly = [{ type: 'BillingKeyPaymentMethodCard', card: { name: '가상카드', number: '1111-22**-****-5678' } }];
  assert.equal((await client({ ...data, methods: partly }).card(order.key)).last4, '5678');
  assert.equal((await client({ ...data, methods: [] }).card(order.key)).name, '');
  // 카드가 아닌 수단만 있으면 등록으로 보지 않는다. 같은 채널 열쇠의 종류가 다르면 그 까닭을 함께 알린다.
  assert.equal((await client({ ...data, methods: [{ type: 'BillingKeyPaymentMethodMobile', mobile: {} }] }).card(order.key)).kind, 'mismatch');
  assert.deepEqual(await client({ ...data, channels: [{ ...receipt.channel, type: 'LIVE' }] }).card(order.key), { kind: 'mismatch', why: 'type', customerId: 'customer' });
  // 다른 상점이나 다른 빌링키, 아직 발급되지 않은 키, 종류를 읽을 수 없는 채널의 답이면 어긋남으로만 본다(그 답으로 벌을 닫지 않는다)
  for (const delta of [{ storeId: 'other' }, { billingKey: 'other_key' }, { status: 'WAITING' }]) {
    assert.deepEqual(await client({ ...data, ...delta, channels: [{ ...receipt.channel, type: 'LIVE' }] }).card(order.key), { kind: 'mismatch' });
  }
  for (const type of [undefined, 'live', 7]) {
    assert.deepEqual(await client({ ...data, channels: [{ key: config.channelKey, type }] }).card(order.key), { kind: 'mismatch' }, String(type));
    // [1218e GA6] 같은 채널 열쇠의 항목 가운데 종류를 읽을 수 없는 것이 섞이면, 맞는 종류의 항목이 함께 있어도 받지 않고 벌도 닫지 않는다
    for (const channels of [[receipt.channel, { key: config.channelKey, type }], [{ key: config.channelKey, type }, receipt.channel],
      [{ ...receipt.channel, type: 'LIVE' }, { key: config.channelKey, type }]]) {
      assert.deepEqual(await client({ ...data, channels }).card(order.key), { kind: 'mismatch' }, String(type) + JSON.stringify(channels));
    }
  }
  // 다른 채널 열쇠의 항목은 종류를 읽을 수 없어도 상관하지 않는다
  assert.equal((await client({ ...data, channels: [receipt.channel, { key: 'other', type: undefined }, null] }).card(order.key)).kind, 'ok');
  // 수단 칸이 없으면 받고, 있는데 목록이 아니면 어떤 수단인지 알 수 없어 받지 않는다
  for (const methods of [{ type: 'BillingKeyPaymentMethodMobile', mobile: {} }, 'card', 7]) {
    assert.deepEqual(await client({ ...data, methods }).card(order.key), { kind: 'mismatch' }, JSON.stringify(methods));
  }
  assert.equal((await client({ ...data, methods: undefined }).card(order.key)).kind, 'ok');
  // 발급 완료 답의 빌링키는 필수이고 물은 키와 같아야 한다
  for (const delta of [{ status: 'WAITING' }, { storeId: 'other' }, { channels: [] }, { channels: [{ ...receipt.channel, type: 'LIVE' }] },
    { billingKey: undefined }, { billingKey: 'other_key' }]) {
    assert.equal((await client({ ...data, ...delta }).card(order.key)).kind, 'mismatch');
  }
  // 고객 번호는 글이어야 한다. 숫자나 객체, 빈 글로 오면 누구의 카드인지 가릴 수 없어 받지 않는다
  for (const customer of [{ id: 123 }, { id: {} }, { id: '' }, {}, null]) {
    assert.deepEqual(await client({ ...data, customer }).card(order.key), { kind: 'mismatch' }, JSON.stringify(customer));
  }
  assert.equal((await client({ type: 'BILLING_KEY_NOT_FOUND' }, 404).card(order.key)).kind, 'gone');
  assert.equal((await client({ ...data, status: 'DELETED' }).card(order.key)).kind, 'gone');
  // 이미 지웠거나 없는 키를 지우는 답(409, 404)은 지운 것으로 친다. 결제사의 거절(502)은 다시 해 본다.
  assert.equal((await client({ type: 'BILLING_KEY_ALREADY_DELETED' }, 409).drop(order.key)).kind, 'done');
  assert.equal((await client({ type: 'BILLING_KEY_NOT_FOUND' }, 404).drop(order.key)).kind, 'done');
  assert.equal((await client({ type: 'PG_PROVIDER' }, 502).drop(order.key)).kind, 'refused');
  // 지우기는 상점 번호를 붙인 그 빌링키 주소로 DELETE를 인증 헤더와 함께 보내고, 명세의 성공 답(200과 지운 시각)일 때만 끝난 것으로 친다.
  // 지운 시각이 없거나 다른 2xx 답은 모름으로 두고 다시 지운다
  const calls = [];
  const deleting = createPortone({ ...config, fetcher: async (url, init) => {
    calls.push([init.method, url, init.headers.Authorization]);
    return Response.json({ deletedAt: '2027-02-01T00:00:00Z' });
  } });
  assert.equal((await deleting.drop(order.key)).kind, 'done');
  assert.deepEqual(calls, [['DELETE', 'https://api.portone.io/billing-keys/' + order.key + '?storeId=' + config.storeId, 'PortOne ' + config.secret]]);
  for (const [data, status] of [[{}, 200], [{ deletedAt: 'later' }, 200], [{ deletedAt: '2027-02-30T00:00:00Z' }, 200], [{ deletedAt: '2027-02-01T00:00:00Z' }, 202], [{}, 202]]) {
    assert.equal((await client(data, status).drop(order.key)).kind, 'unknown', status + JSON.stringify(data));
  }
  const empty = createPortone({ ...config, fetcher: async () => new Response(null, { status: 204 }) });
  assert.equal((await empty.drop(order.key)).kind, 'unknown');
});

test('결제 조회와 카드 조회도 상점 번호를 붙인 그 주소로 GET을 인증 헤더와 함께 보낸다', async () => {
  const calls = [];
  const look = data => createPortone({ ...config, fetcher: async (url, init) => {
    calls.push([init.method, url, init.headers.Authorization, init.body]);
    return Response.json(data);
  } });
  assert.equal((await look(receipt).payment(order.id)).kind, 'paid');
  const card = { storeId: config.storeId, status: 'ISSUED', billingKey: order.key, channels: [receipt.channel], customer: { id: 'customer' } };
  assert.equal((await look(card).card(order.key)).kind, 'ok');
  const query = '?storeId=' + config.storeId, auth = 'PortOne ' + config.secret;
  assert.deepEqual(calls, [
    ['GET', 'https://api.portone.io/payments/' + order.id + query, auth, undefined],
    ['GET', 'https://api.portone.io/billing-keys/' + order.key + query, auth, undefined],
  ]);
});

test('읽지 않고 돌려보내는 답(408, 429, 502가 아닌 5xx)은 본문을 끊어 연결을 놓아준다', async () => {
  for (const status of [408, 429, 500, 503]) {
    let cancelled = false;
    const body = new ReadableStream({ pull() { return new Promise(() => {}); }, cancel() { cancelled = true; } });
    const pg = createPortone({ ...config, timeoutMs: 1000, fetcher: async () => new Response(body, { status }) });
    assert.equal((await pg.payment(order.id)).kind, 'unknown');
    await new Promise(done => setImmediate(done));
    assert.equal(cancelled, true, String(status));
  }
});

test('결제 조회 답의 칸을 모두 섞은 388,800가지 가운데 앞뒤가 맞지 않는 답은 결제됨, 거절, 기다림으로 읽지 않는다', async () => {
  // 상태 9, 총액 6, 실제 결제액 4, 할인 3, 취소 누계 5, 취소 내역 12, 채널 5, 결제 시각 2가지를 모두 곱한다. 결제됨은 채널, 금액 칸(할인 없이 실제 결제액이 총액과 같음),
  // 취소 내역(번호가 겹치지 않고 상태가 명세의 셋이며 성공한 취소의 합이 누계와 같음), 결제 시각(결제됨에는 꼭 있음)과 상태가 모두 맞을 때만,
  // 거절과 기다림은 돈이 나간 흔적(실제 결제액, 할인, 취소, 결제 시각)이 없고 상태가 그 둘일 때만이다.
  // 총액이 장부의 금액과 같은지는 부르는 쪽(결제 장부)이 본다. 그래서 0원으로 앞뒤가 맞는 답도 이 층에서는 결제됨이다
  let body;
  // 비운 칸(undefined)은 JSON에서 빠진 칸과 같게 읽힌다. 답마다 JSON을 만들지 않고 그대로 돌려준다
  const pg = createPortone({ ...config, fetcher: async () => ({ status: 200, json: async () => body }) });
  // 취소 내역 칸이 없는 정상 결제됨은 그대로 결제됨이다
  assert.deepEqual(await client(receipt).payment(order.id),
    { kind: 'paid', won: 19900, paidAt: Date.parse(receipt.paidAt), key: order.key, cancelled: [], cancelledWon: 0 });
  const statuses = ['PAID', 'PARTIAL_CANCELLED', 'CANCELLED', 'FAILED', 'READY', 'PAY_PENDING', 'VIRTUAL_ACCOUNT_ISSUED', 'weird', undefined];
  const totals = [19900, 0, -1, 19900.5, '19900', undefined], paids = [19900, 0, 9950, undefined], discounts = [0, 100, undefined];
  const cancelleds = [0, 9950, 19900, 20000, undefined], stamps = [receipt.paidAt, undefined];
  // 취소 항목에는 명세의 필수 칸인 사유가 있다(사유가 없는 항목은 위 시험이 따로 본다)
  const half = (id, status = 'SUCCEEDED') => ({ id, totalAmount: 9950, status, reason: id });
  const lists = [undefined, [], [half('a')], [{ id: 'a', totalAmount: 19900, status: 'SUCCEEDED', reason: 'a' }], [half('a'), half('a')], [half('a'), half('b')],
    [half('a', 'REQUESTED')], [half('a', 'FAILED')], [half('a', 'WEIRD')], [{ totalAmount: 9950, status: 'SUCCEEDED', reason: 'x' }], 'x', [null]];
  const channels = [{ type: 'TEST', key: config.channelKey }, { type: 'LIVE', key: config.channelKey }, { type: 'TEST', key: 'other' }, undefined, null];
  const count = {}, odd = [];
  for (const status of statuses) for (const total of totals) for (const paid of paids) for (const discount of discounts)
    for (const cancelled of cancelleds) for (const cancellations of lists) for (const channel of channels) for (const paidAt of stamps) {
      body = { ...receipt, status, channel, amount: { total, paid, discount, cancelled }, cancellations, paidAt };
      const out = await pg.payment(order.id);
      count[out.kind] = (count[out.kind] || 0) + 1;
      const list = Array.isArray(cancellations) ? cancellations : cancellations === undefined ? [] : null;
      const sum = list && list.every(c => c) ? list.filter(c => c.status === 'SUCCEEDED').reduce((n, c) => n + c.totalAmount, 0) : NaN;
      const ids = !!list && list.every(c => c && typeof c.id === 'string') && new Set(list.map(c => c.id)).size === list.length;
      const states = !!list && list.every(c => c && ['SUCCEEDED', 'REQUESTED', 'FAILED'].includes(c.status));
      const ours = channel?.type === 'TEST' && channel.key === config.channelKey, money = Number.isSafeInteger(total) && total >= 0;
      // 앞뒤가 맞는 답은 꼭 그 결과로 읽고(모름이나 어긋남으로 버리지 않는다), 맞지 않는 답은 결과로 읽지 않는다
      const paidOk = ours && money && paid === total && discount === 0 && cancelled === sum && ids && states && (paidAt !== undefined || status !== 'PAID') &&
        (status === 'PAID' ? cancelled === 0 : status === 'CANCELLED' ? cancelled === total && cancelled > 0 : status === 'PARTIAL_CANCELLED' && cancelled > 0 && cancelled < total);
      const waitOk = (channel == null || ours) && money && paid === 0 && discount === 0 && cancelled === 0 && paidAt === undefined &&
        (cancellations === undefined || (Array.isArray(cancellations) && !cancellations.length)) && ['FAILED', 'READY', 'PAY_PENDING'].includes(status);
      const want = paidOk ? 'paid' : waitOk ? (status === 'FAILED' ? 'failed' : 'waiting') : null;
      if (want ? out.kind !== want : !['mismatch', 'unknown'].includes(out.kind)) odd.push([out.kind, want, body]);
    }
  assert.equal(Object.values(count).reduce((n, k) => n + k, 0), 388800);
  assert.deepEqual(odd.slice(0, 3), [], '앞뒤가 맞는 답을 버렸거나 맞지 않는 답을 결과로 읽었다');
  assert.ok(count.paid > 0 && count.failed > 0 && count.waiting > 0, JSON.stringify(count));
});

test('돌려줄 금액이 없거나 남은 금액을 넘으면 취소를 보내지 않는다(금액이 빠지면 남은 금액 전부가 취소된다)', async () => {
  let calls = 0;
  const pg = createPortone({ ...config, fetcher: async () => { calls++; return Response.json({}); } });
  for (const delta of [{ won: undefined }, { won: 0 }, { won: -1 }, { won: 400.5 }, { won: 701 }, { remain: undefined }]) {
    assert.deepEqual(await pg.cancel({ ...refund, ...delta }), { kind: 'refused', code: 'AMOUNT' }, JSON.stringify(delta));
  }
  assert.equal(calls, 0);
});
