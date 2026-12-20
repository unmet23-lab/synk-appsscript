// 「내 가게」 맡기기를 단추에서 회사 서버까지 한 줄로 잇는다: 화면 모델(handInput) → 앱 본체(solio-hand.cjs) → 서버(solio-orders.mjs).
// 서버가 주는 상태의 칸과 앱이 받는 칸, 앱이 보내는 입력과 서버가 받는 입력, 서버가 받는 결과물 주소와 앱이 여는 주소가 어긋나면 여기서 걸린다.
// SYNK의 관리 동작은 관리 길(admin)로 보낸다. 울트라 할인은 남은 원(s.off)만 세는 가짜 요금제로 준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { Store } from './store.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioOrders } from './solio-orders.mjs';
import { SOLIO_ORDERS as O } from './solio-plans.mjs';
import { atHour, addDays, kstDay } from './solio-plan-math.mjs';

const root = new URL('../../../../../', import.meta.url), app = new URL('desktop/src/solio-hand.cjs', root);
// 회사 서버 격리 배포 컨테이너(/candidate/)에는 desktop이 없다. 그 밖의 자리에서 파일이 사라지면 조용히 넘기지 않고 실패한다.
const skip = existsSync(new URL('release-manifest.json', root)) && !existsSync(app) ? '앱 파일이 없는 배포 컨테이너' : false;
const USER = 'dddddddd-aaaa-4000-8000-000000000001', PAY = 'sc-' + 'c3'.repeat(16) + '-1', DAY = 86400000;
// 붙여 넣은 글에 섞여 오는 보이지 않는 글자. 이 파일에 글자 그대로 두지 않는다
const ZW = String.fromCharCode(0x200b), RLO = String.fromCharCode(0x202e), BEL = String.fromCharCode(7);
// 내 가게 정보. 확인 필요 표시, 줄바꿈과 보이지 않는 글자가 섞여도 요청서는 서버가 받는 한 줄 글이 된다
const SHOP = {
  identity: { brandName: '가상 빵집', oneLiner: '아침마다\n굽는 [확인 필요] 동네 빵집' + ZW, industry: '베이커리' },
  essence: { products: ['소금빵', '[확인 필요]', '바게트'] },
  audience: { targetCustomers: '근처 직장인', channels: ['인스타그램', '네이버 지도'] },
  taste: { brandMood: '따뜻하게', avoidStyle: '과한 필터', avoidColors: '형광색' },
};
const photoQuote = { n: 1200, days: 3, fixes: 1, gets: '제품을 든 사진 5장', say: '로고 파일을 보내 주세요' };

async function setup(t) {
  const { createSolioHand, safeLink } = createRequire(import.meta.url)('../../../../../desktop/src/solio-hand.cjs');
  const model = await import('../../../../../desktop/renderer/solio-hand-model.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'solio-orders-contract-')), store = new Store(dir);
  const s = { time: atHour('2027-01-31', 12), off: 0, opened: [], answer: null, model, safeLink, state: null, key: '' };
  const now = () => s.time;
  const credits = s.credits = createSolioCredits({ store, now, mode: 'TEST' });
  const orders = s.orders = createSolioOrders({ store, credits, now,
    billing: { sellable: () => true, discountLeft: () => s.off,
      useDiscount: (user, won) => { assert.ok(won > 0 && won <= s.off); s.off -= won; return 'period-1'; },
      undoDiscount: (user, won, mark) => { assert.deepEqual([user, mark], [USER, 'period-1']); s.off += won; } },
    identity: async req => req.user, body: async req => req.data, clientAddress: req => req.user,
    send: (res, status, data) => Object.assign(res, { status, data }) });
  const hand = s.hand = createSolioHand({
    getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: USER } }), getAccessToken: async () => 'synthetic-token', now,
    fetcher: async (url, init) => {
      const lost = s.lose;
      s.lose = false;
      const res = {}, req = { method: init.method, headers: { 'content-type': init.headers['Content-Type'] }, data: JSON.parse(init.body), user: USER };
      assert.equal(await orders(req, res, new URL(url)), true);
      s.answer = JSON.parse(JSON.stringify(res.data));
      // 서버는 받았는데 답이 오는 길에 끊긴 것
      if (lost) throw new Error('끊김');
      return { ok: res.status === 200, status: res.status, body: null, text: async () => JSON.stringify(res.data) };
    },
    openExternal: async link => { s.opened.push(link); }, setTimer: () => ({ unref() {} }), clearTimer: () => {},
  });
  t.after(() => {
    hand.dispose();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  s.brief = model.briefFrom({ state: 'ready', doc: SHOP });
  // 앱이 거른 상태가 서버가 준 상태와 칸까지 같아야 한다. 칸이 하나라도 빠지거나 꼴이 다르면 화면은 맡긴 일을 읽지 못한다.
  s.look = async () => {
    const got = await hand.snapshot({ fresh: true });
    assert.equal(got.ok, true, JSON.stringify([got.code, s.answer]));
    assert.deepEqual(got.hand, s.answer.status);
    s.state = got.hand;
    s.key = got.key;
    return got.hand;
  };
  // 펼친 카드에 실제로 선 단추(내 가게 정보 고치기는 빼고)
  s.buttons = () => {
    const section = model.handSection(s.state, s.brief, { open: true, read: 'ok' }, s.time);
    return (section?.card?.rows || []).flatMap(r => r.acts || []).map(a => a.arg).filter(arg => !arg.startsWith('hand:field:'));
  };
  // 펼친 카드에 적힌 글을 모두 이은 것
  s.words = () => JSON.stringify(model.handSection(s.state, s.brief, { open: true, read: 'ok' }, s.time)).replaceAll('\\n', ' ');
  // 화면에 선 단추만 누른다. 문제 알리기의 까닭(why)은 묻는 자리에서 붙는다
  s.press = async (arg, extra = {}) => {
    assert.ok(s.buttons().includes(arg), arg + ' 단추가 없다: ' + s.buttons().join(' '));
    const input = model.handInput(arg, s.state, s.brief, s.time);
    assert.ok(input, arg + ' 보낼 값이 없다');
    const result = await hand.act({ key: s.key, ...input, ...extra });
    assert.equal(result.ok, true, arg + ' ' + JSON.stringify([result.code, s.answer]));
    assert.deepEqual(result.hand, s.answer.status);
    s.state = result.hand;
    return result.hand;
  };
  s.ask = async kind => {
    const before = new Set(s.state.orders.map(o => o.id));
    await s.press('hand:ask:' + kind);
    const fresh = s.state.orders.filter(o => !before.has(o.id));
    assert.equal(fresh.length, 1);
    return fresh[0].id;
  };
  s.order = id => s.state.orders.find(o => o.id === id);
  let seq = 0;
  s.staff = (id, op, data = {}) => {
    const row = orders.admin({ op: 'get', id }, 'contract-staff').row;
    return orders.admin({ op, id, rev: row.rev, rid: 'staff-request-' + (++seq), ...data }, 'contract-staff');
  };
  s.give = n => assert.deepEqual(credits.give(USER, { id: PAY, kind: 'bought', n, until: s.time + 365 * DAY, pay: PAY }), { ok: true, again: false });
  return s;
}

test('사장님이 일을 맡기고 SYNK가 받아 넘기고 사장님이 확인하면 끝난다. 화면 단추가 만든 입력을 서버가 그대로 받는다', { skip }, async t => {
  const s = await setup(t);
  assert.equal(s.brief.state, 'ready');
  await s.look();
  assert.deepEqual(s.buttons(), ['hand:ask:s15', 'hand:ask:photo']);
  assert.equal(s.state.ever, false);
  // 요청서는 내 가게 정보에서 옮긴 그대로 서버에 선다
  const id = await s.ask('photo');
  assert.equal(s.state.ever, true);
  assert.deepEqual([s.order(id).state, s.order(id).brief], ['asked', s.brief.brief]);
  assert.equal(s.order(id).brief.line, '아침마다 굽는 동네 빵집');
  assert.deepEqual(s.buttons(), ['hand:withdraw:' + id, 'hand:ask:s15'], '열린 일이 있는 종류는 다시 보낼 수 없다');

  // 견적이 오면 충전한 크레딧이 모자란 동안에는 맡기기 대신 충전 단추가 선다
  assert.equal(s.staff(id, 'quote', photoQuote).ok, true);
  await s.look();
  assert.deepEqual([s.order(id).state, s.order(id).offer.n], ['quoted', 1200]);
  assert.deepEqual(s.buttons(), ['hand:charge', 'hand:refuse:' + id, 'hand:ask:s15']);
  s.give(5000);
  await s.look();
  assert.equal(s.state.bought, 5000);
  await s.press('hand:take:' + id);
  assert.deepEqual([s.order(id).state, s.order(id).hold.n, s.state.bought], ['held', 1200, 3800]);

  // SYNK가 넘긴 결과물은 주문 번호만 건네 열고, 앱 본체가 서버가 준 주소를 다시 보고 연다
  assert.equal(s.staff(id, 'made', { link: 'https://drive.google.com/file/d/x/view', say: '확인해 주세요' }).ok, true);
  await s.look();
  assert.deepEqual(s.buttons(), ['hand:link:' + id, 'hand:done:' + id, 'hand:trouble:' + id, 'hand:ask:s15']);
  assert.deepEqual(await s.hand.open({ key: s.key, id }), { ok: true });
  assert.deepEqual(s.opened, ['https://drive.google.com/file/d/x/view']);

  // 고칠 곳을 알리면 약속한 수정 한 번을 쓰고, 다시 넘긴 뒤에는 남은 수정이 없다
  await s.press('hand:trouble:' + id, { why: 'fix' });
  assert.deepEqual([s.order(id).state, s.order(id).trouble.why, s.order(id).fixesLeft], ['trouble', 'fix', 0]);
  assert.equal(s.staff(id, 'made', { link: 'https://docs.google.com/document/d/y', say: '고쳤어요' }).ok, true);
  await s.look();
  assert.deepEqual([s.order(id).state, s.order(id).made.round, s.order(id).fixesLeft], ['made', 2, 0]);
  const asking = s.model.handSection(s.state, s.brief, { open: true, read: 'ok', ask: 'hand:trouble:' + id, askText: '무엇이 문제인가요' }, s.time);
  assert.ok(!asking.card.ask.acts.some(a => a.arg === 'hand:pick:fix'), '수정을 다 쓰면 「고칠 곳이 있어요」를 세우지 않는다');

  // 사장님이 확인하면 잡아 둔 크레딧을 쓰고 끝난다
  await s.press('hand:done:' + id);
  assert.deepEqual([s.order(id).state, s.order(id).end.how, s.order(id).end.used, s.order(id).end.back], ['done', 'owner', 1200, 0]);
  assert.equal(s.state.bought, 3800);
  assert.deepEqual(s.buttons(), ['hand:ask:s15', 'hand:ask:photo']);
});

test('답을 잃은 의뢰를 다른 PC에서 거두고 다른 의뢰를 열어 두었으면, 다시 눌러도 된 것으로 말하지 않고 새 의뢰로만 선다', { skip }, async t => {
  const s = await setup(t);
  await s.look();
  const other = async (op, data) => {
    const res = {}, req = { method: 'POST', headers: { 'content-type': 'application/json' }, data: { op, rid: 'other-pc-' + op + '-' + (data.kind || data.rev), ...data }, user: USER };
    await s.orders(req, res, new URL('https://workspace.synk.im/api/native/solio/orders'));
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return res.data.order;
  };
  const input = { key: s.key, ...s.model.handInput('hand:ask:photo', s.state, s.brief, s.time) };
  s.lose = true;
  assert.equal((await s.hand.act(input)).code, 'NETWORK');
  const gone = s.answer.order;
  await other('withdraw', { id: gone.id, rev: gone.rev });
  const open = await other('ask', { kind: 'photo', brief: { ...s.brief.brief, mood: '차분하게' } });
  const again = await s.hand.act(input);
  assert.deepEqual([again.ok, again.code, s.answer.order.id], [false, 'CHANGED', gone.id]);
  assert.deepEqual(again.hand.orders.map(o => [o.id, o.state]), [[open.id, 'asked'], [gone.id, 'stopped']]);
  // 열어 둔 일이 끝난 뒤 같은 요청서로 다시 누르면 새 의뢰가 선다
  await other('withdraw', { id: open.id, rev: open.rev });
  const fresh = await s.hand.act(input);
  assert.equal(fresh.ok, true, fresh.code);
  assert.ok(![gone.id, open.id].includes(s.answer.order.id));
});

test('거두기와 거절, 묻는 사이 바뀐 견적, 받을 날 뒤 거두기는 화면과 서버가 같은 판정을 한다', { skip }, async t => {
  const s = await setup(t);
  s.give(5000);
  await s.look();
  // 견적 전 거두기와 견적 거절은 크레딧이 움직이지 않는다
  const a = await s.ask('photo');
  await s.press('hand:withdraw:' + a);
  assert.deepEqual([s.order(a).state, s.order(a).end.how], ['stopped', 'withdraw']);
  const b = await s.ask('photo');
  assert.equal(s.staff(b, 'quote', photoQuote).ok, true);
  await s.look();
  await s.press('hand:refuse:' + b);
  assert.deepEqual([s.order(b).state, s.order(b).end.how, s.state.bought], ['stopped', 'refuse', 5000]);

  // 묻는 사이 SYNK가 견적을 다시 보내면 서버는 옛 값을 받지 않고(CHANGED), 앱은 바뀐 상태를 함께 돌려준다
  const c = await s.ask('s15');
  const s15 = { ...O.kinds.s15, say: '' };
  assert.equal(s.staff(c, 'quote', s15).ok, true);
  await s.look();
  const old = s.model.handInput('hand:take:' + c, s.state, s.brief, s.time);
  assert.equal(s.staff(c, 'quote', { ...s15, n: 3100, say: '길이를 늘렸어요' }).ok, true);
  const stale = await s.hand.act({ key: s.key, ...old });
  assert.deepEqual([stale.ok, stale.code], [false, 'CHANGED']);
  assert.deepEqual(stale.hand, s.answer.status);
  assert.equal(stale.hand.orders.find(o => o.id === c).offer.n, 3100);
  assert.equal(stale.hand.bought, 5000, '옛 값으로는 아무것도 잡지 않았다');
  s.state = stale.hand;
  await s.press('hand:take:' + c);
  assert.deepEqual([s.order(c).state, s.state.bought], ['held', 1900]);

  // 받을 날이 지나고 사흘째 한국 자정부터 거두기 단추가 서고, 잡아 둔 크레딧이 모두 돌아온다.
  // 받을 날은 맡긴 한국 날짜에 견적의 날수를 더한 날이고, 거두기는 그날이 끝나고 사흘이 꼬박 지난 자정부터다(서버가 돌려준 날짜를 믿지 않고 따로 센다).
  const due = addDays(kstDay(s.time), s15.days), reclaim = addDays(due, O.reclaimDays + 1);
  assert.deepEqual([s.order(c).hold.due, s.order(c).hold.reclaim], [due, reclaim]);
  s.time = atHour(reclaim, 0) - 1;
  await s.look();
  assert.ok(!s.buttons().includes('hand:reclaim:' + c), '하루 전에는 거둘 수 없다');
  assert.equal(s.model.handInput('hand:reclaim:' + c, s.state, s.brief, s.time), null);
  s.time += 1;
  await s.look();
  await s.press('hand:reclaim:' + c);
  assert.deepEqual([s.order(c).state, s.order(c).end.how, s.order(c).end.back, s.state.bought], ['stopped', 'late', 3100, 5000]);
});

test('울트라 할인을 뺀 값을 화면이 그대로 보여 주고, 그 값으로 맡기고, 돌려받으면 할인도 돌아온다', { skip }, async t => {
  const s = await setup(t);
  s.off = 30000;
  // 견적은 1,200크레딧이지만 할인 뒤 값(1,080)만 있으면 맡길 수 있다. 한 크레딧이라도 모자라면 충전 단추가 선다
  s.give(1079);
  await s.look();
  const a = await s.ask('photo');
  assert.equal(s.staff(a, 'quote', photoQuote).ok, true);
  await s.look();
  assert.deepEqual([s.order(a).quote.n, s.order(a).offer.n, s.order(a).offer.d], [1200, 1080, 120]);
  assert.ok(s.buttons().includes('hand:charge') && !s.buttons().includes('hand:take:' + a));
  assert.match(s.words(), /울트라 할인 120크레딧을 빼고 충전한 크레딧 1,080개가 필요합니다/);
  assert.deepEqual(s.credits.give(USER, { id: PAY + '0', kind: 'bought', n: 1, until: s.time + 365 * DAY, pay: PAY + '0' }), { ok: true, again: false });
  await s.look();
  assert.match(s.words(), /울트라 할인 120크레딧을 빼고, 충전한 크레딧 1,080개 가운데 1,080개를 맡아 둡니다/);
  assert.match(s.model.handAskText('hand:take:' + a, s.state, s.time), /견적 1,200크레딧에서 울트라 할인 120크레딧을 빼고, 충전한 크레딧 1,080개를 맡아 둡니다/);
  await s.press('hand:take:' + a);
  assert.deepEqual([s.order(a).state, s.order(a).hold.n, s.order(a).hold.d, s.state.bought, s.off], ['held', 1080, 120, 0, 18000]);
  assert.equal(s.staff(a, 'made', { link: 'https://drive.google.com/x', say: '' }).ok, true);
  await s.look();
  await s.press('hand:done:' + a);
  assert.deepEqual([s.order(a).end.used, s.order(a).end.back, s.off], [1080, 0, 18000]);

  // 남은 할인이 열에 하나보다 적으면 남은 만큼만 뺀다. 묻는 사이 할인이 줄었으면 바뀐 값으로 다시 묻는다
  assert.deepEqual(s.credits.give(USER, { id: PAY + '1', kind: 'bought', n: 5000, until: s.time + 365 * DAY, pay: PAY + '1' }), { ok: true, again: false });
  const b = await s.ask('s15');
  assert.equal(s.staff(b, 'quote', { ...O.kinds.s15, n: 3100, say: '' }).ok, true);
  await s.look();
  assert.deepEqual([s.order(b).offer.n, s.order(b).offer.d], [2920, 180]);
  const old = s.model.handInput('hand:take:' + b, s.state, s.brief, s.time);
  s.off = 5000;
  const stale = await s.hand.act({ key: s.key, ...old });
  assert.deepEqual([stale.ok, stale.code, stale.hand.bought, s.off], [false, 'CHANGED', 5000, 5000]);
  s.state = stale.hand;
  assert.deepEqual([s.order(b).offer.n, s.order(b).offer.d], [3050, 50]);
  await s.press('hand:take:' + b);
  assert.deepEqual([s.order(b).hold.n, s.order(b).hold.d, s.state.bought, s.off], [3050, 50, 1950, 0]);
  s.time = atHour(s.order(b).hold.reclaim, 0);
  await s.look();
  await s.press('hand:reclaim:' + b);
  assert.deepEqual([s.order(b).end.how, s.order(b).end.back, s.state.bought, s.off], ['late', 3050, 5000, 5000]);
});

test('서버가 받은 결과물 주소는 앱이 열고, 서버가 받은 글은 앱이 버리지 않는다', { skip }, async t => {
  const s = await setup(t);
  s.give(5000);
  await s.look();
  const id = await s.ask('photo');
  assert.equal(s.staff(id, 'quote', { ...photoQuote, gets: '사진 5장, 세로 4:5', say: '"로고" <원본>을 & 함께 보내 주세요 😀' }).ok, true);
  await s.look();
  await s.press('hand:take:' + id);
  const links = ['https://drive.google.com/file/d/abc/view', 'https://docs.google.com/document/d/x/edit?usp=sharing', 'https://workspace.synk.im/s/abc',
    'https://synk.im/x#frag', 'https://drive.google.com', 'https://DRIVE.google.com/x', 'https://drive.google.com:443/x', 'https://drive.google.com:8443/x',
    'https://drive.google.com.evil.test/x', 'http://drive.google.com/x', 'https://user@drive.google.com/x', 'https://sub.drive.google.com/x',
    'https://drive.google.com/a' + ZW + 'b', 'https://docs.google.com/d' + RLO, 'https://drive.google.com/x' + BEL, 'https://drive.google.com/x y'];
  let taken = 0;
  for (const link of links) {
    const result = s.staff(id, 'made', { link, say: '' });
    assert.ok(result.ok || result.code === 'INVALID_INPUT', `${JSON.stringify(link)} ${result.code}`);
    if (!result.ok) continue;
    taken++;
    assert.equal(s.safeLink(link), link, `서버가 받은 ${JSON.stringify(link)}를 앱이 열지 못한다`);
    await s.look();
  }
  assert.equal(taken, 7);
  // 사장님께 하는 말은 300자까지 무엇이든 받되, 줄바꿈과 보이지 않는 글자는 서버가 먼저 거른다
  for (const say of ['가'.repeat(300), '"따옴표" <꺾쇠> & 그리고', '이모지 😀 하나']) {
    assert.equal(s.staff(id, 'made', { link: 'https://drive.google.com/x', say }).ok, true);
    await s.look();
    assert.equal(s.order(id).made.say, say);
  }
  for (const say of ['말' + ZW, '줄\n바꿈', '탭\t글', RLO + '뒤집기', BEL]) {
    assert.equal(s.staff(id, 'made', { link: 'https://drive.google.com/x', say }).code, 'INVALID_INPUT', JSON.stringify(say));
  }
  for (const gets of ['사진' + ZW, '사진\t5장']) {
    assert.equal(s.staff(id, 'quote', { ...photoQuote, gets }).code, 'INVALID_INPUT', JSON.stringify(gets));
  }
  await s.look();
  assert.equal(s.order(id).state, 'made');
});
